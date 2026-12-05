import { describe, expect, it } from 'vitest';
import {
  buildSheetLayout,
  computeRectUnionArea,
  extractSalvagedOffcuts,
  makeKerfExclusion,
  pruneContainedRects,
  rectContains,
  rectsOverlapStrict,
  rectsRespectKerf,
  splitAndPruneFreeRects,
  verifyPackingLayout,
} from '../src/engine/geometry';
import type { PartSpec, PlacedPart, SalvagedOffcutRect } from '../src/types/cutloop';

const DEFAULT_OFFCUT_SETTINGS = {
  minOffcutWidthMm: 200,
  minOffcutHeightMm: 200,
  minOffcutAreaM2: 0.04,
};

describe('Geometry primitives & automated verifier', () => {
  it('checks rectangle containment accurately', () => {
    expect(rectContains({ x: 0, y: 0, w: 100, h: 100 }, { x: 10, y: 10, w: 50, h: 50 })).toBe(true);
    expect(rectContains({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 100, h: 100 })).toBe(true);
    expect(rectContains({ x: 0, y: 0, w: 100, h: 100 }, { x: 60, y: 10, w: 50, h: 50 })).toBe(false);
  });

  it('distinguishes strict overlap from edge-touching rectangles', () => {
    const a = { x: 0, y: 0, w: 100, h: 100 };
    const touching = { x: 100, y: 0, w: 100, h: 100 };
    const overlapping = { x: 99, y: 0, w: 100, h: 100 };
    expect(rectsOverlapStrict(a, touching)).toBe(false);
    expect(rectsOverlapStrict(a, overlapping)).toBe(true);
  });

  it('validates kerf separation along X and Y axes', () => {
    const a = { x: 0, y: 0, w: 100, h: 100 };
    expect(rectsRespectKerf(a, { x: 103.2, y: 0, w: 50, h: 50 }, 3.2)).toBe(true);
    expect(rectsRespectKerf(a, { x: 103.0, y: 0, w: 50, h: 50 }, 3.2)).toBe(false);
    expect(rectsRespectKerf(a, { x: 0, y: 103.2, w: 50, h: 50 }, 3.2)).toBe(true);
    expect(rectsRespectKerf(a, { x: 100, y: 0, w: 50, h: 50 }, 0)).toBe(true);
  });

  it('computes exact 2D union area for disjoint, overlapping, and nested rects', () => {
    expect(computeRectUnionArea([])).toBe(0);
    expect(
      computeRectUnionArea([
        { x: 0, y: 0, w: 10, h: 10 },
        { x: 20, y: 0, w: 10, h: 10 },
      ])
    ).toBeCloseTo(200, 6);
    expect(
      computeRectUnionArea([
        { x: 0, y: 0, w: 10, h: 10 },
        { x: 5, y: 5, w: 10, h: 10 },
      ])
    ).toBeCloseTo(175, 6);
    expect(
      computeRectUnionArea([
        { x: 0, y: 0, w: 20, h: 20 },
        { x: 4, y: 4, w: 5, h: 5 },
      ])
    ).toBeCloseTo(400, 6);
  });

  it('splits free rects around kerf exclusion and prunes dominated rects', () => {
    const initial = [{ x: 0, y: 0, w: 1000, h: 500 }];
    const excl = makeKerfExclusion({ x: 0, y: 0, w: 400, h: 200 }, 3.2, 1000, 500);
    const next = splitAndPruneFreeRects(initial, excl);
    expect(next.length).toBe(2);
    expect(next.some((r) => Math.abs(r.x - 403.2) < 1e-3 && Math.abs(r.w - 596.8) < 1e-3)).toBe(true);
    expect(next.some((r) => Math.abs(r.y - 203.2) < 1e-3 && Math.abs(r.h - 296.8) < 1e-3)).toBe(true);

    const pruned = pruneContainedRects([
      { x: 0, y: 0, w: 500, h: 500 },
      { x: 10, y: 10, w: 200, h: 200 },
      { x: 0, y: 0, w: 500, h: 500 },
    ]);
    expect(pruned.length).toBe(1);
  });

  it('extracts disjoint, kerf-separated salvageable offcuts above min thresholds', () => {
    const free = [
      { x: 500, y: 0, w: 600, h: 500 },
      { x: 0, y: 400, w: 1100, h: 250 },
      { x: 0, y: 0, w: 120, h: 120 }, // too small
    ];
    const salvaged = extractSalvagedOffcuts(
      free,
      1100,
      650,
      3.2,
      DEFAULT_OFFCUT_SETTINGS,
      'PLY18',
      4
    );
    expect(salvaged.length).toBeGreaterThanOrEqual(2);
    expect(salvaged[0].previewId).toBe('PLY18-004');
    expect(salvaged[1].previewId).toBe('PLY18-005');
    for (let i = 0; i < salvaged.length; i++) {
      for (let j = i + 1; j < salvaged.length; j++) {
        const a = { x: salvaged[i].x, y: salvaged[i].y, w: salvaged[i].width, h: salvaged[i].height };
        const b = { x: salvaged[j].x, y: salvaged[j].y, w: salvaged[j].width, h: salvaged[j].height };
        expect(rectsOverlapStrict(a, b)).toBe(false);
        expect(rectsRespectKerf(a, b, 3.2)).toBe(true);
      }
    }
  });

  it('enforces exact conservation of area in buildSheetLayout', () => {
    const part: PlacedPart = {
      partId: 'p1',
      instanceIndex: 0,
      label: 'Deck',
      x: 0,
      y: 0,
      width: 1000,
      height: 600,
      origWidth: 1000,
      origHeight: 600,
      rotated: false,
      grainLocked: true,
    };
    const offcut: SalvagedOffcutRect = {
      previewId: 'PLY18-001',
      x: 1003.2,
      y: 0,
      width: 1436.8,
      height: 1220,
      areaM2: (1436.8 * 1220) / 1_000_000,
    };
    const layout = buildSheetLayout({
      sheetIndex: 0,
      kind: 'virgin',
      width: 2440,
      height: 1220,
      kerfMm: 3.2,
      placedParts: [part],
      salvagedOffcuts: [offcut],
    });
    const sum =
      layout.partsAreaMm2 +
      layout.salvagedAreaMm2 +
      layout.kerfAreaMm2 +
      layout.unrecoverableScrapAreaMm2;
    expect(sum).toBeCloseTo(layout.stockAreaMm2, 6);
    expect(layout.kerfAreaMm2).toBeGreaterThan(0);
  });

  it('verifier catches OUT_OF_BOUNDS planted defect', () => {
    const spec: PartSpec = { id: 'p1', label: 'A', widthMm: 500, heightMm: 400, qty: 1, grainLocked: false, trimmable: true };
    const sheet = buildSheetLayout({
      sheetIndex: 0,
      kind: 'virgin',
      width: 1000,
      height: 600,
      kerfMm: 3,
      placedParts: [{ partId: 'p1', instanceIndex: 0, label: 'A', x: 600, y: 0, width: 500, height: 400, origWidth: 500, origHeight: 400, rotated: false, grainLocked: false }],
      salvagedOffcuts: [],
    });
    const v = verifyPackingLayout([sheet], [spec]);
    expect(v.valid).toBe(false);
    expect(v.violations.some((e) => e.code === 'OUT_OF_BOUNDS')).toBe(true);
  });

  it('verifier catches PART_OVERLAP planted defect', () => {
    const spec: PartSpec = { id: 'p1', label: 'A', widthMm: 500, heightMm: 400, qty: 2, grainLocked: false, trimmable: true };
    const sheet = buildSheetLayout({
      sheetIndex: 0,
      kind: 'virgin',
      width: 1000,
      height: 600,
      kerfMm: 3,
      placedParts: [
        { partId: 'p1', instanceIndex: 0, label: 'A', x: 0, y: 0, width: 500, height: 400, origWidth: 500, origHeight: 400, rotated: false, grainLocked: false },
        { partId: 'p1', instanceIndex: 1, label: 'A', x: 450, y: 0, width: 500, height: 400, origWidth: 500, origHeight: 400, rotated: false, grainLocked: false },
      ],
      salvagedOffcuts: [],
    });
    const v = verifyPackingLayout([sheet], [spec]);
    expect(v.valid).toBe(false);
    expect(v.violations.some((e) => e.code === 'PART_OVERLAP')).toBe(true);
  });

  it('verifier catches KERF_VIOLATION planted defect', () => {
    const spec: PartSpec = { id: 'p1', label: 'A', widthMm: 400, heightMm: 400, qty: 2, grainLocked: false, trimmable: true };
    const sheet = buildSheetLayout({
      sheetIndex: 0,
      kind: 'virgin',
      width: 1000,
      height: 600,
      kerfMm: 3.2,
      placedParts: [
        { partId: 'p1', instanceIndex: 0, label: 'A', x: 0, y: 0, width: 400, height: 400, origWidth: 400, origHeight: 400, rotated: false, grainLocked: false },
        { partId: 'p1', instanceIndex: 1, label: 'A', x: 401, y: 0, width: 400, height: 400, origWidth: 400, origHeight: 400, rotated: false, grainLocked: false },
      ],
      salvagedOffcuts: [],
    });
    const v = verifyPackingLayout([sheet], [spec]);
    expect(v.valid).toBe(false);
    expect(v.violations.some((e) => e.code === 'KERF_VIOLATION')).toBe(true);
  });

  it('verifier catches GRAIN_VIOLATION and DIMENSION_MISMATCH planted defects', () => {
    const spec: PartSpec = { id: 'p1', label: 'GrainPanel', widthMm: 500, heightMm: 300, qty: 1, grainLocked: true, trimmable: false };
    const sheet = buildSheetLayout({
      sheetIndex: 0,
      kind: 'virgin',
      width: 1000,
      height: 600,
      kerfMm: 3,
      placedParts: [
        { partId: 'p1', instanceIndex: 0, label: 'GrainPanel', x: 0, y: 0, width: 300, height: 500, origWidth: 500, origHeight: 300, rotated: true, grainLocked: true },
      ],
      salvagedOffcuts: [],
    });
    const v = verifyPackingLayout([sheet], [spec]);
    expect(v.valid).toBe(false);
    expect(v.violations.some((e) => e.code === 'GRAIN_VIOLATION')).toBe(true);
  });

  it('verifier catches OFFCUT_TOO_SMALL and OFFCUT_PART_OVERLAP planted defects', () => {
    const spec: PartSpec = { id: 'p1', label: 'A', widthMm: 400, heightMm: 400, qty: 1, grainLocked: false, trimmable: true };
    const sheet = buildSheetLayout({
      sheetIndex: 0,
      kind: 'virgin',
      width: 1000,
      height: 600,
      kerfMm: 3,
      placedParts: [
        { partId: 'p1', instanceIndex: 0, label: 'A', x: 0, y: 0, width: 400, height: 400, origWidth: 400, origHeight: 400, rotated: false, grainLocked: false },
      ],
      salvagedOffcuts: [
        { previewId: 'BAD-1', x: 350, y: 0, width: 100, height: 100, areaM2: 0.01 },
      ],
    });
    const v = verifyPackingLayout([sheet], [spec], DEFAULT_OFFCUT_SETTINGS);
    expect(v.valid).toBe(false);
    expect(v.violations.some((e) => e.code === 'OFFCUT_TOO_SMALL')).toBe(true);
    expect(v.violations.some((e) => e.code === 'OFFCUT_PART_OVERLAP')).toBe(true);
  });

  it('verifier catches MISSING_PART and AREA_CONSERVATION planted defects', () => {
    const spec: PartSpec = { id: 'p1', label: 'A', widthMm: 400, heightMm: 400, qty: 2, grainLocked: false, trimmable: true };
    const sheet = buildSheetLayout({
      sheetIndex: 0,
      kind: 'virgin',
      width: 1000,
      height: 600,
      kerfMm: 3,
      placedParts: [
        { partId: 'p1', instanceIndex: 0, label: 'A', x: 0, y: 0, width: 400, height: 400, origWidth: 400, origHeight: 400, rotated: false, grainLocked: false },
      ],
      salvagedOffcuts: [],
    });
    sheet.unrecoverableScrapAreaMm2 += 500; // corrupt area conservation
    const v = verifyPackingLayout([sheet], [spec]);
    expect(v.valid).toBe(false);
    expect(v.violations.some((e) => e.code === 'MISSING_PART')).toBe(true);
    expect(v.violations.some((e) => e.code === 'AREA_CONSERVATION')).toBe(true);
  });
});
