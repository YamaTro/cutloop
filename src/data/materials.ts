import type { MaterialSpec } from '../types/cutloop';

export const EPA_WARM_URL =
  'https://www.epa.gov/warm/versions-waste-reduction-model-warm#16';
export const UK_DESNZ_URL =
  'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024';

/**
 * Openly licensed reference material library.
 * - US EPA WARM v16 (December 2023): US Federal Public Domain
 * - UK DESNZ / DEFRA GHG Conversion Factors 2024: Open Government Licence v3.0 (OGL v3.0)
 * No commercial or restricted datasets are bundled.
 */
export const DEFAULT_MATERIALS: MaterialSpec[] = [
  {
    id: 'plywood_18mm',
    shortCode: 'PLY18',
    name: 'Birch Plywood (18mm)',
    category: 'wood',
    thicknessMm: 18,
    defaultSheetW: 2440,
    defaultSheetH: 1220,
    defaultKerfMm: 3.2,
    densityKgPerM3: 680,
    co2eKgPerKg: { low: 0.65, central: 1.07, high: 1.55 },
    landfillAvoidanceCo2eKgPerKg: 0.52,
    sourceCitation: 'US EPA WARM v16 (Dimensional Lumber/Wood) & UK DESNZ 2024',
    sourceTableRef:
      'EPA WARM v16 Wood Products (Dec 2023, Public Domain); UK DESNZ 2024 Material Use: Wood & Waste Disposal: Wood to Landfill (OGL v3.0)',
    sourceUrls: [EPA_WARM_URL, UK_DESNZ_URL],
    notes:
      'Standard 4x8 ft (2440x1220 mm) structural birch plywood. Table saw / CNC router default kerf 3.2 mm. Low/central/high reflects mill energy & resin variation; excludes speculative forest-sequestration credits.',
  },
  {
    id: 'mdf_12mm',
    shortCode: 'MDF12',
    name: 'MDF Panel (12mm)',
    category: 'wood',
    thicknessMm: 12,
    defaultSheetW: 2440,
    defaultSheetH: 1220,
    defaultKerfMm: 3.2,
    densityKgPerM3: 750,
    co2eKgPerKg: { low: 0.72, central: 1.12, high: 1.58 },
    landfillAvoidanceCo2eKgPerKg: 0.48,
    sourceCitation: 'US EPA WARM v16 (Medium-Density Fiberboard) & UK DESNZ 2024',
    sourceTableRef:
      'EPA WARM v16 Medium-Density Fiberboard (Dec 2023, Public Domain); UK DESNZ 2024 Material Use: Wood & Waste Disposal: Wood to Landfill (OGL v3.0)',
    sourceUrls: [EPA_WARM_URL, UK_DESNZ_URL],
    notes:
      'Standard 2440x1220 mm medium-density fiberboard for jigs, cabinetry, and fixtures. Slightly higher embodied intensity than lumber due to fiberization and binder resin.',
  },
  {
    id: 'acrylic_5mm',
    shortCode: 'ACR05',
    name: 'Cast Acrylic / PMMA (5mm)',
    category: 'plastic',
    thicknessMm: 5,
    defaultSheetW: 2440,
    defaultSheetH: 1220,
    defaultKerfMm: 0.4,
    densityKgPerM3: 1180,
    co2eKgPerKg: { low: 3.1, central: 4.35, high: 5.8 },
    landfillAvoidanceCo2eKgPerKg: 0.04,
    sourceCitation: 'US EPA WARM v16 (Plastics) & UK DESNZ 2024 (Plastics)',
    sourceTableRef:
      'EPA WARM v16 Rigid/Mixed Plastics (Dec 2023, Public Domain); UK DESNZ 2024 Material Use: Plastics & Waste Disposal: Plastics to Landfill (OGL v3.0)',
    sourceUrls: [EPA_WARM_URL, UK_DESNZ_URL],
    notes:
      'Laser-cuttable cast acrylic / polycarbonate glazing substitute. Default laser kerf 0.4 mm. High cradle-to-gate polymer emissions; low landfill methane because plastics are largely inert in landfill.',
  },
  {
    id: 'aluminum_2mm',
    shortCode: 'ALU02',
    name: 'Aluminum Sheet 5052/6061 (2mm)',
    category: 'metal',
    thicknessMm: 2,
    defaultSheetW: 2440,
    defaultSheetH: 1220,
    defaultKerfMm: 2.0,
    densityKgPerM3: 2700,
    co2eKgPerKg: { low: 6.7, central: 9.12, high: 13.1 },
    landfillAvoidanceCo2eKgPerKg: 0.02,
    sourceCitation: 'US EPA WARM v16 (Aluminum) & UK DESNZ 2024 (Metal: Aluminium)',
    sourceTableRef:
      'EPA WARM v16 Aluminum Source Reduction & Landfilling (Dec 2023, Public Domain); UK DESNZ 2024 Material Use: Metal - Aluminium (OGL v3.0)',
    sourceUrls: [EPA_WARM_URL, UK_DESNZ_URL],
    notes:
      '2mm sheet aluminum for robotics gussets, chassis plates, and brackets. Default CNC/shear kerf 2.0 mm. Wide low/high range reflects primary vs. secondary recycled ingot share.',
  },
  {
    id: 'cardboard_4mm',
    shortCode: 'CRD04',
    name: 'Corrugated Cardboard B-Flute (4mm)',
    category: 'paperboard',
    thicknessMm: 4,
    defaultSheetW: 1800,
    defaultSheetH: 1200,
    defaultKerfMm: 1.5,
    densityKgPerM3: 165,
    co2eKgPerKg: { low: 0.68, central: 0.94, high: 1.28 },
    landfillAvoidanceCo2eKgPerKg: 0.85,
    sourceCitation: 'US EPA WARM v16 (Corrugated Containers) & UK DESNZ 2024 (Board)',
    sourceTableRef:
      'EPA WARM v16 Corrugated Containers (Dec 2023, Public Domain); UK DESNZ 2024 Material Use: Paper & Board / Waste Disposal: Board to Landfill (OGL v3.0)',
    sourceUrls: [EPA_WARM_URL, UK_DESNZ_URL],
    notes:
      'Heavy-duty 4mm single/B-flute corrugated sheet (~660 g/m²) for indie packaging, displays, and prototyping. High landfill avoidance value due to anaerobic landfill methane.',
  },
];

export function getMaterialById(
  materials: MaterialSpec[],
  id: string
): MaterialSpec {
  return materials.find((m) => m.id === id) ?? materials[0];
}

export function areaMm2ToMassKg(areaMm2: number, material: MaterialSpec): number {
  const areaM2 = areaMm2 / 1_000_000;
  const thicknessM = material.thicknessMm / 1000;
  return areaM2 * thicknessM * material.densityKgPerM3;
}

export function areaM2ToMassKg(areaM2: number, material: MaterialSpec): number {
  const thicknessM = material.thicknessMm / 1000;
  return areaM2 * thicknessM * material.densityKgPerM3;
}
