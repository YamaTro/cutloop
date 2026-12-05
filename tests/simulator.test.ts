import { describe, expect, it } from 'vitest';
import { DEFAULT_MATERIALS } from '../src/data/materials';
import { BENCHMARK_QUEUES } from '../src/data/queues';
import { runQueueSimulation } from '../src/engine/simulator';
import { DEFAULT_SETTINGS } from '../src/state/seed';

describe('Multi-Job Workshop Simulator & Synthetic Benchmark Queues', () => {
  it('includes all 3 specified synthetic benchmark queues with transparent synthetic labels', () => {
    expect(BENCHMARK_QUEUES).toHaveLength(3);
    expect(BENCHMARK_QUEUES[0].jobs).toHaveLength(12);
    expect(BENCHMARK_QUEUES[1].jobs).toHaveLength(10);
    expect(BENCHMARK_QUEUES[2].jobs).toHaveLength(10);

    for (const q of BENCHMARK_QUEUES) {
      expect(q.syntheticNotice.toLowerCase()).toContain('synthetic');
    }
  });

  for (const queue of BENCHMARK_QUEUES) {
    it(`runs "${queue.name}" sequentially with exact cumulative consistency`, () => {
      const res = runQueueSimulation(queue, DEFAULT_MATERIALS, DEFAULT_SETTINGS);

      expect(res.steps).toHaveLength(queue.jobs.length);
      expect(res.elapsedMs).toBeLessThan(1500);

      // Verify step-by-step cumulative arithmetic
      let sumNaive = 0;
      let sumNested = 0;
      let sumCutloop = 0;
      let sumMassSaved = 0;
      let sumWasteDiverted = 0;
      let sumCo2Central = 0;
      let sumOffcutsReused = 0;

      for (let i = 0; i < res.steps.length; i++) {
        const s = res.steps[i];
        expect(s.stepIndex).toBe(i + 1);
        sumNaive += s.naiveVirginSheets;
        sumNested += s.nestedVirginSheets;
        sumCutloop += s.cutloopVirginSheets;
        sumMassSaved += s.virginMassSavedVsNaiveKg;
        sumWasteDiverted += s.wasteDivertedVsNaiveKg;
        sumCo2Central += s.co2eSavedVsNaiveKg.central;
        sumOffcutsReused += s.offcutsReusedCount;

        expect(s.cumNaiveSheets).toBe(sumNaive);
        expect(s.cumNestedSheets).toBe(sumNested);
        expect(s.cumCutloopSheets).toBe(sumCutloop);
        expect(s.cumVirginMassSavedKg).toBeCloseTo(sumMassSaved, 5);
        expect(s.cumWasteDivertedKg).toBeCloseTo(sumWasteDiverted, 5);
        expect(s.cumCo2eSavedKg.central).toBeCloseTo(sumCo2Central, 5);
        expect(s.co2eSavedVsNaiveKg.low).toBeLessThanOrEqual(s.co2eSavedVsNaiveKg.central);
        expect(s.co2eSavedVsNaiveKg.central).toBeLessThanOrEqual(s.co2eSavedVsNaiveKg.high);
      }

      // First job starts from empty ledger -> 0 offcuts reused on step 1
      expect(res.steps[0].offcutsReusedCount).toBe(0);

      // Totals match cumulative sums
      expect(res.totals.naiveVirginSheets).toBe(sumNaive);
      expect(res.totals.nestedVirginSheets).toBe(sumNested);
      expect(res.totals.cutloopVirginSheets).toBe(sumCutloop);
      expect(res.totals.totalOffcutsReused).toBe(sumOffcutsReused);
      expect(res.totals.virginSheetsSavedVsNaive).toBe(sumNaive - sumCutloop);
      expect(res.totals.virginSheetsSavedVsNested).toBe(sumNested - sumCutloop);
      expect(res.totals.virginMassSavedVsNaiveKg).toBeCloseTo(sumMassSaved, 5);
      expect(res.totals.wasteDivertedVsNaiveKg).toBeCloseTo(sumWasteDiverted, 5);
      expect(res.totals.totalCo2eSavedVsNaiveKg.central).toBeCloseTo(sumCo2Central, 5);
    });

    it(`proves circular offcut reuse beats both Naive and Nested-Only on "${queue.name}"`, () => {
      const res = runQueueSimulation(queue, DEFAULT_MATERIALS, DEFAULT_SETTINGS);
      expect(res.totals.cutloopVirginSheets).toBeLessThan(res.totals.naiveVirginSheets);
      expect(res.totals.cutloopVirginSheets).toBeLessThan(res.totals.nestedVirginSheets);
      expect(res.totals.totalOffcutsReused).toBeGreaterThanOrEqual(4);
      expect(res.totals.avgCutloopNetWastePct).toBeLessThan(res.totals.avgNaiveWastePct);
      expect(res.totals.virginSheetReductionVsNaivePct).toBeGreaterThanOrEqual(20);
      expect(res.totals.totalCo2eSavedVsNaiveKg.central).toBeGreaterThan(50);
    });
  }
});
