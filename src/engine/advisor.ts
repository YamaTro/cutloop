import type {
  AppSettings,
  CutJobSpec,
  MaterialSpec,
  OffcutRecord,
  PackingResult,
  PartSpec,
  SaveASheetAnalysis,
  SaveASheetPartChange,
  SaveASheetProposal,
} from '../types/cutloop';
import { computeCo2eBand, solveSingleMode } from './allocator';

export interface AdvisorOptions {
  job: CutJobSpec;
  material: MaterialSpec;
  availableOffcuts: OffcutRecord[];
  settings: AppSettings;
  currentResult: PackingResult;
  startOffcutCounter?: number;
}

const MAX_SAFETY_WALL_MS = 500;
const MAX_PROPOSALS = 3;

function cloneParts(parts: PartSpec[]): PartSpec[] {
  return parts.map((p) => ({ ...p }));
}

function buildProposal(params: {
  id: string;
  title: string;
  summary: string;
  changes: SaveASheetPartChange[];
  proposedParts: PartSpec[];
  proposedResult: PackingResult;
  currentResult: PackingResult;
  material: MaterialSpec;
}): SaveASheetProposal {
  const {
    id,
    title,
    summary,
    changes,
    proposedParts,
    proposedResult,
    currentResult,
    material,
  } = params;

  const virginSheetsSaved = Math.max(
    0,
    currentResult.virginSheetsUsed - proposedResult.virginSheetsUsed
  );
  const massSavedKg = Math.max(
    0,
    currentResult.virginMassKg - proposedResult.virginMassKg
  );
  const wasteDivertedKg = Math.max(
    0,
    currentResult.unrecoverableWasteMassKg -
      proposedResult.unrecoverableWasteMassKg
  );
  const co2 = computeCo2eBand(massSavedKg, wasteDivertedKg, material);

  return {
    id,
    title,
    summary,
    changes,
    currentVirginSheets: currentResult.virginSheetsUsed,
    proposedVirginSheets: proposedResult.virginSheetsUsed,
    virginSheetsSaved,
    massSavedKg,
    co2eSavedKg: co2.total,
    proposedParts,
    proposedResult,
  };
}

/**
 * Save-a-Sheet Sensitivity Advisor.
 * Automatically triggers whenever the final virgin sheet utilization falls below
 * `settings.tailSheetThresholdPct` (default 35%).
 * Runs bounded simulations (<30 ms target) exploring:
 *   (a) unlocking grain on specific grain-locked parts
 *   (b) trimming 1–2 trimmable parts by <= settings.maxTrimSuggestionPct (3–5%)
 *   (c) combining a grain unlock + single trim if needed
 * Every returned proposal is re-verified with full-mode CutLoop packing.
 */
