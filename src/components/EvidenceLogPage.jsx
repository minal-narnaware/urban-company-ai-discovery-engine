import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { CORE_CATEGORIES_UI, REPEAT_EVIDENCE_UI, SENTIMENTS_UI } from '../utils/constants';
import { ClassificationBadge, SourceLink } from './ui/Badges';
import {
  CheckCircle2,
  XCircle,
  Edit3,
  History,
  AlertTriangle,
  Plus,
} from 'lucide-react';

export default function EvidenceLogPage({ preselectedRecord, onClearPreselected, onRefresh }) {
  const [entries, setEntries] = useState([]);
  const [metrics, setMetrics] = useState({});
  const [allRecords, setAllRecords] = useState([]);
  const [filterMode, setFilterMode] = useState('all'); // all | disagreements | agreed | corrected | rejected
  const [selectedForForm, setSelectedForForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form fields
  const [statusChoice, setStatusChoice] = useState('validated_agreed');
  const [sentiment, setSentiment] = useState('UNKNOWN');
  const [category, setCategory] = useState('UNKNOWN');
  const [theme, setTheme] = useState('');
  const [repeatEvidence, setRepeatEvidence] = useState('UNKNOWN');
  const [altBehaviour, setAltBehaviour] = useState('UNKNOWN');
  const [reason, setReason] = useState('');

  const loadData = async () => {
    const [evRes, recRes] = await Promise.all([
      api.getEvidenceLog(),
      api.getRecords({ limit: 200 }),
    ]);
    setEntries(evRes.entries || []);
    setMetrics(evRes.metrics || {});
    setAllRecords(recRes.records || []);
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (preselectedRecord) {
      openValidationForm(preselectedRecord);
      if (onClearPreselected) onClearPreselected();
    }
  }, [preselectedRecord]);

  const openValidationForm = (recOrEntry) => {
    const isEntry = Boolean(recOrEntry.original_ai_prediction);
    const ai = isEntry ? recOrEntry.original_ai_prediction : recOrEntry;
    const hu = isEntry ? recOrEntry.human_label : recOrEntry;

    setSelectedForForm({
      record_id: recOrEntry.record_id,
      original_text: isEntry ? recOrEntry.original_text_snapshot : recOrEntry.original_text,
      original_ai_prediction: {
        sentiment: ai.sentiment || 'UNKNOWN',
        service_category: ai.service_category || 'UNKNOWN',
        behavioural_theme: ai.behavioural_theme || 'UNKNOWN',
        repeat_booking_evidence: ai.repeat_booking_evidence || 'UNKNOWN',
      },
    });
    setStatusChoice(isEntry ? recOrEntry.validation_status : 'validated_agreed');
    setSentiment(hu.sentiment || 'UNKNOWN');
    setCategory(hu.service_category || 'UNKNOWN');
    setTheme(hu.behavioural_theme || 'UNKNOWN');
    setRepeatEvidence(hu.repeat_booking_evidence || 'UNKNOWN');
    setAltBehaviour(hu.alternative_provider_behaviour || 'UNKNOWN');
    setReason(isEntry ? (recOrEntry.correction_reason || '') : '');
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedForForm) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await api.submitValidation({
        record_id: selectedForForm.record_id,
        validation_status: statusChoice,
        human_label: {
          sentiment,
          service_category: category,
          behavioural_theme: theme,
          repeat_booking_evidence: repeatEvidence,
          alternative_provider_behaviour: altBehaviour,
        },
        correction_reason: reason,
      });
      await loadData();
      if (onRefresh) await onRefresh();
      setSelectedForForm(null);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const filteredEntries = entries.filter(e => {
    if (filterMode === 'disagreements') return !e.agreement?.overall_agreed || e.validation_status === 'corrected' || e.validation_status === 'rejected';
    if (filterMode === 'agreed') return e.validation_status === 'validated_agreed';
    if (filterMode === 'corrected') return e.validation_status === 'corrected';
    if (filterMode === 'rejected') return e.validation_status === 'rejected';
    return true;
  });

  const loggedIds = new Set(entries.map(e => e.record_id));
  const unloggedRecords = allRecords.filter(r => !loggedIds.has(r.record_id));

  return (
    <div className="space-y-6">
      {/* Agreement & Error Rate Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Total Logged Records</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{metrics.total_entries ?? 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Human Agreement Rate</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{metrics.agreement_rate_pct ?? 0}%</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">AI Error / Override Rate</div>
          <div className="text-2xl font-bold text-rose-600 mt-1">{metrics.error_rate_pct ?? 0}%</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Corrected Examples</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{metrics.corrected_count ?? 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Rejected AI Outputs</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{metrics.rejected_count ?? 0}</div>
        </div>
      </div>

      {/* Per-Field Accuracy */}
      {metrics.field_accuracy && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-700 mb-2">Per-Field AI vs Human Agreement Accuracy</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            {Object.entries(metrics.field_accuracy).map(([field, stat]) => (
              <div key={field} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-slate-500 capitalize">{field.replace(/_/g, ' ')}</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {stat.rate_pct}% ({stat.agreed}/{stat.total})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Human Validation / Correction Workbench Form */}
      {selectedForForm && (
        <div className="bg-white rounded-xl border-2 border-indigo-500 p-6 shadow-md space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Human Validation & Correction: <span className="font-mono text-indigo-600">{selectedForForm.record_id}</span>
            </h3>
            <button onClick={() => setSelectedForForm(null)} className="text-xs text-slate-500 hover:text-slate-800">
              Cancel
            </button>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap">
            {selectedForForm.original_text}
          </div>

          <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs">
            <div className="font-semibold text-indigo-900 mb-1">Preserved Original AI Prediction (Immutable):</div>
            <div className="flex flex-wrap gap-3 text-indigo-800">
              <span>Sentiment: <strong>{selectedForForm.original_ai_prediction.sentiment}</strong></span>
              <span>Category: <strong>{selectedForForm.original_ai_prediction.service_category}</strong></span>
              <span>Theme: <strong>{selectedForForm.original_ai_prediction.behavioural_theme}</strong></span>
              <span>Repeat: <strong>{selectedForForm.original_ai_prediction.repeat_booking_evidence}</strong></span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Validation Decision</label>
                <select
                  value={statusChoice}
                  onChange={(e) => setStatusChoice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="validated_agreed">Validated (AI Agreed)</option>
                  <option value="corrected">Corrected (Human Override)</option>
                  <option value="rejected">Rejected AI Output</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Human Sentiment</label>
                <select
                  value={sentiment}
                  onChange={(e) => setSentiment(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  {SENTIMENTS_UI.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Human Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  {CORE_CATEGORIES_UI.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Human Theme</label>
                <input
                  type="text"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Repeat Evidence</label>
                <select
                  value={repeatEvidence}
                  onChange={(e) => setRepeatEvidence(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  {REPEAT_EVIDENCE_UI.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Correction / Validation Reason {statusChoice !== 'validated_agreed' && '(Required)'}
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Document why the AI output was confirmed, corrected, or rejected..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            {errorMsg && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-3 py-2">{errorMsg}</div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Human Validation'}
            </button>
          </form>
        </div>
      )}

      {/* Quick Add Unlogged Record */}
      {unloggedRecords.length > 0 && !selectedForForm && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <strong>{unloggedRecords.length}</strong> stored record(s) are not yet in the Evidence Validation Log.
          </div>
          <div className="flex items-center gap-2">
            <select
              id="quick-label-select"
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white max-w-md"
              defaultValue=""
              onChange={(e) => {
                const rec = unloggedRecords.find(r => r.record_id === e.target.value);
                if (rec) openValidationForm(rec);
              }}
            >
              <option value="" disabled>Select a record to human-label...</option>
              {unloggedRecords.slice(0, 50).map(r => (
                <option key={r.record_id} value={r.record_id}>
                  [{r.source_platform}] {r.original_text.slice(0, 80)}...
                </option>
              ))}
            </select>
            <button
              onClick={() => unloggedRecords[0] && openValidationForm(unloggedRecords[0])}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" /> Label Next
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar + Entries Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
          <div className="text-sm font-semibold text-slate-900">
            AI Evidence Validation Log ({filteredEntries.length})
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { id: 'all', label: 'All' },
              { id: 'disagreements', label: 'Disagreements / Overrides' },
              { id: 'agreed', label: 'Agreed' },
              { id: 'corrected', label: 'Corrected' },
              { id: 'rejected', label: 'Rejected' },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1 rounded-full border font-medium ${
                  filterMode === tab.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No evidence validation entries match this filter yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredEntries.map(entry => {
              const ai = entry.original_ai_prediction || {};
              const hu = entry.human_label || {};
              return (
                <div key={entry.log_entry_id} className="p-5 space-y-3 hover:bg-slate-50/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                        {entry.record_id}
                      </span>
                      <ClassificationBadge value={entry.data_classification} />
                      <SourceLink url={entry.original_source_url} platform={entry.source_platform} />
                      {entry.validation_status === 'validated_agreed' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" /> Agreed
                        </span>
                      )}
                      {entry.validation_status === 'corrected' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                          <AlertTriangle className="w-3 h-3" /> Human Corrected
                        </span>
                      )}
                      {entry.validation_status === 'rejected' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
                          <XCircle className="w-3 h-3" /> AI Rejected
                        </span>
                      )}
                    </div>

                    <button
                      onClick={() => openValidationForm(entry)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit / Override
                    </button>
                  </div>

                  <p className="text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                    "{entry.original_text_snapshot}"
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg border border-slate-200 bg-white">
                      <div className="font-semibold text-slate-500 mb-1">Original AI Prediction</div>
                      <div className="space-y-0.5 text-slate-700">
                        <div>Sentiment: <strong>{ai.sentiment}</strong></div>
                        <div>Category: <strong>{ai.service_category}</strong></div>
                        <div>Theme: <strong>{ai.behavioural_theme}</strong></div>
                        <div>Repeat Evidence: <strong>{ai.repeat_booking_evidence}</strong></div>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/30">
                      <div className="font-semibold text-indigo-800 mb-1">Human Label</div>
                      <div className="space-y-0.5 text-slate-800">
                        <div>Sentiment: <strong>{hu.sentiment}</strong></div>
                        <div>Category: <strong>{hu.service_category}</strong></div>
                        <div>Theme: <strong>{hu.behavioural_theme}</strong></div>
                        <div>Repeat Evidence: <strong>{hu.repeat_booking_evidence}</strong></div>
                      </div>
                    </div>
                  </div>

                  {entry.correction_reason && (
                    <div className="text-xs text-slate-700 bg-amber-50/60 border border-amber-200 rounded px-3 py-2">
                      <strong>Reason:</strong> {entry.correction_reason}
                    </div>
                  )}

                  {entry.correction_history?.length > 0 && (
                    <details className="text-xs text-slate-500">
                      <summary className="cursor-pointer inline-flex items-center gap-1 hover:text-slate-800">
                        <History className="w-3.5 h-3.5" /> Correction History ({entry.correction_history.length} event(s))
                      </summary>
                      <ul className="mt-2 space-y-1 pl-4 list-disc">
                        {entry.correction_history.map((h, i) => (
                          <li key={i}>
                            {new Date(h.timestamp).toLocaleString()} — <strong>{h.action}</strong> by {h.actor}: {h.reason || 'Recorded'}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
