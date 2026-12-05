import type {
  AppSettings,
  OversizedPartError,
  PartSpec,
  PlacedPart,
  SheetLayout,
} from '../types/cutloop';
import {
  GEOM_EPS,
  Rect,
  buildSheetLayout,
  extractSalvagedOffcuts,
  makeKerfExclusion,
  splitAndPruneFreeRects,
} from './geometry';

export interface PartInstance {
  partId: string;
  instanceIndex: number;
  label: string;
  widthMm: number;
  heightMm: number;
  grainLocked: boolean;
}

export function expandParts(parts: PartSpec[]): PartInstance[] {
  const out: PartInstance[] = [];
  for (const p of parts) {
    const qty = Math.max(0, Math.floor(p.qty));
    for (let i = 0; i < qty; i++) {
      out.push({
        partId: p.id,
        instanceIndex: i,
        label: p.label,
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        grainLocked: p.grainLocked,
      });
    }
  }
  return out;
}

export function findOversizedParts(
  parts: PartSpec[],
  sheetW: number,
  sheetH: number
): OversizedPartError[] {
  const errors: OversizedPartError[] = [];
  for (const p of parts) {
    if (p.qty <= 0) continue;
    if (p.widthMm <= 0 || p.heightMm <= 0) {
      errors.push({
        partId: p.id,
        label: p.label,
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        grainLocked: p.grainLocked,
        reason: 'Dimensions must be greater than 0 mm.',
      });
      continue;
    }
    const fitsNormal =
      p.widthMm <= sheetW + GEOM_EPS && p.heightMm <= sheetH + GEOM_EPS;
    const fitsRotated =
      !p.grainLocked &&
      p.heightMm <= sheetW + GEOM_EPS &&
      p.widthMm <= sheetH + GEOM_EPS;

    if (!fitsNormal && !fitsRotated) {
      errors.push({
        partId: p.id,
        label: p.label,
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        grainLocked: p.grainLocked,
        reason: p.grainLocked
          ? `Exceeds virgin sheet (${sheetW}×${sheetH} mm) while grain-locked.`
          : `Exceeds virgin sheet (${sheetW}×${sheetH} mm) in both orientations.`,
      });
    }
  }
  return errors;
}

export function canFitInRect(
  part: Pick<PartInstance, 'widthMm' | 'heightMm' | 'grainLocked'>,
  w: number,
  h: number
): { fits: boolean; normal: boolean; rotated: boolean } {
  const normal = part.widthMm <= w + GEOM_EPS && part.heightMm <= h + GEOM_EPS;
  const rotated =
    !part.grainLocked &&
    part.widthMm !== part.heightMm &&
    part.heightMm <= w + GEOM_EPS &&
    part.widthMm <= h + GEOM_EPS;
  return { fits: normal || rotated, normal, rotated };
}

/**
 * Naive Strip Packer (baseline representing manual shop layout):
 * - Virgin sheets only
 * - Input order (no sorting)
 * - No rotation (unless part literally doesn't fit unrotated and is not grain-locked)
 * - Simple Next-Fit horizontal shelf/strip placement
 * - Does not catalog or reuse offcuts
 */
