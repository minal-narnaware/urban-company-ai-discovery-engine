import React, { useState, useEffect, useRef, useMemo } from 'react';
import { api } from '../services/api';
import {
  ClassificationBadge,
  SentimentBadge,
  RepeatEvidenceBadge,
  CohortExclusionBadge,
} from './ui/Badges';
import {
  FileSpreadsheet,
  Upload,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Eye,
  Trash2,
  GitCompare,
  Lock,
  Search,
  X,
  Download,
  Users,
  MessageSquare,
} from 'lucide-react';

function computeClientMappingValidation(headers = [], mapping = {}, uploadType = 'google_forms_legacy') {
  const targets = new Set(headers.map(h => mapping[h]).filter(Boolean));
  const missing = [];

  if (uploadType === 'customer_interview') {
    if (!targets.has('user_number')) missing.push('User Number');
    if (!targets.has('customer_cohort') && !targets.has('repeat_status')) missing.push('Customer Cohort (Repeat / Non-repeat)');
    if (!targets.has('service_category')) missing.push('Services Booked');
    if (!targets.has('interview_question')) missing.push('Interview Questions');
    if (!targets.has('interview_answer')) missing.push('Customer Responses');
  } else if (uploadType === 'survey_response') {
    if (!targets.has('user_number')) missing.push('User Number');
    if (!targets.has('customer_cohort') && !targets.has('repeat_status')) missing.push('Customer Cohort (Repeat / Non-repeat)');
    if (!targets.has('service_category')) missing.push('Service Category');

    const qCount = headers.filter(h => mapping[h] === 'survey_question').length;
    const aCount = headers.filter(h => mapping[h] === 'survey_answer').length;
    const wideOpenCount = headers.filter(h =>
      ['feedback_text', 'repeat_non_repeat_reason', 'expectation_text', 'trust_barrier_text'].includes(mapping[h])
    ).length;

    if ((qCount === 0 || aCount === 0) && wideOpenCount === 0) {
      missing.push('At least one Survey Question & Answer pair');
    } else if (qCount !== aCount) {
      missing.push(`Matched Question/Answer columns (${qCount} question col(s) vs ${aCount} answer col(s))`);
    }
  } else {
    const hasOpen = headers.some(h =>
      ['feedback_text', 'repeat_non_repeat_reason', 'expectation_text', 'trust_barrier_text', 'survey_answer'].includes(mapping[h])
    );
    if (!hasOpen) missing.push('At least one Customer Feedback / Answer column');
  }

  return { valid: missing.length === 0, missing };
}

