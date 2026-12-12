import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { CORE_CATEGORIES_UI } from '../utils/constants';
import SurveyResponsesPage from './SurveyResponsesPage';
import {
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Globe,
  FileSpreadsheet,
  AlertTriangle,
} from 'lucide-react';

export default function DataFeedbackCollectionPage({ sources = [], metrics, onRefresh }) {
  const operationalSources = sources.filter(
    s => s.operational || s.enabled || s.availability === 'operational'
  );
  const unconfiguredSources = sources.filter(
    s => !s.operational && !s.enabled && s.availability !== 'operational'
  );

  const [selectedSource, setSelectedSource] = useState(operationalSources[0]?.id || '');
  const [keywordFilter, setKeywordFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [maxRecords, setMaxRecords] = useState(40);
  const [collecting, setCollecting] = useState(false);
  const [collectResult, setCollectResult] = useState(null);
  const [activeTab, setActiveTab] = useState('public'); // 'public' | 'survey'

  useEffect(() => {
    if (operationalSources.length > 0 && !operationalSources.some(s => s.id === selectedSource)) {
      setSelectedSource(operationalSources[0].id);
    }
  }, [sources, selectedSource]);

  const needsUrlInput = selectedSource === 'public_articles';

  const handleRunCollector = async (e) => {
    e.preventDefault();
    if (!selectedSource) return;
    setCollecting(true);
    setCollectResult(null);
    try {
      const res = await api.collectFromSource({
        sourceId: selectedSource,
        options: {
          query: keywordFilter.trim() || undefined,
          category: categoryFilter || undefined,
          url: needsUrlInput ? (targetUrl.trim() || undefined) : undefined,
          maxRecords: Number(maxRecords) || 40,
        },
      });
      setCollectResult(res);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setCollectResult({ status: 'failed', error: err.message });
    } finally {
      setCollecting(false);
    }
  };

  const totals = metrics?.totals || {};
  const recordsBySource = metrics?.records_by_source || [];

  return (
    <div className="space-y-6">
      {/* Cohort Distinction & Source Totals */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Data & Feedback Collection</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Public customer feedback and first-party Google Forms survey responses are stored and analyzed separately.
            </p>
          </div>
          <div className="flex rounded-lg border border-slate-200 p-1 bg-slate-50 gap-1">
            <button
              onClick={() => setActiveTab('public')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === 'public' ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Public Feedback ({totals.total_stored_records ?? 0})
            </button>
            <button
              onClick={() => setActiveTab('survey')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === 'survey' ? 'bg-sky-600 text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Surveys & Interviews ({totals.first_party_survey_count ?? 0})
            </button>
          </div>
        </div>

        {/* Summary by Source */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-slate-100">
          {recordsBySource.map(src => (
            <div key={src.name} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <div className="text-slate-500 truncate">{src.name}</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">{src.count}</div>
            </div>
          ))}
          <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-200 text-xs">
            <div className="text-sky-700 truncate">First-Party Surveys</div>
            <div className="text-base font-bold text-sky-900 mt-0.5">{totals.first_party_survey_respondents ?? 0}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-violet-50 border border-violet-200 text-xs">
            <div className="text-violet-700 truncate">Customer Interviews</div>
            <div className="text-base font-bold text-violet-900 mt-0.5">
              {totals.first_party_interview_participants ?? 0} ({totals.first_party_interview_qa_count ?? 0} Q&A)
            </div>
          </div>
        </div>
      </div>

      {activeTab === 'public' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Collect Public Feedback</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Select an operational source to retrieve genuine customer reviews or public articles.
              </p>
            </div>

            {operationalSources.length === 0 ? (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  No operational public collection sources are currently available. Check the Data Sources page to inspect connector readiness.
                </div>
              </div>
            ) : (
              <form onSubmit={handleRunCollector} className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Operational Source</label>
                  <select
                    value={selectedSource}
                    onChange={(e) => setSelectedSource(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {operationalSources.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Service Category Filter</label>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    <option value="">All Categories</option>
                    {CORE_CATEGORIES_UI.filter(
                      c =>
                        c !== 'Unspecified Service Category' &&
                        c !== 'General / Platform-wide Feedback' &&
                        c !== 'InstaHelp (Excluded)'
                    ).map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {needsUrlInput ? 'Public Article URL' : 'Keyword Filter (Optional)'}
                  </label>
                  {needsUrlInput ? (
                    <input
                      type="url"
                      required
                      value={targetUrl}
                      onChange={(e) => setTargetUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  ) : (
                    <input
                      type="text"
                      value={keywordFilter}
                      onChange={(e) => setKeywordFilter(e.target.value)}
                      placeholder="e.g., ac, salon, plumbing"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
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
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={collecting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {collecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                    {collecting ? 'Collecting...' : 'Collect Feedback'}
                  </button>
                </div>
              </form>
            )}

            {collectResult && (
              <div className={`p-4 rounded-lg border text-xs ${
                collectResult.status === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}>
                <div className="flex items-center gap-2 font-semibold">
                  {collectResult.status === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                  Collection Status: {collectResult.status}
                </div>
                {collectResult.error && <p className="mt-1">{collectResult.error}</p>}
                <p className="mt-1">
                  Fetched: {collectResult.fetched_count ?? 0} · Newly Inserted: {collectResult.inserted_count ?? 0} · Duplicates Skipped: {collectResult.duplicates_count ?? 0} · Total Public Records: {collectResult.total_records ?? totals.total_stored_records}
                </p>
              </div>
            )}

            {unconfiguredSources.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-600">
                <div className="font-semibold text-slate-700">Sources Requiring Configuration:</div>
                {unconfiguredSources.map(s => (
                  <div key={s.id}>
                    • <strong>{s.name}</strong>: {s.readiness?.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <SurveyResponsesPage onRefresh={onRefresh} />
      )}
    </div>
  );
}
