import React from 'react';
import type { CarbonScenario } from '../types/cutloop';

export type ActiveTab = 'planner' | 'ledger' | 'simulator' | 'methodology';

export interface RibbonMetrics {
  virginSheetsSaved: number;
  wasteAvoidedKg: number;
  co2eSavedKg: number;
  overallUtilizationPct: number;
  committedJobCount: number;
  activeJobSheetsSaved: number;
}

interface HeaderRibbonProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  availableOffcutsCount: number;
  carbonScenario: CarbonScenario;
  onChangeScenario: (scenario: CarbonScenario) => void;
  onResetDemo: () => void;
  metrics: RibbonMetrics;
}

export const HeaderRibbon: React.FC<HeaderRibbonProps> = ({
  activeTab,
  onSelectTab,
  availableOffcutsCount,
  carbonScenario,
  onChangeScenario,
  onResetDemo,
  metrics,
}) => {
  return (
    <>
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand-lockup">
            <svg
              width="32"
              height="32"
              viewBox="0 0 32 32"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <rect width="32" height="32" rx="6" fill="#0F172A" />
              <rect x="4" y="4" width="14" height="15" rx="1.5" fill="#2563EB" />
              <rect x="20" y="4" width="8" height="24" rx="1.5" fill="#10B981" />
              <rect x="4" y="21" width="14" height="7" rx="1.5" fill="#60A5FA" />
            </svg>
            <div>
              <span className="brand-name">CutLoop</span>
              <span className="brand-sub">
                Circular 2D sheet optimizer &amp; offcut ledger
              </span>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Workspace sections">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'planner' ? 'active' : ''}`}
              onClick={() => onSelectTab('planner')}
              aria-current={activeTab === 'planner' ? 'page' : undefined}
            >
              Cut Planner
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'ledger' ? 'active' : ''}`}
              onClick={() => onSelectTab('ledger')}
              aria-current={activeTab === 'ledger' ? 'page' : undefined}
            >
              Offcut Ledger
              <span className="tab-count num">{availableOffcutsCount}</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'simulator' ? 'active' : ''}`}
              onClick={() => onSelectTab('simulator')}
              aria-current={activeTab === 'simulator' ? 'page' : undefined}
            >
              Multi-Job Simulator
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'methodology' ? 'active' : ''}`}
              onClick={() => onSelectTab('methodology')}
              aria-current={activeTab === 'methodology' ? 'page' : undefined}
            >
              Methodology
            </button>
          </nav>

          <div className="header-controls">
            <div
              className="scenario-switch"
              role="group"
              aria-label="Carbon factor uncertainty band"
            >
              <span className="scenario-label">CO₂e band</span>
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
            <button
              type="button"
              className="btn btn-sm"
              onClick={onResetDemo}
              title="Restore preloaded workshop ledger and sample robotics cart job"
            >
              Reset to Demo State
            </button>
          </div>
        </div>
      </header>

      <section className="impact-ribbon" aria-label="Live environmental impact">
        <div className="impact-ribbon-inner">
          <div className="ribbon-metric">
            <span className="ribbon-metric-label">Virgin sheets saved</span>
            <span className="ribbon-metric-value emerald num">
              {metrics.virginSheetsSaved} sheets
            </span>
            <span className="ribbon-metric-sub num">
              {metrics.committedJobCount} committed + {metrics.activeJobSheetsSaved}{' '}
              in active job (vs naive)
            </span>
          </div>

          <div className="ribbon-metric">
            <span className="ribbon-metric-label">Material waste avoided</span>
            <span className="ribbon-metric-value num">
              {metrics.wasteAvoidedKg.toFixed(1)} kg
            </span>
            <span className="ribbon-metric-sub">
              Kept out of workshop dumpster &amp; landfill
            </span>
          </div>

          <div className="ribbon-metric">
            <span className="ribbon-metric-label">
              Embodied CO₂e saved ({carbonScenario})
            </span>
            <span className="ribbon-metric-value emerald num">
              {metrics.co2eSavedKg.toFixed(1)} kg CO₂e
            </span>
            <span className="ribbon-metric-sub">
              EPA WARM v16 + UK DESNZ 2024 factors
            </span>
          </div>

          <div className="ribbon-metric">
            <span className="ribbon-metric-label">
              Active circular yield
            </span>
            <span className="ribbon-metric-value num">
              {metrics.overallUtilizationPct.toFixed(1)}%
            </span>
            <span className="ribbon-metric-sub">
              Parts + cataloged reusable offcuts
            </span>
          </div>
        </div>
      </section>
    </>
  );
};