export default function SurveyResponsesPage({ onRefresh }) {
  const fileInputRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    total_stored: 0,
    total_matching: 0,
    counts: {
      interview_participants: 0,
      interview_qa_pairs: 0,
      survey_respondents: 0,
      survey_individual_answers: 0,
    },
    surveys: [],
    categories: [],
    responses: [],
    analysis: null,
  });

  // Filters
  const [filters, setFilters] = useState({
    uploadType: '',
    surveyName: '',
    category: '',
    dateFrom: '',
    dateTo: '',
    q: '',
  });

  // Upload & Mapping Wizard State
  const [showImporter, setShowImporter] = useState(false);
  const [uploadType, setUploadType] = useState('auto'); // 'auto' | 'customer_interview' | 'survey_response'
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState('');
  const [surveyName, setSurveyName] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [mapping, setMapping] = useState({});
  const [previewError, setPreviewError] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [selectedResponse, setSelectedResponse] = useState(null);

  const loadSurveys = async (activeFilters = filters) => {
    setLoading(true);
    try {
      const res = await api.getSurveys(activeFilters);
      setData(res);
    } catch (err) {
      console.error('Failed to load survey & interview responses:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSurveys(filters);
  }, [filters]);

  const effectivePreviewType = previewData?.upload_type || (uploadType === 'auto' ? 'survey_response' : uploadType);
  const liveValidation = useMemo(() => {
    if (!previewData) return { valid: true, missing: [] };
    return computeClientMappingValidation(previewData.headers || [], mapping, effectivePreviewType);
  }, [previewData, mapping, effectivePreviewType]);

  const runPreview = async (text, requestedType = uploadType) => {
    setPreviewError('');
    setImportResult(null);
    try {
      const prev = await api.previewSurveyCsv(text, requestedType);
      setPreviewData(prev);
      setMapping(prev.suggested_mapping || {});
      setShowImporter(true);
    } catch (err) {
      setPreviewData(null);
      setPreviewError(err.message);
      setShowImporter(true);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    if (!surveyName) {
      setSurveyName(file.name.replace(/\.csv$/i, '').replace(/[_-]+/g, ' '));
    }
    const text = await file.text();
    setCsvText(text);
    await runPreview(text, uploadType);
  };

  const handleUploadTypeSwitch = async (nextType) => {
    setUploadType(nextType);
    if (csvText.trim()) {
      await runPreview(csvText, nextType);
    }
  };

  const handleConfirmImport = async () => {
    setImporting(true);
    setPreviewError('');
    try {
      const res = await api.importSurveyCsv({
        csvText,
        surveyName: surveyName.trim() || (effectivePreviewType === 'customer_interview' ? 'Customer Interview Cohort' : 'Google Forms Survey'),
        mapping,
        uploadType: previewData?.upload_type || uploadType,
      });
      setImportResult(res);
      setPreviewData(null);
      setCsvText('');
      setFileName('');
      await loadSurveys(filters);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setPreviewError(err.message);
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this record?')) return;
    await api.deleteSurveyResponse(id);
    await loadSurveys(filters);
    if (onRefresh) await onRefresh();
  };

  const counts = data.counts || {};
  const analysis = data.analysis || {};
  const interviewSummary = analysis.interview_summary || {};
  const surveySummary = analysis.survey_summary || {};
  const comparison = analysis.comparison_with_public || {};

  return (
    <div className="space-y-6">
      {/* Privacy & Cohort Separation Banner */}
      <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Lock className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
          <div className="text-xs text-sky-950 leading-relaxed max-w-3xl">
            <span className="font-semibold">First-Party Research Isolation & Privacy:</span>{' '}
            Customer Interviews (<code className="bg-white px-1 py-0.5 rounded border border-sky-200">FIRST_PARTY_INTERVIEW</code>) and
            Survey Responses (<code className="bg-white px-1 py-0.5 rounded border border-sky-200">FIRST_PARTY_SURVEY</code>) are stored and analyzed separately from public feedback.
            Personal information is stripped before storage, extra columns are preserved, and participant/respondent counts stay separate from Q&A answer counts.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.total_stored > 0 && (
            <a
              href="/api/surveys/export/csv"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-300 bg-white text-xs font-medium text-sky-800 hover:bg-sky-100"
            >
              <Download className="w-3.5 h-3.5" /> Export First-Party CSV
            </a>
          )}
          <button
            onClick={() => {
              setShowImporter(s => !s);
              setImportResult(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Interview / Survey CSV
          </button>
        </div>
      </div>

      {/* Downloadable CSV Templates & Schema Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-violet-200 p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-violet-600" />
                <h3 className="text-sm font-semibold text-slate-900">Customer Interview CSV Template</h3>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                Long Format (1 Row = 1 Q&A Pair)
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5">
              Repeat <strong>User Number</strong> and <strong>Customer Cohort</strong> across each participant’s question-answer rows. Extra metadata columns are preserved automatically.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
              {[
                'User Number',
                'Customer Cohort (Repeat / Non-repeat)',
                'Services Booked',
                'Interview Questions',
                'Customer Responses',
              ].map(col => (
                <span key={col} className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 font-medium text-slate-700">
                  {col}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">Exact questions & answers preserved · No AI tags needed</span>
            <a
              href="/api/surveys/templates/customer_interview"
              download="urban-company-customer-interview-template.csv"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-300 bg-violet-50 text-violet-800 text-xs font-medium hover:bg-violet-100"
            >
              <Download className="w-3.5 h-3.5" /> Download Interview Template
            </a>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-sky-200 p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-sky-600" />
                <h3 className="text-sm font-semibold text-slate-900">Survey Response CSV Template</h3>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                Wide Format (1 Row = 1 Respondent)
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5">
              One row per respondent with paired <strong>Question N / Answer N</strong> columns (supports any number of questions; optional answers may be blank). Extra columns are preserved.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
              {[
                'User Number',
                'Customer Cohort (Repeat / Non-repeat)',
                'Service Category',
                'Question 1, Answer 1, Question 2, Answer 2 ...',
              ].map(col => (
                <span key={col} className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 font-medium text-slate-700">
                  {col}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">Header-only template · Respondent count kept separate from answer count</span>
            <a
              href="/api/surveys/templates/survey_response"
              download="urban-company-survey-response-template.csv"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 text-sky-800 text-xs font-medium hover:bg-sky-100"
            >
              <Download className="w-3.5 h-3.5" /> Download Survey Template
            </a>
          </div>
        </div>
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Import Result Notification */}
      {importResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-950 space-y-1">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Imported "{importResult.survey_name}" ({importResult.upload_type === 'customer_interview' ? 'Customer Interview' : 'Survey Response'})
          </div>
          <div>
            Rows Parsed: <strong>{importResult.total_rows_parsed}</strong> ·{' '}
            Unique Users Imported: <strong>{importResult.unique_participants_or_respondents ?? importResult.inserted_count}</strong> ·{' '}
            Inserted Records: <strong>{importResult.inserted_count}</strong> ·{' '}
            Duplicates Skipped: <strong>{importResult.duplicates_count}</strong> ·{' '}
            Rejected: <strong>{importResult.rejected_count}</strong>
          </div>
          {importResult.rejected_details?.length > 0 && (
            <ul className="mt-1 list-disc list-inside text-rose-700">
              {importResult.rejected_details.slice(0, 5).map((r, i) => (
                <li key={i}>Row {r.row_number} ({r.classification}): {r.reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* CSV Importer & Column Mapper */}
      {showImporter && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Import Customer Interview or Survey CSV</h2>
            </div>
            <button onClick={() => setShowImporter(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">1. Dataset Template Format</label>
              <select
                value={uploadType}
                onChange={(e) => handleUploadTypeSwitch(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                <option value="auto">Auto-detect from CSV Headers</option>
                <option value="customer_interview">Customer Interview Template (1 row = 1 Q&A pair)</option>
                <option value="survey_response">Survey Response Template (1 row = 1 respondent)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">2. Choose CSV File</label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-indigo-400 bg-indigo-50/40 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
              >
                <Upload className="w-4 h-4" />
                {fileName ? `Selected: ${fileName}` : 'Select .csv file from computer'}
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">3. Cohort / Study Label</label>
              <input
                type="text"
                value={surveyName}
                onChange={(e) => setSurveyName(e.target.value)}
                placeholder="e.g., Dec Repeat Discovery Cohort"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          {!previewData && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">Or Paste CSV Text Directly</label>
              <textarea
                rows={4}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="Paste Customer Interview or Survey Response CSV content (with header row)..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
              <button
                type="button"
                disabled={!csvText.trim()}
                onClick={() => runPreview(csvText, uploadType)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                Validate & Preview CSV
              </button>
            </div>
          )}

          {previewError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {previewError}
            </div>
          )}

          {previewData && (
            <div className="space-y-4 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-800 font-semibold border border-indigo-200">
                  Detected Format: {effectivePreviewType === 'customer_interview'
                    ? 'Customer Interview (Long Format)'
                    : effectivePreviewType === 'survey_response'
                      ? 'Survey Response (Wide Format)'
                      : 'Google Forms Wide CSV'}
                </span>
                <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
                  Rows: <strong>{previewData.total_rows}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
                  Unique Users: <strong>{previewData.distinct_users_count}</strong>
                </span>
                {previewData.extra_columns_count > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Extra Columns Preserved: <strong>{previewData.extra_columns_count}</strong>
                  </span>
                )}
              </div>

              {!liveValidation.valid && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>Missing required column mapping(s):</strong> {liveValidation.missing.join(', ')}. Map your CSV headers below before importing.
                  </div>
                </div>
              )}

              {previewData.detected_pii_columns?.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Detected personal-info column(s) [{previewData.detected_pii_columns.join(', ')}] — automatically stripped before storage.
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                  Column Mapping ({previewData.headers.length} columns — unmatched columns default to Preserve as Extra Column)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {previewData.headers.map(h => (
                    <div key={h} className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-xs font-medium text-slate-800 truncate" title={h}>{h}</span>
                      <select
                        value={mapping[h] || 'preserve_extra'}
                        onChange={(e) => setMapping(m => ({ ...m, [h]: e.target.value }))}
                        className="rounded border border-slate-300 px-2 py-1 text-xs bg-white max-w-[260px]"
                      >
                        {(previewData.available_targets || []).map(t => (
                          <option key={t.id} value={t.id}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                  Preview (First {previewData.preview_rows.length} of {previewData.total_rows} rows)
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        {previewData.headers.map(h => (
                          <th key={h} className="py-2 px-3 whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewData.preview_rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {previewData.headers.map(h => (
                            <td key={h} className="py-2 px-3 text-slate-700 max-w-[200px] truncate">
                              {mapping[h] === 'pii_ignore' ? (
                                <span className="text-amber-700 font-mono text-[11px]">[EXCLUDED_PII]</span>
                              ) : (
                                row[h] || <span className="text-slate-400 italic">(blank)</span>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewData(null);
                    setCsvText('');
                    setFileName('');
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={importing || !liveValidation.valid}
                  onClick={handleConfirmImport}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {importing ? 'Importing & Analyzing...' : `Confirm Import (${previewData.total_rows} rows)`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Clean Empty State */}
      {!loading && data.total_stored === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center mx-auto mb-4">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">No survey or customer interview responses imported yet.</h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Download one of the CSV templates above, populate your real customer interviews or survey responses, and upload to analyze them separately from public feedback.
          </p>
          <button
            onClick={() => {
              setShowImporter(true);
              fileInputRef.current?.click();
            }}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
          >
            <Upload className="w-4 h-4" />
            Upload CSV File
          </button>
        </div>
      ) : null}

      {/* Populated Interview + Survey Dashboard, Separate Comparison & Filterable Table */}
      {data.total_stored > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-violet-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500">Customer Interview Participants</div>
              <div className="text-2xl font-bold text-violet-700 mt-1">{counts.interview_participants ?? 0}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {counts.interview_qa_pairs ?? 0} Q&A answer rows ({interviewSummary.repeat_participants ?? 0} repeat · {interviewSummary.non_repeat_participants ?? 0} non-repeat)
              </div>
            </div>
            <div className="bg-white rounded-xl border border-sky-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500">Survey Respondents</div>
              <div className="text-2xl font-bold text-sky-700 mt-1">{counts.survey_respondents ?? 0}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {counts.survey_individual_answers ?? 0} individual Q&A answers ({surveySummary.repeat_participants ?? 0} repeat · {surveySummary.non_repeat_participants ?? 0} non-repeat)
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500">Explicit Repeat / Non-Repeat</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {(analysis.repeat_reasons?.length ?? 0)} / {(analysis.non_repeat_reasons?.length ?? 0)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">From explicit cohort or text evidence</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
              <div className="text-xs text-slate-500">Trust / Booking Barriers</div>
              <div className="text-2xl font-bold text-amber-600 mt-1">{analysis.trust_barriers?.length ?? 0}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{analysis.expectations?.length ?? 0} expectations extracted</div>
            </div>
          </div>

          {/* Customer Interviews vs Survey Responses vs Public Feedback Comparison */}
          {comparison.has_survey_data && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <GitCompare className="w-5 h-5 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Customer Interviews vs Survey Responses vs Public Feedback
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Behavioural Theme</th>
                      <th className="py-2 px-3">Customer Interviews ({comparison.interview_core_count ?? 0} Q&A)</th>
                      <th className="py-2 px-3">Survey Responses ({comparison.survey_core_count ?? 0} resp.)</th>
                      <th className="py-2 px-3">Public Feedback ({comparison.public_core_count ?? 0} rec.)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(comparison.theme_comparison || []).slice(0, 8).map(row => (
                      <tr key={row.theme}>
                        <td className="py-2 px-3 font-medium text-slate-800">{row.theme}</td>
                        <td className="py-2 px-3 text-violet-700 font-semibold">{row.interview_count ?? 0} ({row.interview_pct ?? 0}%)</td>
                        <td className="py-2 px-3 text-sky-700 font-semibold">{row.survey_count ?? 0} ({row.survey_pct ?? 0}%)</td>
                        <td className="py-2 px-3 text-indigo-700 font-semibold">{row.public_count ?? 0} ({row.public_pct ?? 0}%)</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={filters.q}
                onChange={(e) => setFilters(f => ({ ...f, q: e.target.value }))}
                placeholder="Search user #, Q&A text..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <select
              value={filters.uploadType}
              onChange={(e) => setFilters(f => ({ ...f, uploadType: e.target.value }))}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="">All First-Party Types</option>
              <option value="customer_interview">Customer Interviews</option>
              <option value="survey_response">Survey Responses</option>
            </select>
            <select
              value={filters.surveyName}
              onChange={(e) => setFilters(f => ({ ...f, surveyName: e.target.value }))}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="">All Cohorts / Studies ({data.surveys.length})</option>
              {data.surveys.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              value={filters.category}
              onChange={(e) => setFilters(f => ({ ...f, category: e.target.value }))}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="">All Service Categories</option>
              {data.categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters(f => ({ ...f, dateFrom: e.target.value }))}
              title="Response Date From"
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters(f => ({ ...f, dateTo: e.target.value }))}
              title="Response Date To"
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          {/* Responses Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              Showing {data.total_matching} of {data.total_stored} Stored Interview Q&A / Survey Respondent Entries
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Type & User #</th>
                    <th className="py-2.5 px-3">Cohort & Study</th>
                    <th className="py-2.5 px-3">Category & Topic</th>
                    <th className="py-2.5 px-3">Original Q&A Content</th>
                    <th className="py-2.5 px-3">Signals</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.responses.map(r => (
                    <tr key={r.record_id} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-3 space-y-1">
                        <ClassificationBadge value={r.data_classification} />
                        <CohortExclusionBadge excluded={r.excluded_cohort} />
                        <div className="font-mono text-[11px] text-slate-700">
                          User: {r.user_number || r.external_response_id}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{r.survey_name}</div>
                        <div className="text-[11px] text-slate-600">Cohort: {r.customer_cohort || 'Not specified'}</div>
                        <div className="text-[11px] text-slate-400">
                          Answered Qs: {r.answered_count ?? r.qa_pairs?.filter(q => !q.is_blank).length ?? 1}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{r.service_category}</div>
                        <div className="text-[11px] text-indigo-700">{r.feedback_topic}</div>
                        <div className="text-[11px] text-slate-500">City: {r.city}</div>
                      </td>
                      <td className="py-3 px-3 max-w-md">
                        <p className="text-slate-700 line-clamp-3 whitespace-pre-wrap">{r.original_text}</p>
                      </td>
                      <td className="py-3 px-3 space-y-1">
                        <div><SentimentBadge value={r.sentiment} /></div>
                        <div><RepeatEvidenceBadge value={r.repeat_booking_evidence} /></div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => setSelectedResponse(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 mr-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> Inspect
                        </button>
                        <button
                          onClick={() => handleDelete(r.record_id)}
                          className="inline-flex items-center p-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Traceability Detail Modal */}
      {selectedResponse && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ClassificationBadge value={selectedResponse.data_classification} />
                <span className="font-mono text-xs text-slate-700">
                  User: {selectedResponse.user_number || selectedResponse.external_response_id}
                </span>
              </div>
              <button onClick={() => setSelectedResponse(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div><strong>Study:</strong> {selectedResponse.survey_name}</div>
                <div><strong>Customer Cohort:</strong> {selectedResponse.customer_cohort || 'Not specified'}</div>
                <div><strong>Service Category:</strong> {selectedResponse.service_category}</div>
                <div><strong>Sentiment / Topic:</strong> {selectedResponse.sentiment} · {selectedResponse.feedback_topic}</div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-1.5">Verbatim Questions & Responses</div>
                <div className="space-y-2">
                  {(selectedResponse.qa_pairs?.length > 0
                    ? selectedResponse.qa_pairs
                    : Object.entries(selectedResponse.original_responses || {}).map(([question, answer]) => ({ question, answer, is_blank: !answer }))
                  ).map((pair, idx) => (
                    <div key={idx} className="p-2.5 rounded border border-slate-200">
                      <div className="font-medium text-slate-600">{pair.question}</div>
                      <div className="text-slate-900 mt-0.5">
                        {pair.answer ? pair.answer : <span className="text-slate-400 italic">(Blank / Optional answer omitted)</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {selectedResponse.extra_columns && Object.keys(selectedResponse.extra_columns).length > 0 && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1.5">Preserved Extra Columns</div>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.entries(selectedResponse.extra_columns).map(([k, v]) => (
                      <div key={k} className="p-2 rounded bg-slate-50 border border-slate-200">
                        <div className="font-medium text-slate-500">{k}</div>
                        <div className="text-slate-800">{v}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedResponse.pii_protection?.stripped_columns?.length > 0 && (
                <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
                  PII Protection: Stripped personal columns ({selectedResponse.pii_protection.stripped_columns.join(', ')}).
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
