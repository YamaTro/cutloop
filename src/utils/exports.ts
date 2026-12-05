import { getMaterialById } from '../data/materials';
import type {
  BenchmarkQueue,
  CarbonScenario,
  CutJobSpec,
  MaterialSpec,
  OffcutRecord,
  PackingResult,
  PartSpec,
  SheetLayout,
  SimulatorRunResult,
  ThreeWayComparison,
} from '../types/cutloop';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(value: string | number | boolean): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function triggerDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates a self-contained, printable SVG cut-sheet plan with parts (blue),
 * salvageable offcuts with traceable IDs (emerald), and unrecoverable scrap (amber/red hatch).
 */
export function buildCutSheetSvg(params: {
  job: CutJobSpec;
  material: MaterialSpec;
  result: PackingResult;
  comparison?: ThreeWayComparison;
  scenario?: CarbonScenario;
}): string {
  const { job, material, result, comparison, scenario = 'central' } = params;
  const pageW = 1040;
  const padX = 36;
  const headerH = 92;
  const footerH = 48;
  const sheetBlockGap = 28;
  const maxDrawW = pageW - padX * 2;
  const maxDrawH = 340;

  const sheetBlocks: Array<{
    sheet: SheetLayout;
    drawW: number;
    drawH: number;
    scale: number;
    yOffset: number;
  }> = [];

  let cursorY = headerH + 16;
  for (const sheet of result.sheets) {
    const scale = Math.min(maxDrawW / sheet.width, maxDrawH / sheet.height);
    const drawW = sheet.width * scale;
    const drawH = sheet.height * scale;
    sheetBlocks.push({
      sheet,
      drawW,
      drawH,
      scale,
      yOffset: cursorY,
    });
    cursorY += 32 + drawH + 24 + sheetBlockGap;
  }

  const totalH = Math.max(260, cursorY + footerH);
  const co2Val = comparison
    ? comparison.totalCo2eSavedVsNaiveKg[scenario].toFixed(2)
    : '0.00';

  const parts: string[] = [];
  parts.push(
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pageW}" height="${totalH}" viewBox="0 0 ${pageW} ${totalH}" font-family="'Inter', 'Segoe UI', system-ui, sans-serif">`,
    `<defs>`,
    `  <pattern id="scrapHatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">`,
    `    <rect width="10" height="10" fill="#FEF2F2"/>`,
    `    <line x1="0" y1="0" x2="0" y2="10" stroke="#FCA5A5" stroke-width="2"/>`,
    `  </pattern>`,
    `</defs>`,
    `<rect width="${pageW}" height="${totalH}" fill="#FFFFFF"/>`,
    // Header
    `<rect x="0" y="0" width="${pageW}" height="${headerH}" fill="#0F172A"/>`,
    `<text x="${padX}" y="34" fill="#FFFFFF" font-size="20" font-weight="700">CutLoop Cut Plan — ${escapeXml(job.name)}</text>`,
    `<text x="${padX}" y="58" fill="#CBD5E1" font-size="12">${escapeXml(material.name)} · Virgin Stock ${job.sheetWidthMm}×${job.sheetHeightMm} mm · Kerf ${job.kerfMm} mm · Mode: ${escapeXml(result.mode.toUpperCase())}</text>`,
    `<text x="${padX}" y="76" fill="#94A3B8" font-size="11">Virgin Sheets: ${result.virginSheetsUsed} · Offcuts Reused: ${result.offcutsUsedIds.length} · Salvaged Offcuts: ${result.salvagedOffcutsCount} · Net Waste: ${result.netWastePct.toFixed(1)}% · CO2e Avoided (${scenario}): ${co2Val} kg</text>`,
    // Legend right side
    `<rect x="${pageW - 332}" y="22" width="14" height="14" rx="2" fill="#2563EB"/>`,
    `<text x="${pageW - 312}" y="33" fill="#E2E8F0" font-size="11">Placed Part</text>`,
    `<rect x="${pageW - 228}" y="22" width="14" height="14" rx="2" fill="#059669"/>`,
    `<text x="${pageW - 208}" y="33" fill="#E2E8F0" font-size="11">Salvageable Offcut</text>`,
    `<rect x="${pageW - 96}" y="22" width="14" height="14" rx="2" fill="#F87171"/>`,
    `<text x="${pageW - 76}" y="33" fill="#E2E8F0" font-size="11">Scrap</text>`
  );

  for (const blk of sheetBlocks) {
    const { sheet, drawW, drawH, scale, yOffset } = blk;
    const isOffcut = sheet.kind === 'offcut';
    const title = isOffcut
      ? `Sheet #${sheet.sheetIndex + 1} — REUSED OFFCUT (${sheet.sourceOffcutId ?? 'LEDGER'})`
      : `Sheet #${sheet.sheetIndex + 1} — Virgin Sheet`;

    parts.push(
      `<text x="${padX}" y="${yOffset + 18}" fill="#0F172A" font-size="14" font-weight="700">${escapeXml(title)}</text>`,
      `<text x="${pageW - padX}" y="${yOffset + 18}" text-anchor="end" fill="#475569" font-size="12">${sheet.width}×${sheet.height} mm · Parts ${sheet.partUtilizationPct.toFixed(1)}% · Circular Yield ${sheet.effectiveYieldPct.toFixed(1)}%</text>`
    );

    const sy = yOffset + 28;
    // Sheet outer background (scrap hatch)
    parts.push(
      `<rect x="${padX}" y="${sy}" width="${drawW.toFixed(2)}" height="${drawH.toFixed(2)}" fill="url(#scrapHatch)" stroke="${isOffcut ? '#047857' : '#334155'}" stroke-width="2"/>`
    );

    // Salvaged offcuts (emerald)
    for (const off of sheet.salvagedOffcuts) {
      const ox = padX + off.x * scale;
      const oy = sy + off.y * scale;
      const ow = off.width * scale;
      const oh = off.height * scale;
      parts.push(
        `<rect x="${ox.toFixed(2)}" y="${oy.toFixed(2)}" width="${ow.toFixed(2)}" height="${oh.toFixed(2)}" fill="#D1FAE5" stroke="#059669" stroke-width="1.5" stroke-dasharray="6,3"/>`
      );
      if (ow >= 54 && oh >= 28) {
        parts.push(
          `<text x="${(ox + ow / 2).toFixed(2)}" y="${(oy + oh / 2 - 4).toFixed(2)}" text-anchor="middle" fill="#065F46" font-size="11" font-weight="700">${escapeXml(off.previewId)}</text>`,
          `<text x="${(ox + ow / 2).toFixed(2)}" y="${(oy + oh / 2 + 11).toFixed(2)}" text-anchor="middle" fill="#047857" font-size="10">${Math.round(off.width)}×${Math.round(off.height)} mm</text>`
        );
      }
    }

    // Placed parts (cobalt blue)
    for (const p of sheet.placedParts) {
      const px = padX + p.x * scale;
      const py = sy + p.y * scale;
      const pw = p.width * scale;
      const ph = p.height * scale;
      parts.push(
        `<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" fill="#DBEAFE" stroke="#1D4ED8" stroke-width="1.4"/>`
      );
      if (pw >= 48 && ph >= 24) {
        const label = p.label.length > 22 ? `${p.label.slice(0, 20)}…` : p.label;
        const rotTag = p.rotated ? ' ↻' : '';
        parts.push(
          `<text x="${(px + pw / 2).toFixed(2)}" y="${(py + ph / 2 - 3).toFixed(2)}" text-anchor="middle" fill="#1E3A8A" font-size="11" font-weight="600">${escapeXml(label)}${rotTag}</text>`,
          `<text x="${(px + pw / 2).toFixed(2)}" y="${(py + ph / 2 + 11).toFixed(2)}" text-anchor="middle" fill="#1D4ED8" font-size="10">${Math.round(p.width)}×${Math.round(p.height)}</text>`
        );
      }
    }
  }

  parts.push(
    `<line x1="${padX}" y1="${totalH - footerH + 8}" x2="${pageW - padX}" y2="${totalH - footerH + 8}" stroke="#E2E8F0" stroke-width="1"/>`,
    `<text x="${padX}" y="${totalH - 18}" fill="#64748B" font-size="10">Generated by CutLoop (100% deterministic client-side verifier: ${result.verification.valid ? 'PASS — zero overlaps, exact area conservation' : 'CHECK WARNINGS'}). Emission factors: US EPA WARM v16 (Public Domain) &amp; UK DESNZ 2024 (OGL v3.0).</text>`,
    `</svg>`
  );

  return parts.join('\n');
}

