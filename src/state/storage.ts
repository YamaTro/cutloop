import { DEFAULT_MATERIALS, getMaterialById } from '../data/materials';
import type {
  CommittedJobRecord,
  CutLoopState,
  OffcutRecord,
  ThreeWayComparison,
} from '../types/cutloop';
import { createDemoState, DEFAULT_SETTINGS } from './seed';

export const STORAGE_KEY = 'cutloop_state_v1';

export interface LoadStateResult {
  state: CutLoopState;
  recoveredFromCorruption: boolean;
  source: 'storage' | 'demo';
}

export function isValidCutLoopState(raw: unknown): raw is CutLoopState {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) return false;
  if (!obj.settings || typeof obj.settings !== 'object') return false;
  if (!Array.isArray(obj.materials) || obj.materials.length === 0) return false;
  if (!Array.isArray(obj.offcuts)) return false;
  if (!Array.isArray(obj.committedJobs)) return false;
  if (!obj.activeJob || typeof obj.activeJob !== 'object') return false;

  const job = obj.activeJob as Record<string, unknown>;
  if (
    typeof job.id !== 'string' ||
    typeof job.name !== 'string' ||
    typeof job.materialId !== 'string' ||
    typeof job.sheetWidthMm !== 'number' ||
    typeof job.sheetHeightMm !== 'number' ||
    typeof job.kerfMm !== 'number' ||
    !Array.isArray(job.parts)
  ) {
    return false;
  }

  return true;
}

function normalizeState(parsed: CutLoopState): CutLoopState {
  const settings = {
    ...DEFAULT_SETTINGS,
    ...parsed.settings,
  };
  const materials =
    parsed.materials.length >= DEFAULT_MATERIALS.length
      ? parsed.materials
      : DEFAULT_MATERIALS;

  const counters: Record<string, number> = {
    PLY18: 1,
    MDF12: 1,
    ACR05: 1,
    ALU02: 1,
    CRD04: 1,
    ...(parsed.nextOffcutCounters ?? {}),
  };

  // Ensure counters are always strictly higher than any existing ID suffix
  for (const offcut of parsed.offcuts) {
    const match = /^([A-Z0-9]+)-(\d+)$/.exec(offcut.id);
    if (match) {
      const prefix = match[1];
      const num = parseInt(match[2], 10);
      if (Number.isFinite(num)) {
        counters[prefix] = Math.max(counters[prefix] ?? 1, num + 1);
      }
    }
  }

  return {
    schemaVersion: 1,
    settings,
    materials,
    offcuts: parsed.offcuts,
    activeJob: parsed.activeJob,
    committedJobs: parsed.committedJobs,
    nextOffcutCounters: counters,
  };
}

export function loadStateFromStorage(
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): LoadStateResult {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) {
    return {
      state: createDemoState(),
      recoveredFromCorruption: false,
      source: 'demo',
    };
  }

  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) {
      const demo = createDemoState();
      saveStateToStorage(demo, store);
      return { state: demo, recoveredFromCorruption: false, source: 'demo' };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidCutLoopState(parsed)) {
      const demo = createDemoState();
      saveStateToStorage(demo, store);
      return { state: demo, recoveredFromCorruption: true, source: 'demo' };
    }
    return {
      state: normalizeState(parsed),
      recoveredFromCorruption: false,
      source: 'storage',
    };
  } catch {
    const demo = createDemoState();
    try {
      saveStateToStorage(demo, store);
    } catch {
      // Ignore quota/privacy storage errors
    }
    return { state: demo, recoveredFromCorruption: true, source: 'demo' };
  }
}

