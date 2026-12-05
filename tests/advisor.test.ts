import { describe, expect, it } from 'vitest';
import { DEFAULT_MATERIALS, getMaterialById } from '../src/data/materials';
import { runSaveASheetAdvisor } from '../src/engine/advisor';
import { solveSingleMode } from '../src/engine/allocator';
import { DEFAULT_SETTINGS } from '../src/state/seed';
import type { CutJobSpec, OffcutRecord } from '../src/types/cutloop';

describe('Save-a-Sheet Sensitivity Advisor', () => {
  const ply = getMaterialById(DEFAULT_MATERIALS, 'plywood_18mm');

  it('does NOT trigger when tail virgin sheet utilization >= 35%', () => {
    const job: CutJobSpec = {
      id: 'well-filled',
      name: 'Full Sheet',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'p1', label: 'Deck', widthMm: 1200, heightMm: 1000, qty: 2, grainLocked: true, trimmable: true },
      ],
    };
    const current = solveSingleMode('cutloop', {
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
    });
    const analysis = runSaveASheetAdvisor({
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
      currentResult: current,
    });
    expect(analysis.triggered).toBe(false);
    expect(analysis.proposals).toEqual([]);
  });

  it('does NOT trigger when 0 virgin sheets are used', () => {
    const job: CutJobSpec = {
      id: 'offcut-only',
      name: 'Offcut Only',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'p1', label: 'Small', widthMm: 400, heightMm: 300, qty: 1, grainLocked: false, trimmable: true },
      ],
    };
    const offcuts: OffcutRecord[] = [
      { id: 'PLY18-001', materialId: 'plywood_18mm', widthMm: 600, heightMm: 400, sourceJobId: 'x', createdAt: '2026-12-01T00:00:00Z', status: 'available' },
    ];
    const current = solveSingleMode('cutloop', {
      job,
      material: ply,
      availableOffcuts: offcuts,
      settings: DEFAULT_SETTINGS,
    });
    expect(current.virginSheetsUsed).toBe(0);
    const analysis = runSaveASheetAdvisor({
      job,
      material: ply,
      availableOffcuts: offcuts,
      settings: DEFAULT_SETTINGS,
      currentResult: current,
    });
    expect(analysis.triggered).toBe(false);
  });

  it('proposes a <=4% trim on a trimmable part to eliminate an under-filled tail sheet', () => {
    const job: CutJobSpec = {
      id: 'trim-case',
      name: 'Tail Trim Case',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'p1', label: 'Deck', widthMm: 1215, heightMm: 600, qty: 2, grainLocked: true, trimmable: false },
        { id: 'p2', label: 'Side', widthMm: 810, heightMm: 605, qty: 2, grainLocked: true, trimmable: false },
        { id: 'p3', label: 'Gate', widthMm: 830, heightMm: 600, qty: 1, grainLocked: true, trimmable: true },
      ],
    };
    const current = solveSingleMode('cutloop', {
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
    });
    expect(current.virginSheetsUsed).toBe(2);
    expect(current.tailVirginSheetUtilizationPct).toBeLessThan(35);

    const analysis = runSaveASheetAdvisor({
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
      currentResult: current,
    });
    expect(analysis.triggered).toBe(true);
    expect(analysis.proposals.length).toBeGreaterThanOrEqual(1);
    const best = analysis.proposals[0];
    expect(best.proposedVirginSheets).toBe(1);
    expect(best.virginSheetsSaved).toBe(1);
    expect(best.massSavedKg).toBeGreaterThan(30);
    expect(best.co2eSavedKg.central).toBeGreaterThan(30);
    expect(best.proposedResult.verification.valid).toBe(true);
    expect(best.changes[0].partId).toBe('p3');
    expect(best.changes[0].trimPct ?? 0).toBeLessThanOrEqual(DEFAULT_SETTINGS.maxTrimSuggestionPct);
  });

  it('strictly respects trimmable=false and never proposes trimming non-trimmable parts', () => {
    const job: CutJobSpec = {
      id: 'locked-trim',
      name: 'All Fixed',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'p1', label: 'Deck', widthMm: 1215, heightMm: 600, qty: 2, grainLocked: true, trimmable: false },
        { id: 'p2', label: 'Side', widthMm: 810, heightMm: 605, qty: 2, grainLocked: true, trimmable: false },
        { id: 'p3', label: 'Gate', widthMm: 830, heightMm: 600, qty: 1, grainLocked: true, trimmable: false },
      ],
    };
    const current = solveSingleMode('cutloop', {
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
    });
    const analysis = runSaveASheetAdvisor({
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
      currentResult: current,
    });
    expect(analysis.triggered).toBe(true);
    for (const p of analysis.proposals) {
      for (const ch of p.changes) {
        expect(ch.changeType).not.toBe('trim_width');
        expect(ch.changeType).not.toBe('trim_height');
      }
    }
  });

  it('proposes grain-unlock when unlocking rotation eliminates the tail sheet', () => {
    // p1 (1920x1220) fills the left 78.7% of Sheet 1, leaving a vertical strip of 516.8x1220.
    // p3 (900x480, grainLocked: true) cannot fit horizontally (900 > 516.8), so it MUST
    // spill alone onto Sheet 2 (14.5% util < 35%) under every heuristic.
    // Unlocking grain rotates p3 to 480x900 -> slides cleanly into 516.8x1220 on Sheet 1!
    const job: CutJobSpec = {
      id: 'grain-unlock-case',
      name: 'Grain Unlock Demo',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'p1', label: 'Main Wall Panel', widthMm: 1920, heightMm: 1220, qty: 1, grainLocked: true, trimmable: false },
        { id: 'p3', label: 'Hidden Baffle', widthMm: 900, heightMm: 480, qty: 1, grainLocked: true, trimmable: false },
      ],
    };
    const current = solveSingleMode('cutloop', {
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
    });
    expect(current.virginSheetsUsed).toBe(2);

    const analysis = runSaveASheetAdvisor({
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
      currentResult: current,
    });
    expect(analysis.triggered).toBe(true);
    const unlockProp = analysis.proposals.find((p) =>
      p.changes.some((c) => c.changeType === 'grain_unlock' && c.partId === 'p3')
    );
    expect(unlockProp).toBeDefined();
    expect(unlockProp!.proposedVirginSheets).toBe(1);
    expect(unlockProp!.proposedResult.verification.valid).toBe(true);
  });

  it('supports 2-part combined trim when a single trim cannot fit the tail part', () => {
    // Bottom row has 2440 mm width.
    // 3 parts in bottom row: p2 (840x605 qty 1), p3 (840x605 qty 1), p4 (815x600 qty 1) -> sum + 2*3.2 = 2501.4 mm (61.4 mm over)
    // Max 4% of 840 = 33 mm -> trimming ONE part leaves 2468.4 > 2440, but trimming TWO 840 parts (-33 each = -66 mm) -> 2435.4 <= 2440!
    const job: CutJobSpec = {
      id: 'two-part-trim',
      name: 'Two Part Trim',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'p1', label: 'Deck', widthMm: 1215, heightMm: 600, qty: 2, grainLocked: true, trimmable: false },
        { id: 'p2', label: 'Left Rail', widthMm: 840, heightMm: 605, qty: 1, grainLocked: true, trimmable: true },
        { id: 'p3', label: 'Mid Rail', widthMm: 840, heightMm: 605, qty: 1, grainLocked: true, trimmable: true },
        { id: 'p4', label: 'Right Rail', widthMm: 815, heightMm: 600, qty: 1, grainLocked: true, trimmable: false },
      ],
    };
    const current = solveSingleMode('cutloop', {
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
    });
    expect(current.virginSheetsUsed).toBe(2);

    const analysis = runSaveASheetAdvisor({
      job,
      material: ply,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
      currentResult: current,
    });
    expect(analysis.triggered).toBe(true);
    expect(analysis.proposals.length).toBeGreaterThanOrEqual(1);
    const twoTrim = analysis.proposals.find((p) => p.changes.length === 2);
    expect(twoTrim).toBeDefined();
    expect(twoTrim!.proposedVirginSheets).toBe(1);
    expect(twoTrim!.proposedResult.verification.valid).toBe(true);
  });
});