export function packNaiveStrip(
  instances: PartInstance[],
  sheetW: number,
  sheetH: number,
  kerf: number
): SheetLayout[] {
  if (instances.length === 0) return [];

  interface StripBin {
    cursorX: number;
    cursorY: number;
    shelfH: number;
    placed: PlacedPart[];
  }

  const bins: StripBin[] = [];

  const openBin = (): StripBin => {
    const b: StripBin = { cursorX: 0, cursorY: 0, shelfH: 0, placed: [] };
    bins.push(b);
    return b;
  };

  let cur = openBin();

  for (const inst of instances) {
    let pw = inst.widthMm;
    let ph = inst.heightMm;
    let rotated = false;

    // Only rotate in naive mode if unrotated physically exceeds virgin sheet bounds
    if (
      (pw > sheetW + GEOM_EPS || ph > sheetH + GEOM_EPS) &&
      !inst.grainLocked &&
      inst.heightMm <= sheetW + GEOM_EPS &&
      inst.widthMm <= sheetH + GEOM_EPS
    ) {
      pw = inst.heightMm;
      ph = inst.widthMm;
      rotated = true;
    }

    const nextX = cur.cursorX === 0 ? 0 : cur.cursorX + kerf;
    if (nextX + pw <= sheetW + GEOM_EPS && cur.cursorY + ph <= sheetH + GEOM_EPS) {
      cur.placed.push({
        partId: inst.partId,
        instanceIndex: inst.instanceIndex,
        label: inst.label,
        x: nextX,
        y: cur.cursorY,
        width: pw,
        height: ph,
        origWidth: inst.widthMm,
        origHeight: inst.heightMm,
        rotated,
        grainLocked: inst.grainLocked,
      });
      cur.cursorX = nextX + pw;
      cur.shelfH = Math.max(cur.shelfH, ph);
      continue;
    }

    // Start new strip on current sheet
    const nextY = cur.shelfH === 0 ? 0 : cur.cursorY + cur.shelfH + kerf;
    if (pw <= sheetW + GEOM_EPS && nextY + ph <= sheetH + GEOM_EPS) {
      cur.cursorY = nextY;
      cur.cursorX = pw;
      cur.shelfH = ph;
      cur.placed.push({
        partId: inst.partId,
        instanceIndex: inst.instanceIndex,
        label: inst.label,
        x: 0,
        y: nextY,
        width: pw,
        height: ph,
        origWidth: inst.widthMm,
        origHeight: inst.heightMm,
        rotated,
        grainLocked: inst.grainLocked,
      });
      continue;
    }

    // Open a new virgin sheet
    cur = openBin();
    cur.placed.push({
      partId: inst.partId,
      instanceIndex: inst.instanceIndex,
      label: inst.label,
      x: 0,
      y: 0,
      width: pw,
      height: ph,
      origWidth: inst.widthMm,
      origHeight: inst.heightMm,
      rotated,
      grainLocked: inst.grainLocked,
    });
    cur.cursorX = pw;
    cur.cursorY = 0;
    cur.shelfH = ph;
  }

  return bins.map((b, idx) =>
    buildSheetLayout({
      sheetIndex: idx,
      kind: 'virgin',
      width: sheetW,
      height: sheetH,
      kerfMm: kerf,
      placedParts: b.placed,
      salvagedOffcuts: [],
    })
  );
}

export type MaxRectsHeuristic = 'BSSF' | 'BAF' | 'BLSF';
export type GuillotineHeuristic = 'G_BSSF_SAS' | 'G_BAF_LAS';
export type BinHeuristic = MaxRectsHeuristic | GuillotineHeuristic;

export interface PlacementCandidate {
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  score1: number;
  score2: number;
  freeIdx: number;
}

/**
 * MaxRects 2D bin packer (inspired by Jylänki 2010 "A Thousand Ways to Pack the Bin"),
 * written cleanly from scratch with exact kerf-exclusion splitting.
 */
export class MaxRectsBin {
  readonly width: number;
  readonly height: number;
  readonly kerf: number;
  readonly heuristic: MaxRectsHeuristic;
  freeRects: Rect[];
  placed: PlacedPart[] = [];

  constructor(
    width: number,
    height: number,
    kerf: number,
    heuristic: MaxRectsHeuristic = 'BSSF'
  ) {
    this.width = width;
    this.height = height;
    this.kerf = kerf;
    this.heuristic = heuristic;
    this.freeRects = [{ x: 0, y: 0, w: width, h: height }];
  }

