import { areaMm2ToMassKg } from '../data/materials';
import type {
  AppSettings,
  CarbonBand,
  CutJobSpec,
  MaterialSpec,
  OffcutRecord,
  PackingMode,
  PackingResult,
  SheetLayout,
  ThreeWayComparison,
} from '../types/cutloop';
import {
  GEOM_EPS,
  buildSheetLayout,
  extractSalvagedOffcuts,
  verifyPackingLayout,
} from './geometry';
import {
  BinHeuristic,
  PartInstance,
  createBin,
  expandParts,
  findOversizedParts,
  packIntoVirginSheets,
  packNaiveStrip,
  sortPartInstances,
} from './packers';

export interface SolveOptions {
  job: CutJobSpec;
  material: MaterialSpec;
  availableOffcuts: OffcutRecord[];
  settings: AppSettings;
  startOffcutCounter?: number;
  fastMode?: boolean;
}

function finalizePackingResult(params: {
  mode: PackingMode;
  algorithmUsed: string;
  sheets: SheetLayout[];
  job: CutJobSpec;
  material: MaterialSpec;
  settings: AppSettings;
  oversizedParts: PackingResult['oversizedParts'];
  elapsedMs: number;
}): PackingResult {
  const {
    mode,
    algorithmUsed,
    sheets,
    job,
    material,
    settings,
    oversizedParts,
    elapsedMs,
  } = params;

  const virginSheets = sheets.filter((s) => s.kind === 'virgin');
  const offcutSheets = sheets.filter((s) => s.kind === 'offcut');

  const totalStockMm2 = sheets.reduce((s, sh) => s + sh.stockAreaMm2, 0);
  const virginStockMm2 = virginSheets.reduce((s, sh) => s + sh.stockAreaMm2, 0);
  const partsMm2 = sheets.reduce((s, sh) => s + sh.partsAreaMm2, 0);
  const salvagedMm2 = sheets.reduce((s, sh) => s + sh.salvagedAreaMm2, 0);
  const kerfMm2 = sheets.reduce((s, sh) => s + sh.kerfAreaMm2, 0);
  const scrapMm2 = sheets.reduce(
    (s, sh) => s + sh.unrecoverableScrapAreaMm2,
    0
  );

  const totalStockAreaM2 = totalStockMm2 / 1_000_000;
  const virginStockAreaM2 = virginStockMm2 / 1_000_000;
  const partsAreaM2 = partsMm2 / 1_000_000;
  const salvagedAreaM2 = salvagedMm2 / 1_000_000;
  const kerfAreaM2 = kerfMm2 / 1_000_000;
  const unrecoverableScrapAreaM2 = scrapMm2 / 1_000_000;

  const grossWastePct =
    totalStockMm2 > 0
      ? ((totalStockMm2 - partsMm2) / totalStockMm2) * 100
      : 0;
  const netWastePct =
    totalStockMm2 > 0 ? ((kerfMm2 + scrapMm2) / totalStockMm2) * 100 : 0;
  const partUtilizationPct =
    totalStockMm2 > 0 ? (partsMm2 / totalStockMm2) * 100 : 0;

  const virginMassKg = areaMm2ToMassKg(virginStockMm2, material);
  const partsMassKg = areaMm2ToMassKg(partsMm2, material);
  const salvagedMassKg = areaMm2ToMassKg(salvagedMm2, material);
  const unrecoverableWasteMassKg = areaMm2ToMassKg(
    kerfMm2 + scrapMm2,
    material
  );

  const tailVirginSheetUtilizationPct =
    virginSheets.length > 0
      ? virginSheets[virginSheets.length - 1].partUtilizationPct
      : null;

  const verification =
    oversizedParts.length > 0
      ? {
          valid: false,
          violations: [],
          totalPartsExpected: job.parts.reduce((s, p) => s + Math.max(0, p.qty), 0),
          totalPartsPlaced: 0,
          maxAreaErrorMm2: 0,
        }
      : verifyPackingLayout(
          sheets,
          job.parts,
          mode === 'cutloop' ? settings : undefined
        );

  return {
    mode,
    algorithmUsed,
    sheets,
    virginSheetsUsed: virginSheets.length,
    offcutsUsedIds: offcutSheets
      .map((s) => s.sourceOffcutId)
      .filter((id): id is string => Boolean(id)),
    salvagedOffcutsCount: sheets.reduce(
      (s, sh) => s + sh.salvagedOffcuts.length,
      0
    ),
    totalStockAreaM2,
    virginStockAreaM2,
    partsAreaM2,
    salvagedAreaM2,
    kerfAreaM2,
    unrecoverableScrapAreaM2,
    grossWastePct,
    netWastePct,
    partUtilizationPct,
    virginMassKg,
    partsMassKg,
    salvagedMassKg,
    unrecoverableWasteMassKg,
    tailVirginSheetUtilizationPct,
    verification,
    oversizedParts,
    elapsedMs,
  };
}

