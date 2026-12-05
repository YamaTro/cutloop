import React, { useRef, useState } from 'react';
import { getMaterialById } from '../data/materials';
import type { CutLoopState, MaterialSpec, OffcutRecord } from '../types/cutloop';
import { exportStateJson, parseImportedStateJson } from '../state/storage';
import { buildScrapTagSheetSvg, triggerDownload } from '../utils/exports';

interface OffcutLedgerTabProps {
  state: CutLoopState;
  materials: MaterialSpec[];
  onAddManualOffcut: (input: {
    materialId: string;
    widthMm: number;
    heightMm: number;
    sourceJobName: string;
  }) => void;
  onRemoveOffcut: (offcutId: string) => void;
  onRestoreState: (nextState: CutLoopState) => void;
  onNotify: (msg: string, tone?: 'emerald' | 'amber') => void;
}

export const OffcutLedgerTab: React.FC<OffcutLedgerTabProps> = ({
  state,
  materials,
  onAddManualOffcut,
  onRemoveOffcut,
  onRestoreState,
  onNotify,
}) => {
  const [materialFilter, setMaterialFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'available' | 'consumed' | 'all'>('available');
  const [searchQuery, setSearchQuery] = useState('');

  // Manual add form state
  const [newMatId, setNewMatId] = useState(materials[0]?.id ?? 'plywood_18mm');
  const [newWidth, setNewWidth] = useState(750);
  const [newHeight, setNewHeight] = useState(480);
  const [newSource, setNewSource] = useState('Shop rack inventory');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredOffcuts = state.offcuts.filter((o) => {
    if (materialFilter !== 'all' && o.materialId !== materialFilter) return false;
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${o.id} ${o.sourceJobName ?? ''} ${o.sourceJobId}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const availableOffcuts = state.offcuts.filter((o) => o.status === 'available');
  const totalAvailableAreaM2 = availableOffcuts.reduce(
    (s, o) => s + (o.widthMm * o.heightMm) / 1_000_000,
    0
  );

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newWidth < 50 || newHeight < 50) {
      onNotify('Offcut dimensions must be at least 50 × 50 mm.', 'amber');
      return;
    }
    onAddManualOffcut({
      materialId: newMatId,
      widthMm: newWidth,
      heightMm: newHeight,
      sourceJobName: newSource,
    });
  };

  const handlePrintScrapLabels = () => {
    const svg = buildScrapTagSheetSvg(state.offcuts, materials);
    triggerDownload('cutloop-scrap-labels.svg', svg, 'image/svg+xml');
    onNotify(
      `Exported printable SVG scrap tags for ${availableOffcuts.length} available offcut(s).`,
      'emerald'
    );
  };

  const handleExportBackup = () => {
    const json = exportStateJson(state);
    triggerDownload('cutloop-workshop-backup.json', json, 'application/json');
    onNotify('Downloaded full workshop ledger backup (JSON).', 'emerald');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedStateJson(text);
      if (!parsed.ok) {
        onNotify(parsed.error, 'amber');
      } else {
        onRestoreState(parsed.state);
        onNotify(
          `Restored workshop backup (${parsed.state.offcuts.length} offcuts, ${parsed.state.committedJobs.length} committed jobs).`,
          'emerald'
        );
      }
    } catch {
      onNotify('Failed to read JSON backup file.', 'amber');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Toolbar & Actions */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Shop Offcut Ledger</h2>
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }} className="num">
              {availableOffcuts.length} available piece{availableOffcuts.length === 1 ? '' : 's'} ·{' '}
              {totalAvailableAreaM2.toFixed(2)} m² ready for offcut-first reuse (minimum salvage threshold{' '}
              {state.settings.minOffcutWidthMm}×{state.settings.minOffcutHeightMm} mm)
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-emerald"
              onClick={handlePrintScrapLabels}
              disabled={availableOffcuts.length === 0}
            >
              Print Scrap Labels (SVG)
            </button>
            <button type="button" className="btn" onClick={handleExportBackup}>
              Export Ledger JSON
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
            >
              Import JSON Backup
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
          </div>
        </div>

        {/* Inline Manual Add Offcut Form */}
        <form
          onSubmit={handleAddSubmit}
          className="panel-body"
          style={{
            display: 'grid',
            gridTemplateColumns: '1.5fr 0.7fr 0.7fr 1.4fr auto',
            gap: 10,
            alignItems: 'end',
            background: '#fafbfd',
          }}
        >
          <div className="field">
            <label htmlFor="add-offcut-mat">Add shop scrap — Material</label>
            <select
              id="add-offcut-mat"
              className="select"
              value={newMatId}
              onChange={(e) => setNewMatId(e.target.value)}
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="add-offcut-w">Width (mm)</label>
            <input
              id="add-offcut-w"
              type="number"
              min={50}
              max={4000}
              className="input num"
              value={newWidth}
              onChange={(e) => setNewWidth(Number(e.target.value) || 0)}
            />
          </div>

          <div className="field">
            <label htmlFor="add-offcut-h">Height (mm)</label>
            <input
              id="add-offcut-h"
              type="number"
              min={50}
              max={4000}
              className="input num"
              value={newHeight}
              onChange={(e) => setNewHeight(Number(e.target.value) || 0)}
            />
          </div>

          <div className="field">
            <label htmlFor="add-offcut-src">Source job / rack note</label>
            <input
              id="add-offcut-src"
              type="text"
              className="input"
              value={newSource}
              onChange={(e) => setNewSource(e.target.value)}
              placeholder="e.g. Rack B2, Prior shelf job"
            />
          </div>

          <button type="submit" className="btn btn-primary">
            + Add Offcut
          </button>
        </form>
      </div>

      {/* Filter Bar */}
      <div className="ledger-toolbar">
        <div className="ledger-filters">
          <select
            className="select"
            style={{ width: 'auto' }}
            aria-label="Filter by material"
            value={materialFilter}
            onChange={(e) => setMaterialFilter(e.target.value)}
          >
            <option value="all">All materials</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <select
            className="select"
            style={{ width: 'auto' }}
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'available' | 'consumed' | 'all')
            }
          >
            <option value="available">Available only</option>
            <option value="consumed">Consumed history</option>
            <option value="all">All statuses</option>
          </select>

          <input
            type="search"
            className="input"
            style={{ width: 220 }}
            placeholder="Search ID or source job…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <span className="num" style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
          Showing {filteredOffcuts.length} of {state.offcuts.length} records
        </span>
      </div>

      {/* Offcut Cards Grid with Proportional Mini-Thumbnails */}
      {filteredOffcuts.length === 0 ? (
        <div className="panel panel-body" style={{ textAlign: 'center', padding: 32, color: 'var(--ink-muted)' }}>
          No offcuts match the current filter. Add an offcut above or commit a cut job in Cut Planner to salvage new pieces automatically.
        </div>
      ) : (
        <div className="ledger-grid">
          {filteredOffcuts.map((offcut) => (
            <OffcutCard
              key={offcut.id}
              offcut={offcut}
              material={getMaterialById(materials, offcut.materialId)}
              onRemove={() => onRemoveOffcut(offcut.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface OffcutCardProps {
  offcut: OffcutRecord;
  material: MaterialSpec;
  onRemove: () => void;
}

const OffcutCard: React.FC<OffcutCardProps> = ({ offcut, material, onRemove }) => {
  const areaM2 = (offcut.widthMm * offcut.heightMm) / 1_000_000;
  const maxBoxW = 64;
  const maxBoxH = 42;
  // Scale relative to a standard sheet so relative physical size is immediately intuitive
  const refW = Math.max(material.defaultSheetW, offcut.widthMm);
  const refH = Math.max(material.defaultSheetH, offcut.heightMm);
  const scale = Math.min(maxBoxW / refW, maxBoxH / refH);
  const rectW = Math.max(10, offcut.widthMm * scale);
  const rectH = Math.max(8, offcut.heightMm * scale);

  return (
    <article className={`offcut-card ${offcut.status === 'consumed' ? 'consumed' : ''}`}>
      <div className="offcut-card-top">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 3 }}>
            <span className="mono" style={{ fontWeight: 800, fontSize: 15 }}>
              {offcut.id}
            </span>
            <span
              className={`badge ${offcut.status === 'available' ? 'badge-emerald' : 'badge-neutral'}`}
            >
              {offcut.status === 'available' ? 'Available' : 'Consumed'}
            </span>
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
            {material.name}
          </div>
        </div>

        {/* Proportional mini-thumbnail inside full-sheet outline */}
        <div
          className="offcut-thumb-box"
          title={`Proportional size relative to ${material.defaultSheetW}×${material.defaultSheetH} mm sheet`}
        >
          <svg width="70" height="48" viewBox="0 0 70 48" aria-hidden="true">
            <rect
              x="3"
              y="3"
              width={refW * scale}
              height={refH * scale}
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="1"
              strokeDasharray="2,2"
            />
            <rect
              x="3"
              y="3"
              width={rectW}
              height={rectH}
              fill={offcut.status === 'available' ? '#A7F3D0' : '#E2E8F0'}
              stroke={offcut.status === 'available' ? '#047857' : '#64748B'}
              strokeWidth="1.2"
            />
          </svg>
        </div>
      </div>

      <div
        className="num"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 13,
          padding: '6px 8px',
          background: '#f8fafc',
          borderRadius: 4,
          border: '1px solid #eef2f6',
        }}
      >
        <strong>
          {Math.round(offcut.widthMm)} × {Math.round(offcut.heightMm)} mm
        </strong>
        <span style={{ color: 'var(--ink-secondary)' }}>
          {areaM2.toFixed(2)} m² · {material.thicknessMm} mm
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 11.5,
          color: 'var(--ink-muted)',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 195 }}>
          From: {offcut.sourceJobName ?? offcut.sourceJobId} · {offcut.createdAt.slice(0, 10)}
        </span>
        <button
          type="button"
          className="btn btn-ghost-danger btn-sm"
          onClick={onRemove}
          aria-label={`Delete offcut ${offcut.id}`}
        >
          Remove
        </button>
      </div>
    </article>
  );
};
