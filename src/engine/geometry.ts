import type {
  AppSettings,
  GeometryViolation,
  PartSpec,
  PlacedPart,
  SalvagedOffcutRect,
  SheetLayout,
  VerificationResult,
} from '../types/cutloop';

export const GEOM_EPS = 1e-4;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function rectContains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - GEOM_EPS &&
    inner.y >= outer.y - GEOM_EPS &&
    inner.x + inner.w <= outer.x + outer.w + GEOM_EPS &&
    inner.y + inner.h <= outer.y + outer.h + GEOM_EPS
  );
}

export function rectsOverlapStrict(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - GEOM_EPS &&
    a.x + a.w > b.x + GEOM_EPS &&
    a.y < b.y + b.h - GEOM_EPS &&
    a.y + a.h > b.y + GEOM_EPS
  );
}

/**
 * Checks whether two rectangles are separated by at least `kerf` along X or Y.
 */
export function rectsRespectKerf(a: Rect, b: Rect, kerf: number): boolean {
  const sepX =
    a.x + a.w + kerf <= b.x + GEOM_EPS || b.x + b.w + kerf <= a.x + GEOM_EPS;
  const sepY =
    a.y + a.h + kerf <= b.y + GEOM_EPS || b.y + b.h + kerf <= a.y + GEOM_EPS;
  return sepX || sepY;
}

/**
 * Splits a list of free rectangles around an exclusion zone (e.g. a placed rect
 * expanded by kerf on all sides, clamped to sheet bounds) and prunes dominated rects.
 */
export function splitAndPruneFreeRects(
  freeRects: Rect[],
  exclusion: Rect
): Rect[] {
  const next: Rect[] = [];

  for (const f of freeRects) {
    if (!rectsOverlapStrict(f, exclusion)) {
      next.push(f);
      continue;
    }

    // Left remainder
    if (exclusion.x > f.x + GEOM_EPS) {
      next.push({
        x: f.x,
        y: f.y,
        w: exclusion.x - f.x,
        h: f.h,
      });
    }
    // Right remainder
    if (exclusion.x + exclusion.w < f.x + f.w - GEOM_EPS) {
      const rx = exclusion.x + exclusion.w;
      next.push({
        x: rx,
        y: f.y,
        w: f.x + f.w - rx,
        h: f.h,
      });
    }
    // Top remainder
    if (exclusion.y > f.y + GEOM_EPS) {
      next.push({
        x: f.x,
        y: f.y,
        w: f.w,
        h: exclusion.y - f.y,
      });
    }
    // Bottom remainder
    if (exclusion.y + exclusion.h < f.y + f.h - GEOM_EPS) {
      const by = exclusion.y + exclusion.h;
      next.push({
        x: f.x,
        y: by,
        w: f.w,
        h: f.y + f.h - by,
      });
    }
  }

  return pruneContainedRects(next);
}

export function pruneContainedRects(rects: Rect[]): Rect[] {
  const result: Rect[] = [];
  for (let i = 0; i < rects.length; i++) {
    const a = rects[i];
    if (a.w <= GEOM_EPS || a.h <= GEOM_EPS) continue;
    let contained = false;
    for (let j = 0; j < rects.length; j++) {
      if (i === j) continue;
      const b = rects[j];
      if (b.w <= GEOM_EPS || b.h <= GEOM_EPS) continue;
      if (rectContains(b, a)) {
        // Break exact ties by keeping the earlier index
        if (
          Math.abs(a.x - b.x) < GEOM_EPS &&
          Math.abs(a.y - b.y) < GEOM_EPS &&
          Math.abs(a.w - b.w) < GEOM_EPS &&
          Math.abs(a.h - b.h) < GEOM_EPS
        ) {
          if (j < i) {
            contained = true;
            break;
          }
        } else {
          contained = true;
          break;
        }
      }
    }
    if (!contained) {
      result.push(a);
    }
  }
  return result;
}