/**
 * Packs parts into a prioritized list of compatible offcuts first, then
 * sends any remaining parts to virgin sheets.
 */
function runOffcutFirstStrategy(params: {
  instances: PartInstance[];
  compatibleOffcuts: OffcutRecord[];
  offcutOrder: 'smallest_first' | 'largest_first' | 'best_density';
  offcutHeuristic: BinHeuristic;
  sheetW: number;
  sheetH: number;
  kerf: number;
  settings: AppSettings;
  idPrefix: string;
  startOffcutCounter: number;
  fastMode: boolean;
}): {
  sheets: SheetLayout[];
  virginSheetsUsed: number;
  unrecoverableMm2: number;
  virginPlusUsedStockMm2: number;
  offcutsUsedCount: number;
  algorithm: string;
} {
  const {
    instances,
    compatibleOffcuts,
    offcutOrder,
    offcutHeuristic,
    sheetW,
    sheetH,
    kerf,
    settings,
    idPrefix,
    startOffcutCounter,
    fastMode,
  } = params;

  let remaining = sortPartInstances(instances, 'area_desc');
  const orderedOffcuts = [...compatibleOffcuts];

  if (offcutOrder === 'smallest_first') {
    orderedOffcuts.sort(
      (a, b) => a.widthMm * a.heightMm - b.widthMm * b.heightMm
    );
  } else if (offcutOrder === 'largest_first') {
    orderedOffcuts.sort(
      (a, b) => b.widthMm * b.heightMm - a.widthMm * a.heightMm
    );
  } else {
    // best_density: iteratively pick the offcut that achieves highest fill ratio
    // handled dynamically below
  }

  const usedOffcutSheets: SheetLayout[] = [];
  let counter = startOffcutCounter;

  const packSingleOffcut = (
    offcut: OffcutRecord,
    pool: PartInstance[]
  ): {
    placedIndices: Set<number>;
    bin: ReturnType<typeof createBin>;
    partsArea: number;
    fillRatio: number;
  } => {
    const bin = createBin(
      offcut.widthMm,
      offcut.heightMm,
      kerf,
      offcutHeuristic
    );
    const placedIndices = new Set<number>();
    let partsArea = 0;

    for (let i = 0; i < pool.length; i++) {
      const inst = pool[i];
      const cand = bin.findBestPlacement(inst);
      if (cand) {
        bin.place(inst, cand);
        placedIndices.add(i);
        partsArea += inst.widthMm * inst.heightMm;
      }
    }

    const fillRatio =
      offcut.widthMm * offcut.heightMm > 0
        ? partsArea / (offcut.widthMm * offcut.heightMm)
        : 0;
    return { placedIndices, bin, partsArea, fillRatio };
  };

  if (offcutOrder === 'best_density') {
    const poolOffcuts = [...compatibleOffcuts];
    while (remaining.length > 0 && poolOffcuts.length > 0) {
      let bestIdx = -1;
      let bestResult: ReturnType<typeof packSingleOffcut> | null = null;

      for (let i = 0; i < poolOffcuts.length; i++) {
        const res = packSingleOffcut(poolOffcuts[i], remaining);
        if (res.placedIndices.size === 0) continue;
        // Prefer high utilization and meaningful area absorbed
        if (
          !bestResult ||
          res.fillRatio > bestResult.fillRatio + 0.03 ||
          (Math.abs(res.fillRatio - bestResult.fillRatio) <= 0.03 &&
            res.partsArea > bestResult.partsArea)
        ) {
          bestResult = res;
          bestIdx = i;
        }
      }

      if (bestIdx === -1 || !bestResult) break;

      const offcut = poolOffcuts[bestIdx];
      poolOffcuts.splice(bestIdx, 1);

      const salvaged = extractSalvagedOffcuts(
        bestResult.bin.freeRects,
        offcut.widthMm,
        offcut.heightMm,
        kerf,
        settings,
        idPrefix,
        counter
      );
      counter += salvaged.length;

      usedOffcutSheets.push(
        buildSheetLayout({
          sheetIndex: usedOffcutSheets.length,
          kind: 'offcut',
          sourceOffcutId: offcut.id,
          width: offcut.widthMm,
          height: offcut.heightMm,
          kerfMm: kerf,
          placedParts: bestResult.bin.placed,
          salvagedOffcuts: salvaged,
        })
      );

      remaining = remaining.filter((_, idx) => !bestResult!.placedIndices.has(idx));
    }
  } else {
    for (const offcut of orderedOffcuts) {
      if (remaining.length === 0) break;
      const res = packSingleOffcut(offcut, remaining);
      if (res.placedIndices.size === 0) continue;

      const salvaged = extractSalvagedOffcuts(
        res.bin.freeRects,
        offcut.widthMm,
        offcut.heightMm,
        kerf,
        settings,
        idPrefix,
        counter
      );
      counter += salvaged.length;

      usedOffcutSheets.push(
        buildSheetLayout({
          sheetIndex: usedOffcutSheets.length,
          kind: 'offcut',
          sourceOffcutId: offcut.id,
          width: offcut.widthMm,
          height: offcut.heightMm,
          kerfMm: kerf,
          placedParts: res.bin.placed,
          salvagedOffcuts: salvaged,
        })
      );

      remaining = remaining.filter((_, idx) => !res.placedIndices.has(idx));
    }
  }

  const virginPack = packIntoVirginSheets({
    instances: remaining,
    sheetW,
    sheetH,
    kerf,
    extractSalvage: true,
    settings,
    idPrefix,
    startOffcutCounter: counter,
    sheetIndexOffset: usedOffcutSheets.length,
    fastMode,
  });

  const allSheets = [...usedOffcutSheets, ...virginPack.sheets];
  allSheets.forEach((s, idx) => {
    s.sheetIndex = idx;
  });

  const unrecoverableMm2 = allSheets.reduce(
    (s, sh) => s + sh.unrecoverableScrapAreaMm2 + sh.kerfAreaMm2,
    0
  );
  const virginPlusUsedStockMm2 = allSheets.reduce(
    (s, sh) => s + sh.stockAreaMm2,
    0
  );

  return {
    sheets: allSheets,
    virginSheetsUsed: virginPack.virginSheetsUsed,
    unrecoverableMm2,
    virginPlusUsedStockMm2,
    offcutsUsedCount: usedOffcutSheets.length,
    algorithm: `Offcut-First (${offcutOrder}/${offcutHeuristic}) + ${virginPack.algorithm}`,
  };
}