  findBestPlacement(part: PartInstance): PlacementCandidate | null {
    let best: PlacementCandidate | null = null;

    const consider = (
      freeIdx: number,
      fr: Rect,
      pw: number,
      ph: number,
      rotated: boolean
    ) => {
      if (pw > fr.w + GEOM_EPS || ph > fr.h + GEOM_EPS) return;
      if (fr.x + pw > this.width + GEOM_EPS || fr.y + ph > this.height + GEOM_EPS)
        return;

      const leftoverW = Math.max(0, fr.w - pw);
      const leftoverH = Math.max(0, fr.h - ph);
      const shortSideFit = Math.min(leftoverW, leftoverH);
      const longSideFit = Math.max(leftoverW, leftoverH);
      const areaFit = Math.max(0, fr.w * fr.h - pw * ph);

      let s1 = shortSideFit;
      let s2 = longSideFit;

      if (this.heuristic === 'BAF') {
        s1 = areaFit;
        s2 = shortSideFit;
      } else if (this.heuristic === 'BLSF') {
        s1 = longSideFit;
        s2 = shortSideFit;
      }

      if (
        !best ||
        s1 < best.score1 - GEOM_EPS ||
        (Math.abs(s1 - best.score1) <= GEOM_EPS && s2 < best.score2 - GEOM_EPS) ||
        (Math.abs(s1 - best.score1) <= GEOM_EPS &&
          Math.abs(s2 - best.score2) <= GEOM_EPS &&
          (fr.y < best.y - GEOM_EPS ||
            (Math.abs(fr.y - best.y) <= GEOM_EPS && fr.x < best.x - GEOM_EPS)))
      ) {
        best = {
          x: fr.x,
          y: fr.y,
          w: pw,
          h: ph,
          rotated,
          score1: s1,
          score2: s2,
          freeIdx,
        };
      }
    };

    for (let i = 0; i < this.freeRects.length; i++) {
      const fr = this.freeRects[i];
      consider(i, fr, part.widthMm, part.heightMm, false);
      if (!part.grainLocked && part.widthMm !== part.heightMm) {
        consider(i, fr, part.heightMm, part.widthMm, true);
      }
    }

    return best;
  }

  place(part: PartInstance, cand: PlacementCandidate): void {
    this.placed.push({
      partId: part.partId,
      instanceIndex: part.instanceIndex,
      label: part.label,
      x: cand.x,
      y: cand.y,
      width: cand.w,
      height: cand.h,
      origWidth: part.widthMm,
      origHeight: part.heightMm,
      rotated: cand.rotated,
      grainLocked: part.grainLocked,
    });

    const exclusion = makeKerfExclusion(
      { x: cand.x, y: cand.y, w: cand.w, h: cand.h },
      this.kerf,
      this.width,
      this.height
    );
    this.freeRects = splitAndPruneFreeRects(this.freeRects, exclusion);
  }
}

/**
 * Guillotine 2D bin packer (inspired by Jylänki 2010), producing straight
 * edge-to-edge panel-saw friendly cuts with exact kerf separation.
 */
export class GuillotineBin {
  readonly width: number;
  readonly height: number;
  readonly kerf: number;
  readonly heuristic: GuillotineHeuristic;
  freeRects: Rect[];
  placed: PlacedPart[] = [];

  constructor(
    width: number,
    height: number,
    kerf: number,
    heuristic: GuillotineHeuristic = 'G_BSSF_SAS'
  ) {
    this.width = width;
    this.height = height;
    this.kerf = kerf;
    this.heuristic = heuristic;
    this.freeRects = [{ x: 0, y: 0, w: width, h: height }];
  }

