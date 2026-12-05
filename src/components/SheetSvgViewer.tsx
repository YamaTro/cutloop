import React, { useState } from 'react';
import type { PackingResult, PlacedPart, SalvagedOffcutRect, SheetLayout } from '../types/cutloop';

interface SheetSvgViewerProps {
  result: PackingResult;
  hoveredPartId: string | null;
  onHoverPart: (partId: string | null) => void;
}

interface HoveredInfo {
  kind: 'part' | 'offcut';
  title: string;
  detail: string;
}

export const SheetSvgViewer: React.FC<SheetSvgViewerProps> = ({
  result,
  hoveredPartId,
  onHoverPart,
}) => {
  const [inspectInfo, setInspectInfo] = useState<HoveredInfo | null>(null);

  // Offcut sheets first, then virgin sheets (preserving solver order within each kind)
  const orderedSheets: SheetLayout[] = [
    ...result.sheets.filter((s) => s.kind === 'offcut'),
    ...result.sheets.filter((s) => s.kind === 'virgin'),
  ];

  const modeLabel =
    result.mode === 'cutloop'
      ? 'CutLoop Circular (Offcut-First)'
      : result.mode === 'nested_virgin'
        ? 'Nested Virgin-Only'
        : 'Naive Strip Layout';

  const handlePartEnter = (part: PlacedPart, sheet: SheetLayout) => {
    onHoverPart(part.partId);
    setInspectInfo({
      kind: 'part',
      title: `${part.label} (#${part.instanceIndex + 1})`,
      detail: `${Math.round(part.width)} × ${Math.round(part.height)} mm at (${part.x.toFixed(1)}, ${part.y.toFixed(1)}) on ${sheet.kind === 'offcut' ? `Reused Offcut ${sheet.sourceOffcutId}` : `Virgin Sheet #${sheet.sheetIndex + 1}`}${part.rotated ? ' · rotated 90°' : ''}${part.grainLocked ? ' · grain locked' : ''}`,
    });
  };

  const handleOffcutEnter = (off: SalvagedOffcutRect) => {
    setInspectInfo({
      kind: 'offcut',
      title: `Salvageable offcut ${off.previewId}`,
      detail: `${Math.round(off.width)} × ${Math.round(off.height)} mm (${off.areaM2.toFixed(2)} m²) — auto-cataloged into Offcut Ledger on Commit Cut`,
    });
  };

  const handleLeave = () => {
    onHoverPart(null);
    setInspectInfo(null);
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h2 className="panel-title">Cut-sheet blueprint — {modeLabel}</h2>
          {result.verification.valid ? (
            <span
              className="badge badge-emerald"
              title={`0 overlaps, strict ${result.sheets[0]?.kerfMm ?? 0} mm kerf, max area error ${result.verification.maxAreaErrorMm2.toFixed(4)} mm²`}
            >
              Geometry verified ({result.verification.totalPartsPlaced}/
              {result.verification.totalPartsExpected} parts)
            </span>
          ) : (
            <span className="badge badge-red">
              Verification warning ({result.verification.violations.length})
            </span>
          )}
        </div>
        <span className="num" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
          {result.algorithmUsed} · {result.elapsedMs.toFixed(1)} ms
        </span>
      </div>

      <div className="legend-bar">
        <div className="legend-items">
          <span className="legend-item">
            <span className="swatch swatch-part" /> Placed part
          </span>
          <span className="legend-item">
            <span className="swatch swatch-offcut" /> Salvageable offcut (preview ID — added on Commit Cut)
          </span>
          <span className="legend-item">
            <span className="swatch swatch-scrap" /> Unrecoverable scrap &amp; kerf
          </span>
        </div>
        <span className="num">
          Net unrecoverable waste: <strong>{result.netWastePct.toFixed(1)}%</strong>{' '}
          ({result.unrecoverableWasteMassKg.toFixed(1)} kg)
        </span>
      </div>

      <div className="blueprint-viewport">
        {inspectInfo && (
          <div className="inspector-strip">
            <span>
              <strong>{inspectInfo.title}</strong> — {inspectInfo.detail}
            </span>
          </div>
        )}

        {orderedSheets.length === 0 ? (
          <div className="sheet-card" style={{ textAlign: 'center', padding: 28, color: 'var(--ink-muted)' }}>
            Add at least one valid part that fits within the stock sheet to view the cut layout.
          </div>
        ) : (
          orderedSheets.map((sheet, visualIdx) => {
            const isOffcut = sheet.kind === 'offcut';
            const pad = 22;
            const vbW = sheet.width + pad * 2;
            const vbH = sheet.height + pad * 2;
            const fontScale = Math.max(sheet.width, sheet.height) / 900;
            const titleFont = Math.max(20, Math.round(24 * fontScale));
            const subFont = Math.max(16, Math.round(19 * fontScale));

            return (
              <div
                key={`${sheet.kind}-${sheet.sourceOffcutId ?? sheet.sheetIndex}-${visualIdx}`}
                className={`sheet-card ${isOffcut ? 'offcut-sheet' : ''}`}
              >
                <div className="sheet-card-header">
                  <div className="sheet-card-title">
                    {isOffcut ? (
                      <>
                        <span className="badge badge-emerald">REUSED OFFCUT</span>
                        <span className="mono">{sheet.sourceOffcutId}</span>
                      </>
                    ) : (
                      <>
                        <span className="badge badge-neutral">VIRGIN SHEET</span>
                        <span>Sheet #{visualIdx + 1}</span>
                      </>
                    )}
                    <span className="num" style={{ color: 'var(--ink-muted)', fontWeight: 500 }}>
                      {Math.round(sheet.width)} × {Math.round(sheet.height)} mm
                    </span>
                  </div>

                  <div className="sheet-card-stats num">
                    <span>
                      Parts: <strong>{sheet.partUtilizationPct.toFixed(1)}%</strong>
                    </span>
                    {sheet.salvagedOffcuts.length > 0 && (
                      <span style={{ color: 'var(--offcut-emerald)' }}>
                        Salvaged:{' '}
                        <strong>
                          {((sheet.salvagedAreaMm2 / sheet.stockAreaMm2) * 100).toFixed(1)}%
                        </strong>{' '}
                        ({sheet.salvagedOffcuts.length})
                      </span>
                    )}
                    <span
                      style={{
                        color:
                          ((sheet.kerfAreaMm2 + sheet.unrecoverableScrapAreaMm2) /
                            sheet.stockAreaMm2) *
                            100 >
                          25
                            ? 'var(--scrap-crimson)'
                            : 'var(--ink-secondary)',
                      }}
                    >
                      Scrap:{' '}
                      <strong>
                        {(
                          ((sheet.kerfAreaMm2 + sheet.unrecoverableScrapAreaMm2) /
                            sheet.stockAreaMm2) *
                          100
                        ).toFixed(1)}
                        %
                      </strong>
                    </span>
                  </div>
                </div>

                <svg
                  className="sheet-svg"
                  viewBox={`0 0 ${vbW} ${vbH}`}
                  role="img"
                  aria-label={`${isOffcut ? `Reused offcut ${sheet.sourceOffcutId}` : `Virgin sheet ${visualIdx + 1}`}, ${sheet.width} by ${sheet.height} millimeters, ${sheet.placedParts.length} parts placed`}
                >
                  <defs>
                    <pattern
                      id={`scrap-hatch-${visualIdx}`}
                      width={26 * fontScale}
                      height={26 * fontScale}
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <rect
                        width={26 * fontScale}
                        height={26 * fontScale}
                        fill="#FEF2F2"
                      />
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2={26 * fontScale}
                        stroke="#FCA5A5"
                        strokeWidth={5 * fontScale}
                      />
                    </pattern>
                  </defs>

                  <g transform={`translate(${pad}, ${pad})`}>
                    {/* Sheet stock base (unrecoverable scrap hatch visible wherever uncovered) */}
                    <rect
                      x={0}
                      y={0}
                      width={sheet.width}
                      height={sheet.height}
                      fill={`url(#scrap-hatch-${visualIdx})`}
                      stroke={isOffcut ? '#047857' : '#334155'}
                      strokeWidth={Math.max(3, 4 * fontScale)}
                    />

                    {/* Salvaged offcuts (emerald) */}
                    {sheet.salvagedOffcuts.map((off) => {
                      const canShowText = off.width >= 220 && off.height >= 140;
                      return (
                        <g
                          key={off.previewId}
                          onMouseEnter={() => handleOffcutEnter(off)}
                          onMouseLeave={handleLeave}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={off.x}
                            y={off.y}
                            width={off.width}
                            height={off.height}
                            fill="#D1FAE5"
                            stroke="#059669"
                            strokeWidth={Math.max(2.5, 3 * fontScale)}
                            strokeDasharray={`${12 * fontScale},${8 * fontScale}`}
                          />
                          {canShowText && (
                            <>
                              <text
                                x={off.x + off.width / 2}
                                y={off.y + off.height / 2 - subFont * 0.45}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fill="#065F46"
                                fontSize={titleFont}
                                fontWeight={700}
                              >
                                {off.previewId}
                              </text>
                              <text
                                x={off.x + off.width / 2}
                                y={off.y + off.height / 2 + subFont * 0.85}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fill="#047857"
                                fontSize={subFont}
                              >
                                {Math.round(off.width)}×{Math.round(off.height)} mm
                              </text>
                            </>
                          )}
                        </g>
                      );
                    })}

                    {/* Placed parts (blueprint cobalt blue) */}
                    {sheet.placedParts.map((part) => {
                      const isHovered = hoveredPartId === part.partId;
                      const canShowLabel = part.width >= 210 && part.height >= 120;
                      const shortLabel =
                        part.label.length > 20
                          ? `${part.label.slice(0, 18)}…`
                          : part.label;

                      return (
                        <g
                          key={`${part.partId}-${part.instanceIndex}`}
                          onMouseEnter={() => handlePartEnter(part, sheet)}
                          onMouseLeave={handleLeave}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={part.x}
                            y={part.y}
                            width={part.width}
                            height={part.height}
                            fill={isHovered ? '#BFDBFE' : '#DBEAFE'}
                            stroke={isHovered ? '#1E3A8A' : '#1D4ED8'}
                            strokeWidth={
                              isHovered
                                ? Math.max(4, 5 * fontScale)
                                : Math.max(2.2, 2.8 * fontScale)
                            }
                          />
                          {canShowLabel && (
                            <>
                              <text
                                x={part.x + part.width / 2}
                                y={part.y + part.height / 2 - subFont * 0.5}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fill="#1E3A8A"
                                fontSize={titleFont}
                                fontWeight={700}
                              >
                                {shortLabel}
                                {part.rotated ? ' ↻' : ''}
                              </text>
                              <text
                                x={part.x + part.width / 2}
                                y={part.y + part.height / 2 + subFont * 0.85}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fill="#1D4ED8"
                                fontSize={subFont}
                              >
                                {Math.round(part.width)}×{Math.round(part.height)} mm
                              </text>
                            </>
                          )}
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
