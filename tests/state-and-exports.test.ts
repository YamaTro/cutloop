import { describe, expect, it } from 'vitest';
import { getMaterialById } from '../src/data/materials';
import { BENCHMARK_QUEUES } from '../src/data/queues';
import { runSaveASheetAdvisor } from '../src/engine/advisor';
import { compareAllModes } from '../src/engine/allocator';
import { runQueueSimulation } from '../src/engine/simulator';
import { createDemoState, DEMO_JOB_PRESETS } from '../src/state/seed';
import {
  STORAGE_KEY,
  addManualOffcut,
  commitCutJob,
  exportStateJson,
  loadStateFromStorage,
  parseImportedStateJson,
  removeOffcutById,
  resetToDemoState,
  saveStateToStorage,
} from '../src/state/storage';
import {
  buildCutSheetSvg,
  buildJobAuditCsv,
  buildJobAuditJson,
  buildScrapTagSheetSvg,
  buildSimulatorAuditCsv,
  parsePartsCsv,
} from '../src/utils/exports';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('State persistence, commit workflow & export suite', () => {
  it('boots demo state with 4 -> 3 -> 2 sheets and live Save-a-Sheet 2 -> 1 proposal', () => {
    const demo = createDemoState();
    const mat = getMaterialById(demo.materials, demo.activeJob.materialId);
    const comp = compareAllModes({
      job: demo.activeJob,
      material: mat,
      availableOffcuts: demo.offcuts,
      settings: demo.settings,
      startOffcutCounter: demo.nextOffcutCounters[mat.shortCode],
    });
    const advisor = runSaveASheetAdvisor({
      job: demo.activeJob,
      material: mat,
      availableOffcuts: demo.offcuts,
      settings: demo.settings,
      currentResult: comp.cutloop,
      startOffcutCounter: demo.nextOffcutCounters[mat.shortCode],
    });

    expect(comp.naive.virginSheetsUsed).toBe(4);
    expect(comp.nestedVirgin.virginSheetsUsed).toBe(3);
    expect(comp.cutloop.virginSheetsUsed).toBe(2);
    expect(comp.cutloop.offcutsUsedIds.length).toBeGreaterThanOrEqual(2);
    expect(comp.cutloop.verification.valid).toBe(true);
    expect(advisor.triggered).toBe(true);
    expect(advisor.proposals.length).toBeGreaterThanOrEqual(1);
    expect(advisor.proposals[0].proposedVirginSheets).toBe(1);
  });

  it('validates all demo job presets solve with valid geometry', () => {
    const demo = createDemoState();
    for (const preset of DEMO_JOB_PRESETS) {
      const mat = getMaterialById(demo.materials, preset.job.materialId);
      const comp = compareAllModes({
        job: preset.job,
        material: mat,
        availableOffcuts: demo.offcuts,
        settings: demo.settings,
      });
      expect(comp.naive.verification.valid).toBe(true);
      expect(comp.nestedVirgin.verification.valid).toBe(true);
      expect(comp.cutloop.verification.valid).toBe(true);
    }
  });

  it('persists and reloads state from localStorage key cutloop_state_v1', () => {
    const storage = createMemoryStorage();
    const firstLoad = loadStateFromStorage(storage);
    expect(firstLoad.source).toBe('demo');
    expect(firstLoad.recoveredFromCorruption).toBe(false);
    expect(storage.store.has(STORAGE_KEY)).toBe(true);

    const modified = {
      ...firstLoad.state,
      activeJob: { ...firstLoad.state.activeJob, name: 'Custom Workshop Test' },
    };
    expect(saveStateToStorage(modified, storage)).toBe(true);

    const secondLoad = loadStateFromStorage(storage);
    expect(secondLoad.source).toBe('storage');
    expect(secondLoad.recoveredFromCorruption).toBe(false);
    expect(secondLoad.state.activeJob.name).toBe('Custom Workshop Test');
  });

  it('safely resets to demo state when localStorage is corrupted or wrong schema', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, '{not valid json!!!');
    const r1 = loadStateFromStorage(storage);
    expect(r1.recoveredFromCorruption).toBe(true);
    expect(r1.state.schemaVersion).toBe(1);

    storage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 999, broken: true }));
    const r2 = loadStateFromStorage(storage);
    expect(r2.recoveredFromCorruption).toBe(true);
    expect(r2.state.offcuts.length).toBeGreaterThan(0);
  });

  it('resets state cleanly via resetToDemoState', () => {
    const storage = createMemoryStorage();
    const demo = createDemoState();
    saveStateToStorage({ ...demo, offcuts: [] }, storage);
    const reset = resetToDemoState(storage);
    expect(reset.offcuts.length).toBeGreaterThanOrEqual(5);
    expect(loadStateFromStorage(storage).state.offcuts.length).toBe(reset.offcuts.length);
  });

  it('commits a cut job: deducts consumed offcuts, adds salvaged offcuts with IDs, and logs audited record', () => {
    const state = createDemoState();
    const mat = getMaterialById(state.materials, state.activeJob.materialId);
    const comp = compareAllModes({
      job: state.activeJob,
      material: mat,
      availableOffcuts: state.offcuts.filter((o) => o.status === 'available'),
      settings: state.settings,
      startOffcutCounter: state.nextOffcutCounters[mat.shortCode],
    });

    const beforeCommitted = state.committedJobs.length;
    const { nextState, committedRecord, createdOffcuts, consumedOffcutIds } =
      commitCutJob(state, comp, '2026-12-06T12:00:00Z');

    expect(consumedOffcutIds.length).toBeGreaterThanOrEqual(2);
    for (const id of consumedOffcutIds) {
      const rec = nextState.offcuts.find((o) => o.id === id);
      expect(rec?.status).toBe('consumed');
      expect(rec?.consumedByJobId).toBe(committedRecord.id);
    }

    expect(createdOffcuts.length).toBe(comp.cutloop.salvagedOffcutsCount);
    if (createdOffcuts.length > 0) {
      expect(createdOffcuts[0].id).toMatch(/^PLY18-\d{3}$/);
      expect(createdOffcuts[0].status).toBe('available');
    }

    expect(nextState.committedJobs.length).toBe(beforeCommitted + 1);
    expect(nextState.committedJobs[0].cutloopResult.virginSheetsSavedVsNaive).toBe(
      comp.virginSheetsSavedVsNaive
    );
    expect(nextState.nextOffcutCounters.PLY18).toBe(
      state.nextOffcutCounters.PLY18 + createdOffcuts.length
    );
  });

  it('adds and removes manual offcuts with auto-incremented material IDs', () => {
    const state = createDemoState();
    const { nextState, created } = addManualOffcut(state, {
      materialId: 'mdf_12mm',
      widthMm: 820,
      heightMm: 510,
      sourceJobName: 'Test rack piece',
    });
    expect(created.id).toBe('MDF12-002');
    expect(nextState.nextOffcutCounters.MDF12).toBe(3);
    expect(nextState.offcuts.some((o) => o.id === 'MDF12-002')).toBe(true);

    const afterRemove = removeOffcutById(nextState, 'MDF12-002');
    expect(afterRemove.offcuts.some((o) => o.id === 'MDF12-002')).toBe(false);
  });

  it('exports and imports JSON workshop backup with validation', () => {
    const state = createDemoState();
    const json = exportStateJson(state);
    const parsed = parseImportedStateJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.offcuts.length).toBe(state.offcuts.length);
      expect(parsed.state.activeJob.name).toBe(state.activeJob.name);
    }

    const bad = parseImportedStateJson('{"schemaVersion": 2}');
    expect(bad.ok).toBe(false);
  });

  it('builds valid SVG cut plan and SVG scrap tag sheet containing expected labels & IDs', () => {
    const state = createDemoState();
    const mat = getMaterialById(state.materials, state.activeJob.materialId);
    const comp = compareAllModes({
      job: state.activeJob,
      material: mat,
      availableOffcuts: state.offcuts,
      settings: state.settings,
      startOffcutCounter: state.nextOffcutCounters[mat.shortCode],
    });

    const cutSvg = buildCutSheetSvg({
      job: state.activeJob,
      material: mat,
      result: comp.cutloop,
      comparison: comp,
      scenario: 'central',
    });
    expect(cutSvg).toContain('<svg');
    expect(cutSvg).toContain('</svg>');
    expect(cutSvg).toContain('REUSED OFFCUT');
    expect(cutSvg).toContain('Base Deck Panel');
    expect(cutSvg).toContain('EPA WARM v16');

    const tagSvg = buildScrapTagSheetSvg(state.offcuts, state.materials);
    expect(tagSvg).toContain('<svg');
    expect(tagSvg).toContain('PLY18-001');
    expect(tagSvg).toContain('ALU02-001');
  });

  it('builds consistent Job Audit CSV/JSON and Simulator Audit CSV', () => {
    const state = createDemoState();
    const mat = getMaterialById(state.materials, state.activeJob.materialId);
    const comp = compareAllModes({
      job: state.activeJob,
      material: mat,
      availableOffcuts: state.offcuts,
      settings: state.settings,
    });

    const csv = buildJobAuditCsv({
      job: state.activeJob,
      material: mat,
      comparison: comp,
      scenario: 'central',
    });
    expect(csv).toContain('CutLoop Environmental Impact Audit Report');
    expect(csv).toContain('EPA WARM v16');
    expect(csv).toContain('cutloop,2');

    const json = buildJobAuditJson({
      job: state.activeJob,
      material: mat,
      comparison: comp,
      scenario: 'central',
    });
    const obj = JSON.parse(json) as { auditedSavingsVsNaive: { virginSheetsSaved: number } };
    expect(obj.auditedSavingsVsNaive.virginSheetsSaved).toBe(comp.virginSheetsSavedVsNaive);

    const queue = BENCHMARK_QUEUES[0];
    const sim = runQueueSimulation(queue, state.materials, state.settings);
    const simCsv = buildSimulatorAuditCsv(queue, sim, 'central');
    expect(simCsv).toContain('CutLoop Multi-Job Workshop Simulator Audit CSV');
    expect(simCsv).toContain('TOTAL');
    expect(simCsv).toContain('Synthetic benchmark');
  });

  it('parses CSV part lists and flags malformed rows', () => {
    const res = parsePartsCsv(
      'name,width,height,qty,grainLocked,trimmable\nDeck,800,500,2,true,false\nRail,600,300,4,false,true\nBadRow,-10,200,1'
    );
    expect(res.parts).toHaveLength(2);
    expect(res.parts[0].grainLocked).toBe(true);
    expect(res.parts[0].trimmable).toBe(false);
    expect(res.parts[1].qty).toBe(4);
    expect(res.errors).toHaveLength(1);
  });
});