export function makeKerfExclusion(
  r: Rect,
  kerf: number,
  sheetW: number,
  sheetH: number
): Rect {
  const x1 = Math.max(0, r.x - kerf);
  const y1 = Math.max(0, r.y - kerf);
  const x2 = Math.min(sheetW, r.x + r.w + kerf);
  const y2 = Math.min(sheetH, r.y + r.h + kerf);
  return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) };
}

/**
 * Exact 2D union area of axis-aligned rectangles via vertical sweep line.
 * Used to compute exact kerf-band area so conservation of area holds identically.
 */
export function computeRectUnionArea(rects: Rect[]): number {
  if (rects.length === 0) return 0;

  const xsSet = new Set<number>();
  for (const r of rects) {
    if (r.w <= 0 || r.h <= 0) continue;
    xsSet.add(r.x);
    xsSet.add(r.x + r.w);
  }
  const xs = Array.from(xsSet).sort((a, b) => a - b);
  if (xs.length < 2) return 0;

  let totalArea = 0;

  for (let i = 0; i < xs.length - 1; i++) {
    const x1 = xs[i];
    const x2 = xs[i + 1];
    const dx = x2 - x1;
    if (dx <= 0) continue;

    const midX = (x1 + x2) * 0.5;
    const intervals: Array<[number, number]> = [];
    for (const r of rects) {
      if (r.w <= 0 || r.h <= 0) continue;
      if (r.x <= midX && r.x + r.w >= midX) {
        intervals.push([r.y, r.y + r.h]);
      }
    }
    if (intervals.length === 0) continue;

    intervals.sort((a, b) => a[0] - b[0]);
    let coveredY = 0;
    let curStart = intervals[0][0];
    let curEnd = intervals[0][1];

    for (let k = 1; k < intervals.length; k++) {
      const [s, e] = intervals[k];
      if (s <= curEnd) {
        if (e > curEnd) curEnd = e;
      } else {
        coveredY += curEnd - curStart;
        curStart = s;
        curEnd = e;
      }
    }
    coveredY += curEnd - curStart;
    totalArea += dx * coveredY;
  }

  return totalArea;
}

/**
 * Extracts strictly disjoint, kerf-separated salvageable offcuts from a sheet's
 * remaining free rectangles.
 */
