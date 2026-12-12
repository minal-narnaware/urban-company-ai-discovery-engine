import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import {
  ClassificationBadge,
  CohortExclusionBadge,
  CustomerIntentBadge,
  EvidenceTypeBadge,
  RepeatEvidenceBadge,
  SentimentBadge,
  SourceLink,
} from './ui/Badges';
import RecordDetailModal from './ui/RecordDetailModal';
import { Search, Filter, Eye, Trash2, Users } from 'lucide-react';

const SERVICE_CATEGORIES = [
  'Cleaning Services',
  'AC Servicing & Repair',
  'Plumbing',
  'Electrical Services',
  'Appliance Repair',
  'Salon & Beauty Services',
  'Pest Control',
  'Other Core Services',
  'General / Platform-wide Feedback',
  'Unspecified Service Category',
  'InstaHelp (Excluded)',
];

const FEEDBACK_TOPICS = [
  'App Experience & Usability',
  'Booking & Scheduling',
  'Payment & Refunds',
  'Pricing & Charges',
  'Customer Support',
  'Professional Behaviour',
  'Service Quality',
  'Trust & Safety',
  'Cancellation & Rescheduling',
  'Availability & Coverage',
  'AI Chatbot',
  'Wallet & Account',
  'General Customer Experience',
  'Other Relevant Feedback',
  'Promotional Content',
  'Spam / Irrelevant Content',
];

const EVIDENCE_TYPE_TABS = [
  { id: '', label: 'All Evidence' },
  { id: 'public_customer', label: 'Public Feedback' },
  { id: 'industry_research', label: 'Industry Research' },
  { id: 'customer_interview', label: 'Customer Interviews' },
  { id: 'survey_response', label: 'Survey Responses' },
];

