import React, { useState } from 'react';
import { api } from '../services/api';
import { ClassificationBadge, EvidenceTypeBadge, SourceLink } from './ui/Badges';
import {
  Brain,
  HelpCircle,
  AlertTriangle,
  MessageSquare,
  Send,
  Loader2,
  GitCompare,
  Users,
} from 'lucide-react';

export default function BehaviourAnalysisPage({ analyses }) {
  const behaviour = analyses?.behaviour || {};
  const dimensions = behaviour.dimensions || [];
  const researchQuestions = behaviour.research_questions || [];
  const contradictions = behaviour.contradictory_evidence || [];
  const cohortAnalysis = behaviour.cohort_analysis || null;

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaResult, setQaResult] = useState(null);

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    try {
      const res = await api.askGrounded(question);
      setQaResult(res);
    } catch (err) {
      setQaResult({ answer: err.message, cited_records: [] });
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Non-representativeness Notice */}
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 text-xs text-indigo-950 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">Evidence Grounding & Representativeness Notice:</span>{' '}
          {behaviour.representativeness_disclaimer ||
            'Public evidence is non-representative of all Urban Company customers. Mention frequency does not equal population prevalence.'}
          <span className="ml-2 text-indigo-700 font-medium">
            (Core cohort: {behaviour.core_cohort_count ?? 0} · Excluded InstaHelp: {behaviour.excluded_instahelp_count ?? 0})
          </span>
        </div>
      </div>

      {/* Grounded Research Q&A */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-2">
          <MessageSquare className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">Grounded Evidence Q&A</h3>
        </div>
        <p className="text-xs text-slate-500 mb-3">
          Ask questions across stored Urban Company core-cohort records. Responses strictly cite stored quotes and distinguish facts from interpretations.
        </p>
        <form onSubmit={handleAsk} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g., Why do customers switch to local providers or WhatsApp groups after a service?"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={asking}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            {asking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Ask Evidence
          </button>
        </form>

        {qaResult && (
          <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            {qaResult.matched_count !== undefined && (
              <div className="text-xs text-slate-500">Matched records: {qaResult.matched_count}</div>
            )}
            <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{qaResult.answer}</p>
            {qaResult.cited_records?.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="text-xs font-semibold text-slate-600">Cited Records</div>
                {qaResult.cited_records.map(c => (
                  <div key={c.record_id} className="p-2.5 rounded bg-white border border-slate-200 text-xs">
                    <p className="text-slate-800">"{c.quote}"</p>
                    <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="font-mono">{c.record_id}</span>
                      <ClassificationBadge value={c.data_classification} />
                      <span>{c.service_category}</span>
                      <SourceLink url={c.original_source_url} platform={c.source_platform} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Cohort Comparison (Repeat vs Non-repeat vs No Explicit Repeat Evidence) */}
      {cohortAnalysis && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Cohort Behaviour Comparison (Repeat vs Non-Repeat)</h2>
            </div>
            <span className="text-[11px] text-slate-500">
              {behaviour?.unique_customer_participants ?? 0} unique people across {behaviour?.customer_evidence_count ?? 0} customer records
            </span>
          </div>
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
            {cohortAnalysis.disclaimer}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[cohortAnalysis.repeat_cohort, cohortAnalysis.non_repeat_cohort, cohortAnalysis.no_explicit_cohort]
              .filter(Boolean)
              .map(c => (
                <div key={c.cohort} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{c.cohort}</span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                      {c.unique_participants_count} people ({c.evidence_count} records)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                    <div className="p-2 rounded bg-white border border-slate-200">
                      Booking friction: <strong className="text-slate-900">{c.booking_journey_friction_count}</strong>
                    </div>
                    <div className="p-2 rounded bg-white border border-slate-200">
                      Service exp: <strong className="text-slate-900">{c.service_experience_signals_count}</strong>
                    </div>
                  </div>
                  {c.top_topics?.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Top Topics</div>
                      <div className="flex flex-wrap gap-1">
                        {c.top_topics.slice(0, 3).map(t => (
                          <span key={t.name} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-700">
                            {t.name} ({t.count})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 10 Behavioural Analysis Dimensions (A-J) */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Brain className="w-5 h-5 text-indigo-600" />
          <h2 className="text-base font-semibold text-slate-900">10-Dimension Behavioural Analysis (A–J)</h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {dimensions.map(dim => (
            <div key={dim.code} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                    Dimension {dim.code}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900">{dim.label}</h3>
                </div>
                <div className="text-right text-xs">
                  <div className="font-semibold text-slate-900">
                    {dim.unique_participants_count ?? dim.evidence_count} people ({dim.evidence_count} records)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Confidence: {Math.round((dim.confidence_level || 0) * 100)}%
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div>
                  <span className="font-semibold text-slate-800">Observed Fact:</span>{' '}
                  <span className="text-slate-700">{dim.observed_fact}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-800">Interpretation Boundary:</span>{' '}
                  <span className="text-slate-600">{dim.analyst_interpretation}</span>
                </div>
              </div>

              {dim.supporting_records?.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Supporting Verbatim Quotes</div>
                  {dim.supporting_records.slice(0, 2).map(s => (
                    <div key={s.record_id} className="p-2.5 rounded-lg border border-slate-200 text-xs">
                      <p className="text-slate-800">"{s.quote}"</p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <EvidenceTypeBadge evidenceType={s.evidence_type} isSyntheticTest={s.is_synthetic_test} />
                          <ClassificationBadge value={s.data_classification} />
                          <span>{s.service_category}</span>
                          {s.user_number && <span className="font-mono text-slate-700">User {s.user_number}</span>}
                        </div>
                        {s.original_source_url ? (
                          <SourceLink url={s.original_source_url} platform={s.source_platform} />
                        ) : (
                          <span>{s.evidence_label}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic">No supporting records collected for this dimension yet.</div>
              )}

              {dim.contradictory_evidence?.length > 0 && (
                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                  Contradictory signals detected in {dim.contradictory_evidence.length} record(s) (mixed praise & friction).
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 10 Core Research Questions (RQ1 - RQ10) */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <HelpCircle className="w-5 h-5 text-indigo-600" />
          <h3 className="text-base font-semibold text-slate-900">Research Questions Evidence Tracker (RQ1–RQ10)</h3>
        </div>
        <div className="divide-y divide-slate-100">
          {researchQuestions.map(rq => (
            <div key={rq.id} className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-indigo-600">{rq.id}</span>
                  <span className="text-sm font-medium text-slate-900">{rq.question}</span>
                </div>
                {rq.supporting_quotes?.[0] && (
                  <p className="text-xs text-slate-600 mt-1 italic">
                    Sample quote: "{rq.supporting_quotes[0].quote.slice(0, 180)}" ({rq.supporting_quotes[0].source_platform})
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0 text-xs">
                <span className="text-slate-600">{rq.evidence_count} evidence ({rq.genuine_count} genuine)</span>
                <span className={`px-2 py-0.5 rounded-full font-medium capitalize ${
                  rq.coverage_status === 'covered' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                  rq.coverage_status === 'partial' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                  'bg-rose-50 text-rose-700 border border-rose-200'
                }`}>
                  {rq.coverage_status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Contradictory Evidence */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center gap-2 mb-3">
          <GitCompare className="w-5 h-5 text-amber-600" />
          <h3 className="text-base font-semibold text-slate-900">Contradictory & Mixed Evidence</h3>
        </div>
        {contradictions.length === 0 ? (
          <p className="text-xs text-slate-500">No contradictory records flagged in the current dataset.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {contradictions.map(c => (
              <div key={c.record_id} className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/40 text-xs space-y-1.5">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-semibold">{c.service_category} · {c.sentiment} {c.rating ? `(${c.rating}★)` : ''}</span>
                  <SourceLink url={c.original_source_url} platform={c.source_platform} />
                </div>
                <p className="text-slate-800">"{c.quote}"</p>
                <p className="text-[11px] text-amber-800">{c.note}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