  findBestPlacement(part: PartInstance): PlacementCandidate | null {
    let best: PlacementCandidate | null = null;

    const consider = (
      freeIdx: number,
      fr: Rect,
      pw: number,
      ph: number,
      rotated: boolean
    ) => {
      if (pw > fr.w + GEOM_EPS || ph > fr.h + GEOM_EPS) return;
      if (fr.x + pw > this.width + GEOM_EPS || fr.y + ph > this.height + GEOM_EPS)
        return;

      const leftoverW = Math.max(0, fr.w - pw);
      const leftoverH = Math.max(0, fr.h - ph);
      const shortSideFit = Math.min(leftoverW, leftoverH);
      const longSideFit = Math.max(leftoverW, leftoverH);
      const areaFit = Math.max(0, fr.w * fr.h - pw * ph);

      const s1 = this.heuristic === 'G_BAF_LAS' ? areaFit : shortSideFit;
      const s2 = this.heuristic === 'G_BAF_LAS' ? shortSideFit : longSideFit;

      if (
        !best ||
        s1 < best.score1 - GEOM_EPS ||
        (Math.abs(s1 - best.score1) <= GEOM_EPS && s2 < best.score2 - GEOM_EPS)
      ) {
        best = {
          x: fr.x,
          y: fr.y,
          w: pw,
          h: ph,
          rotated,
          score1: s1,
          score2: s2,
          freeIdx,
        };
      }
    };

    for (let i = 0; i < this.freeRects.length; i++) {
      const fr = this.freeRects[i];
      consider(i, fr, part.widthMm, part.heightMm, false);
      if (!part.grainLocked && part.widthMm !== part.heightMm) {
        consider(i, fr, part.heightMm, part.widthMm, true);
      }
    }

    return best;
  }

  place(part: PartInstance, cand: PlacementCandidate): void {
    const fr = this.freeRects[cand.freeIdx];
    this.freeRects.splice(cand.freeIdx, 1);

    this.placed.push({
      partId: part.partId,
      instanceIndex: part.instanceIndex,
      label: part.label,
      x: fr.x,
      y: fr.y,
      width: cand.w,
      height: cand.h,
      origWidth: part.widthMm,
      origHeight: part.heightMm,
      rotated: cand.rotated,
      grainLocked: part.grainLocked,
    });

    const remW = fr.w - cand.w - this.kerf;
    const remH = fr.h - cand.h - this.kerf;

    // Split along shorter axis (SAS) or longer axis (LAS)
    const splitHorizontal =
      this.heuristic === 'G_BSSF_SAS' ? fr.w <= fr.h : fr.w > fr.h;

    if (splitHorizontal) {
      // Top-right strip + full-width bottom rectangle
      if (remW > GEOM_EPS && cand.h > GEOM_EPS) {
        this.freeRects.push({
          x: fr.x + cand.w + this.kerf,
          y: fr.y,
          w: remW,
          h: cand.h,
        });
      }
      if (remH > GEOM_EPS && fr.w > GEOM_EPS) {
        this.freeRects.push({
          x: fr.x,
          y: fr.y + cand.h + this.kerf,
          w: fr.w,
          h: remH,
        });
      }
    } else {
      // Full-height right rectangle + bottom-left strip
      if (remW > GEOM_EPS && fr.h > GEOM_EPS) {
        this.freeRects.push({
          x: fr.x + cand.w + this.kerf,
          y: fr.y,
          w: remW,
          h: fr.h,
        });
      }
      if (remH > GEOM_EPS && cand.w > GEOM_EPS) {
        this.freeRects.push({
          x: fr.x,
          y: fr.y + cand.h + this.kerf,
          w: cand.w,
          h: remH,
        });
      }
    }
  }
}

export function createBin(
  width: number,
  height: number,
  kerf: number,
  heuristic: BinHeuristic
): MaxRectsBin | GuillotineBin {
  if (heuristic === 'G_BSSF_SAS' || heuristic === 'G_BAF_LAS') {
    return new GuillotineBin(width, height, kerf, heuristic);
  }
  return new MaxRectsBin(width, height, kerf, heuristic);
}

export type SortOrder = 'area_desc' | 'maxside_desc' | 'perim_desc' | 'height_desc';