export function runSaveASheetAdvisor(opts: AdvisorOptions): SaveASheetAnalysis {
  const t0 = performance.now();
  const {
    job,
    material,
    availableOffcuts,
    settings,
    currentResult,
    startOffcutCounter = 1,
  } = opts;

  const virginSheets = currentResult.sheets.filter((s) => s.kind === 'virgin');
  if (
    virginSheets.length === 0 ||
    currentResult.oversizedParts.length > 0 ||
    !currentResult.verification.valid
  ) {
    return {
      triggered: false,
      tailSheetIndex: null,
      tailSheetUtilizationPct: null,
      proposals: [],
      elapsedMs: performance.now() - t0,
    };
  }

  const tailSheet = virginSheets[virginSheets.length - 1];
  const tailUtil = tailSheet.partUtilizationPct;

  if (tailUtil >= settings.tailSheetThresholdPct) {
    return {
      triggered: false,
      tailSheetIndex: tailSheet.sheetIndex,
      tailSheetUtilizationPct: tailUtil,
      proposals: [],
      elapsedMs: performance.now() - t0,
    };
  }

  const currentVirginCount = currentResult.virginSheetsUsed;
  const tailPartIds = new Set(tailSheet.placedParts.map((p) => p.partId));

  // Fast evaluator for candidate search
  const evalCandidateFast = (parts: PartSpec[]): PackingResult =>
    solveSingleMode('cutloop', {
      job: { ...job, parts },
      material,
      availableOffcuts,
      settings,
      startOffcutCounter,
      fastMode: true,
    });

  // Full verified evaluator for winning candidates
  const evalCandidateFull = (parts: PartSpec[]): PackingResult =>
    solveSingleMode('cutloop', {
      job: { ...job, parts },
      material,
      availableOffcuts,
      settings,
      startOffcutCounter,
      fastMode: false,
    });

  const proposals: SaveASheetProposal[] = [];
  const seenSignatures = new Set<string>();
  let proposalIdx = 1;

  const tryRegisterProposal = (
    signature: string,
    title: string,
    summary: string,
    changes: SaveASheetPartChange[],
    candidateParts: PartSpec[]
  ): boolean => {
    if (seenSignatures.has(signature)) return false;
    const verified = evalCandidateFull(candidateParts);
    if (
      !verified.verification.valid ||
      verified.oversizedParts.length > 0 ||
      verified.virginSheetsUsed >= currentVirginCount
    ) {
      return false;
    }
    seenSignatures.add(signature);
    proposals.push(
      buildProposal({
        id: `sas-${proposalIdx++}`,
        title,
        summary,
        changes,
        proposedParts: candidateParts,
        proposedResult: verified,
        currentResult,
        material,
      })
    );
    return true;
  };

  let fastEvals = 0;
  const MAX_FAST_EVALS = 28;
  const withinBudget = () =>
    fastEvals < MAX_FAST_EVALS && performance.now() - t0 < MAX_SAFETY_WALL_MS;

  const evalFastBounded = (parts: PartSpec[]): PackingResult => {
    fastEvals += 1;
    return evalCandidateFast(parts);
  };

  // Prioritize parts sitting on the tail sheet, then larger parts
  const sortPriority = (a: PartSpec, b: PartSpec): number => {
    const aTail = tailPartIds.has(a.id) ? 1 : 0;
    const bTail = tailPartIds.has(b.id) ? 1 : 0;
    if (aTail !== bTail) return bTail - aTail;
    return b.widthMm * b.heightMm * b.qty - a.widthMm * a.heightMm * a.qty;
  };

  // --- Strategy A: Grain-unlock on 1 part (prioritize tail-sheet parts, cap at 5) ---
  const grainLockedParts = job.parts
    .filter((p) => p.qty > 0 && p.grainLocked && p.widthMm !== p.heightMm)
    .sort(sortPriority);

  for (const part of grainLockedParts.slice(0, 5)) {
    if (!withinBudget() || proposals.length >= MAX_PROPOSALS) break;
    const nextParts = cloneParts(job.parts).map((p) =>
      p.id === part.id ? { ...p, grainLocked: false } : p
    );
    const fast = evalFastBounded(nextParts);
    if (fast.verification.valid && fast.virginSheetsUsed < currentVirginCount) {
      tryRegisterProposal(
        `unlock:${part.id}`,
        `Allow rotation on "${part.label}"`,
        `Unlocking grain orientation on ${part.label} (${part.widthMm}×${part.heightMm} mm) lets it nest cleanly and eliminates ${currentVirginCount - fast.virginSheetsUsed} virgin sheet${currentVirginCount - fast.virginSheetsUsed > 1 ? 's' : ''}.`,
        [
          {
            partId: part.id,
            label: part.label,
            changeType: 'grain_unlock',
            oldValue: 'Grain locked',
            newValue: 'Rotatable (90°)',
          },
        ],
        nextParts
      );
    }
  }

  // --- Strategy B: Trim 1 trimmable part by <= maxTrimSuggestionPct (prioritize tail-sheet parts) ---
  const maxPct = Math.max(1, Math.min(5, settings.maxTrimSuggestionPct));
  const trimmableParts = job.parts
    .filter((p) => p.qty > 0 && p.trimmable && (p.widthMm >= 40 || p.heightMm >= 40))
    .sort(sortPriority);

  const computeTrimSteps = (dimMm: number): number[] => {
    const maxTrimMm = Math.floor((dimMm * maxPct) / 100);
    if (maxTrimMm < 1) return [];
    const pcts = [1, 2, 3, maxPct].filter((v, idx, arr) => v <= maxPct && arr.indexOf(v) === idx);
    const mms = pcts
      .map((pct) => Math.max(1, Math.min(maxTrimMm, Math.round((dimMm * pct) / 100))))
      .filter((mm, idx, arr) => mm >= 1 && dimMm - mm >= 20 && arr.indexOf(mm) === idx)
      .sort((a, b) => a - b);
    return mms;
  };

  for (const part of trimmableParts.slice(0, 6)) {
    if (!withinBudget() || proposals.length >= MAX_PROPOSALS) break;

    const axes: Array<'width' | 'height'> =
      part.widthMm >= part.heightMm ? ['width', 'height'] : ['height', 'width'];

    for (const axis of axes) {
      if (!withinBudget() || proposals.length >= MAX_PROPOSALS) break;
      const origDim = axis === 'width' ? part.widthMm : part.heightMm;
      const steps = computeTrimSteps(origDim);
      if (steps.length === 0) continue;

      // Quick probe at max allowed trim first to avoid wasting time on steps that can't work
      const maxTrimMm = steps[steps.length - 1];
      const probeParts = cloneParts(job.parts).map((p) =>
        p.id === part.id
          ? {
              ...p,
              widthMm: axis === 'width' ? origDim - maxTrimMm : p.widthMm,
              heightMm: axis === 'height' ? origDim - maxTrimMm : p.heightMm,
            }
          : p
      );
      const probeFast = evalFastBounded(probeParts);
      if (
        !probeFast.verification.valid ||
        probeFast.virginSheetsUsed >= currentVirginCount
      ) {
        continue;
      }

      // Refine to find the smallest trim in mm that still saves the sheet
      let chosenTrimMm = maxTrimMm;
      let chosenParts = probeParts;
      for (const stepMm of steps) {
        if (stepMm === maxTrimMm) break;
        const candidateParts = cloneParts(job.parts).map((p) =>
          p.id === part.id
            ? {
                ...p,
                widthMm: axis === 'width' ? origDim - stepMm : p.widthMm,
                heightMm: axis === 'height' ? origDim - stepMm : p.heightMm,
              }
            : p
        );
        const fast = evalCandidateFast(candidateParts);
        if (
          fast.verification.valid &&
          fast.virginSheetsUsed <= probeFast.virginSheetsUsed
        ) {
          chosenTrimMm = stepMm;
          chosenParts = candidateParts;
          break;
        }
      }

      const newDim = origDim - chosenTrimMm;
      const actualPct = Math.round((chosenTrimMm / origDim) * 1000) / 10;
      const dimLabel = axis === 'width' ? 'width' : 'height';

      const registered = tryRegisterProposal(
        `trim:${part.id}:${axis}`,
        `Trim "${part.label}" ${dimLabel} by ${chosenTrimMm} mm (${actualPct}%)`,
        `Reducing ${part.label} ${dimLabel} from ${origDim} mm to ${newDim} mm (${actualPct}% trim) eliminates the tail virgin sheet.`,
        [
          {
            partId: part.id,
            label: part.label,
            changeType: axis === 'width' ? 'trim_width' : 'trim_height',
            oldValue: `${origDim} mm`,
            newValue: `${newDim} mm`,
            trimMm: chosenTrimMm,
            trimPct: actualPct,
          },
        ],
        chosenParts
      );

      if (registered) break; // one winning axis per part is cleaner
    }
  }

  // --- Strategy A2: Grain-unlock on pair of parts if we still want more options ---
  if (grainLockedParts.length >= 2 && proposals.length < MAX_PROPOSALS) {
    const topLocked = grainLockedParts.slice(0, 4);
    for (let i = 0; i < topLocked.length && withinBudget(); i++) {
      for (let j = i + 1; j < topLocked.length && withinBudget(); j++) {
        if (proposals.length >= MAX_PROPOSALS) break;
        const p1 = topLocked[i];
        const p2 = topLocked[j];
        if (
          seenSignatures.has(`unlock:${p1.id}`) ||
          seenSignatures.has(`unlock:${p2.id}`)
        ) {
          continue;
        }
        const nextParts = cloneParts(job.parts).map((p) =>
          p.id === p1.id || p.id === p2.id ? { ...p, grainLocked: false } : p
        );
        const fast = evalFastBounded(nextParts);
        if (
          fast.verification.valid &&
          fast.virginSheetsUsed < currentVirginCount
        ) {
          tryRegisterProposal(
            `unlock:${p1.id}+${p2.id}`,
            `Allow rotation on "${p1.label}" & "${p2.label}"`,
            `Unlocking grain orientation on 2 parts eliminates ${currentVirginCount - fast.virginSheetsUsed} tail virgin sheet.`,
            [
              {
                partId: p1.id,
                label: p1.label,
                changeType: 'grain_unlock',
                oldValue: 'Grain locked',
                newValue: 'Rotatable (90°)',
              },
              {
                partId: p2.id,
                label: p2.label,
                changeType: 'grain_unlock',
                oldValue: 'Grain locked',
                newValue: 'Rotatable (90°)',
              },
            ],
            nextParts
          );
        }
      }
    }
  }

  // --- Strategy C: Trim 2 trimmable parts at maxPct (bounded to top 5 parts) ---
  if (proposals.length < MAX_PROPOSALS && trimmableParts.length >= 2) {
    const topTrim = trimmableParts.slice(0, 5);
    for (let i = 0; i < topTrim.length && withinBudget(); i++) {
      for (let j = i + 1; j < topTrim.length && withinBudget(); j++) {
        if (proposals.length >= MAX_PROPOSALS) break;
        const p1 = topTrim[i];
        const p2 = topTrim[j];
        if (
          seenSignatures.has(`trim:${p1.id}:width`) ||
          seenSignatures.has(`trim:${p1.id}:height`) ||
          seenSignatures.has(`trim:${p2.id}:width`) ||
          seenSignatures.has(`trim:${p2.id}:height`)
        ) {
          continue;
        }

        const axis1 = p1.widthMm >= p1.heightMm ? 'width' : 'height';
        const axis2 = p2.widthMm >= p2.heightMm ? 'width' : 'height';
        const dim1 = axis1 === 'width' ? p1.widthMm : p1.heightMm;
        const dim2 = axis2 === 'width' ? p2.widthMm : p2.heightMm;
        const trim1 = Math.floor((dim1 * maxPct) / 100);
        const trim2 = Math.floor((dim2 * maxPct) / 100);
        if (trim1 < 1 || trim2 < 1 || dim1 - trim1 < 20 || dim2 - trim2 < 20) {
          continue;
        }

        const nextParts = cloneParts(job.parts).map((p) => {
          if (p.id === p1.id) {
            return {
              ...p,
              widthMm: axis1 === 'width' ? dim1 - trim1 : p.widthMm,
              heightMm: axis1 === 'height' ? dim1 - trim1 : p.heightMm,
            };
          }
          if (p.id === p2.id) {
            return {
              ...p,
              widthMm: axis2 === 'width' ? dim2 - trim2 : p.widthMm,
              heightMm: axis2 === 'height' ? dim2 - trim2 : p.heightMm,
            };
          }
          return p;
        });

        const fast = evalFastBounded(nextParts);
        if (
          fast.verification.valid &&
          fast.virginSheetsUsed < currentVirginCount
        ) {
          const pct1 = Math.round((trim1 / dim1) * 1000) / 10;
          const pct2 = Math.round((trim2 / dim2) * 1000) / 10;
          tryRegisterProposal(
            `trim2:${p1.id}+${p2.id}`,
            `Trim "${p1.label}" (−${trim1} mm) & "${p2.label}" (−${trim2} mm)`,
            `Small non-structural trims on 2 parts (≤${maxPct}%) eliminate the under-filled tail virgin sheet.`,
            [
              {
                partId: p1.id,
                label: p1.label,
                changeType: axis1 === 'width' ? 'trim_width' : 'trim_height',
                oldValue: `${dim1} mm`,
                newValue: `${dim1 - trim1} mm`,
                trimMm: trim1,
                trimPct: pct1,
              },
              {
                partId: p2.id,
                label: p2.label,
                changeType: axis2 === 'width' ? 'trim_width' : 'trim_height',
                oldValue: `${dim2} mm`,
                newValue: `${dim2 - trim2} mm`,
                trimMm: trim2,
                trimPct: pct2,
              },
            ],
            nextParts
          );
        }
      }
    }
  }

  // Rank proposals: most virgin sheets saved, then fewest changes, then smallest max trim %
  proposals.sort((a, b) => {
    if (b.virginSheetsSaved !== a.virginSheetsSaved) {
      return b.virginSheetsSaved - a.virginSheetsSaved;
    }
    if (a.changes.length !== b.changes.length) {
      return a.changes.length - b.changes.length;
    }
    const maxTrimA = Math.max(0, ...a.changes.map((c) => c.trimPct ?? 0));
    const maxTrimB = Math.max(0, ...b.changes.map((c) => c.trimPct ?? 0));
    return maxTrimA - maxTrimB;
  });

  return {
    triggered: true,
    tailSheetIndex: tailSheet.sheetIndex,
    tailSheetUtilizationPct: tailUtil,
    proposals: proposals.slice(0, MAX_PROPOSALS),
    elapsedMs: performance.now() - t0,
  };
}