export function saveStateToStorage(
  state: CutLoopState,
  storage?: Pick<Storage, 'setItem'>
): boolean {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function resetToDemoState(
  storage?: Pick<Storage, 'setItem'>
): CutLoopState {
  const demo = createDemoState();
  saveStateToStorage(demo, storage);
  return demo;
}

export interface CommitResult {
  nextState: CutLoopState;
  committedRecord: CommittedJobRecord;
  createdOffcuts: OffcutRecord[];
  consumedOffcutIds: string[];
}

/**
 * Commits the currently solved CutLoop layout to the workshop ledger:
 * 1. Marks consumed offcuts as 'consumed'
 * 2. Registers newly salvaged remnants (>= min dimensions) with sequential IDs
 * 3. Appends an audited CommittedJobRecord to committedJobs
 */
export function commitCutJob(
  state: CutLoopState,
  comparison: ThreeWayComparison,
  committedAtIso?: string
): CommitResult {
  const { activeJob } = state;
  const { naive, nestedVirgin, cutloop } = comparison;
  const material = getMaterialById(state.materials, activeJob.materialId);
  const timestamp = committedAtIso ?? new Date().toISOString();
  const commitId = `job-${String(state.committedJobs.length + 1).padStart(3, '0')}-${Date.now().toString(36).slice(-4)}`;

  const consumedSet = new Set(cutloop.offcutsUsedIds);
  const updatedOffcuts: OffcutRecord[] = state.offcuts.map((o) =>
    consumedSet.has(o.id)
      ? { ...o, status: 'consumed' as const, consumedByJobId: commitId }
      : o
  );

  const nextCounters = { ...state.nextOffcutCounters };
  let counter = nextCounters[material.shortCode] ?? 1;
  const createdOffcuts: OffcutRecord[] = [];

  for (const sheet of cutloop.sheets) {
    for (const salv of sheet.salvagedOffcuts) {
      const id = `${material.shortCode}-${String(counter).padStart(3, '0')}`;
      counter += 1;
      const rec: OffcutRecord = {
        id,
        materialId: material.id,
        widthMm: salv.width,
        heightMm: salv.height,
        sourceJobId: commitId,
        sourceJobName: activeJob.name,
        createdAt: timestamp,
        status: 'available',
      };
      createdOffcuts.push(rec);
      updatedOffcuts.push(rec);
    }
  }
  nextCounters[material.shortCode] = counter;

  const committedRecord: CommittedJobRecord = {
    id: commitId,
    name: activeJob.name,
    committedAt: timestamp,
    materialId: activeJob.materialId,
    sheetWidthMm: activeJob.sheetWidthMm,
    sheetHeightMm: activeJob.sheetHeightMm,
    kerfMm: activeJob.kerfMm,
    baselineNaive: {
      virginSheets: naive.virginSheetsUsed,
      wastePct: naive.grossWastePct,
      virginMassKg: naive.virginMassKg,
    },
    baselineNested: {
      virginSheets: nestedVirgin.virginSheetsUsed,
      wastePct: nestedVirgin.grossWastePct,
      virginMassKg: nestedVirgin.virginMassKg,
    },
    cutloopResult: {
      virginSheets: cutloop.virginSheetsUsed,
      offcutsConsumedIds: [...cutloop.offcutsUsedIds],
      offcutsCreatedIds: createdOffcuts.map((o) => o.id),
      netWastePct: cutloop.netWastePct,
      virginSheetsSavedVsNaive: comparison.virginSheetsSavedVsNaive,
      materialSavedKg: comparison.virginMassSavedVsNaiveKg,
      wasteDivertedKg: comparison.wasteDivertedVsNaiveKg,
      productionCo2eSavedKg: comparison.productionCo2eSavedVsNaiveKg,
      landfillCo2eSavedKg: comparison.landfillCo2eSavedVsNaiveKg,
      co2eSavedKg: comparison.totalCo2eSavedVsNaiveKg,
    },
  };

  const nextState: CutLoopState = {
    ...state,
    offcuts: updatedOffcuts,
    committedJobs: [committedRecord, ...state.committedJobs],
    nextOffcutCounters: nextCounters,
  };

  return {
    nextState,
    committedRecord,
    createdOffcuts,
    consumedOffcutIds: [...cutloop.offcutsUsedIds],
  };
}

export function addManualOffcut(
  state: CutLoopState,
  input: {
    materialId: string;
    widthMm: number;
    heightMm: number;
    sourceJobName?: string;
  }
): { nextState: CutLoopState; created: OffcutRecord } {
  const material = getMaterialById(state.materials, input.materialId);
  const nextCounters = { ...state.nextOffcutCounters };
  const counter = nextCounters[material.shortCode] ?? 1;
  const id = `${material.shortCode}-${String(counter).padStart(3, '0')}`;
  nextCounters[material.shortCode] = counter + 1;

  const created: OffcutRecord = {
    id,
    materialId: material.id,
    widthMm: Math.round(input.widthMm),
    heightMm: Math.round(input.heightMm),
    sourceJobId: 'manual-entry',
    sourceJobName: input.sourceJobName?.trim() || 'Manual shop entry',
    createdAt: new Date().toISOString(),
    status: 'available',
  };

  return {
    created,
    nextState: {
      ...state,
      offcuts: [created, ...state.offcuts],
      nextOffcutCounters: nextCounters,
    },
  };
}

export function removeOffcutById(
  state: CutLoopState,
  offcutId: string
): CutLoopState {
  return {
    ...state,
    offcuts: state.offcuts.filter((o) => o.id !== offcutId),
  };
}

export function exportStateJson(state: CutLoopState): string {
  return JSON.stringify(state, null, 2);
}

export function parseImportedStateJson(
  jsonText: string
): { ok: true; state: CutLoopState } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    if (!isValidCutLoopState(parsed)) {
      return {
        ok: false,
        error:
          'Invalid CutLoop backup file. Expected schemaVersion 1 with settings, materials, offcuts, activeJob, and committedJobs.',
      };
    }
    return { ok: true, state: normalizeState(parsed) };
  } catch (err) {
    return {
      ok: false,
      error: `Could not parse JSON: ${err instanceof Error ? err.message : 'Unknown syntax error'}`,
    };
  }
}