export default function FeedbackExplorerPage({ onRefresh }) {
  const [records, setRecords] = useState([]);
  const [total, setTotal] = useState(0);
  const [uniqueParticipants, setUniqueParticipants] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedRecord, setSelectedRecord] = useState(null);

  const [filters, setFilters] = useState({
    q: '',
    evidenceType: '',
    customerCohort: '',
    platform: '',
    category: '',
    feedbackTopic: '',
    sentiment: '',
    customerIntent: '',
    repeatEvidence: '',
    includeExcluded: 'true',
  });

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getRecords({ ...filters, limit: 250 });
      setRecords(res.records || []);
      setTotal(res.total_matching || 0);
      setUniqueParticipants(res.unique_participants_matching ?? res.total_matching ?? 0);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this record from the research dataset?')) return;
    await api.deleteRecord(id);
    await loadRecords();
    if (onRefresh) onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Evidence Type Switcher + Search & Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {EVIDENCE_TYPE_TABS.map(tab => (
              <button
                key={tab.id || 'all'}
                onClick={() => setFilters(f => ({ ...f, evidenceType: tab.id }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  filters.evidenceType === tab.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            <span>
              <strong>{total}</strong> record(s) · <strong>{uniqueParticipants}</strong> unique participant(s)/reviewer(s)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={filters.q}
              onChange={e => setFilters(f => ({ ...f, q: e.target.value }))}
              placeholder="Search verbatim text, User Number, survey name, or theme..."
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
          </div>

          <select
            value={filters.customerCohort}
            onChange={e => setFilters(f => ({ ...f, customerCohort: e.target.value }))}
            className="border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="">All Cohorts</option>
            <option value="Repeat">Repeat Cohort</option>
            <option value="Non-repeat">Non-repeat Cohort</option>
            <option value="No explicit repeat evidence">No Explicit Repeat Cohort</option>
          </select>

          <select
            value={filters.platform}
            onChange={e => setFilters(f => ({ ...f, platform: e.target.value }))}
            className="border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="">All Sources</option>
            <option value="apple_app_store">Apple App Store</option>
            <option value="google_play_store">Google Play Store</option>
            <option value="youtube">YouTube</option>
            <option value="reddit">Reddit (Preserved)</option>
            <option value="public_article">Public Articles</option>
            <option value="customer_interview">Customer Interviews</option>
            <option value="google_forms_survey">Survey Responses</option>
          </select>

          <select
            value={filters.category}
            onChange={e => setFilters(f => ({ ...f, category: e.target.value }))}
            className="border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="">All Categories</option>
            {SERVICE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>

          <select
            value={filters.feedbackTopic}
            onChange={e => setFilters(f => ({ ...f, feedbackTopic: e.target.value }))}
            className="border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="">All Feedback Topics</option>
            {FEEDBACK_TOPICS.map(t => <option key={t} value={t}>{t}</option>)}
          </select>

          <select
            value={filters.sentiment}
            onChange={e => setFilters(f => ({ ...f, sentiment: e.target.value }))}
            className="border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="">All Sentiments</option>
            <option value="POSITIVE">POSITIVE</option>
            <option value="NEGATIVE">NEGATIVE</option>
            <option value="MIXED">MIXED</option>
            <option value="NEUTRAL">NEUTRAL</option>
          </select>

          <select
            value={filters.repeatEvidence}
            onChange={e => setFilters(f => ({ ...f, repeatEvidence: e.target.value }))}
            className="border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="">All Repeat Evidence</option>
            <option value="CONFIRMED_REPEAT">CONFIRMED_REPEAT</option>
            <option value="CONFIRMED_NON_REPEAT">CONFIRMED_NON_REPEAT</option>
            <option value="NO_EXPLICIT_REPEAT_EVIDENCE">No explicit repeat evidence</option>
          </select>

          <select
            value={filters.customerIntent}
            onChange={e => setFilters(f => ({ ...f, customerIntent: e.target.value }))}
            className="border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="">All Customer Intents</option>
            <option value="SERVICE_EXPERIENCE">SERVICE_EXPERIENCE</option>
            <option value="COMPLAINT">COMPLAINT</option>
            <option value="SUGGESTION">SUGGESTION</option>
            <option value="APP_FEEDBACK">APP_FEEDBACK</option>
            <option value="CUSTOMER_SUPPORT_REQUEST">CUSTOMER_SUPPORT_REQUEST</option>
            <option value="SERVICE_ENQUIRY">SERVICE_ENQUIRY</option>
            <option value="AVAILABILITY_ENQUIRY">AVAILABILITY_ENQUIRY</option>
            <option value="PRICE_ENQUIRY">PRICE_ENQUIRY</option>
            <option value="GENERAL_DISCUSSION">GENERAL_DISCUSSION</option>
            <option value="SERVICE_PROVIDER_PROMOTION">SERVICE_PROVIDER_PROMOTION</option>
            <option value="PRODUCT_PROMOTION">PRODUCT_PROMOTION</option>
            <option value="SPAM">SPAM</option>
            <option value="IRRELEVANT">IRRELEVANT</option>
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5" />
            <span>Showing {records.length} of {total} matching evidence records</span>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={filters.includeExcluded === 'true'}
              onChange={e => setFilters(f => ({ ...f, includeExcluded: e.target.checked ? 'true' : 'false' }))}
            />
            Include InstaHelp (Excluded cohort)
          </label>
        </div>
      </div>

      {/* Records List */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading stored evidence records...</div>
        ) : records.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No matching records found. Try clearing filters or collecting/importing evidence.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {records.map(rec => {
              const isInterview = rec.evidence_type === 'customer_interview';
              const isSurvey = rec.evidence_type === 'survey_response';
              const firstQa = Array.isArray(rec.qa_pairs) && rec.qa_pairs.length > 0 ? rec.qa_pairs[0] : null;

              return (
                <div key={rec.record_id} className="p-4 hover:bg-slate-50/70 transition-colors">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <EvidenceTypeBadge evidenceType={rec.evidence_type} isSyntheticTest={rec.is_synthetic_test} />
                      <ClassificationBadge value={rec.data_classification} />
                      <SentimentBadge value={rec.sentiment} />
                      <CustomerIntentBadge value={rec.customer_intent} />
                      <RepeatEvidenceBadge value={rec.repeat_booking_evidence} />
                      <CohortExclusionBadge excluded={rec.excluded_cohort} />
                      <span className="text-xs font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                        {rec.service_category}
                      </span>
                      {rec.feedback_topic && (
                        <span className="text-[11px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                          {rec.feedback_topic}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setSelectedRecord(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 text-xs text-slate-700 hover:bg-white"
                      >
                        <Eye className="w-3.5 h-3.5" /> Inspect
                      </button>
                      <button
                        onClick={() => handleDelete(rec.record_id)}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600"
                        title="Delete record"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Source-specific structured fields for Interviews & Surveys */}
                  {(isInterview || isSurvey) && (
                    <div className="mb-2 flex flex-wrap items-center gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                      <span>
                        <strong className="text-slate-700">User Number:</strong>{' '}
                        <span className="font-mono text-slate-900">{rec.user_number || 'N/A'}</span>
                      </span>
                      <span>
                        <strong className="text-slate-700">Cohort:</strong>{' '}
                        <span className="font-medium text-slate-900">{rec.customer_cohort || rec.customer_cohort_normalized}</span>
                      </span>
                      {isInterview && (
                        <span>
                          <strong className="text-slate-700">Services Booked:</strong>{' '}
                          <span className="text-slate-800">{rec.service_category}</span>
                        </span>
                      )}
                      {isSurvey && (
                        <span>
                          <strong className="text-slate-700">Answered Q&amp;As:</strong>{' '}
                          <span className="text-slate-800">{rec.answered_count ?? (rec.qa_pairs?.length || 1)}</span>
                        </span>
                      )}
                      {rec.survey_name && (
                        <span className="text-slate-500">Batch: {rec.survey_name}</span>
                      )}
                    </div>
                  )}

                  {isInterview && firstQa ? (
                    <div className="text-sm text-slate-800 space-y-1">
                      <div className="text-xs font-medium text-slate-500">Q: {firstQa.question}</div>
                      <p className="leading-relaxed">A: "{firstQa.answer}"</p>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-800 leading-relaxed line-clamp-3">
                      "{rec.original_text}"
                    </p>
                  )}

                  {rec.repeat_booking_supporting_evidence && (
                    <div className="mt-1.5 text-[11px] text-indigo-800 bg-indigo-50/70 border border-indigo-200 rounded px-2.5 py-1">
                      <strong>Repeat evidence:</strong> "{rec.repeat_booking_supporting_evidence}"
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono">{rec.record_id}</span>
                      <span>City: {rec.city}</span>
                      <span>Theme: {rec.behavioural_theme}</span>
                      <span>Published: {rec.publication_date}</span>
                    </div>
                    {rec.original_source_url ? (
                      <SourceLink url={rec.original_source_url} platform={rec.source_platform} />
                    ) : (
                      <span className="text-slate-400">{rec.evidence_label}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <RecordDetailModal record={selectedRecord} onClose={() => setSelectedRecord(null)} />
    </div>
  );
}
