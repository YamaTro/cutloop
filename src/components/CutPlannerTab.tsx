import React, { useEffect, useState } from 'react';
import { DEMO_JOB_PRESETS } from '../state/seed';
import type {
  CarbonScenario,
  CommittedJobRecord,
  CutJobSpec,
  MaterialSpec,
  OffcutRecord,
  PackingMode,
  PartSpec,
  SaveASheetAnalysis,
  SaveASheetProposal,
  ThreeWayComparison,
} from '../types/cutloop';
import {
  buildCutSheetSvg,
  buildJobAuditCsv,
  buildJobAuditJson,
  parsePartsCsv,
  triggerDownload,
} from '../utils/exports';
import { SheetSvgViewer } from './SheetSvgViewer';

interface CutPlannerTabProps {
  job: CutJobSpec;
  materials: MaterialSpec[];
  activeMaterial: MaterialSpec;
  compatibleOffcutsCount: number;
  allOffcuts: OffcutRecord[];
  comparison: ThreeWayComparison;
  advisor: SaveASheetAnalysis;
  carbonScenario: CarbonScenario;
  committedJobs: CommittedJobRecord[];
  viewMode: PackingMode;
  onSelectViewMode: (mode: PackingMode) => void;
  onUpdateJob: (nextJob: CutJobSpec) => void;
  onOptimizeClick: () => void;
  onCommitCut: () => void;
  onApplyProposal: (proposal: SaveASheetProposal) => void;
  onLoadPreset: (presetJob: CutJobSpec) => void;
  onNotify: (msg: string, tone?: 'emerald' | 'amber') => void;
}

export function roundKerfMm(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(0, Math.min(25, value));
  return Math.round(clamped * 10) / 10;
}

export function formatKerfMm(value: number): string {
  return String(roundKerfMm(value));
}