export function solveSingleMode(
  mode: PackingMode,
  opts: SolveOptions
): PackingResult {
  const t0 = performance.now();
  const {
    job,
    material,
    availableOffcuts,
    settings,
    startOffcutCounter = 1,
    fastMode = false,
  } = opts;

  const oversizedParts = findOversizedParts(
    job.parts,
    job.sheetWidthMm,
    job.sheetHeightMm
  );
  if (oversizedParts.length > 0) {
    return finalizePackingResult({
      mode,
      algorithmUsed: 'Rejected (oversized parts)',
      sheets: [],
      job,
      material,
      settings,
      oversizedParts,
      elapsedMs: performance.now() - t0,
    });
  }

  const instances = expandParts(job.parts);

  if (mode === 'naive') {
    const sheets = packNaiveStrip(
      instances,
      job.sheetWidthMm,
      job.sheetHeightMm,
      job.kerfMm
    );
    return finalizePackingResult({
      mode,
      algorithmUsed: 'Naive Strip Layout (input order, no rotation)',
      sheets,
      job,
      material,
      settings,
      oversizedParts: [],
      elapsedMs: performance.now() - t0,
    });
  }

  if (mode === 'nested_virgin') {
    const pack = packIntoVirginSheets({
      instances,
      sheetW: job.sheetWidthMm,
      sheetH: job.sheetHeightMm,
      kerf: job.kerfMm,
      extractSalvage: false,
      settings,
      idPrefix: material.shortCode,
      startOffcutCounter,
      fastMode,
    });
    return finalizePackingResult({
      mode,
      algorithmUsed: `Nested Virgin-Only — ${pack.algorithm}`,
      sheets: pack.sheets,
      job,
      material,
      settings,
      oversizedParts: [],
      elapsedMs: performance.now() - t0,
    });
  }

  // mode === 'cutloop': Offcut-First circular allocation + virgin nesting + salvage extraction
  const compatibleOffcuts = availableOffcuts.filter(
    (o) =>
      o.status === 'available' &&
      o.materialId === job.materialId &&
      o.widthMm > GEOM_EPS &&
      o.heightMm > GEOM_EPS
  );

  // Baseline candidate: 0 offcuts used (virgin only with salvage)
  const virginOnlyPack = packIntoVirginSheets({
    instances,
    sheetW: job.sheetWidthMm,
    sheetH: job.sheetHeightMm,
    kerf: job.kerfMm,
    extractSalvage: true,
    settings,
    idPrefix: material.shortCode,
    startOffcutCounter,
    fastMode,
  });

  let bestCandidate = {
    sheets: virginOnlyPack.sheets,
    virginSheetsUsed: virginOnlyPack.virginSheetsUsed,
    unrecoverableMm2: virginOnlyPack.unrecoverableScrapMm2,
    virginPlusUsedStockMm2: virginOnlyPack.sheets.reduce(
      (s, sh) => s + sh.stockAreaMm2,
      0
    ),
    offcutsUsedCount: 0,
    algorithm: `CutLoop Virgin + Salvage — ${virginOnlyPack.algorithm}`,
  };

  if (compatibleOffcuts.length > 0 && instances.length > 0) {
    const strategies: Array<{
      order: 'smallest_first' | 'largest_first' | 'best_density';
      heuristic: BinHeuristic;
    }> = fastMode
      ? [
          { order: 'best_density', heuristic: 'BSSF' },
          { order: 'largest_first', heuristic: 'BSSF' },
        ]
      : [
          { order: 'best_density', heuristic: 'BSSF' },
          { order: 'best_density', heuristic: 'G_BSSF_SAS' },
          { order: 'smallest_first', heuristic: 'BSSF' },
          { order: 'largest_first', heuristic: 'BSSF' },
          { order: 'largest_first', heuristic: 'BAF' },
        ];

    for (const strat of strategies) {
      const cand = runOffcutFirstStrategy({
        instances,
        compatibleOffcuts,
        offcutOrder: strat.order,
        offcutHeuristic: strat.heuristic,
        sheetW: job.sheetWidthMm,
        sheetH: job.sheetHeightMm,
        kerf: job.kerfMm,
        settings,
        idPrefix: material.shortCode,
        startOffcutCounter,
        fastMode,
      });

      if (isBetterCircularCandidate(cand, bestCandidate)) {
        bestCandidate = cand;
      }
    }
  }

  return finalizePackingResult({
    mode: 'cutloop',
    algorithmUsed: bestCandidate.algorithm,
    sheets: bestCandidate.sheets,
    job,
    material,
    settings,
    oversizedParts: [],
    elapsedMs: performance.now() - t0,
  });
}

