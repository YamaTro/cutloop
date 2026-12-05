export type CarbonScenario = 'low' | 'central' | 'high';

export type PackingMode = 'naive' | 'nested_virgin' | 'cutloop';

export interface CarbonBand {
  low: number;
  central: number;
  high: number;
}

export interface MaterialSpec {
  id: string;
  shortCode: string;
  name: string;
  category: 'wood' | 'plastic' | 'metal' | 'paperboard';
  thicknessMm: number;
  defaultSheetW: number;
  defaultSheetH: number;
  defaultKerfMm: number;
  densityKgPerM3: number;
  /** Embodied cradle-to-gate production emissions (kg CO2e per kg virgin material) */
  co2eKgPerKg: CarbonBand;
  /** Avoided landfill disposal emissions (kg CO2e per kg material kept out of landfill) */
  landfillAvoidanceCo2eKgPerKg: number;
  sourceCitation: string;
  sourceTableRef: string;
  sourceUrls: string[];
  notes: string;
}

export interface PartSpec {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
  qty: number;
  grainLocked: boolean;
  trimmable: boolean;
}

export interface OffcutRecord {
  id: string;
  materialId: string;
  widthMm: number;
  heightMm: number;
  sourceJobId: string;
  sourceJobName?: string;
  createdAt: string;
  status: 'available' | 'consumed';
  consumedByJobId?: string;
}

export interface CutJobSpec {
  id: string;
  name: string;
  materialId: string;
  sheetWidthMm: number;
  sheetHeightMm: number;
  kerfMm: number;
  parts: PartSpec[];
}

export interface AppSettings {
  unit: 'mm';
  minOffcutWidthMm: number;
  minOffcutHeightMm: number;
  minOffcutAreaM2: number;
  tailSheetThresholdPct: number;
  maxTrimSuggestionPct: number;
  carbonScenario: CarbonScenario;
}

export interface PlacedPart {
  partId: string;
  instanceIndex: number;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  origWidth: number;
  origHeight: number;
  rotated: boolean;
  grainLocked: boolean;
}

export interface SalvagedOffcutRect {
  previewId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  areaM2: number;
}

export interface SheetLayout {
  sheetIndex: number;
  kind: 'offcut' | 'virgin';
  sourceOffcutId?: string;
  width: number;
  height: number;
  kerfMm: number;
  placedParts: PlacedPart[];
  salvagedOffcuts: SalvagedOffcutRect[];
  /** Exact area breakdown in mm² — strictly sums to width * height */
  stockAreaMm2: number;
  partsAreaMm2: number;
  salvagedAreaMm2: number;
  kerfAreaMm2: number;
  unrecoverableScrapAreaMm2: number;
  /** Part utilization % = (partsAreaMm2 / stockAreaMm2) * 100 */
  partUtilizationPct: number;
  /** Effective circular yield % = ((partsAreaMm2 + salvagedAreaMm2) / stockAreaMm2) * 100 */
  effectiveYieldPct: number;
}

export interface GeometryViolation {
  sheetIndex: number;
  code:
    | 'OUT_OF_BOUNDS'
    | 'PART_OVERLAP'
    | 'KERF_VIOLATION'
    | 'GRAIN_VIOLATION'
    | 'DIMENSION_MISMATCH'
    | 'OFFCUT_OVERLAP'
    | 'OFFCUT_PART_OVERLAP'
    | 'OFFCUT_TOO_SMALL'
    | 'AREA_CONSERVATION'
    | 'MISSING_PART';
  message: string;
}

export interface VerificationResult {
  valid: boolean;
  violations: GeometryViolation[];
  totalPartsExpected: number;
  totalPartsPlaced: number;
  maxAreaErrorMm2: number;
}

export interface OversizedPartError {
  partId: string;
  label: string;
  widthMm: number;
  heightMm: number;
  grainLocked: boolean;
  reason: string;
}

export interface PackingResult {
  mode: PackingMode;
  algorithmUsed: string;
  sheets: SheetLayout[];
  virginSheetsUsed: number;
  offcutsUsedIds: string[];
  salvagedOffcutsCount: number;
  totalStockAreaM2: number;
  virginStockAreaM2: number;
  partsAreaM2: number;
  salvagedAreaM2: number;
  kerfAreaM2: number;
  unrecoverableScrapAreaM2: number;
  /** Gross waste % of total stock not turned into parts */
  grossWastePct: number;
  /** Net unrecoverable waste % after salvaging usable offcuts = ((kerf + scrap) / totalStock) * 100 */
  netWastePct: number;
  /** Overall part utilization % = (partsArea / totalStock) * 100 */
  partUtilizationPct: number;
  virginMassKg: number;
  partsMassKg: number;
  salvagedMassKg: number;
  unrecoverableWasteMassKg: number;
  tailVirginSheetUtilizationPct: number | null;
  verification: VerificationResult;
  oversizedParts: OversizedPartError[];
  elapsedMs: number;
}