/**
 * Generates a printable Workshop Scrap Tag Sheet (SVG) for physically labeling
 * offcuts stored in the shop rack so they match the digital Offcut Ledger.
 */
export function buildScrapTagSheetSvg(
  offcuts: OffcutRecord[],
  materials: MaterialSpec[]
): string {
  const available = offcuts.filter((o) => o.status === 'available');
  const cols = 3;
  const cardW = 300;
  const cardH = 152;
  const gap = 18;
  const pad = 28;
  const headerH = 74;
  const rows = Math.max(1, Math.ceil(available.length / cols));
  const pageW = pad * 2 + cols * cardW + (cols - 1) * gap;
  const pageH = headerH + pad + rows * cardH + (rows - 1) * gap + 40;

  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pageW}" height="${pageH}" viewBox="0 0 ${pageW} ${pageH}" font-family="'Inter', 'Segoe UI', system-ui, sans-serif">`,
    `<rect width="${pageW}" height="${pageH}" fill="#FFFFFF"/>`,
    `<rect x="0" y="0" width="${pageW}" height="${headerH}" fill="#064E3B"/>`,
    `<text x="${pad}" y="32" fill="#FFFFFF" font-size="19" font-weight="700">CutLoop Workshop Scrap Labels</text>`,
    `<text x="${pad}" y="54" fill="#A7F3D0" font-size="12">Print &amp; cut along dashed lines · Tape to saved offcuts in shop rack (${available.length} available piece${available.length === 1 ? '' : 's'})</text>`,
  ];

  if (available.length === 0) {
    lines.push(
      `<text x="${pad}" y="${headerH + 46}" fill="#475569" font-size="14">No available offcuts currently in the ledger.</text>`
    );
  }

  available.forEach((offcut, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (cardW + gap);
    const y = headerH + pad + row * (cardH + gap);
    const mat = getMaterialById(materials, offcut.materialId);
    const areaM2 = ((offcut.widthMm * offcut.heightMm) / 1_000_000).toFixed(2);
    const dateStr = offcut.createdAt.slice(0, 10);

    // Proportional mini thumbnail inside right side of tag
    const thumbBoxW = 74;
    const thumbBoxH = 58;
    const scale = Math.min(
      thumbBoxW / Math.max(1, offcut.widthMm),
      thumbBoxH / Math.max(1, offcut.heightMm)
    );
    const tw = Math.max(12, offcut.widthMm * scale);
    const th = Math.max(12, offcut.heightMm * scale);
    const tx = x + cardW - 16 - thumbBoxW + (thumbBoxW - tw) / 2;
    const ty = y + 48 + (thumbBoxH - th) / 2;

    lines.push(
      `<rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="6" fill="#F8FAFC" stroke="#059669" stroke-width="1.5" stroke-dasharray="6,4"/>`,
      `<rect x="${x}" y="${y}" width="${cardW}" height="34" rx="6" fill="#ECFDF5"/>`,
      `<text x="${x + 14}" y="${y + 23}" fill="#065F46" font-size="17" font-weight="800">${escapeXml(offcut.id)}</text>`,
      `<text x="${x + cardW - 14}" y="${y + 22}" text-anchor="end" fill="#047857" font-size="11" font-weight="600">${mat.thicknessMm} mm</text>`,
      `<text x="${x + 14}" y="${y + 56}" fill="#0F172A" font-size="12" font-weight="600">${escapeXml(mat.name)}</text>`,
      `<text x="${x + 14}" y="${y + 78}" fill="#1E293B" font-size="15" font-weight="700">${Math.round(offcut.widthMm)} × ${Math.round(offcut.heightMm)} mm</text>`,
      `<text x="${x + 14}" y="${y + 98}" fill="#475569" font-size="11">Area: ${areaM2} m² · Logged: ${escapeXml(dateStr)}</text>`,
      `<text x="${x + 14}" y="${y + 118}" fill="#64748B" font-size="10">From: ${escapeXml((offcut.sourceJobName ?? offcut.sourceJobId).slice(0, 28))}</text>`,
      `<rect x="${x + cardW - 16 - thumbBoxW}" y="${y + 48}" width="${thumbBoxW}" height="${thumbBoxH}" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1"/>`,
      `<rect x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${tw.toFixed(1)}" height="${th.toFixed(1)}" fill="#A7F3D0" stroke="#047857" stroke-width="1.2"/>`,
      `<text x="${x + 14}" y="${y + 139}" fill="#94A3B8" font-size="9">CutLoop Circular Ledger — Reuse before virgin stock</text>`
    );
  });

  lines.push(`</svg>`);
  return lines.join('\n');
}