export function extractSalvagedOffcuts(
  initialFreeRects: Rect[],
  sheetW: number,
  sheetH: number,
  kerf: number,
  settings: Pick<
    AppSettings,
    'minOffcutWidthMm' | 'minOffcutHeightMm' | 'minOffcutAreaM2'
  >,
  idPrefix: string,
  startCounter: number
): SalvagedOffcutRect[] {
  const minW = settings.minOffcutWidthMm;
  const minH = settings.minOffcutHeightMm;
  const minAreaMm2 = settings.minOffcutAreaM2 * 1_000_000;

  let pool = initialFreeRects.map((r) => ({ ...r }));
  const salvaged: SalvagedOffcutRect[] = [];
  let counter = startCounter;

  while (pool.length > 0) {
    let bestIdx = -1;
    let bestScore = -1;

    for (let i = 0; i < pool.length; i++) {
      const r = pool[i];
      // Check orientation-agnostic minimum dimensions:
      // min side >= min(minW, minH) and max side >= max(minW, minH), or standard w>=minW && h>=minH
      const shortSide = Math.min(r.w, r.h);
      const longSide = Math.max(r.w, r.h);
      const reqShort = Math.min(minW, minH);
      const reqLong = Math.max(minW, minH);
      const area = r.w * r.h;

      if (
        shortSide + GEOM_EPS < reqShort ||
        longSide + GEOM_EPS < reqLong ||
        area + GEOM_EPS < minAreaMm2
      ) {
        continue;
      }

      // Prefer largest usable area; break ties toward more compact (less skinny) rectangles
      const aspectBonus = shortSide / longSide;
      const score = area * (0.9 + 0.1 * aspectBonus);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;

    const chosen = pool[bestIdx];
    const cleanW = Math.floor(chosen.w * 10) / 10;
    const cleanH = Math.floor(chosen.h * 10) / 10;
    const cleanRect: Rect = {
      x: chosen.x,
      y: chosen.y,
      w: cleanW,
      h: cleanH,
    };

    if (
      Math.min(cleanW, cleanH) < Math.min(minW, minH) - GEOM_EPS ||
      Math.max(cleanW, cleanH) < Math.max(minW, minH) - GEOM_EPS ||
      cleanW * cleanH < minAreaMm2 - GEOM_EPS
    ) {
      pool.splice(bestIdx, 1);
      continue;
    }

    const padded = String(counter).padStart(3, '0');
    counter += 1;

    salvaged.push({
      previewId: `${idPrefix}-${padded}`,
      x: cleanRect.x,
      y: cleanRect.y,
      width: cleanRect.w,
      height: cleanRect.h,
      areaM2: (cleanRect.w * cleanRect.h) / 1_000_000,
    });

    const exclusion = makeKerfExclusion(cleanRect, kerf, sheetW, sheetH);
    pool = splitAndPruneFreeRects(pool, exclusion);
  }

  return salvaged;
}

/**
 * Computes exact area breakdown for a sheet layout so that:
 * partsAreaMm2 + salvagedAreaMm2 + kerfAreaMm2 + unrecoverableScrapAreaMm2 === stockAreaMm2
 */
export function buildSheetLayout(params: {
  sheetIndex: number;
  kind: 'offcut' | 'virgin';
  sourceOffcutId?: string;
  width: number;
  height: number;
  kerfMm: number;
  placedParts: PlacedPart[];
  salvagedOffcuts: SalvagedOffcutRect[];
}): SheetLayout {
  const {
    sheetIndex,
    kind,
    sourceOffcutId,
    width,
    height,
    kerfMm,
    placedParts,
    salvagedOffcuts,
  } = params;

  const stockAreaMm2 = width * height;
  const partsAreaMm2 = placedParts.reduce(
    (sum, p) => sum + p.width * p.height,
    0
  );
  const salvagedAreaMm2 = salvagedOffcuts.reduce(
    (sum, o) => sum + o.width * o.height,
    0
  );

  let kerfAreaMm2 = 0;
  if (kerfMm > 0 && (placedParts.length > 0 || salvagedOffcuts.length > 0)) {
    const halfK = kerfMm * 0.5;
    const halos: Rect[] = [];

    const addHalo = (x: number, y: number, w: number, h: number) => {
      const hx1 = x > GEOM_EPS ? Math.max(0, x - halfK) : 0;
      const hy1 = y > GEOM_EPS ? Math.max(0, y - halfK) : 0;
      const hx2 = x + w < width - GEOM_EPS ? Math.min(width, x + w + halfK) : width;
      const hy2 =
        y + h < height - GEOM_EPS ? Math.min(height, y + h + halfK) : height;
      halos.push({
        x: hx1,
        y: hy1,
        w: Math.max(0, hx2 - hx1),
        h: Math.max(0, hy2 - hy1),
      });
    };

    for (const p of placedParts) addHalo(p.x, p.y, p.width, p.height);
    for (const o of salvagedOffcuts) addHalo(o.x, o.y, o.width, o.height);

    const haloUnion = computeRectUnionArea(halos);
    const maxNonUtilized = Math.max(
      0,
      stockAreaMm2 - partsAreaMm2 - salvagedAreaMm2
    );
    kerfAreaMm2 = Math.min(
      maxNonUtilized,
      Math.max(0, haloUnion - partsAreaMm2 - salvagedAreaMm2)
    );
  }

  const unrecoverableScrapAreaMm2 = Math.max(
    0,
    stockAreaMm2 - partsAreaMm2 - salvagedAreaMm2 - kerfAreaMm2
  );

  const partUtilizationPct =
    stockAreaMm2 > 0 ? (partsAreaMm2 / stockAreaMm2) * 100 : 0;
  const effectiveYieldPct =
    stockAreaMm2 > 0
      ? ((partsAreaMm2 + salvagedAreaMm2) / stockAreaMm2) * 100
      : 0;

  return {
    sheetIndex,
    kind,
    sourceOffcutId,
    width,
    height,
    kerfMm,
    placedParts,
    salvagedOffcuts,
    stockAreaMm2,
    partsAreaMm2,
    salvagedAreaMm2,
    kerfAreaMm2,
    unrecoverableScrapAreaMm2,
    partUtilizationPct,
    effectiveYieldPct,
  };
}

/**
 * Runtime automated geometry verifier.
 * Checks zero overlaps, strict boundary containment, kerf spacing, grain lock,
 * offcut validity, exact part count conservation, and exact area conservation.
 */
export function verifyPackingLayout(
  sheets: SheetLayout[],
  expectedParts: PartSpec[],
  settings?: Pick<
    AppSettings,
    'minOffcutWidthMm' | 'minOffcutHeightMm' | 'minOffcutAreaM2'
  >
): VerificationResult {
  const violations: GeometryViolation[] = [];
  let maxAreaErrorMm2 = 0;

  const expectedCounts = new Map<string, number>();
  const specMap = new Map<string, PartSpec>();
  let totalPartsExpected = 0;
  for (const p of expectedParts) {
    if (p.qty <= 0) continue;
    expectedCounts.set(p.id, (expectedCounts.get(p.id) ?? 0) + p.qty);
    specMap.set(p.id, p);
    totalPartsExpected += p.qty;
  }

  const placedCounts = new Map<string, number>();
  let totalPartsPlaced = 0;

  for (const sheet of sheets) {
    const W = sheet.width;
    const H = sheet.height;
    const K = sheet.kerfMm;

    // 1. Check each placed part
    for (let i = 0; i < sheet.placedParts.length; i++) {
      const p = sheet.placedParts[i];
      totalPartsPlaced += 1;
      placedCounts.set(p.partId, (placedCounts.get(p.partId) ?? 0) + 1);

      // Boundary containment
      if (
        p.x < -GEOM_EPS ||
        p.y < -GEOM_EPS ||
        p.x + p.width > W + GEOM_EPS ||
        p.y + p.height > H + GEOM_EPS
      ) {
        violations.push({
          sheetIndex: sheet.sheetIndex,
          code: 'OUT_OF_BOUNDS',
          message: `Part "${p.label}" (${p.partId}) out of sheet bounds [${W}x${H}] at (${p.x}, ${p.y}, ${p.width}x${p.height})`,
        });
      }

      // Grain lock & dimensions
      const spec = specMap.get(p.partId);
      if (spec) {
        if (spec.grainLocked && p.rotated) {
          violations.push({
            sheetIndex: sheet.sheetIndex,
            code: 'GRAIN_VIOLATION',
            message: `Grain-locked part "${p.label}" was rotated`,
          });
        }
        const expW = p.rotated ? spec.heightMm : spec.widthMm;
        const expH = p.rotated ? spec.widthMm : spec.heightMm;
        if (
          Math.abs(p.width - expW) > GEOM_EPS ||
          Math.abs(p.height - expH) > GEOM_EPS
        ) {
          violations.push({
            sheetIndex: sheet.sheetIndex,
            code: 'DIMENSION_MISMATCH',
            message: `Part "${p.label}" dims (${p.width}x${p.height}) != expected (${expW}x${expH})`,
          });
        }
      }

      // Pairwise overlap & kerf with other parts
      const ra: Rect = { x: p.x, y: p.y, w: p.width, h: p.height };
      for (let j = i + 1; j < sheet.placedParts.length; j++) {
        const q = sheet.placedParts[j];
        const rb: Rect = { x: q.x, y: q.y, w: q.width, h: q.height };
        if (rectsOverlapStrict(ra, rb)) {
          violations.push({
            sheetIndex: sheet.sheetIndex,
            code: 'PART_OVERLAP',
            message: `Parts "${p.label}" and "${q.label}" overlap on sheet #${sheet.sheetIndex + 1}`,
          });
        } else if (K > 0 && !rectsRespectKerf(ra, rb, K)) {
          violations.push({
            sheetIndex: sheet.sheetIndex,
            code: 'KERF_VIOLATION',
            message: `Parts "${p.label}" and "${q.label}" violate ${K}mm kerf spacing`,
          });
        }
      }
    }

    // 2. Check salvaged offcuts
    for (let i = 0; i < sheet.salvagedOffcuts.length; i++) {
      const o = sheet.salvagedOffcuts[i];
      const ro: Rect = { x: o.x, y: o.y, w: o.width, h: o.height };

      if (
        o.x < -GEOM_EPS ||
        o.y < -GEOM_EPS ||
        o.x + o.width > W + GEOM_EPS ||
        o.y + o.height > H + GEOM_EPS
      ) {
        violations.push({
          sheetIndex: sheet.sheetIndex,
          code: 'OUT_OF_BOUNDS',
          message: `Salvaged offcut "${o.previewId}" exceeds sheet bounds`,
        });
      }

      if (settings) {
        const minShort = Math.min(
          settings.minOffcutWidthMm,
          settings.minOffcutHeightMm
        );
        const minLong = Math.max(
          settings.minOffcutWidthMm,
          settings.minOffcutHeightMm
        );
        if (
          Math.min(o.width, o.height) + GEOM_EPS < minShort ||
          Math.max(o.width, o.height) + GEOM_EPS < minLong ||
          o.width * o.height + GEOM_EPS < settings.minOffcutAreaM2 * 1_000_000
        ) {
          violations.push({
            sheetIndex: sheet.sheetIndex,
            code: 'OFFCUT_TOO_SMALL',
            message: `Salvaged offcut "${o.previewId}" (${o.width}x${o.height}) below minimum thresholds`,
          });
        }
      }

      // Disjoint + kerf from placed parts
      for (const p of sheet.placedParts) {
        const rp: Rect = { x: p.x, y: p.y, w: p.width, h: p.height };
        if (rectsOverlapStrict(ro, rp) || (K > 0 && !rectsRespectKerf(ro, rp, K))) {
          violations.push({
            sheetIndex: sheet.sheetIndex,
            code: 'OFFCUT_PART_OVERLAP',
            message: `Salvaged offcut "${o.previewId}" overlaps or violates kerf with part "${p.label}"`,
          });
        }
      }

      // Disjoint + kerf from other salvaged offcuts
      for (let j = i + 1; j < sheet.salvagedOffcuts.length; j++) {
        const o2 = sheet.salvagedOffcuts[j];
        const ro2: Rect = { x: o2.x, y: o2.y, w: o2.width, h: o2.height };
        if (
          rectsOverlapStrict(ro, ro2) ||
          (K > 0 && !rectsRespectKerf(ro, ro2, K))
        ) {
          violations.push({
            sheetIndex: sheet.sheetIndex,
            code: 'OFFCUT_OVERLAP',
            message: `Salvaged offcuts "${o.previewId}" and "${o2.previewId}" overlap or violate kerf`,
          });
        }
      }
    }

    // 3. Exact area conservation check
    const sumArea =
      sheet.partsAreaMm2 +
      sheet.salvagedAreaMm2 +
      sheet.kerfAreaMm2 +
      sheet.unrecoverableScrapAreaMm2;
    const err = Math.abs(sumArea - sheet.stockAreaMm2);
    if (err > maxAreaErrorMm2) maxAreaErrorMm2 = err;
    if (err > 1e-2) {
      violations.push({
        sheetIndex: sheet.sheetIndex,
        code: 'AREA_CONSERVATION',
        message: `Sheet #${sheet.sheetIndex + 1} area conservation error: ${err.toFixed(4)} mm²`,
      });
    }
  }

  // 4. Verify all expected part quantities are placed
  for (const [partId, expQty] of expectedCounts.entries()) {
    const got = placedCounts.get(partId) ?? 0;
    if (got !== expQty) {
      violations.push({
        sheetIndex: -1,
        code: 'MISSING_PART',
        message: `Part "${partId}" expected qty ${expQty}, placed ${got}`,
      });
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    totalPartsExpected,
    totalPartsPlaced,
    maxAreaErrorMm2,
  };
}
