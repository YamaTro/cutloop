import { getMaterialById } from '../data/materials';
import type {
  AppSettings,
  BenchmarkQueue,
  CarbonBand,
  CutJobSpec,
  MaterialSpec,
  OffcutRecord,
  SimulatorJobStep,
  SimulatorRunResult,
} from '../types/cutloop';
import { compareAllModes } from './allocator';

function addBands(a: CarbonBand, b: CarbonBand): CarbonBand {
  return {
    low: a.low + b.low,
    central: a.central + b.central,
    high: a.high + b.high,
  };
}

/**
 * Sequentially simulates a multi-job workshop queue starting from an EMPTY
 * offcut ledger (zero free starter scraps), comparing Naive vs Nested Virgin-Only
 * vs CutLoop Circular (Offcut-First + remnant cataloging across jobs).
 */
export function runQueueSimulation(
  queue: BenchmarkQueue,
  materials: MaterialSpec[],
  settings: AppSettings
): SimulatorRunResult {
  const t0 = performance.now();

  let ledger: OffcutRecord[] = [];
  const counters: Record<string, number> = {};

  const steps: SimulatorJobStep[] = [];

  let cumNaiveSheets = 0;
  let cumNestedSheets = 0;
  let cumCutloopSheets = 0;
  let cumVirginMassSavedKg = 0;
  let cumWasteDivertedKg = 0;
  let cumProdCo2: CarbonBand = { low: 0, central: 0, high: 0 };
  let cumLandfillCo2 = 0;
  let cumTotalCo2: CarbonBand = { low: 0, central: 0, high: 0 };
  let totalOffcutsReused = 0;

  let sumNaiveWastePct = 0;
  let sumNestedWastePct = 0;
  let sumCutloopNetWastePct = 0;

  for (let i = 0; i < queue.jobs.length; i++) {
    const qJob = queue.jobs[i];
    const material = getMaterialById(materials, qJob.materialId);
    const startCounter = counters[material.shortCode] ?? 1;

    const cutJob: CutJobSpec = {
      id: qJob.id,
      name: qJob.name,
      materialId: material.id,
      sheetWidthMm: material.defaultSheetW,
      sheetHeightMm: material.defaultSheetH,
      kerfMm: qJob.kerfMm ?? material.defaultKerfMm,
      parts: qJob.parts,
    };

    const comparison = compareAllModes({
      job: cutJob,
      material,
      availableOffcuts: ledger,
      settings,
      startOffcutCounter: startCounter,
      fastMode: true,
    });

    const { naive, nestedVirgin, cutloop } = comparison;

    // Deduct consumed offcuts from simulated ledger
    const consumedSet = new Set(cutloop.offcutsUsedIds);
    ledger = ledger.filter((o) => !consumedSet.has(o.id));
    totalOffcutsReused += cutloop.offcutsUsedIds.length;

    // Register newly salvaged offcuts into simulated ledger
    let nextCounter = startCounter;
    let createdCount = 0;
    for (const sheet of cutloop.sheets) {
      for (const rect of sheet.salvagedOffcuts) {
        const padded = String(nextCounter).padStart(3, '0');
        nextCounter += 1;
        createdCount += 1;
        ledger.push({
          id: `${material.shortCode}-${padded}`,
          materialId: material.id,
          widthMm: rect.width,
          heightMm: rect.height,
          sourceJobId: qJob.id,
          sourceJobName: qJob.name,
          createdAt: new Date(Date.UTC(2026, 11, 5 + i)).toISOString(),
          status: 'available',
        });
      }
    }
    counters[material.shortCode] = nextCounter;

    cumNaiveSheets += naive.virginSheetsUsed;
    cumNestedSheets += nestedVirgin.virginSheetsUsed;
    cumCutloopSheets += cutloop.virginSheetsUsed;
    cumVirginMassSavedKg += comparison.virginMassSavedVsNaiveKg;
    cumWasteDivertedKg += comparison.wasteDivertedVsNaiveKg;
    cumProdCo2 = addBands(cumProdCo2, comparison.productionCo2eSavedVsNaiveKg);
    cumLandfillCo2 += comparison.landfillCo2eSavedVsNaiveKg;
    cumTotalCo2 = addBands(cumTotalCo2, comparison.totalCo2eSavedVsNaiveKg);

    sumNaiveWastePct += naive.grossWastePct;
    sumNestedWastePct += nestedVirgin.grossWastePct;
    sumCutloopNetWastePct += cutloop.netWastePct;

    steps.push({
      stepIndex: i + 1,
      jobId: qJob.id,
      jobName: qJob.name,
      materialId: material.id,
      materialName: material.name,
      naiveVirginSheets: naive.virginSheetsUsed,
      nestedVirginSheets: nestedVirgin.virginSheetsUsed,
      cutloopVirginSheets: cutloop.virginSheetsUsed,
      offcutsReusedCount: cutloop.offcutsUsedIds.length,
      offcutsCreatedCount: createdCount,
      ledgerSizeAfter: ledger.length,
      naiveWastePct: naive.grossWastePct,
      nestedWastePct: nestedVirgin.grossWastePct,
      cutloopNetWastePct: cutloop.netWastePct,
      virginMassSavedVsNaiveKg: comparison.virginMassSavedVsNaiveKg,
      wasteDivertedVsNaiveKg: comparison.wasteDivertedVsNaiveKg,
      co2eSavedVsNaiveKg: comparison.totalCo2eSavedVsNaiveKg,
      cumNaiveSheets,
      cumNestedSheets,
      cumCutloopSheets,
      cumVirginMassSavedKg,
      cumWasteDivertedKg,
      cumCo2eSavedKg: { ...cumTotalCo2 },
    });
  }

  const totalJobs = steps.length;
  const virginSheetsSavedVsNaive = Math.max(0, cumNaiveSheets - cumCutloopSheets);
  const virginSheetsSavedVsNested = Math.max(
    0,
    cumNestedSheets - cumCutloopSheets
  );

  const virginSheetReductionVsNaivePct =
    cumNaiveSheets > 0 ? (virginSheetsSavedVsNaive / cumNaiveSheets) * 100 : 0;
  const virginSheetReductionVsNestedPct =
    cumNestedSheets > 0 ? (virginSheetsSavedVsNested / cumNestedSheets) * 100 : 0;

  return {
    queueId: queue.id,
    queueName: queue.name,
    steps,
    totals: {
      totalJobs,
      naiveVirginSheets: cumNaiveSheets,
      nestedVirginSheets: cumNestedSheets,
      cutloopVirginSheets: cumCutloopSheets,
      virginSheetsSavedVsNaive,
      virginSheetsSavedVsNested,
      virginSheetReductionVsNaivePct,
      virginSheetReductionVsNestedPct,
      avgNaiveWastePct: totalJobs > 0 ? sumNaiveWastePct / totalJobs : 0,
      avgNestedWastePct: totalJobs > 0 ? sumNestedWastePct / totalJobs : 0,
      avgCutloopNetWastePct:
        totalJobs > 0 ? sumCutloopNetWastePct / totalJobs : 0,
      totalOffcutsReused,
      endingLedgerOffcuts: ledger.length,
      virginMassSavedVsNaiveKg: cumVirginMassSavedKg,
      wasteDivertedVsNaiveKg: cumWasteDivertedKg,
      productionCo2eSavedVsNaiveKg: cumProdCo2,
      landfillCo2eSavedVsNaiveKg: cumLandfillCo2,
      totalCo2eSavedVsNaiveKg: cumTotalCo2,
    },
    elapsedMs: performance.now() - t0,
  };
}
