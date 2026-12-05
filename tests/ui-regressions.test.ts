import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  CutPlannerTab,
  formatKerfMm,
  roundKerfMm,
} from '../src/components/CutPlannerTab';
import { getMaterialById } from '../src/data/materials';
import { runSaveASheetAdvisor } from '../src/engine/advisor';
import { compareAllModes } from '../src/engine/allocator';
import { createDemoState } from '../src/state/seed';
import { commitCutJob } from '../src/state/storage';

describe('UI & workflow regressions (T-06b)', () => {
  it('Item 1: parts-list W/H/Qty columns have non-clipping widths and classes for 4-digit mm values', async () => {
    const fsSpec = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsSpec)) as {
      readFileSync: (p: URL, encoding: 'utf8') => string;
    };
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

    const dimColMatch = /\.parts-col-dim\s*\{[^}]*width:\s*(\d+)px/.exec(css);
    const dimInputMatch = /\.parts-input-dim\s*\{[^}]*min-width:\s*(\d+)px/.exec(css);
    const qtyColMatch = /\.parts-col-qty\s*\{[^}]*width:\s*(\d+)px/.exec(css);
    const qtyInputMatch = /\.parts-input-qty\s*\{[^}]*min-width:\s*(\d+)px/.exec(css);

    expect(dimColMatch).not.toBeNull();
    expect(Number(dimColMatch![1])).toBeGreaterThanOrEqual(70);
    expect(dimInputMatch).not.toBeNull();
    expect(Number(dimInputMatch![1])).toBeGreaterThanOrEqual(64);
    expect(qtyColMatch).not.toBeNull();
    expect(Number(qtyColMatch![1])).toBeGreaterThanOrEqual(48);
    expect(qtyInputMatch).not.toBeNull();
    expect(Number(qtyInputMatch![1])).toBeGreaterThanOrEqual(42);
    expect(css).toContain(".parts-table input[type='number']::-webkit-inner-spin-button");

    const demo = createDemoState();
    const mat = getMaterialById(demo.materials, demo.activeJob.materialId);
    const available = demo.offcuts.filter((o) => o.status === 'available');
    const comparison = compareAllModes({
      job: demo.activeJob,
      material: mat,
      availableOffcuts: available,
      settings: demo.settings,
      startOffcutCounter: demo.nextOffcutCounters[mat.shortCode],
    });
    const advisor = runSaveASheetAdvisor({
      job: demo.activeJob,
      material: mat,
      availableOffcuts: available,
      settings: demo.settings,
      currentResult: comparison.cutloop,
      startOffcutCounter: demo.nextOffcutCounters[mat.shortCode],
    });

    const html = renderToStaticMarkup(
      React.createElement(CutPlannerTab, {
        job: demo.activeJob,
        materials: demo.materials,
        activeMaterial: mat,
        compatibleOffcutsCount: available.filter((o) => o.materialId === mat.id).length,
        allOffcuts: demo.offcuts,
        comparison,
        advisor,
        carbonScenario: demo.settings.carbonScenario,
        committedJobs: demo.committedJobs,
        viewMode: 'cutloop',
        onSelectViewMode: () => {},
        onUpdateJob: () => {},
        onOptimizeClick: () => {},
        onCommitCut: () => {},
        onApplyProposal: () => {},
        onLoadPreset: () => {},
        onNotify: () => {},
      })
    );

    expect(html).toContain('class="parts-col-dim"');
    expect(html).toContain('class="parts-col-qty"');
    expect(html).toContain('parts-input-dim');
    expect(html).toContain('parts-input-qty');
    expect(html).toContain('value="1215"');
    expect(html).toContain('value="1120"');
    expect(html).toContain('value="1080"');
    // Kerf input renders clean decimal string without float32 spinbutton artifact
    expect(html).toContain('id="kerf-input"');
    expect(html).toContain('inputMode="decimal"');
    expect(html).toContain('value="3.2"');
  });

  it('Item 2: kerf rounding and formatting produce clean 1-decimal values without float drift', () => {
    expect(roundKerfMm(3.2)).toBe(3.2);
    expect(roundKerfMm(3.200000047683716)).toBe(3.2);
    expect(formatKerfMm(3.200000047683716)).toBe('3.2');
    expect(roundKerfMm(3.2 + 0.1)).toBe(3.3);
    expect(formatKerfMm(3.2 + 0.1)).toBe('3.3');
    expect(roundKerfMm(0.4)).toBe(0.4);
    expect(formatKerfMm(0.4)).toBe('0.4');
    expect(roundKerfMm(-5)).toBe(0);
    expect(roundKerfMm(40)).toBe(25);
  });

  it('Item 3: trimmed Robotics Cart leaves 0 remnants >=200x200mm on commit; subsequent re-solved preview remnants are salvaged when that run is committed', () => {
    const demo = createDemoState();
    const mat = getMaterialById(demo.materials, demo.activeJob.materialId);
    const avail0 = demo.offcuts.filter((o) => o.status === 'available');

    const comp0 = compareAllModes({
      job: demo.activeJob,
      material: mat,
      availableOffcuts: avail0,
      settings: demo.settings,
      startOffcutCounter: demo.nextOffcutCounters[mat.shortCode],
    });
    const adv = runSaveASheetAdvisor({
      job: demo.activeJob,
      material: mat,
      availableOffcuts: avail0,
      settings: demo.settings,
      currentResult: comp0.cutloop,
      startOffcutCounter: demo.nextOffcutCounters[mat.shortCode],
    });
    expect(adv.proposals.length).toBeGreaterThan(0);

    // Apply Save-a-Sheet trim
    const trimmedState = {
      ...demo,
      activeJob: {
        ...demo.activeJob,
        parts: adv.proposals[0].proposedParts.map((p) => ({ ...p })),
      },
    };
    const compTrimmed = compareAllModes({
      job: trimmedState.activeJob,
      material: mat,
      availableOffcuts: avail0,
      settings: trimmedState.settings,
      startOffcutCounter: trimmedState.nextOffcutCounters[mat.shortCode],
    });

    // Trimmed plan packs 3 offcuts + 1 virgin sheet tightly with 0 remnants >= 200x200 mm
    expect(compTrimmed.cutloop.virginSheetsUsed).toBe(1);
    expect(compTrimmed.cutloop.offcutsUsedIds).toHaveLength(3);
    expect(compTrimmed.cutloop.salvagedOffcutsCount).toBe(0);

    // Committing consumes 3 offcuts (7 -> 4 available) and adds 0 remnants
    const firstCommit = commitCutJob(trimmedState, compTrimmed, '2026-12-05T12:19:00Z');
    expect(firstCommit.consumedOffcutIds).toHaveLength(3);
    expect(firstCommit.createdOffcuts).toHaveLength(0);
    const availAfter1 = firstCommit.nextState.offcuts.filter((o) => o.status === 'available');
    expect(availAfter1).toHaveLength(4);

    // Re-solving against updated ledger produces a new uncommitted preview with 4 remnants >= 200x200 mm
    const compNextPreview = compareAllModes({
      job: firstCommit.nextState.activeJob,
      material: mat,
      availableOffcuts: availAfter1,
      settings: firstCommit.nextState.settings,
      startOffcutCounter: firstCommit.nextState.nextOffcutCounters[mat.shortCode],
    });
    expect(compNextPreview.cutloop.salvagedOffcutsCount).toBe(4);

    // Committing that second run catalogs all 4 salvaged remnants into the ledger
    const secondCommit = commitCutJob(
      firstCommit.nextState,
      compNextPreview,
      '2026-12-05T12:20:00Z'
    );
    expect(secondCommit.createdOffcuts).toHaveLength(4);
    expect(secondCommit.createdOffcuts.map((o) => o.id)).toEqual([
      'PLY18-004',
      'PLY18-005',
      'PLY18-006',
      'PLY18-007',
    ]);
  });
});
