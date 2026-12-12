import React, { useState } from 'react';
import { api } from '../services/api';
import {
  SOURCE_PLATFORMS_UI,
  CORE_CATEGORIES_UI,
} from '../utils/constants';
import {
  Play,
  Upload,
  FileText,
  Link as LinkIcon,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldAlert,
} from 'lucide-react';

export default function DataCollectionPage({ sources = [], collectionLogs = [], onRefresh }) {
  const [selectedSource, setSelectedSource] = useState('apple_app_store');
  const [query, setQuery] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [maxRecords, setMaxRecords] = useState(40);
  const [useLlm, setUseLlm] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [collectResult, setCollectResult] = useState(null);

  // Manual single-record form
  const [manualText, setManualText] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [manualPlatform, setManualPlatform] = useState('reddit');
  const [manualCategory, setManualCategory] = useState('');
  const [manualCity, setManualCity] = useState('');
  const [manualPubDate, setManualPubDate] = useState('');

  // Bulk CSV / JSON
  const [bulkMode, setBulkMode] = useState('csv');
  const [bulkText, setBulkText] = useState('');
  const [importStatus, setImportStatus] = useState(null);
  const [importing, setImporting] = useState(false);

  const handleRunCollector = async (e) => {
    e.preventDefault();
    setCollecting(true);
    setCollectResult(null);
    try {
      const res = await api.collectFromSource({
        sourceId: selectedSource,
        options: {
          query: query.trim() || undefined,
          url: targetUrl.trim() || undefined,
          maxRecords: Number(maxRecords) || 30,
        },
        analyzeAfter: true,
        useLlm,
      });
      setCollectResult(res);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setCollectResult({ status: 'failed', error: err.message });
    } finally {
      setCollecting(false);
    }
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    setImporting(true);
    setImportStatus(null);
    try {
      const res = await api.importManual({
        record: {
          original_text: manualText,
          original_source_url: manualUrl || null,
          source_platform: manualPlatform,
          service_category: manualCategory || null,
          city: manualCity || null,
          publication_date: manualPubDate || 'UNKNOWN',
        },
        useLlm,
      });
      setImportStatus(res);
      if (res.inserted_count > 0) {
        setManualText('');
        setManualUrl('');
      }
      if (onRefresh) await onRefresh();
    } catch (err) {
      setImportStatus({ error: err.message });
    } finally {
      setImporting(false);
    }
  };

  const handleBulkSubmit = async (e) => {
    e.preventDefault();
    setImporting(true);
    setImportStatus(null);
    try {
      const payload = bulkMode === 'csv'
        ? { csvText: bulkText, defaultPlatform: manualPlatform, useLlm }
        : { jsonText: bulkText, defaultPlatform: manualPlatform, useLlm };
      const res = await api.importManual(payload);
      setImportStatus(res);
      if (res.inserted_count > 0) setBulkText('');
      if (onRefresh) await onRefresh();
    } catch (err) {
      setImportStatus({ error: err.message });
    } finally {
      setImporting(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (file.name.endsWith('.json')) {
      setBulkMode('json');
    } else {
      setBulkMode('csv');
    }
    setBulkText(text);
  };

  const needsUrlInput = ['trustpilot_consumer', 'shareholder_letters_earnings', 'public_articles'].includes(selectedSource);

  return (
    <div className="space-y-6">
      {/* Automated Source Collector */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Automated Public Source Collection</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Collects real, traceable records directly from permitted APIs and public endpoints. Failed or restricted sources are reported honestly.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
            <input
              type="checkbox"
              checked={useLlm}
              onChange={(e) => setUseLlm(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Run configured LLM analysis on collected records
          </label>
        </div>

        <form onSubmit={handleRunCollector} className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Source Connector</label>
            <select
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {sources
                .filter(s => s.id !== 'manual_import')
                .map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.readiness?.status})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {needsUrlInput ? 'Public Source URL (Optional / Specific)' : 'Keyword Filter (Optional)'}
            </label>
            {needsUrlInput ? (
              <input
                type="url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            ) : (
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g., AC, salon, cleaning, local"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Max Records</label>
            <input
              type="number"
              min={5}
              max={200}
              value={maxRecords}
              onChange={(e) => setMaxRecords(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={collecting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {collecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {collecting ? 'Collecting...' : 'Run Collector'}
            </button>
          </div>
        </form>

        {collectResult && (
          <div className={`mt-4 p-4 rounded-lg border text-xs ${
            collectResult.status === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}>
            <div className="flex items-center gap-2 font-semibold">
              {collectResult.status === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              Status: {collectResult.status}
            </div>
            {collectResult.error && <p className="mt-1">{collectResult.error}</p>}
            <p className="mt-1">
              Fetched: {collectResult.fetched_count ?? 0} · New Inserted: {collectResult.inserted_count ?? 0} · Duplicates Skipped: {collectResult.duplicates_count ?? 0} · Rejected: {collectResult.rejected_count ?? 0}
            </p>
          </div>
        )}
      </div>

      {/* Manual Single Record + Bulk CSV/JSON Import */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <LinkIcon className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">Manual Real Quote / URL Import</h3>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Use this for public Reddit threads, Trustpilot/Consumer complaints, YouTube comments, or earnings call excerpts.
            Records with a valid public HTTP(S) URL are classified <span className="font-semibold text-emerald-700">GENUINE</span>; records without a verifiable URL are marked <span className="font-semibold text-amber-700">UNVERIFIED</span>.
          </p>
          <form onSubmit={handleManualSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Original Verbatim Text *</label>
              <textarea
                required
                rows={4}
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="Paste exact customer review, comment, or transcript excerpt..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Original Source URL</label>
                <input
                  type="url"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  placeholder="https://reddit.com/r/..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Source Platform</label>
                <select
                  value={manualPlatform}
                  onChange={(e) => setManualPlatform(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {SOURCE_PLATFORMS_UI.map(p => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Service Category</label>
                <select
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Auto-detect / UNKNOWN</option>
                  {CORE_CATEGORIES_UI.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City (Optional)</label>
                <input
                  type="text"
                  value={manualCity}
                  onChange={(e) => setManualCity(e.target.value)}
                  placeholder="e.g., Bengaluru"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Publication Date</label>
                <input
                  type="date"
                  value={manualPubDate}
                  onChange={(e) => setManualPubDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={importing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              Save Real Record
            </button>
          </form>
        </div>

        {/* Bulk CSV / JSON Import */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-semibold text-slate-900">Bulk CSV / JSON Import</h3>
            </div>
            <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setBulkMode('csv')}
                className={`px-3 py-1 font-medium ${bulkMode === 'csv' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600'}`}
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => setBulkMode('json')}
                className={`px-3 py-1 font-medium ${bulkMode === 'json' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600'}`}
              >
                JSON
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 mb-3">
            Expected columns/keys: <code className="bg-slate-100 px-1 rounded">original_text</code>,{' '}
            <code className="bg-slate-100 px-1 rounded">original_source_url</code>,{' '}
            <code className="bg-slate-100 px-1 rounded">source_platform</code>,{' '}
            <code className="bg-slate-100 px-1 rounded">publication_date</code>. Any record marked <code className="bg-rose-50 text-rose-700 px-1 rounded">DEMO</code> is automatically blocked.
          </p>

          <form onSubmit={handleBulkSubmit} className="space-y-3">
            <input
              type="file"
              accept=".csv,.json"
              onChange={handleFileUpload}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-medium file:bg-slate-50 hover:file:bg-slate-100"
            />
            <textarea
              rows={7}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={bulkMode === 'csv'
                ? 'original_text,original_source_url,source_platform,publication_date\n"..."'
                : '[{"original_text": "...", "original_source_url": "https://...", "source_platform": "reddit"}]'}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
            <button
              type="submit"
              disabled={importing || !bulkText.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              Import {bulkMode.toUpperCase()} Batch
            </button>
          </form>

          {importStatus && (
            <div className={`mt-4 p-3 rounded-lg border text-xs ${
              importStatus.error ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}>
              {importStatus.error ? (
                <div className="flex items-center gap-1.5 font-medium"><ShieldAlert className="w-4 h-4" /> {importStatus.error}</div>
              ) : (
                <div>
                  Inserted: <strong>{importStatus.inserted_count}</strong> · Duplicates skipped: <strong>{importStatus.duplicates_count}</strong> · Rejected: <strong>{importStatus.rejected_count}</strong>
                  {importStatus.rejected_details?.length > 0 && (
                    <ul className="mt-1 list-disc list-inside text-rose-700">
                      {importStatus.rejected_details.slice(0, 4).map((r, i) => (
                        <li key={i}>{r.classification}: {r.reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Collection Logs */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Recent Collection & Import Logs</h3>
        {collectionLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No collection runs recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Source</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Fetched</th>
                  <th className="py-2 px-3">Inserted</th>
                  <th className="py-2 px-3">Duplicates</th>
                  <th className="py-2 px-3">Rejected</th>
                  <th className="py-2 px-3">Details / Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {collectionLogs.slice(0, 20).map(log => (
                  <tr key={log.log_id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{new Date(log.timestamp).toLocaleString()}</td>
                    <td className="py-2 px-3 font-medium text-slate-800">{log.source_name || log.source_id}</td>
                    <td className="py-2 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        log.status === 'success' ? 'bg-emerald-50 text-emerald-700' :
                        log.status === 'unavailable' || log.status === 'not_configured' ? 'bg-amber-50 text-amber-700' :
                        'bg-rose-50 text-rose-700'
                      }`}>
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2 px-3">{log.fetched_count ?? 0}</td>
                    <td className="py-2 px-3 font-semibold">{log.collected_count ?? 0}</td>
                    <td className="py-2 px-3">{log.duplicates_count ?? 0}</td>
                    <td className="py-2 px-3">{log.rejected_count ?? 0}</td>
                    <td className="py-2 px-3 text-slate-600 max-w-xs truncate">{log.error || 'OK'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