/**
 * Generates an auditable CSV environmental report for a single solved job.
 */
export function buildJobAuditCsv(params: {
  job: CutJobSpec;
  material: MaterialSpec;
  comparison: ThreeWayComparison;
  scenario: CarbonScenario;
}): string {
  const { job, material, comparison, scenario } = params;
  const rows: Array<Array<string | number | boolean>> = [
    ['CutLoop Environmental Impact Audit Report'],
    ['Job Name', job.name],
    ['Material', material.name],
    ['Sheet Dimensions (mm)', `${job.sheetWidthMm}x${job.sheetHeightMm}`],
    ['Kerf Width (mm)', job.kerfMm],
    ['Thickness (mm)', material.thicknessMm],
    ['Density (kg/m3)', material.densityKgPerM3],
    ['Carbon Scenario Selected', scenario],
    ['Source Citation', material.sourceCitation],
    ['Source Table Reference', material.sourceTableRef],
    [],
    [
      'Mode',
      'Virgin Sheets Used',
      'Offcuts Reused',
      'Salvaged Offcuts Created',
      'Part Utilization (%)',
      'Gross Waste (%)',
      'Net Unrecoverable Waste (%)',
      'Virgin Mass (kg)',
      'Unrecoverable Waste Mass (kg)',
      'Geometry Verified',
    ],
    ...[comparison.naive, comparison.nestedVirgin, comparison.cutloop].map(
      (res) => [
        res.mode,
        res.virginSheetsUsed,
        res.offcutsUsedIds.length,
        res.salvagedOffcutsCount,
        res.partUtilizationPct.toFixed(2),
        res.grossWastePct.toFixed(2),
        res.netWastePct.toFixed(2),
        res.virginMassKg.toFixed(3),
        res.unrecoverableWasteMassKg.toFixed(3),
        res.verification.valid ? 'PASS' : 'FAIL',
      ]
    ),
    [],
    ['CutLoop Savings Summary (vs Naive Baseline)'],
    ['Virgin Sheets Saved', comparison.virginSheetsSavedVsNaive],
    ['Virgin Material Saved (kg)', comparison.virginMassSavedVsNaiveKg.toFixed(3)],
    ['Waste Diverted from Landfill (kg)', comparison.wasteDivertedVsNaiveKg.toFixed(3)],
    ['CO2e Saved - Low (kg)', comparison.totalCo2eSavedVsNaiveKg.low.toFixed(3)],
    ['CO2e Saved - Central (kg)', comparison.totalCo2eSavedVsNaiveKg.central.toFixed(3)],
    ['CO2e Saved - High (kg)', comparison.totalCo2eSavedVsNaiveKg.high.toFixed(3)],
  ];

  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}

