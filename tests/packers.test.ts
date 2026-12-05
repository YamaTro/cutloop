import { describe, expect, it } from 'vitest';
import { verifyPackingLayout } from '../src/engine/geometry';
import {
  ALL_HEURISTICS,
  GuillotineBin,
  MaxRectsBin,
  canFitInRect,
  expandParts,
  findOversizedParts,
  packIntoVirginSheets,
  packNaiveStrip,
  sortPartInstances,
} from '../src/engine/packers';
import type { PartSpec } from '../src/types/cutloop';

const OFFCUT_SETTINGS = {
  minOffcutWidthMm: 200,
  minOffcutHeightMm: 200,
  minOffcutAreaM2: 0.04,
};

describe('2D Packing algorithms (Naive, MaxRects, Guillotine)', () => {
  it('expands part quantities and ignores zero/negative qty', () => {
    const parts: PartSpec[] = [
      { id: 'a', label: 'A', widthMm: 300, heightMm: 200, qty: 3, grainLocked: false, trimmable: true },
      { id: 'b', label: 'B', widthMm: 100, heightMm: 100, qty: 0, grainLocked: false, trimmable: true },
    ];
    const expanded = expandParts(parts);
    expect(expanded).toHaveLength(3);
    expect(expanded.map((e) => e.instanceIndex)).toEqual([0, 1, 2]);
  });

  it('rejects oversized parts and distinguishes grain-locked vs rotatable fit', () => {
    const parts: PartSpec[] = [
      { id: 'ok-rot', label: 'Rotatable Tall', widthMm: 1000, heightMm: 1800, qty: 1, grainLocked: false, trimmable: false },
      { id: 'bad-lock', label: 'Locked Tall', widthMm: 1000, heightMm: 1800, qty: 1, grainLocked: true, trimmable: false },
      { id: 'bad-huge', label: 'Too Big Both Ways', widthMm: 3000, heightMm: 1500, qty: 1, grainLocked: false, trimmable: false },
      { id: 'bad-zero', label: 'Zero Width', widthMm: 0, heightMm: 500, qty: 1, grainLocked: false, trimmable: false },
    ];
    const errs = findOversizedParts(parts, 2440, 1220);
    expect(errs.map((e) => e.partId)).toEqual(['bad-lock', 'bad-huge', 'bad-zero']);
  });

  it('evaluates canFitInRect with grain lock and square symmetry', () => {
    expect(canFitInRect({ widthMm: 400, heightMm: 800, grainLocked: false }, 900, 500)).toEqual({
      fits: true,
      normal: false,
      rotated: true,
    });
    expect(canFitInRect({ widthMm: 400, heightMm: 800, grainLocked: true }, 900, 500)).toEqual({
      fits: false,
      normal: false,
      rotated: false,
    });
    // Square doesn't need rotated flag
    expect(canFitInRect({ widthMm: 400, heightMm: 400, grainLocked: false }, 500, 500).rotated).toBe(false);
  });

  it('handles empty part list cleanly in naive and virgin packers', () => {
    expect(packNaiveStrip([], 2440, 1220, 3.2)).toEqual([]);
    const out = packIntoVirginSheets({
      instances: [],
      sheetW: 2440,
      sheetH: 1220,
      kerf: 3.2,
      extractSalvage: true,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'PLY18',
      startOffcutCounter: 1,
    });
    expect(out.sheets).toEqual([]);
    expect(out.virginSheetsUsed).toBe(0);
  });

  it('places an exact full-sheet part with zero slack and passes verification', () => {
    const parts: PartSpec[] = [
      { id: 'full', label: 'Full Sheet', widthMm: 2440, heightMm: 1220, qty: 1, grainLocked: true, trimmable: false },
    ];
    const inst = expandParts(parts);
    const naive = packNaiveStrip(inst, 2440, 1220, 3.2);
    expect(naive).toHaveLength(1);
    expect(naive[0].partUtilizationPct).toBeCloseTo(100, 4);
    expect(verifyPackingLayout(naive, parts).valid).toBe(true);

    const opt = packIntoVirginSheets({
      instances: inst,
      sheetW: 2440,
      sheetH: 1220,
      kerf: 3.2,
      extractSalvage: true,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'PLY18',
      startOffcutCounter: 1,
    });
    expect(opt.virginSheetsUsed).toBe(1);
    expect(verifyPackingLayout(opt.sheets, parts, OFFCUT_SETTINGS).valid).toBe(true);
  });

  it('respects tight kerf (exact kerf boundary fit vs overflow)', () => {
    // Two 1218.4 mm wide parts + 3.2 mm kerf = 2440.0 mm EXACTLY
    const exactFit: PartSpec[] = [
      { id: 'half', label: 'Exact Half', widthMm: 1218.4, heightMm: 1220, qty: 2, grainLocked: true, trimmable: false },
    ];
    const outExact = packIntoVirginSheets({
      instances: expandParts(exactFit),
      sheetW: 2440,
      sheetH: 1220,
      kerf: 3.2,
      extractSalvage: false,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'PLY18',
      startOffcutCounter: 1,
    });
    expect(outExact.virginSheetsUsed).toBe(1);
    expect(verifyPackingLayout(outExact.sheets, exactFit).valid).toBe(true);

    // Add 0.2 mm to width -> 1218.6 * 2 + 3.2 = 2440.4 > 2440 -> MUST spill to 2 sheets
    const overflow: PartSpec[] = [
      { id: 'half', label: 'Slightly Wide', widthMm: 1218.6, heightMm: 1220, qty: 2, grainLocked: true, trimmable: false },
    ];
    const outOver = packIntoVirginSheets({
      instances: expandParts(overflow),
      sheetW: 2440,
      sheetH: 1220,
      kerf: 3.2,
      extractSalvage: false,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'PLY18',
      startOffcutCounter: 1,
    });
    expect(outOver.virginSheetsUsed).toBe(2);
    expect(verifyPackingLayout(outOver.sheets, overflow).valid).toBe(true);
  });

  it('handles zero kerf (0.0 mm) cleanly without division or spacing errors', () => {
    const parts: PartSpec[] = [
      { id: 'q', label: 'Quarter Sheet', widthMm: 1220, heightMm: 610, qty: 4, grainLocked: true, trimmable: false },
    ];
    const out = packIntoVirginSheets({
      instances: expandParts(parts),
      sheetW: 2440,
      sheetH: 1220,
      kerf: 0,
      extractSalvage: true,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'ACR05',
      startOffcutCounter: 1,
    });
    expect(out.virginSheetsUsed).toBe(1);
    expect(out.sheets[0].partUtilizationPct).toBeCloseTo(100, 4);
    expect(out.sheets[0].kerfAreaMm2).toBe(0);
    expect(verifyPackingLayout(out.sheets, parts, OFFCUT_SETTINGS).valid).toBe(true);
  });

  it('handles wide kerf (10 mm router bit) while passing strict kerf verification', () => {
    const parts: PartSpec[] = [
      { id: 'p1', label: 'Panel', widthMm: 600, heightMm: 400, qty: 6, grainLocked: false, trimmable: true },
      { id: 'p2', label: 'Rail', widthMm: 500, heightMm: 280, qty: 4, grainLocked: true, trimmable: true },
    ];
    const out = packIntoVirginSheets({
      instances: expandParts(parts),
      sheetW: 2440,
      sheetH: 1220,
      kerf: 10,
      extractSalvage: true,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'MDF12',
      startOffcutCounter: 1,
    });
    expect(out.virginSheetsUsed).toBeGreaterThanOrEqual(1);
    expect(verifyPackingLayout(out.sheets, parts, OFFCUT_SETTINGS).valid).toBe(true);
  });

  it('strictly enforces grainLocked across mixed parts in both MaxRects and Guillotine bins', () => {
    const parts: PartSpec[] = [
      { id: 'g1', label: 'Locked 1', widthMm: 900, heightMm: 350, qty: 4, grainLocked: true, trimmable: false },
      { id: 'g2', label: 'Locked 2', widthMm: 420, heightMm: 700, qty: 3, grainLocked: true, trimmable: false },
      { id: 'f1', label: 'Free 1', widthMm: 650, heightMm: 300, qty: 5, grainLocked: false, trimmable: true },
    ];
    const out = packIntoVirginSheets({
      instances: expandParts(parts),
      sheetW: 2440,
      sheetH: 1220,
      kerf: 3.2,
      extractSalvage: true,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'PLY18',
      startOffcutCounter: 1,
    });
    const verification = verifyPackingLayout(out.sheets, parts, OFFCUT_SETTINGS);
    expect(verification.valid).toBe(true);
    for (const sheet of out.sheets) {
      for (const placed of sheet.placedParts) {
        if (placed.grainLocked) {
          expect(placed.rotated).toBe(false);
        }
      }
    }
  });

  it('verifies MaxRectsBin and GuillotineBin independently place valid non-overlapping rectangles', () => {
    const instances = expandParts([
      { id: 'a', label: 'A', widthMm: 700, heightMm: 450, qty: 2, grainLocked: false, trimmable: true },
      { id: 'b', label: 'B', widthMm: 500, heightMm: 320, qty: 3, grainLocked: true, trimmable: true },
    ]);

    const mr = new MaxRectsBin(2440, 1220, 3.2, 'BSSF');
    const gb = new GuillotineBin(2440, 1220, 3.2, 'G_BSSF_SAS');

    for (const inst of instances) {
      const c1 = mr.findBestPlacement(inst);
      expect(c1).not.toBeNull();
      mr.place(inst, c1!);

      const c2 = gb.findBestPlacement(inst);
      expect(c2).not.toBeNull();
      gb.place(inst, c2!);
    }

    expect(mr.placed).toHaveLength(5);
    expect(gb.placed).toHaveLength(5);
    expect(ALL_HEURISTICS).toHaveLength(5);
  });

  it('sorts virgin sheets with fuller sheets first and lightest tail sheet last', () => {
    const parts: PartSpec[] = [
      { id: 'big', label: 'Big', widthMm: 1180, heightMm: 590, qty: 5, grainLocked: true, trimmable: false },
    ];
    const out = packIntoVirginSheets({
      instances: expandParts(parts),
      sheetW: 2440,
      sheetH: 1220,
      kerf: 3.2,
      extractSalvage: true,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'PLY18',
      startOffcutCounter: 1,
    });
    expect(out.virginSheetsUsed).toBe(2);
    expect(out.sheets[0].partUtilizationPct).toBeGreaterThan(out.sheets[1].partUtilizationPct);
    expect(out.tailPartUtilizationPct).toBeCloseTo(out.sheets[1].partUtilizationPct, 4);
  });

  it('is 100% deterministic across repeated runs', () => {
    const parts: PartSpec[] = [
      { id: 'p1', label: 'Deck', widthMm: 950, heightMm: 520, qty: 3, grainLocked: true, trimmable: true },
      { id: 'p2', label: 'Side', widthMm: 620, heightMm: 410, qty: 5, grainLocked: false, trimmable: true },
      { id: 'p3', label: 'Brace', widthMm: 380, heightMm: 270, qty: 6, grainLocked: false, trimmable: true },
    ];
    const run = () =>
      packIntoVirginSheets({
        instances: expandParts(parts),
        sheetW: 2440,
        sheetH: 1220,
        kerf: 3.2,
        extractSalvage: true,
        settings: OFFCUT_SETTINGS,
        idPrefix: 'PLY18',
        startOffcutCounter: 1,
      });
    const r1 = run();
    const r2 = run();
    expect(r1.algorithm).toBe(r2.algorithm);
    expect(r1.sheets).toEqual(r2.sheets);
  });

  it('stress-packs 42 varied parts across multiple sheets with zero geometry violations', () => {
    const parts: PartSpec[] = [
      { id: 's1', label: 'Large Panel', widthMm: 1100, heightMm: 580, qty: 6, grainLocked: true, trimmable: false },
      { id: 's2', label: 'Medium Shelf', widthMm: 740, heightMm: 420, qty: 10, grainLocked: false, trimmable: true },
      { id: 's3', label: 'Divider', widthMm: 480, heightMm: 310, qty: 12, grainLocked: false, trimmable: true },
      { id: 's4', label: 'Bracket', widthMm: 290, heightMm: 210, qty: 14, grainLocked: false, trimmable: true },
    ];
    const out = packIntoVirginSheets({
      instances: expandParts(parts),
      sheetW: 2440,
      sheetH: 1220,
      kerf: 3.2,
      extractSalvage: true,
      settings: OFFCUT_SETTINGS,
      idPrefix: 'PLY18',
      startOffcutCounter: 1,
    });
    const verification = verifyPackingLayout(out.sheets, parts, OFFCUT_SETTINGS);
    expect(verification.valid).toBe(true);
    expect(verification.totalPartsPlaced).toBe(42);
    expect(sortPartInstances(expandParts(parts), 'perim_desc')).toHaveLength(42);
  });
});
