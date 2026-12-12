import React from 'react';
import { X } from 'lucide-react';
import {
  ClassificationBadge,
  CohortExclusionBadge,
  CustomerIntentBadge,
  EvidenceTypeBadge,
  RepeatEvidenceBadge,
  SentimentBadge,
  SourceLink,
} from './Badges';

export default function RecordDetailModal({ record, onClose }) {
  if (!record) return null;

  const isFirstParty = record.evidence_type === 'customer_interview' || record.evidence_type === 'survey_response';
  const qaPairs = Array.isArray(record.qa_pairs) ? record.qa_pairs : [];
  const extraCols = record.extra_columns && typeof record.extra_columns === 'object' ? Object.entries(record.extra_columns) : [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 sticky top-0 bg-white">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Research Record Detail</h3>
            <p className="text-xs text-slate-500 font-mono">{record.record_id}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <EvidenceTypeBadge evidenceType={record.evidence_type} isSyntheticTest={record.is_synthetic_test} />
            <ClassificationBadge value={record.data_classification} />
            <SentimentBadge value={record.sentiment} />
            <CustomerIntentBadge value={record.customer_intent} />
            <RepeatEvidenceBadge value={record.repeat_booking_evidence} />
            <CohortExclusionBadge excluded={record.excluded_cohort} />
          </div>

          {isFirstParty && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-violet-50/50 border border-violet-200 rounded-lg p-3 text-xs">
              <div>
                <span className="text-slate-500 block">User Number</span>
                <span className="font-mono font-semibold text-slate-900">{record.user_number || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Customer Cohort</span>
                <span className="font-semibold text-slate-900">{record.customer_cohort || record.customer_cohort_normalized}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Services / Category</span>
                <span className="font-medium text-slate-900">{record.service_category}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Batch / Upload</span>
                <span className="font-medium text-slate-900">{record.survey_name || 'First-Party CSV'}</span>
              </div>
            </div>
          )}

          {qaPairs.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Preserved Question &amp; Answer Pairs ({qaPairs.length})
              </div>
              <div className="space-y-2">
                {qaPairs.map((qa, idx) => (
                  <div key={idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="font-semibold text-slate-800">Q{idx + 1}: {qa.question}</div>
                    <div className="text-slate-700 leading-relaxed">
                      {qa.is_blank ? <span className="italic text-slate-400">(Blank / skipped)</span> : qa.answer}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Original Customer Text (Verbatim)
              </div>
              <blockquote className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 leading-relaxed">
                "{record.original_text}"
              </blockquote>
            </div>
          )}

          {extraCols.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Preserved Extra Columns</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {extraCols.map(([k, v]) => (
                  <div key={k} className="p-2 rounded bg-slate-50 border border-slate-200">
                    <span className="font-medium text-slate-700">{k}:</span>{' '}
                    <span className="text-slate-600">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-lg border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block">Service Category</span>
              <span className="font-medium text-slate-900">{record.service_category}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Feedback Topic</span>
              <span className="font-medium text-slate-900">{record.feedback_topic || 'General Customer Experience'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">City</span>
              <span className="font-medium text-slate-900">{record.city}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Publication / Response Date</span>
              <span className="font-medium text-slate-900">{record.publication_date}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Confidence</span>
              <span className="font-medium text-slate-900">
                {typeof record.ai_confidence === 'number' ? `${Math.round(record.ai_confidence * 100)}%` : 'Not stated'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Source Attribution</span>
              {record.original_source_url ? (
                <SourceLink url={record.original_source_url} platform={record.source_platform} />
              ) : (
                <span className="font-medium text-slate-700">{record.evidence_label}</span>
              )}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div>
              <span className="font-semibold text-slate-700">Behavioural Theme: </span>
              <span className="text-slate-800">{record.behavioural_theme}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-700">Customer Expectation: </span>
              <span className="text-slate-800">{record.customer_expectation}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-700">Customer Need: </span>
              <span className="text-slate-800">{record.customer_need}</span>
            </div>
            <div>
              <span className="font-semibold text-slate-700">Alternative Provider Behaviour: </span>
              <span className="text-slate-800">{record.alternative_provider_behaviour}</span>
            </div>
            {record.repeat_booking_supporting_evidence && (
              <div>
                <span className="font-semibold text-slate-700">Repeat Evidence Quote: </span>
                <span className="text-indigo-800">"{record.repeat_booking_supporting_evidence}"</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
