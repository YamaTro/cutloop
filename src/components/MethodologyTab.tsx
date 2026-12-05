import React from 'react';
import { EPA_WARM_URL, UK_DESNZ_URL } from '../data/materials';
import type { CarbonScenario, MaterialSpec } from '../types/cutloop';

interface MethodologyTabProps {
  materials: MaterialSpec[];
  carbonScenario: CarbonScenario;
  onChangeScenario: (scenario: CarbonScenario) => void;
}

export const MethodologyTab: React.FC<MethodologyTabProps> = ({
  materials,
  carbonScenario,
  onChangeScenario,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Uncertainty Band Selector + Formulas */}
      <div className="method-grid">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Audited physical &amp; carbon formulas</h2>
            <div className="scenario-switch" role="group" aria-label="Select uncertainty band">
              <span className="scenario-label">Active band</span>
              {(['low', 'central', 'high'] as CarbonScenario[]).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  className={`scenario-btn ${carbonScenario === sc ? 'active' : ''}`}
                  onClick={() => onChangeScenario(sc)}
                  aria-pressed={carbonScenario === sc}
                >
                  {sc[0].toUpperCase() + sc.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="panel-body">
            <p style={{ marginTop: 0, color: 'var(--ink-secondary)' }}>
              Every environmental figure in CutLoop starts from deterministic 2D
              sheet geometry verified at runtime before any carbon factor is applied.
            </p>

            <strong>1. Exact conservation of sheet area (per sheet)</strong>
            <div className="formula-box">
              A_stock = A_parts + A_salvaged_offcuts + A_kerf + A_unrecoverable_scrap
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
              Checked on every solved layout by an automated geometry verifier: zero
              part overlaps, strict boundary containment, saw/laser kerf clearance,
              and exact area conservation within 0.01 mm².
            </p>

            <strong>2. Sheet &amp; waste mass</strong>
            <div className="formula-box">
              mass_kg = (area_mm2 / 1,000,000) × (thickness_mm / 1,000) × density_kg_per_m3
            </div>

            <strong>3. Total CO₂e avoided (source reduction + landfill avoidance)</strong>
            <div className="formula-box">
              CO2e_total(band) = (Δvirgin_mass_kg × EF_production[band]) + (Δwaste_diverted_kg × EF_landfill)
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginBottom: 0 }}>
              <strong>Low / Central / High</strong> bands reflect documented upstream
              variation (mill grid mix, resin content, primary vs. secondary recycled
              aluminum ingot share) so results never rely on an optimistic single-point
              claim.
            </p>
          </div>
        </section>

        {/* Honest Limitations & Algorithm Attribution */}
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Scope &amp; honest limitations</h2>
          </div>
          <div className="panel-body">
            <ul className="limitations-list" style={{ marginTop: 0 }}>
              <li>
                <strong>Physical offcut discipline required:</strong> Circular savings
                depend on workshop users physically tagging, shelving, and checking the
                Offcut Ledger before opening virgin stock. CutLoop mitigates this with
                printable SVG Scrap Labels, but cannot enforce rack habits.
              </li>
              <li>
                <strong>Rectangular stock &amp; offcut approximation:</strong> Parts and
                salvaged remnants are modeled as axis-aligned rectangles. Irregular
                nesting (polygons/CNC contours) is out of scope in v1.
              </li>
              <li>
                <strong>Excludes transport &amp; machine electricity:</strong> Carbon
                accounting covers cradle-to-gate material production and avoided
                landfill disposal only; delivery freight and saw/laser runtime kWh are
                excluded.
              </li>
              <li>
                <strong>Synthetic benchmark queues:</strong> The three Multi-Job
                Simulator queues are authored synthetic scenarios representing realistic
                makerspace, woodshop, and studio workloads — not metered factory logs.
              </li>
              <li>
                <strong>Algorithm credit:</strong> Packing solvers are implemented from
                scratch in TypeScript following textbook 2D bin-packing literature —
                Jukka Jylänki (2010), <em>A Thousand Ways to Pack the Bin</em> (MaxRects
                BSSF/BAF/BLSF and Guillotine SAS/LAS heuristics).
              </li>
            </ul>
          </div>
        </section>
      </div>

      {/* Material Emission Factors Table */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Openly licensed material &amp; emission factor library
            </h2>
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Primary sources:{' '}
              <a href={EPA_WARM_URL} target="_blank" rel="noreferrer">
                US EPA WARM v16 (Dec 2023, US Federal Public Domain)
              </a>{' '}
              &amp;{' '}
              <a href={UK_DESNZ_URL} target="_blank" rel="noreferrer">
                UK DESNZ / DEFRA GHG Conversion Factors 2024 (OGL v3.0)
              </a>
              . No commercial or restricted datasets are bundled.
            </div>
          </div>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Material</th>
                <th className="align-right">Default stock</th>
                <th className="align-right">Kerf</th>
                <th className="align-right">Density</th>
                <th className="align-right">Production CO₂e (Low / Central / High)</th>
                <th className="align-right">Landfill avoided</th>
                <th>Citation &amp; table reference</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((m) => (
                <tr key={m.id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{m.name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }} className="mono">
                      Prefix: {m.shortCode}
                    </div>
                  </td>
                  <td className="align-right num">
                    {m.defaultSheetW}×{m.defaultSheetH} mm
                  </td>
                  <td className="align-right num">{m.defaultKerfMm} mm</td>
                  <td className="align-right num">{m.densityKgPerM3} kg/m³</td>
                  <td className="align-right num">
                    <span
                      style={{
                        fontWeight: carbonScenario === 'low' ? 800 : 400,
                        color:
                          carbonScenario === 'low'
                            ? 'var(--offcut-emerald)'
                            : 'var(--ink-secondary)',
                      }}
                    >
                      {m.co2eKgPerKg.low.toFixed(2)}
                    </span>
                    {' / '}
                    <span
                      style={{
                        fontWeight: carbonScenario === 'central' ? 800 : 400,
                        color:
                          carbonScenario === 'central'
                            ? 'var(--offcut-emerald)'
                            : 'var(--ink-primary)',
                      }}
                    >
                      {m.co2eKgPerKg.central.toFixed(2)}
                    </span>
                    {' / '}
                    <span
                      style={{
                        fontWeight: carbonScenario === 'high' ? 800 : 400,
                        color:
                          carbonScenario === 'high'
                            ? 'var(--offcut-emerald)'
                            : 'var(--ink-secondary)',
                      }}
                    >
                      {m.co2eKgPerKg.high.toFixed(2)}
                    </span>{' '}
                    kg/kg
                  </td>
                  <td className="align-right num">
                    {m.landfillAvoidanceCo2eKgPerKg.toFixed(2)} kg/kg
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--ink-secondary)', maxWidth: 340 }}>
                    <div style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>
                      {m.sourceCitation}
                    </div>
                    <div>{m.sourceTableRef}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
