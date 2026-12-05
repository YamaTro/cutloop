import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MATERIALS,
  areaM2ToMassKg,
  areaMm2ToMassKg,
  getMaterialById,
} from '../src/data/materials';
import {
  compareAllModes,
  computeCo2eBand,
  solveSingleMode,
} from '../src/engine/allocator';
import { DEFAULT_SETTINGS } from '../src/state/seed';
import type { CutJobSpec, OffcutRecord } from '../src/types/cutloop';

describe('Offcut-First allocator, materials library & carbon math', () => {
  it('validates all 5 bundled materials have clean citations and ordered low <= central <= high CO2e', () => {
    expect(DEFAULT_MATERIALS).toHaveLength(5);
    for (const m of DEFAULT_MATERIALS) {
      expect(m.thicknessMm).toBeGreaterThan(0);
      expect(m.densityKgPerM3).toBeGreaterThan(0);
      expect(m.co2eKgPerKg.low).toBeLessThan(m.co2eKgPerKg.central);
      expect(m.co2eKgPerKg.central).toBeLessThan(m.co2eKgPerKg.high);
      expect(m.landfillAvoidanceCo2eKgPerKg).toBeGreaterThan(0);
      expect(m.sourceCitation).toContain('EPA WARM');
      expect(m.sourceUrls.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('computes sheet mass accurately from area, thickness, and density', () => {
    const ply = getMaterialById(DEFAULT_MATERIALS, 'plywood_18mm');
    // 2.44 * 1.22 = 2.9768 m2; * 0.018 m * 680 kg/m3 = 36.436032 kg
    const massMm2 = areaMm2ToMassKg(2440 * 1220, ply);
    const massM2 = areaM2ToMassKg(2.44 * 1.22, ply);
    expect(massMm2).toBeCloseTo(36.436, 3);
    expect(massM2).toBeCloseTo(massMm2, 6);
  });

  it('computes CO2e bands accurately for source reduction + landfill avoidance', () => {
    const ply = getMaterialById(DEFAULT_MATERIALS, 'plywood_18mm');
    const band = computeCo2eBand(10, 8, ply);
    expect(band.production.low).toBeCloseTo(6.5, 5);
    expect(band.production.central).toBeCloseTo(10.7, 5);
    expect(band.production.high).toBeCloseTo(15.5, 5);
    expect(band.landfill).toBeCloseTo(8 * 0.52, 5);
    expect(band.total.central).toBeCloseTo(10.7 + 4.16, 5);
    expect(band.total.low).toBeLessThan(band.total.central);
    expect(band.total.central).toBeLessThan(band.total.high);
  });

  it('consumes zero virgin sheets when all parts fit inside compatible ledger offcuts', () => {
    const ply = getMaterialById(DEFAULT_MATERIALS, 'plywood_18mm');
    const job: CutJobSpec = {
      id: 'small-job',
      name: 'Small Brackets',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'p1', label: 'Shelf A', widthMm: 700, heightMm: 400, qty: 1, grainLocked: false, trimmable: true },
        { id: 'p2', label: 'Shelf B', widthMm: 600, heightMm: 380, qty: 1, grainLocked: false, trimmable: true },
      ],
    };
    const offcuts: OffcutRecord[] = [
      { id: 'PLY18-010', materialId: 'plywood_18mm', widthMm: 800, heightMm: 500, sourceJobId: 'prev', createdAt: '2026-12-01T00:00:00Z', status: 'available' },
      { id: 'PLY18-011', materialId: 'plywood_18mm', widthMm: 700, heightMm: 450, sourceJobId: 'prev', createdAt: '2026-12-01T00:00:00Z', status: 'available' },
    ];

    const comp = compareAllModes({
      job,
      material: ply,
      availableOffcuts: offcuts,
      settings: DEFAULT_SETTINGS,
    });
    expect(comp.naive.virginSheetsUsed).toBe(1);
    expect(comp.nestedVirgin.virginSheetsUsed).toBe(1);
    expect(comp.cutloop.virginSheetsUsed).toBe(0);
    expect(comp.cutloop.offcutsUsedIds).toHaveLength(2);
    expect(comp.cutloop.verification.valid).toBe(true);
    expect(comp.virginSheetsSavedVsNaive).toBe(1);
    expect(comp.virginSheetsSavedVsNested).toBe(1);
  });

  it('ignores offcuts of incompatible material or consumed status', () => {
    const ply = getMaterialById(DEFAULT_MATERIALS, 'plywood_18mm');
    const job: CutJobSpec = {
      id: 'mat-filter',
      name: 'Filter Check',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'p1', label: 'Board', widthMm: 600, heightMm: 400, qty: 1, grainLocked: false, trimmable: true },
      ],
    };
    const offcuts: OffcutRecord[] = [
      { id: 'MDF12-001', materialId: 'mdf_12mm', widthMm: 1200, heightMm: 800, sourceJobId: 'prev', createdAt: '2026-12-01T00:00:00Z', status: 'available' },
      { id: 'PLY18-OLD', materialId: 'plywood_18mm', widthMm: 1200, heightMm: 800, sourceJobId: 'prev', createdAt: '2026-12-01T00:00:00Z', status: 'consumed' },
    ];
    const res = solveSingleMode('cutloop', {
      job,
      material: ply,
      availableOffcuts: offcuts,
      settings: DEFAULT_SETTINGS,
    });
    expect(res.offcutsUsedIds).toEqual([]);
    expect(res.virginSheetsUsed).toBe(1);
    expect(res.verification.valid).toBe(true);
  });

  it('places offcut sheets before virgin sheets in cutloop output', () => {
    const ply = getMaterialById(DEFAULT_MATERIALS, 'plywood_18mm');
    const job: CutJobSpec = {
      id: 'mixed',
      name: 'Mixed Stock',
      materialId: 'plywood_18mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 3.2,
      parts: [
        { id: 'big', label: 'Big Panel', widthMm: 1800, heightMm: 900, qty: 2, grainLocked: true, trimmable: false },
        { id: 'med', label: 'Offcut Fit', widthMm: 900, heightMm: 550, qty: 2, grainLocked: false, trimmable: true },
      ],
    };
    const offcuts: OffcutRecord[] = [
      { id: 'PLY18-020', materialId: 'plywood_18mm', widthMm: 950, heightMm: 600, sourceJobId: 'prev', createdAt: '2026-12-01T00:00:00Z', status: 'available' },
      { id: 'PLY18-021', materialId: 'plywood_18mm', widthMm: 950, heightMm: 600, sourceJobId: 'prev', createdAt: '2026-12-01T00:00:00Z', status: 'available' },
    ];
    const res = solveSingleMode('cutloop', {
      job,
      material: ply,
      availableOffcuts: offcuts,
      settings: DEFAULT_SETTINGS,
    });
    expect(res.verification.valid).toBe(true);
    const firstVirginIdx = res.sheets.findIndex((s) => s.kind === 'virgin');
    const lastOffcutIdx = res.sheets.map((s) => s.kind).lastIndexOf('offcut');
    if (lastOffcutIdx !== -1 && firstVirginIdx !== -1) {
      expect(lastOffcutIdx).toBeLessThan(firstVirginIdx);
    }
  });

  it('returns oversizedParts cleanly without crashing across all 3 modes', () => {
    const alu = getMaterialById(DEFAULT_MATERIALS, 'aluminum_2mm');
    const job: CutJobSpec = {
      id: 'oversized',
      name: 'Too Huge',
      materialId: 'aluminum_2mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 2.0,
      parts: [
        { id: 'huge', label: 'Giant Plate', widthMm: 3000, heightMm: 900, qty: 1, grainLocked: false, trimmable: false },
      ],
    };
    const comp = compareAllModes({
      job,
      material: alu,
      availableOffcuts: [],
      settings: DEFAULT_SETTINGS,
    });
    expect(comp.naive.oversizedParts).toHaveLength(1);
    expect(comp.nestedVirgin.oversizedParts).toHaveLength(1);
    expect(comp.cutloop.oversizedParts).toHaveLength(1);
    expect(comp.cutloop.sheets).toHaveLength(0);
    expect(comp.cutloop.verification.valid).toBe(false);
  });

  it('preserves exact area conservation across Naive, Nested Virgin, and CutLoop modes', () => {
    const acr = getMaterialById(DEFAULT_MATERIALS, 'acrylic_5mm');
    const job: CutJobSpec = {
      id: 'area-check',
      name: 'Laser Guards',
      materialId: 'acrylic_5mm',
      sheetWidthMm: 2440,
      sheetHeightMm: 1220,
      kerfMm: 0.4,
      parts: [
        { id: 'a1', label: 'Shield', widthMm: 980, heightMm: 580, qty: 3, grainLocked: false, trimmable: true },
        { id: 'a2', label: 'Cover', widthMm: 620, heightMm: 410, qty: 4, grainLocked: false, trimmable: true },
      ],
    };
    const comp = compareAllModes({
      job,
      material: acr,
      availableOffcuts: [
        { id: 'ACR05-001', materialId: 'acrylic_5mm', widthMm: 1020, heightMm: 620, sourceJobId: 'p', createdAt: '2026-12-01T00:00:00Z', status: 'available' },
      ],
      settings: DEFAULT_SETTINGS,
    });

    for (const res of [comp.naive, comp.nestedVirgin, comp.cutloop]) {
      expect(res.verification.valid).toBe(true);
      expect(res.verification.maxAreaErrorMm2).toBeLessThan(1e-2);
      const sumM2 =
        res.partsAreaM2 +
        res.salvagedAreaM2 +
        res.kerfAreaM2 +
        res.unrecoverableScrapAreaM2;
      expect(sumM2).toBeCloseTo(res.totalStockAreaM2, 5);
    }
    expect(comp.cutloop.virginSheetsUsed).toBeLessThanOrEqual(comp.nestedVirgin.virginSheetsUsed);
    expect(comp.nestedVirgin.virginSheetsUsed).toBeLessThanOrEqual(comp.naive.virginSheetsUsed);
  });
});