export function sortPartInstances(
  instances: PartInstance[],
  order: SortOrder
): PartInstance[] {
  const copy = [...instances];
  copy.sort((a, b) => {
    let diff = 0;
    if (order === 'area_desc') {
      diff = b.widthMm * b.heightMm - a.widthMm * a.heightMm;
    } else if (order === 'maxside_desc') {
      diff =
        Math.max(b.widthMm, b.heightMm) - Math.max(a.widthMm, a.heightMm);
      if (diff === 0) diff = b.widthMm * b.heightMm - a.widthMm * a.heightMm;
    } else if (order === 'perim_desc') {
      diff = b.widthMm + b.heightMm - (a.widthMm + a.heightMm);
    } else if (order === 'height_desc') {
      diff = b.heightMm - a.heightMm;
      if (diff === 0) diff = b.widthMm - a.widthMm;
    }
    if (diff !== 0) return diff;
    if (a.partId !== b.partId) return a.partId.localeCompare(b.partId);
    return a.instanceIndex - b.instanceIndex;
  });
  return copy;
}

export interface MultiBinPackOutput {
  sheets: SheetLayout[];
  algorithm: string;
  virginSheetsUsed: number;
  unrecoverableScrapMm2: number;
  salvagedAreaMm2: number;
  tailPartUtilizationPct: number;
}

export const ALL_HEURISTICS: BinHeuristic[] = [
  'BSSF',
  'BAF',
  'BLSF',
  'G_BSSF_SAS',
  'G_BAF_LAS',
];

export const ALL_SORT_ORDERS: SortOrder[] = [
  'area_desc',
  'maxside_desc',
  'perim_desc',
  'height_desc',
];

/**
 * Packs a list of part instances into virgin sheets using multi-heuristic search
 * (MaxRects BSSF/BAF/BLSF + Guillotine SAS/LAS across 4 sort orders) and selects
 * the layout minimizing virgin sheets, then unrecoverable scrap, then tail fill.
 */
