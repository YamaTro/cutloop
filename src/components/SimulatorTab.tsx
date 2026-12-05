import React, { useMemo, useState } from 'react';
import { BENCHMARK_QUEUES } from '../data/queues';
import { runQueueSimulation } from '../engine/simulator';
import type {
  AppSettings,
  CarbonScenario,
  MaterialSpec,
  SimulatorRunResult,
} from '../types/cutloop';
import { buildSimulatorAuditCsv, triggerDownload } from '../utils/exports';

interface SimulatorTabProps {
  materials: MaterialSpec[];
  settings: AppSettings;
  carbonScenario: CarbonScenario;
  onNotify: (msg: string, tone?: 'emerald' | 'amber') => void;
}

export const SimulatorTab: React.FC<SimulatorTabProps> = ({
  materials,
  settings,
  carbonScenario,
  onNotify,
}) => {
  const [selectedQueueId, setSelectedQueueId] = useState<string>(
    BENCHMARK_QUEUES[0].id
  );
  const [runVersion, setRunVersion] = useState(0);

  const selectedQueue =
    BENCHMARK_QUEUES.find((q) => q.id === selectedQueueId) ?? BENCHMARK_QUEUES[0];

  const simResult: SimulatorRunResult = useMemo(() => {
    void runVersion;
    return runQueueSimulation(selectedQueue, materials, settings);
  }, [selectedQueue, materials, settings, runVersion]);

  const handleRunClick = () => {
    setRunVersion((v) => v + 1);
    onNotify(
      `Simulated ${selectedQueue.jobs.length} sequential jobs in ${simResult.elapsedMs.toFixed(1)} ms — ${simResult.totals.virginSheetsSavedVsNaive} virgin sheets saved.`,
      'emerald'
    );
  };

  const handleDownloadCsv = () => {
    const csv = buildSimulatorAuditCsv(selectedQueue, simResult, carbonScenario);
    triggerDownload(
      `cutloop-simulator-${selectedQueue.id}.csv`,
      csv,
      'text/csv'
    );
    onNotify('Downloaded full multi-job simulator audit CSV.', 'emerald');
  };

  const t = simResult.totals;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Synthetic Benchmark Notice + Actions */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 className="panel-title">Multi-Job Workshop Simulator</h2>
              <span className="badge badge-blue">Synthetic Benchmark Scenarios</span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--ink-secondary)', maxWidth: 820 }}>
              {selectedQueue.syntheticNotice} Each queue starts with an <strong>empty offcut ledger</strong> (zero free starter scraps), proving compounding circular savings across sequential jobs.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-emerald"
              onClick={handleRunClick}
            >
              Run Full Queue Simulation
            </button>
            <button type="button" className="btn" onClick={handleDownloadCsv}>
              Download Audit CSV
            </button>
          </div>
        </div>

        <div className="panel-body">
          <div className="queue-cards">
            {BENCHMARK_QUEUES.map((q) => (
              <button
                key={q.id}
                type="button"
                className={`queue-card ${q.id === selectedQueue.id ? 'selected' : ''}`}
                onClick={() => setSelectedQueueId(q.id)}
                aria-pressed={q.id === selectedQueue.id}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>{q.name}</strong>
                  <span className="badge badge-neutral num">{q.jobs.length} jobs</span>
                </div>
                <span style={{ fontSize: 12, color: 'var(--offcut-emerald)', fontWeight: 600 }}>
                  {q.subtitle}
                </span>
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
                  {q.description}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="sim-kpis">
        <div className="kpi-tile">
          <span className="kpi-tile-label">Virgin sheets consumed</span>
          <span className="kpi-tile-val emerald num">
            {t.cutloopVirginSheets} vs {t.naiveVirginSheets}
          </span>
          <span className="kpi-tile-sub num">
            −{t.virginSheetsSavedVsNaive} vs Naive (−{t.virginSheetReductionVsNaivePct.toFixed(1)}%) · −{t.virginSheetsSavedVsNested} vs Nested-Only
          </span>
        </div>

        <div className="kpi-tile">
          <span className="kpi-tile-label">Average unrecoverable waste</span>
          <span className="kpi-tile-val num">
            {t.avgCutloopNetWastePct.toFixed(1)}%
          </span>
          <span className="kpi-tile-sub num">
            Down from {t.avgNaiveWastePct.toFixed(1)}% (Naive) &amp; {t.avgNestedWastePct.toFixed(1)}% (Nested)
          </span>
        </div>

        <div className="kpi-tile">
          <span className="kpi-tile-label">Material waste diverted</span>
          <span className="kpi-tile-val num">
            {t.wasteDivertedVsNaiveKg.toFixed(1)} kg
          </span>
          <span className="kpi-tile-sub num">
            {t.totalOffcutsReused} offcuts reused · {t.endingLedgerOffcuts} still stocked
          </span>
        </div>

        <div className="kpi-tile">
          <span className="kpi-tile-label">
            Total CO₂e avoided ({carbonScenario})
          </span>
          <span className="kpi-tile-val emerald num">
            {t.totalCo2eSavedVsNaiveKg[carbonScenario].toFixed(1)} kg
          </span>
          <span className="kpi-tile-sub num">
            Range: {t.totalCo2eSavedVsNaiveKg.low.toFixed(1)} – {t.totalCo2eSavedVsNaiveKg.high.toFixed(1)} kg CO₂e
          </span>
        </div>
      </div>

      {/* Cumulative SVG Chart */}
      <section className="panel" aria-label="Cumulative virgin sheets comparison chart">
        <div className="panel-header">
          <h3 className="panel-title">
            Cumulative virgin sheets consumed across {t.totalJobs} sequential jobs
          </h3>
          <span className="num" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            Solved deterministically in {simResult.elapsedMs.toFixed(1)} ms
          </span>
        </div>
        <div className="panel-body">
          <CumulativeSheetsChart result={simResult} />
        </div>
      </section>

      {/* Step-by-Step Job Table */}
      <section className="panel" aria-label="Per-job simulation breakdown">
        <div className="panel-header">
          <h3 className="panel-title">Step-by-step job audit table</h3>
          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            All figures auditable via Download Audit CSV
          </span>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Job name</th>
                <th>Material</th>
                <th className="align-right">Naive</th>
                <th className="align-right">Nested</th>
                <th className="align-right">CutLoop</th>
                <th className="align-right">Offcuts reused</th>
                <th className="align-right">Ledger after</th>
                <th className="align-right">Waste % (N → CL)</th>
                <th className="align-right">CO₂e saved ({carbonScenario})</th>
              </tr>
            </thead>
            <tbody className="num">
              {simResult.steps.map((step) => (
                <tr key={step.jobId}>
                  <td>{step.stepIndex}</td>
                  <td style={{ fontWeight: 600 }}>{step.jobName}</td>
                  <td style={{ color: 'var(--ink-secondary)' }}>{step.materialName}</td>
                  <td className="align-right">{step.naiveVirginSheets}</td>
                  <td className="align-right">{step.nestedVirginSheets}</td>
                  <td
                    className="align-right"
                    style={{ fontWeight: 700, color: 'var(--offcut-emerald)' }}
                  >
                    {step.cutloopVirginSheets}
                  </td>
                  <td className="align-right">
                    {step.offcutsReusedCount > 0 ? (
                      <span className="badge badge-emerald">{step.offcutsReusedCount}</span>
                    ) : (
                      '0'
                    )}
                  </td>
                  <td className="align-right">{step.ledgerSizeAfter}</td>
                  <td className="align-right">
                    <span style={{ color: 'var(--scrap-crimson)' }}>
                      {step.naiveWastePct.toFixed(1)}%
                    </span>{' '}
                    →{' '}
                    <strong style={{ color: 'var(--offcut-emerald)' }}>
                      {step.cutloopNetWastePct.toFixed(1)}%
                    </strong>
                  </td>
                  <td className="align-right" style={{ fontWeight: 600 }}>
                    {step.co2eSavedVsNaiveKg[carbonScenario].toFixed(1)} kg
                  </td>
                </tr>
              ))}
              <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                <td colSpan={3}>Queue Total ({t.totalJobs} jobs)</td>
                <td className="align-right">{t.naiveVirginSheets}</td>
                <td className="align-right">{t.nestedVirginSheets}</td>
                <td className="align-right" style={{ color: 'var(--offcut-emerald)' }}>
                  {t.cutloopVirginSheets}
                </td>
                <td className="align-right">{t.totalOffcutsReused}</td>
                <td className="align-right">{t.endingLedgerOffcuts}</td>
                <td className="align-right">
                  {t.avgNaiveWastePct.toFixed(1)}% → {t.avgCutloopNetWastePct.toFixed(1)}%
                </td>
                <td className="align-right" style={{ color: 'var(--offcut-emerald)' }}>
                  {t.totalCo2eSavedVsNaiveKg[carbonScenario].toFixed(1)} kg
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

const CumulativeSheetsChart: React.FC<{ result: SimulatorRunResult }> = ({
  result,
}) => {
  const steps = result.steps;
  if (steps.length === 0) return null;

  const W = 860;
  const H = 260;
  const padL = 58;
  const padR = 148;
  const padT = 20;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxY = Math.max(
    4,
    Math.ceil(result.totals.naiveVirginSheets * 1.12)
  );
  const xFor = (idx: number) =>
    steps.length === 1 ? padL + plotW / 2 : padL + (idx / (steps.length - 1)) * plotW;
  const yFor = (val: number) => padT + plotH - (val / maxY) * plotH;

  const buildPath = (getter: (s: (typeof steps)[number]) => number) =>
    steps
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(getter(s)).toFixed(1)}`)
      .join(' ');

  const naivePath = buildPath((s) => s.cumNaiveSheets);
  const nestedPath = buildPath((s) => s.cumNestedSheets);
  const cutloopPath = buildPath((s) => s.cumCutloopSheets);

  // Shaded savings polygon between Naive and CutLoop
  const savingsArea = [
    ...steps.map((s, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(s.cumNaiveSheets).toFixed(1)}`),
    ...[...steps]
      .reverse()
      .map(
        (s, revIdx) =>
          `L ${xFor(steps.length - 1 - revIdx).toFixed(1)} ${yFor(s.cumCutloopSheets).toFixed(1)}`
      ),
    'Z',
  ].join(' ');

  const yTicks = 4;
  const tickValues = Array.from({ length: yTicks + 1 }, (_, i) =>
    Math.round((maxY * i) / yTicks)
  );
  const last = steps[steps.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
      role="img"
      aria-label={`Cumulative virgin sheets chart: Naive reaches ${last.cumNaiveSheets}, Nested reaches ${last.cumNestedSheets}, CutLoop reaches ${last.cumCutloopSheets}`}
    >
      {/* Gridlines */}
      {tickValues.map((v, idx) => {
        const y = yFor(v);
        return (
          <g key={idx}>
            <line
              x1={padL}
              y1={y}
              x2={padL + plotW}
              y2={y}
              stroke="#E2E8F0"
              strokeWidth="1"
            />
            <text
              x={padL - 8}
              y={y + 4}
              textAnchor="end"
              fill="#64748B"
              fontSize="11"
            >
              {v}
            </text>
          </g>
        );
      })}

      {/* X-axis labels */}
      {steps.map((s, i) => (
        <text
          key={s.jobId}
          x={xFor(i)}
          y={H - 12}
          textAnchor="middle"
          fill="#64748B"
          fontSize="11"
        >
          J{s.stepIndex}
        </text>
      ))}

      {/* Axis title */}
      <text
        x={14}
        y={padT + plotH / 2}
        textAnchor="middle"
        fill="#64748B"
        fontSize="11"
        transform={`rotate(-90 14 ${padT + plotH / 2})`}
      >
        Cumulative virgin sheets
      </text>

      {/* Shaded savings region */}
      <path d={savingsArea} fill="#10B981" fillOpacity="0.12" />

      {/* Series Lines */}
      <path
        d={naivePath}
        fill="none"
        stroke="#DC2626"
        strokeWidth="2.4"
        strokeDasharray="6,4"
      />
      <path d={nestedPath} fill="none" stroke="#2563EB" strokeWidth="2.2" />
      <path d={cutloopPath} fill="none" stroke="#059669" strokeWidth="3" />

      {/* Data points */}
      {steps.map((s, i) => (
        <g key={s.jobId}>
          <circle cx={xFor(i)} cy={yFor(s.cumNaiveSheets)} r="3.5" fill="#DC2626" />
          <circle cx={xFor(i)} cy={yFor(s.cumNestedSheets)} r="3.2" fill="#2563EB" />
          <circle cx={xFor(i)} cy={yFor(s.cumCutloopSheets)} r="4" fill="#059669" />
        </g>
      ))}

      {/* End callout labels */}
      <text
        x={padL + plotW + 10}
        y={yFor(last.cumNaiveSheets) + 4}
        fill="#DC2626"
        fontSize="12"
        fontWeight="700"
      >
        Naive: {last.cumNaiveSheets} sheets
      </text>
      <text
        x={padL + plotW + 10}
        y={yFor(last.cumNestedSheets) + 4}
        fill="#2563EB"
        fontSize="12"
        fontWeight="700"
      >
        Nested: {last.cumNestedSheets} sheets
      </text>
      <text
        x={padL + plotW + 10}
        y={yFor(last.cumCutloopSheets) + 4}
        fill="#047857"
        fontSize="12"
        fontWeight="800"
      >
        CutLoop: {last.cumCutloopSheets} sheets
      </text>
    </svg>
  );
};