function isBetterCircularCandidate(
  a: {
    virginSheetsUsed: number;
    unrecoverableMm2: number;
    virginPlusUsedStockMm2: number;
    offcutsUsedCount: number;
  },
  b: {
    virginSheetsUsed: number;
    unrecoverableMm2: number;
    virginPlusUsedStockMm2: number;
    offcutsUsedCount: number;
  }
): boolean {
  // 1. Primary environmental objective: strictly fewer virgin sheets consumed
  if (a.virginSheetsUsed !== b.virginSheetsUsed) {
    return a.virginSheetsUsed < b.virginSheetsUsed;
  }
  // 2. Minimize unrecoverable scrap + kerf
  if (Math.abs(a.unrecoverableMm2 - b.unrecoverableMm2) > 500) {
    return a.unrecoverableMm2 < b.unrecoverableMm2;
  }
  // 3. When tied on virgin sheets and scrap, prefer consuming less total stock area
  if (Math.abs(a.virginPlusUsedStockMm2 - b.virginPlusUsedStockMm2) > 500) {
    return a.virginPlusUsedStockMm2 < b.virginPlusUsedStockMm2;
  }
  // 4. Tie-breaker: prefer putting an existing offcut to work
  return a.offcutsUsedCount > b.offcutsUsedCount;
}