/**
 * Generates a structured JSON Environmental Audit Report for programmatic inspection.
 */
export function buildJobAuditJson(params: {
  job: CutJobSpec;
  material: MaterialSpec;
  comparison: ThreeWayComparison;
  scenario: CarbonScenario;
}): string {
  const { job, material, comparison, scenario } = params;
  const payload = {
    generatedBy: 'CutLoop v1.0',
    generatedAt: new Date().toISOString(),
    carbonScenario: scenario,
    job: {
      id: job.id,
      name: job.name,
      sheetWidthMm: job.sheetWidthMm,
      sheetHeightMm: job.sheetHeightMm,
      kerfMm: job.kerfMm,
      partsCount: job.parts.reduce((s, p) => s + p.qty, 0),
      parts: job.parts,
    },
    material: {
      id: material.id,
      name: material.name,
      thicknessMm: material.thicknessMm,
      densityKgPerM3: material.densityKgPerM3,
      co2eKgPerKg: material.co2eKgPerKg,
      landfillAvoidanceCo2eKgPerKg: material.landfillAvoidanceCo2eKgPerKg,
      sourceCitation: material.sourceCitation,
      sourceTableRef: material.sourceTableRef,
      sourceUrls: material.sourceUrls,
    },
    baselines: {
      naive: {
        virginSheetsUsed: comparison.naive.virginSheetsUsed,
        grossWastePct: comparison.naive.grossWastePct,
        virginMassKg: comparison.naive.virginMassKg,
        verified: comparison.naive.verification.valid,
      },
      nestedVirgin: {
        virginSheetsUsed: comparison.nestedVirgin.virginSheetsUsed,
        grossWastePct: comparison.nestedVirgin.grossWastePct,
        virginMassKg: comparison.nestedVirgin.virginMassKg,
        verified: comparison.nestedVirgin.verification.valid,
      },
      cutloop: {
        virginSheetsUsed: comparison.cutloop.virginSheetsUsed,
        offcutsUsedIds: comparison.cutloop.offcutsUsedIds,
        salvagedOffcutsCount: comparison.cutloop.salvagedOffcutsCount,
        netWastePct: comparison.cutloop.netWastePct,
        virginMassKg: comparison.cutloop.virginMassKg,
        verified: comparison.cutloop.verification.valid,
      },
    },
    auditedSavingsVsNaive: {
      virginSheetsSaved: comparison.virginSheetsSavedVsNaive,
      virginMassSavedKg: comparison.virginMassSavedVsNaiveKg,
      wasteDivertedKg: comparison.wasteDivertedVsNaiveKg,
      productionCo2eSavedKg: comparison.productionCo2eSavedVsNaiveKg,
      landfillCo2eSavedKg: comparison.landfillCo2eSavedVsNaiveKg,
      totalCo2eSavedKg: comparison.totalCo2eSavedVsNaiveKg,
    },
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Generates an auditable CSV reproducing every job step and cumulative total
 * from a Multi-Job Simulator run.
 */
export function buildSimulatorAuditCsv(
  queue: BenchmarkQueue,
  result: SimulatorRunResult,
  scenario: CarbonScenario
): string {
  const header: Array<Array<string | number | boolean>> = [
    ['CutLoop Multi-Job Workshop Simulator Audit CSV'],
    ['Benchmark Queue', queue.name],
    ['Synthetic Notice', queue.syntheticNotice],
    ['Carbon Scenario', scenario],
    [],
    [
      'Step',
      'Job ID',
      'Job Name',
      'Material',
      'Naive Virgin Sheets',
      'Nested Virgin Sheets',
      'CutLoop Virgin Sheets',
      'Offcuts Reused',
      'Offcuts Salvaged',
      'Ledger Size After',
      'Naive Waste (%)',
      'Nested Waste (%)',
      'CutLoop Net Waste (%)',
      'Virgin Mass Saved vs Naive (kg)',
      'Waste Diverted vs Naive (kg)',
      'CO2e Saved Low (kg)',
      'CO2e Saved Central (kg)',
      'CO2e Saved High (kg)',
      'Cum Naive Sheets',
      'Cum Nested Sheets',
      'Cum CutLoop Sheets',
    ],
  ];

  const body = result.steps.map((s) => [
    s.stepIndex,
    s.jobId,
    s.jobName,
    s.materialName,
    s.naiveVirginSheets,
    s.nestedVirginSheets,
    s.cutloopVirginSheets,
    s.offcutsReusedCount,
    s.offcutsCreatedCount,
    s.ledgerSizeAfter,
    s.naiveWastePct.toFixed(2),
    s.nestedWastePct.toFixed(2),
    s.cutloopNetWastePct.toFixed(2),
    s.virginMassSavedVsNaiveKg.toFixed(3),
    s.wasteDivertedVsNaiveKg.toFixed(3),
    s.co2eSavedVsNaiveKg.low.toFixed(3),
    s.co2eSavedVsNaiveKg.central.toFixed(3),
    s.co2eSavedVsNaiveKg.high.toFixed(3),
    s.cumNaiveSheets,
    s.cumNestedSheets,
    s.cumCutloopSheets,
  ]);

  const t = result.totals;
  const footer: Array<Array<string | number | boolean>> = [
    [],
    [
      'TOTAL',
      '',
      `${t.totalJobs} jobs`,
      'All materials',
      t.naiveVirginSheets,
      t.nestedVirginSheets,
      t.cutloopVirginSheets,
      t.totalOffcutsReused,
      '',
      t.endingLedgerOffcuts,
      t.avgNaiveWastePct.toFixed(2),
      t.avgNestedWastePct.toFixed(2),
      t.avgCutloopNetWastePct.toFixed(2),
      t.virginMassSavedVsNaiveKg.toFixed(3),
      t.wasteDivertedVsNaiveKg.toFixed(3),
      t.totalCo2eSavedVsNaiveKg.low.toFixed(3),
      t.totalCo2eSavedVsNaiveKg.central.toFixed(3),
      t.totalCo2eSavedVsNaiveKg.high.toFixed(3),
      t.naiveVirginSheets,
      t.nestedVirginSheets,
      t.cutloopVirginSheets,
    ],
  ];

  return [...header, ...body, ...footer]
    .map((r) => r.map(escapeCsvCell).join(','))
    .join('\n');
}

/**
 * Parses a simple CSV part list: name,width,height,qty,grainLocked[,trimmable]
 */
export function parsePartsCsv(csvText: string): {
  parts: PartSpec[];
  errors: string[];
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const parts: PartSpec[] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    const cols = line.split(',').map((c) => c.trim());
    if (
      idx === 0 &&
      cols[0].toLowerCase().includes('name') &&
      cols[1]?.toLowerCase().includes('width')
    ) {
      return; // skip header
    }
    if (cols.length < 4) {
      errors.push(`Line ${idx + 1}: expected at least 4 columns (name,width,height,qty).`);
      return;
    }
    const label = cols[0] || `Part ${idx + 1}`;
    const widthMm = Number(cols[1]);
    const heightMm = Number(cols[2]);
    const qty = Math.floor(Number(cols[3]));
    const grainLocked =
      cols[4] !== undefined
        ? ['true', '1', 'yes', 'y', 'locked'].includes(cols[4].toLowerCase())
        : false;
    const trimmable =
      cols[5] !== undefined
        ? ['true', '1', 'yes', 'y'].includes(cols[5].toLowerCase())
        : true;

    if (!Number.isFinite(widthMm) || widthMm <= 0 || !Number.isFinite(heightMm) || heightMm <= 0) {
      errors.push(`Line ${idx + 1} ("${label}"): width and height must be positive numbers.`);
      return;
    }
    if (!Number.isFinite(qty) || qty < 1) {
      errors.push(`Line ${idx + 1} ("${label}"): qty must be at least 1.`);
      return;
    }

    parts.push({
      id: `csv-${Date.now().toString(36)}-${idx}`,
      label,
      widthMm,
      heightMm,
      qty,
      grainLocked,
      trimmable,
    });
  });

  return { parts, errors };
}