export function packIntoVirginSheets(params: {
  instances: PartInstance[];
  sheetW: number;
  sheetH: number;
  kerf: number;
  extractSalvage: boolean;
  settings: Pick<
    AppSettings,
    'minOffcutWidthMm' | 'minOffcutHeightMm' | 'minOffcutAreaM2'
  >;
  idPrefix: string;
  startOffcutCounter: number;
  sheetIndexOffset?: number;
  fastMode?: boolean;
}): MultiBinPackOutput {
  const {
    instances,
    sheetW,
    sheetH,
    kerf,
    extractSalvage,
    settings,
    idPrefix,
    startOffcutCounter,
    sheetIndexOffset = 0,
    fastMode = false,
  } = params;

  if (instances.length === 0) {
    return {
      sheets: [],
      algorithm: 'None (all parts placed on offcuts)',
      virginSheetsUsed: 0,
      unrecoverableScrapMm2: 0,
      salvagedAreaMm2: 0,
      tailPartUtilizationPct: 0,
    };
  }

  const heuristics: BinHeuristic[] = fastMode
    ? ['BSSF', 'BAF', 'G_BSSF_SAS']
    : ALL_HEURISTICS;
  const sortOrders: SortOrder[] = fastMode
    ? ['area_desc', 'maxside_desc']
    : ALL_SORT_ORDERS;

  let bestOutput: MultiBinPackOutput | null = null;

  for (const order of sortOrders) {
    const ordered = sortPartInstances(instances, order);

    for (const heuristic of heuristics) {
      const bins: Array<MaxRectsBin | GuillotineBin> = [];

      for (const inst of ordered) {
        // Best-Fit across all open bins
        let bestBinIdx = -1;
        let bestCand: PlacementCandidate | null = null;

        for (let b = 0; b < bins.length; b++) {
          const cand = bins[b].findBestPlacement(inst);
          if (!cand) continue;
          if (
            !bestCand ||
            cand.score1 < bestCand.score1 - GEOM_EPS ||
            (Math.abs(cand.score1 - bestCand.score1) <= GEOM_EPS &&
              cand.score2 < bestCand.score2 - GEOM_EPS)
          ) {
            bestCand = cand;
            bestBinIdx = b;
          }
        }

        if (bestBinIdx !== -1 && bestCand) {
          bins[bestBinIdx].place(inst, bestCand);
        } else {
          const newBin = createBin(sheetW, sheetH, kerf, heuristic);
          const cand = newBin.findBestPlacement(inst);
          if (!cand) {
            // Part cannot fit in virgin sheet; bail out of this heuristic
            bins.length = 0;
            break;
          }
          newBin.place(inst, cand);
          bins.push(newBin);
        }
      }

      if (bins.length === 0) continue;

      let counter = startOffcutCounter;
      const sheets: SheetLayout[] = bins.map((bin, idx) => {
        const salvaged = extractSalvage
          ? extractSalvagedOffcuts(
              bin.freeRects,
              sheetW,
              sheetH,
              kerf,
              settings,
              idPrefix,
              counter
            )
          : [];
        counter += salvaged.length;
        return buildSheetLayout({
          sheetIndex: sheetIndexOffset + idx,
          kind: 'virgin',
          width: sheetW,
          height: sheetH,
          kerfMm: kerf,
          placedParts: bin.placed,
          salvagedOffcuts: salvaged,
        });
      });

      const virginSheetsUsed = sheets.length;
      const unrecoverableScrapMm2 = sheets.reduce(
        (s, sh) => s + sh.unrecoverableScrapAreaMm2 + sh.kerfAreaMm2,
        0
      );
      const salvagedAreaMm2 = sheets.reduce(
        (s, sh) => s + sh.salvagedAreaMm2,
        0
      );
      const tailPartUtilizationPct = Math.min(
        ...sheets.map((s) => s.partUtilizationPct)
      );

      const candidate: MultiBinPackOutput = {
        sheets,
        algorithm: `${heuristic} (${order})`,
        virginSheetsUsed,
        unrecoverableScrapMm2,
        salvagedAreaMm2,
        tailPartUtilizationPct,
      };

      if (!bestOutput || isBetterPackOutput(candidate, bestOutput, extractSalvage)) {
        bestOutput = candidate;
      }
    }
  }

  if (!bestOutput) {
    return {
      sheets: [],
      algorithm: 'Infeasible',
      virginSheetsUsed: 0,
      unrecoverableScrapMm2: 0,
      salvagedAreaMm2: 0,
      tailPartUtilizationPct: 0,
    };
  }

  // Sort virgin sheets so fuller sheets come first and the lightest tail sheet is last
  const sortedSheets = [...bestOutput.sheets].sort(
    (a, b) => b.partUtilizationPct - a.partUtilizationPct
  );
  sortedSheets.forEach((s, idx) => {
    s.sheetIndex = sheetIndexOffset + idx;
  });

  return {
    ...bestOutput,
    sheets: sortedSheets,
    tailPartUtilizationPct:
      sortedSheets.length > 0
        ? sortedSheets[sortedSheets.length - 1].partUtilizationPct
        : 0,
  };
}

function isBetterPackOutput(
  a: MultiBinPackOutput,
  b: MultiBinPackOutput,
  preferSalvage: boolean
): boolean {
  // 1. Strictly fewer virgin sheets ALWAYS wins
  if (a.virginSheetsUsed !== b.virginSheetsUsed) {
    return a.virginSheetsUsed < b.virginSheetsUsed;
  }
  if (preferSalvage) {
    // 2. Maximize salvageable offcut area (equivalently minimize unrecoverable scrap)
    if (Math.abs(a.unrecoverableScrapMm2 - b.unrecoverableScrapMm2) > 100) {
      return a.unrecoverableScrapMm2 < b.unrecoverableScrapMm2;
    }
  }
  // 3. Prefer leaving a cleaner, lower-utilization tail sheet (easier to salvage or trim)
  return a.tailPartUtilizationPct < b.tailPartUtilizationPct;
}