export function computeCo2eBand(
  virginMassSavedKg: number,
  wasteDivertedKg: number,
  material: MaterialSpec
): {
  production: CarbonBand;
  landfill: number;
  total: CarbonBand;
} {
  const vm = Math.max(0, virginMassSavedKg);
  const wd = Math.max(0, wasteDivertedKg);
  const production: CarbonBand = {
    low: vm * material.co2eKgPerKg.low,
    central: vm * material.co2eKgPerKg.central,
    high: vm * material.co2eKgPerKg.high,
  };
  const landfill = wd * material.landfillAvoidanceCo2eKgPerKg;
  const total: CarbonBand = {
    low: production.low + landfill,
    central: production.central + landfill,
    high: production.high + landfill,
  };
  return { production, landfill, total };
}

/**
 * Runs all 3 baselines (Naive, Nested Virgin-Only, CutLoop Circular) and
 * returns full environmental impact comparison.
 */
export function compareAllModes(opts: SolveOptions): ThreeWayComparison {
  const naive = solveSingleMode('naive', opts);
  const nestedVirgin = solveSingleMode('nested_virgin', opts);
  const cutloop = solveSingleMode('cutloop', opts);

  const virginSheetsSavedVsNaive = Math.max(
    0,
    naive.virginSheetsUsed - cutloop.virginSheetsUsed
  );
  const virginSheetsSavedVsNested = Math.max(
    0,
    nestedVirgin.virginSheetsUsed - cutloop.virginSheetsUsed
  );

  const virginMassSavedVsNaiveKg = Math.max(
    0,
    naive.virginMassKg - cutloop.virginMassKg
  );
  const virginMassSavedVsNestedKg = Math.max(
    0,
    nestedVirgin.virginMassKg - cutloop.virginMassKg
  );

  // In Naive & Nested Virgin-Only, all non-part area becomes uncataloged shop waste.
  // In CutLoop, only unrecoverable scrap + kerf becomes waste; salvaged offcuts stay circular.
  const wasteDivertedVsNaiveKg = Math.max(
    0,
    naive.unrecoverableWasteMassKg - cutloop.unrecoverableWasteMassKg
  );
  const wasteDivertedVsNestedKg = Math.max(
    0,
    nestedVirgin.unrecoverableWasteMassKg - cutloop.unrecoverableWasteMassKg
  );

  const vsNaiveCo2 = computeCo2eBand(
    virginMassSavedVsNaiveKg,
    wasteDivertedVsNaiveKg,
    opts.material
  );
  const vsNestedCo2 = computeCo2eBand(
    virginMassSavedVsNestedKg,
    wasteDivertedVsNestedKg,
    opts.material
  );

  return {
    naive,
    nestedVirgin,
    cutloop,
    virginSheetsSavedVsNaive,
    virginSheetsSavedVsNested,
    virginMassSavedVsNaiveKg,
    virginMassSavedVsNestedKg,
    wasteDivertedVsNaiveKg,
    wasteDivertedVsNestedKg,
    productionCo2eSavedVsNaiveKg: vsNaiveCo2.production,
    landfillCo2eSavedVsNaiveKg: vsNaiveCo2.landfill,
    totalCo2eSavedVsNaiveKg: vsNaiveCo2.total,
    totalCo2eSavedVsNestedKg: vsNestedCo2.total,
  };
}