export interface ThreeWayComparison {
  naive: PackingResult;
  nestedVirgin: PackingResult;
  cutloop: PackingResult;
  /** Savings of CutLoop vs Naive */
  virginSheetsSavedVsNaive: number;
  virginSheetsSavedVsNested: number;
  virginMassSavedVsNaiveKg: number;
  virginMassSavedVsNestedKg: number;
  wasteDivertedVsNaiveKg: number;
  wasteDivertedVsNestedKg: number;
  productionCo2eSavedVsNaiveKg: CarbonBand;
  landfillCo2eSavedVsNaiveKg: number;
  totalCo2eSavedVsNaiveKg: CarbonBand;
  totalCo2eSavedVsNestedKg: CarbonBand;
}

export interface SaveASheetPartChange {
  partId: string;
  label: string;
  changeType: 'grain_unlock' | 'trim_width' | 'trim_height';
  oldValue: string;
  newValue: string;
  trimMm?: number;
  trimPct?: number;
}

export interface SaveASheetProposal {
  id: string;
  title: string;
  summary: string;
  changes: SaveASheetPartChange[];
  currentVirginSheets: number;
  proposedVirginSheets: number;
  virginSheetsSaved: number;
  massSavedKg: number;
  co2eSavedKg: CarbonBand;
  proposedParts: PartSpec[];
  proposedResult: PackingResult;
}

export interface SaveASheetAnalysis {
  triggered: boolean;
  tailSheetIndex: number | null;
  tailSheetUtilizationPct: number | null;
  proposals: SaveASheetProposal[];
  elapsedMs: number;
}

export interface CommittedJobRecord {
  id: string;
  name: string;
  committedAt: string;
  materialId: string;
  sheetWidthMm: number;
  sheetHeightMm: number;
  kerfMm: number;
  baselineNaive: {
    virginSheets: number;
    wastePct: number;
    virginMassKg: number;
  };
  baselineNested: {
    virginSheets: number;
    wastePct: number;
    virginMassKg: number;
  };
  cutloopResult: {
    virginSheets: number;
    offcutsConsumedIds: string[];
    offcutsCreatedIds: string[];
    netWastePct: number;
    virginSheetsSavedVsNaive: number;
    materialSavedKg: number;
    wasteDivertedKg: number;
    productionCo2eSavedKg: CarbonBand;
    landfillCo2eSavedKg: number;
    co2eSavedKg: CarbonBand;
  };
}

export interface CutLoopState {
  schemaVersion: 1;
  settings: AppSettings;
  materials: MaterialSpec[];
  offcuts: OffcutRecord[];
  activeJob: CutJobSpec;
  committedJobs: CommittedJobRecord[];
  nextOffcutCounters: Record<string, number>;
}

export interface BenchmarkQueueJob {
  id: string;
  name: string;
  materialId: string;
  kerfMm?: number;
  parts: PartSpec[];
}

export interface BenchmarkQueue {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  syntheticNotice: string;
  jobs: BenchmarkQueueJob[];
}

export interface SimulatorJobStep {
  stepIndex: number;
  jobId: string;
  jobName: string;
  materialId: string;
  materialName: string;
  naiveVirginSheets: number;
  nestedVirginSheets: number;
  cutloopVirginSheets: number;
  offcutsReusedCount: number;
  offcutsCreatedCount: number;
  ledgerSizeAfter: number;
  naiveWastePct: number;
  nestedWastePct: number;
  cutloopNetWastePct: number;
  virginMassSavedVsNaiveKg: number;
  wasteDivertedVsNaiveKg: number;
  co2eSavedVsNaiveKg: CarbonBand;
  cumNaiveSheets: number;
  cumNestedSheets: number;
  cumCutloopSheets: number;
  cumVirginMassSavedKg: number;
  cumWasteDivertedKg: number;
  cumCo2eSavedKg: CarbonBand;
}

export interface SimulatorRunResult {
  queueId: string;
  queueName: string;
  steps: SimulatorJobStep[];
  totals: {
    totalJobs: number;
    naiveVirginSheets: number;
    nestedVirginSheets: number;
    cutloopVirginSheets: number;
    virginSheetsSavedVsNaive: number;
    virginSheetsSavedVsNested: number;
    virginSheetReductionVsNaivePct: number;
    virginSheetReductionVsNestedPct: number;
    avgNaiveWastePct: number;
    avgNestedWastePct: number;
    avgCutloopNetWastePct: number;
    totalOffcutsReused: number;
    endingLedgerOffcuts: number;
    virginMassSavedVsNaiveKg: number;
    wasteDivertedVsNaiveKg: number;
    productionCo2eSavedVsNaiveKg: CarbonBand;
    landfillCo2eSavedVsNaiveKg: number;
    totalCo2eSavedVsNaiveKg: CarbonBand;
  };
  elapsedMs: number;
}
