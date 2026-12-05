import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CutPlannerTab } from './components/CutPlannerTab';
import { ActiveTab, HeaderRibbon, RibbonMetrics } from './components/HeaderRibbon';
import { MethodologyTab } from './components/MethodologyTab';
import { OffcutLedgerTab } from './components/OffcutLedgerTab';
import { SimulatorTab } from './components/SimulatorTab';
import { getMaterialById } from './data/materials';
import { runSaveASheetAdvisor } from './engine/advisor';
import { compareAllModes } from './engine/allocator';
import {
  addManualOffcut,
  commitCutJob,
  loadStateFromStorage,
  removeOffcutById,
  resetToDemoState,
  saveStateToStorage,
} from './state/storage';
import type {
  CarbonScenario,
  CutJobSpec,
  CutLoopState,
  PackingMode,
  SaveASheetProposal,
} from './types/cutloop';

interface ToastState {
  id: number;
  message: string;
  tone: 'emerald' | 'amber';
}

export const App: React.FC = () => {
  const initialLoad = useMemo(() => loadStateFromStorage(), []);
  const [state, setState] = useState<CutLoopState>(initialLoad.state);
  const [activeTab, setActiveTab] = useState<ActiveTab>('planner');
  const [viewMode, setViewMode] = useState<PackingMode>('cutloop');
  const [solveTick, setSolveTick] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(
    initialLoad.recoveredFromCorruption
      ? {
          id: 1,
          message:
            'Corrupted local storage detected — safely restored to preloaded demo workshop state.',
          tone: 'amber',
        }
      : null
  );

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'emerald' | 'amber' = 'emerald') => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), message, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 4500);
    },
    []
  );

  useEffect(() => {
    saveStateToStorage(state);
  }, [state]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const activeMaterial = useMemo(
    () => getMaterialById(state.materials, state.activeJob.materialId),
    [state.materials, state.activeJob.materialId]
  );

  const availableOffcuts = useMemo(
    () => state.offcuts.filter((o) => o.status === 'available'),
    [state.offcuts]
  );

  const compatibleOffcutsCount = useMemo(
    () =>
      availableOffcuts.filter((o) => o.materialId === state.activeJob.materialId)
        .length,
    [availableOffcuts, state.activeJob.materialId]
  );

  const startOffcutCounter =
    state.nextOffcutCounters[activeMaterial.shortCode] ?? 1;

  const comparison = useMemo(() => {
    void solveTick;
    return compareAllModes({
      job: state.activeJob,
      material: activeMaterial,
      availableOffcuts,
      settings: state.settings,
      startOffcutCounter,
      fastMode: false,
    });
  }, [
    state.activeJob,
    activeMaterial,
    availableOffcuts,
    state.settings,
    startOffcutCounter,
    solveTick,
  ]);

  const advisor = useMemo(
    () =>
      runSaveASheetAdvisor({
        job: state.activeJob,
        material: activeMaterial,
        availableOffcuts,
        settings: state.settings,
        currentResult: comparison.cutloop,
        startOffcutCounter,
      }),
    [
      state.activeJob,
      activeMaterial,
      availableOffcuts,
      state.settings,
      comparison.cutloop,
      startOffcutCounter,
    ]
  );

  const scenario = state.settings.carbonScenario;

  const ribbonMetrics: RibbonMetrics = useMemo(() => {
    const committedSheets = state.committedJobs.reduce(
      (s, j) => s + j.cutloopResult.virginSheetsSavedVsNaive,
      0
    );
    const committedWaste = state.committedJobs.reduce(
      (s, j) => s + j.cutloopResult.wasteDivertedKg,
      0
    );
    const committedCo2 = state.committedJobs.reduce(
      (s, j) => s + j.cutloopResult.co2eSavedKg[scenario],
      0
    );

    const activeSheets = comparison.virginSheetsSavedVsNaive;
    const activeWaste = comparison.wasteDivertedVsNaiveKg;
    const activeCo2 = comparison.totalCo2eSavedVsNaiveKg[scenario];

    const cl = comparison.cutloop;
    const circularYieldPct =
      cl.totalStockAreaM2 > 0
        ? ((cl.partsAreaM2 + cl.salvagedAreaM2) / cl.totalStockAreaM2) * 100
        : 0;

    return {
      virginSheetsSaved: committedSheets + activeSheets,
      wasteAvoidedKg: committedWaste + activeWaste,
      co2eSavedKg: committedCo2 + activeCo2,
      overallUtilizationPct: circularYieldPct,
      committedJobCount: state.committedJobs.length,
      activeJobSheetsSaved: activeSheets,
    };
  }, [state.committedJobs, comparison, scenario]);

  const handleChangeScenario = (nextScenario: CarbonScenario) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, carbonScenario: nextScenario },
    }));
  };

  const handleResetDemo = () => {
    const demo = resetToDemoState();
    setState(demo);
    setViewMode('cutloop');
    showToast(
      'Reset to preloaded demo workshop state (7 offcuts + solved Robotics Cart job).',
      'emerald'
    );
  };

  const handleUpdateJob = (nextJob: CutJobSpec) => {
    setState((prev) => ({ ...prev, activeJob: nextJob }));
  };

  const handleLoadPreset = (presetJob: CutJobSpec) => {
    setState((prev) => ({ ...prev, activeJob: presetJob }));
    setViewMode('cutloop');
    showToast(`Loaded sample job "${presetJob.name}".`, 'emerald');
  };

  const handleOptimizeClick = () => {
    setViewMode('cutloop');
    setSolveTick((t) => t + 1);
    const cl = comparison.cutloop;
    showToast(
      `Optimized with CutLoop: ${cl.virginSheetsUsed} virgin sheet${cl.virginSheetsUsed === 1 ? '' : 's'} (−${comparison.virginSheetsSavedVsNaive} vs naive), ${cl.offcutsUsedIds.length} offcut${cl.offcutsUsedIds.length === 1 ? '' : 's'} reused, ${cl.netWastePct.toFixed(1)}% net waste.`,
      'emerald'
    );
  };

  const handleApplyProposal = (proposal: SaveASheetProposal) => {
    setState((prev) => ({
      ...prev,
      activeJob: {
        ...prev.activeJob,
        parts: proposal.proposedParts.map((p) => ({ ...p })),
      },
    }));
    setViewMode('cutloop');
    showToast(
      `Applied "${proposal.title}" — eliminated ${proposal.virginSheetsSaved} virgin sheet (${proposal.co2eSavedKg[scenario].toFixed(1)} kg CO₂e saved).`,
      'emerald'
    );
  };

  const handleCommitCut = () => {
    if (!comparison.cutloop.verification.valid) {
      showToast('Cannot commit cut: geometry verification did not pass.', 'amber');
      return;
    }
    const { nextState, createdOffcuts, consumedOffcutIds } = commitCutJob(
      state,
      comparison
    );
    setState(nextState);
    const createdStr =
      createdOffcuts.length > 0
        ? `cataloged ${createdOffcuts.map((o) => o.id).join(', ')}`
        : 'no salvageable remnants ≥200×200 mm in that run';
    showToast(
      `Committed "${state.activeJob.name}" — consumed ${consumedOffcutIds.length} offcut(s), ${createdStr}. Blueprint now previews the next cut against the updated ledger.`,
      'emerald'
    );
  };

  const handleAddManualOffcut = (input: {
    materialId: string;
    widthMm: number;
    heightMm: number;
    sourceJobName: string;
  }) => {
    const { nextState, created } = addManualOffcut(state, input);
    setState(nextState);
    showToast(
      `Added offcut ${created.id} (${created.widthMm}×${created.heightMm} mm) to Offcut Ledger.`,
      'emerald'
    );
  };

  const handleRemoveOffcut = (offcutId: string) => {
    setState((prev) => removeOffcutById(prev, offcutId));
    showToast(`Removed offcut ${offcutId} from ledger.`, 'amber');
  };

  const handleRestoreState = (restored: CutLoopState) => {
    setState(restored);
    setViewMode('cutloop');
  };

  return (
    <div className="app-shell">
      <HeaderRibbon
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        availableOffcutsCount={availableOffcuts.length}
        carbonScenario={scenario}
        onChangeScenario={handleChangeScenario}
        onResetDemo={handleResetDemo}
        metrics={ribbonMetrics}
      />

      <main className="main-content">
        {activeTab === 'planner' && (
          <CutPlannerTab
            job={state.activeJob}
            materials={state.materials}
            activeMaterial={activeMaterial}
            compatibleOffcutsCount={compatibleOffcutsCount}
            allOffcuts={state.offcuts}
            comparison={comparison}
            advisor={advisor}
            carbonScenario={scenario}
            committedJobs={state.committedJobs}
            viewMode={viewMode}
            onSelectViewMode={setViewMode}
            onUpdateJob={handleUpdateJob}
            onOptimizeClick={handleOptimizeClick}
            onCommitCut={handleCommitCut}
            onApplyProposal={handleApplyProposal}
            onLoadPreset={handleLoadPreset}
            onNotify={showToast}
          />
        )}

        {activeTab === 'ledger' && (
          <OffcutLedgerTab
            state={state}
            materials={state.materials}
            onAddManualOffcut={handleAddManualOffcut}
            onRemoveOffcut={handleRemoveOffcut}
            onRestoreState={handleRestoreState}
            onNotify={showToast}
          />
        )}

        {activeTab === 'simulator' && (
          <SimulatorTab
            materials={state.materials}
            settings={state.settings}
            carbonScenario={scenario}
            onNotify={showToast}
          />
        )}

        {activeTab === 'methodology' && (
          <MethodologyTab
            materials={state.materials}
            carbonScenario={scenario}
            onChangeScenario={handleChangeScenario}
          />
        )}
      </main>

      {toast && (
        <div
          key={toast.id}
          className={`toast ${toast.tone}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default App;