export const CutPlannerTab: React.FC<CutPlannerTabProps> = ({
  job,
  materials,
  activeMaterial,
  compatibleOffcutsCount,
  comparison,
  advisor,
  carbonScenario,
  committedJobs,
  viewMode,
  onSelectViewMode,
  onUpdateJob,
  onOptimizeClick,
  onCommitCut,
  onApplyProposal,
  onLoadPreset,
  onNotify,
}) => {
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [kerfDraft, setKerfDraft] = useState<string>(() => formatKerfMm(job.kerfMm));
  const [isKerfFocused, setIsKerfFocused] = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);

  useEffect(() => {
    if (!isKerfFocused) {
      setKerfDraft(formatKerfMm(job.kerfMm));
    }
  }, [job.kerfMm, isKerfFocused]);
  const [csvDraft, setCsvDraft] = useState(
    'name,width,height,qty,grainLocked,trimmable\nDeck Panel,900,520,2,true,true\nSide Rail,680,340,2,false,true'
  );
  const [csvErrors, setCsvErrors] = useState<string[]>([]);

  const displayedResult =
    viewMode === 'naive'
      ? comparison.naive
      : viewMode === 'nested_virgin'
        ? comparison.nestedVirgin
        : comparison.cutloop;

  const hasOversized = comparison.cutloop.oversizedParts.length > 0;
  const totalPartInstances = job.parts.reduce((s, p) => s + Math.max(0, p.qty), 0);

  const handleMaterialChange = (materialId: string) => {
    const mat = materials.find((m) => m.id === materialId);
    if (!mat) return;
    onUpdateJob({
      ...job,
      materialId: mat.id,
      sheetWidthMm: mat.defaultSheetW,
      sheetHeightMm: mat.defaultSheetH,
      kerfMm: mat.defaultKerfMm,
    });
  };

  const handlePartField = <K extends keyof PartSpec>(
    partId: string,
    field: K,
    value: PartSpec[K]
  ) => {
    onUpdateJob({
      ...job,
      parts: job.parts.map((p) => (p.id === partId ? { ...p, [field]: value } : p)),
    });
  };

  const handleAddPart = () => {
    const id = `part-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    onUpdateJob({
      ...job,
      parts: [
        ...job.parts,
        {
          id,
          label: `Part ${job.parts.length + 1}`,
          widthMm: 500,
          heightMm: 350,
          qty: 1,
          grainLocked: false,
          trimmable: true,
        },
      ],
    });
  };

  const handleDeletePart = (partId: string) => {
    onUpdateJob({
      ...job,
      parts: job.parts.filter((p) => p.id !== partId),
    });
  };

  const handleImportCsv = () => {
    const parsed = parsePartsCsv(csvDraft);
    setCsvErrors(parsed.errors);
    if (parsed.parts.length > 0) {
      onUpdateJob({
        ...job,
        parts: [...job.parts, ...parsed.parts],
      });
      onNotify(`Imported ${parsed.parts.length} part row(s) from CSV.`, 'emerald');
      if (parsed.errors.length === 0) {
        setShowCsvImport(false);
      }
    }
  };

  const handleExportSvg = () => {
    const svg = buildCutSheetSvg({
      job,
      material: activeMaterial,
      result: displayedResult,
      comparison,
      scenario: carbonScenario,
    });
    const slug = job.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36);
    triggerDownload(`cutloop-plan-${slug || 'job'}-${viewMode}.svg`, svg, 'image/svg+xml');
    onNotify('Exported printable SVG cut plan.', 'emerald');
  };

  const handleExportCsv = () => {
    const csv = buildJobAuditCsv({
      job,
      material: activeMaterial,
      comparison,
      scenario: carbonScenario,
    });
    const slug = job.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36);
    triggerDownload(`cutloop-audit-${slug || 'job'}.csv`, csv, 'text/csv');
    onNotify('Exported environmental audit CSV.', 'emerald');
  };

  const handleExportJson = () => {
    const json = buildJobAuditJson({
      job,
      material: activeMaterial,
      comparison,
      scenario: carbonScenario,
    });
    const slug = job.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36);
    triggerDownload(`cutloop-audit-${slug || 'job'}.json`, json, 'application/json');
    onNotify('Exported structured audit JSON.', 'emerald');
  };

  return (
    <div className="planner-grid">
      {/* LEFT COLUMN: Job Setup & Parts Table */}
      <div className="planner-left">
        <section className="panel" aria-label="Job and stock setup">
          <div className="panel-header">
            <h2 className="panel-title">Job &amp; sheet stock</h2>
            <select
              className="select"
              style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }}
              aria-label="Load demo job preset"
              value=""
              onChange={(e) => {
                const preset = DEMO_JOB_PRESETS.find((p) => p.id === e.target.value);
                if (preset) {
                  onLoadPreset({
                    ...preset.job,
                    parts: preset.job.parts.map((pt) => ({ ...pt })),
                  });
                }
              }}
            >
              <option value="" disabled>
                Load sample job…
              </option>
              {DEMO_JOB_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="field">
              <label htmlFor="job-name-input">Job name</label>
              <input
                id="job-name-input"
                type="text"
                className="input"
                value={job.name}
                onChange={(e) => onUpdateJob({ ...job, name: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="material-select">
                Material ({compatibleOffcutsCount} matching offcut
                {compatibleOffcutsCount === 1 ? '' : 's'} in ledger)
              </label>
              <select
                id="material-select"
                className="select"
                value={job.materialId}
                onChange={(e) => handleMaterialChange(e.target.value)}
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {m.co2eKgPerKg[carbonScenario].toFixed(2)} kg CO₂e/kg
                  </option>
                ))}
              </select>
            </div>

            <div className="form-row-3">
              <div className="field">
                <label htmlFor="sheet-w-input">Sheet W (mm)</label>
                <input
                  id="sheet-w-input"
                  type="number"
                  min={200}
                  max={6000}
                  step={10}
                  className="input num"
                  value={job.sheetWidthMm}
                  onChange={(e) =>
                    onUpdateJob({
                      ...job,
                      sheetWidthMm: Math.max(100, Number(e.target.value) || 100),
                    })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="sheet-h-input">Sheet H (mm)</label>
                <input
                  id="sheet-h-input"
                  type="number"
                  min={200}
                  max={6000}
                  step={10}
                  className="input num"
                  value={job.sheetHeightMm}
                  onChange={(e) =>
                    onUpdateJob({
                      ...job,
                      sheetHeightMm: Math.max(100, Number(e.target.value) || 100),
                    })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="kerf-input">Kerf (mm)</label>
                <input
                  id="kerf-input"
                  type="text"
                  inputMode="decimal"
                  className="input num"
                  value={kerfDraft}
                  onFocus={() => setIsKerfFocused(true)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setKerfDraft(raw);
                    const trimmed = raw.trim();
                    if (trimmed === '' || trimmed.endsWith('.')) return;
                    const parsed = Number(trimmed);
                    if (Number.isFinite(parsed) && parsed >= 0) {
                      onUpdateJob({
                        ...job,
                        kerfMm: roundKerfMm(parsed),
                      });
                    }
                  }}
                  onBlur={() => {
                    setIsKerfFocused(false);
                    const trimmed = kerfDraft.trim();
                    const parsed = Number(trimmed);
                    if (trimmed !== '' && Number.isFinite(parsed) && parsed >= 0) {
                      const clean = roundKerfMm(parsed);
                      onUpdateJob({ ...job, kerfMm: clean });
                      setKerfDraft(formatKerfMm(clean));
                    } else {
                      setKerfDraft(formatKerfMm(job.kerfMm));
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      const delta = e.key === 'ArrowUp' ? 0.1 : -0.1;
                      const next = roundKerfMm(job.kerfMm + delta);
                      onUpdateJob({ ...job, kerfMm: next });
                      setKerfDraft(formatKerfMm(next));
                    }
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Parts List Panel */}
        <section className="panel" aria-label="Parts list">
          <div className="panel-header">
            <h2 className="panel-title">
              Parts list <span className="num" style={{ color: 'var(--ink-muted)', fontWeight: 500 }}>({totalPartInstances} pcs)</span>
            </h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowCsvImport((v) => !v)}
              >
                {showCsvImport ? 'Close CSV' : 'Import CSV'}
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={handleAddPart}>
                + Add part
              </button>
            </div>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {showCsvImport && (
              <div className="csv-drawer">
                <label htmlFor="csv-parts-input" style={{ fontSize: 12, fontWeight: 600 }}>
                  Paste CSV rows (name,width,height,qty,grainLocked,trimmable)
                </label>
                <textarea
                  id="csv-parts-input"
                  rows={4}
                  className="textarea mono"
                  style={{ fontSize: 12 }}
                  value={csvDraft}
                  onChange={(e) => setCsvDraft(e.target.value)}
                />
                {csvErrors.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--scrap-crimson)' }}>
                    {csvErrors.join(' ')}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowCsvImport(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={handleImportCsv}
                  >
                    Append parts
                  </button>
                </div>
              </div>
            )}

            <div className="parts-table-wrap">
              <table className="parts-table">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th className="parts-col-dim">W mm</th>
                    <th className="parts-col-dim">H mm</th>
                    <th className="parts-col-qty">Qty</th>
                    <th className="parts-col-toggle" title="Lock grain orientation (disable 90° rotation)">Grain</th>
                    <th className="parts-col-toggle" title="Allow Save-a-Sheet advisor to suggest <=4% trim">Trim</th>
                    <th className="parts-col-action" />
                  </tr>
                </thead>
                <tbody>
                  {job.parts.map((part) => (
                    <tr
                      key={part.id}
                      className={hoveredPartId === part.id ? 'highlighted' : ''}
                      onMouseEnter={() => setHoveredPartId(part.id)}
                      onMouseLeave={() => setHoveredPartId(null)}
                    >
                      <td>
                        <input
                          type="text"
                          className="input input-compact parts-input-label"
                          aria-label={`Label for ${part.label}`}
                          value={part.label}
                          onChange={(e) => handlePartField(part.id, 'label', e.target.value)}
                        />
                      </td>
                      <td className="parts-col-dim">
                        <input
                          type="number"
                          min={10}
                          max={6000}
                          className="input input-compact num parts-input-dim"
                          aria-label={`Width mm for ${part.label}`}
                          value={part.widthMm}
                          onChange={(e) =>
                            handlePartField(
                              part.id,
                              'widthMm',
                              Math.max(1, Number(e.target.value) || 1)
                            )
                          }
                        />
                      </td>
                      <td className="parts-col-dim">
                        <input
                          type="number"
                          min={10}
                          max={6000}
                          className="input input-compact num parts-input-dim"
                          aria-label={`Height mm for ${part.label}`}
                          value={part.heightMm}
                          onChange={(e) =>
                            handlePartField(
                              part.id,
                              'heightMm',
                              Math.max(1, Number(e.target.value) || 1)
                            )
                          }
                        />
                      </td>
                      <td className="parts-col-qty">
                        <input
                          type="number"
                          min={1}
                          max={200}
                          className="input input-compact num parts-input-qty"
                          aria-label={`Quantity for ${part.label}`}
                          value={part.qty}
                          onChange={(e) =>
                            handlePartField(
                              part.id,
                              'qty',
                              Math.max(1, Math.floor(Number(e.target.value) || 1))
                            )
                          }
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`icon-toggle ${part.grainLocked ? 'on' : ''}`}
                          onClick={() =>
                            handlePartField(part.id, 'grainLocked', !part.grainLocked)
                          }
                          aria-pressed={part.grainLocked}
                          title={
                            part.grainLocked
                              ? 'Grain locked (no 90° rotation)'
                              : 'Rotation allowed (0° or 90°)'
                          }
                        >
                          {part.grainLocked ? 'Lock' : 'Free'}
                        </button>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`icon-toggle ${part.trimmable ? 'trim-on' : ''}`}
                          onClick={() =>
                            handlePartField(part.id, 'trimmable', !part.trimmable)
                          }
                          aria-pressed={part.trimmable}
                          title={
                            part.trimmable
                              ? 'Non-critical dimension (eligible for <=4% Save-a-Sheet trim)'
                              : 'Fixed dimension (excluded from Save-a-Sheet trims)'
                          }
                        >
                          {part.trimmable ? 'Yes' : 'No'}
                        </button>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost-danger"
                          aria-label={`Remove ${part.label}`}
                          onClick={() => handleDeletePart(part.id)}
                          disabled={job.parts.length <= 1}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Primary Actions */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onOptimizeClick}
                disabled={hasOversized || totalPartInstances === 0}
              >
                Optimize with CutLoop
              </button>
              <button
                type="button"
                className="btn btn-emerald"
                onClick={onCommitCut}
                disabled={hasOversized || totalPartInstances === 0 || !comparison.cutloop.verification.valid}
                title="Consume reused offcuts, add newly salvaged offcuts to ledger, and record audited savings"
              >
                Commit Cut to Ledger
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleExportSvg}
                disabled={displayedResult.sheets.length === 0}
              >
                Export SVG Plan
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleExportCsv}
                disabled={hasOversized}
              >
                Export Audit CSV
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleExportJson}
                disabled={hasOversized}
              >
                Export Audit JSON
              </button>
            </div>
          </div>
        </section>

        {/* Recent Committed History Compact List */}
        {committedJobs.length > 0 && (
          <section className="panel" aria-label="Committed workshop jobs">
            <div className="panel-header">
              <h2 className="panel-title">Committed job ledger ({committedJobs.length})</h2>
            </div>
            <div className="panel-body" style={{ padding: '8px 14px' }}>
              {committedJobs.slice(0, 4).map((cj) => (
                <div
                  key={cj.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 0',
                    borderBottom: '1px solid #eef2f6',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {cj.name}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }} className="num">
                      {cj.cutloopResult.virginSheets} virgin ·{' '}
                      {cj.cutloopResult.offcutsConsumedIds.length} reused ·{' '}
                      +{cj.cutloopResult.offcutsCreatedIds.length} salvaged
                    </div>
                  </div>
                  <span className="badge badge-emerald num">
                    −{cj.cutloopResult.co2eSavedKg[carbonScenario].toFixed(1)} kg CO₂e
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* RIGHT COLUMN: 3-Way Comparator, Save-a-Sheet Banner, Interactive SVG Viewer */}
      <div className="planner-right">
        {hasOversized && (
          <div className="error-banner" role="alert">
            <strong>Oversized part rejected:</strong>{' '}
            {comparison.cutloop.oversizedParts
              .map((err) => `${err.label} (${err.widthMm}×${err.heightMm} mm) — ${err.reason}`)
              .join(' | ')}
          </div>
        )}

        {/* 3-Way Baseline KPI Comparator (click any card to inspect its cut plan) */}
        <section aria-label="3-way baseline comparison">
          <div className="comparator-grid">
            <button
              type="button"
              className={`baseline-card naive-card ${viewMode === 'naive' ? 'active' : ''}`}
              onClick={() => onSelectViewMode('naive')}
              aria-pressed={viewMode === 'naive'}
            >
              <div className="baseline-top">
                <span className="baseline-title">1. Naive Strip Layout</span>
                <span className="badge badge-red">Baseline</span>
              </div>
              <div className="baseline-sheets num">
                {comparison.naive.virginSheetsUsed}
                <span>virgin sheet{comparison.naive.virginSheetsUsed === 1 ? '' : 's'}</span>
              </div>
              <div className="baseline-meta num">
                <span>Waste: <strong>{comparison.naive.grossWastePct.toFixed(1)}%</strong></span>
                <span>Mass: {comparison.naive.virginMassKg.toFixed(1)} kg</span>
              </div>
            </button>

            <button
              type="button"
              className={`baseline-card ${viewMode === 'nested_virgin' ? 'active' : ''}`}
              onClick={() => onSelectViewMode('nested_virgin')}
              aria-pressed={viewMode === 'nested_virgin'}
            >
              <div className="baseline-top">
                <span className="baseline-title">2. Nested Virgin-Only</span>
                <span className="badge badge-blue">2D Nesting</span>
              </div>
              <div className="baseline-sheets num">
                {comparison.nestedVirgin.virginSheetsUsed}
                <span>virgin sheet{comparison.nestedVirgin.virginSheetsUsed === 1 ? '' : 's'}</span>
              </div>
              <div className="baseline-meta num">
                <span>Waste: <strong>{comparison.nestedVirgin.grossWastePct.toFixed(1)}%</strong></span>
                <span>Mass: {comparison.nestedVirgin.virginMassKg.toFixed(1)} kg</span>
              </div>
            </button>

            <button
              type="button"
              className={`baseline-card cutloop-card ${viewMode === 'cutloop' ? 'active' : ''}`}
              onClick={() => onSelectViewMode('cutloop')}
              aria-pressed={viewMode === 'cutloop'}
            >
              <div className="baseline-top">
                <span className="baseline-title">3. CutLoop Circular</span>
                <span className="badge badge-emerald num">
                  −{comparison.virginSheetsSavedVsNaive} sheet{comparison.virginSheetsSavedVsNaive === 1 ? '' : 's'}
                </span>
              </div>
              <div className="baseline-sheets num" style={{ color: 'var(--offcut-emerald)' }}>
                {comparison.cutloop.virginSheetsUsed}
                <span>
                  virgin + {comparison.cutloop.offcutsUsedIds.length} offcut
                  {comparison.cutloop.offcutsUsedIds.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="baseline-meta num">
                <span>
                  Net waste: <strong>{comparison.cutloop.netWastePct.toFixed(1)}%</strong>
                </span>
                <span style={{ color: 'var(--offcut-emerald)', fontWeight: 700 }}>
                  −{comparison.totalCo2eSavedVsNaiveKg[carbonScenario].toFixed(1)} kg CO₂e
                </span>
              </div>
            </button>
          </div>
        </section>

        {/* Save-a-Sheet Sensitivity Advisor Banner */}
        {advisor.triggered && advisor.proposals.length > 0 && (
          <section className="advisor-banner" aria-label="Save-a-Sheet Sensitivity Advisor">
            <div className="advisor-header">
              <div>
                <h3 className="advisor-title">
                  Save-a-Sheet Advisor — Tail virgin sheet is only{' '}
                  <span className="num">
                    {advisor.tailSheetUtilizationPct?.toFixed(1)}%
                  </span>{' '}
                  filled
                </h3>
                <div style={{ fontSize: 12.5, color: '#92400e' }}>
                  Eliminate an entire virgin sheet with one small tweak (evaluated in{' '}
                  <span className="num">{advisor.elapsedMs.toFixed(1)} ms</span>):
                </div>
              </div>
              <span className="badge badge-amber">1-Click Sheet Elimination</span>
            </div>

            <div className="advisor-proposal-list">
              {advisor.proposals.map((prop) => (
                <div key={prop.id} className="advisor-proposal">
                  <div className="advisor-proposal-copy">
                    <span className="advisor-proposal-title">{prop.title}</span>
                    <span className="advisor-proposal-desc">
                      {prop.summary} Saves{' '}
                      <strong className="num">
                        {prop.virginSheetsSaved} virgin sheet ({prop.massSavedKg.toFixed(1)} kg,{' '}
                        {prop.co2eSavedKg[carbonScenario].toFixed(1)} kg CO₂e)
                      </strong>
                      .
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-amber btn-sm"
                    onClick={() => onApplyProposal(prop)}
                  >
                    Apply &amp; Re-pack
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Interactive SVG Cut-Sheet Viewer */}
        <SheetSvgViewer
          result={displayedResult}
          hoveredPartId={hoveredPartId}
          onHoverPart={setHoveredPartId}
        />
      </div>
    </div>
  );
};
