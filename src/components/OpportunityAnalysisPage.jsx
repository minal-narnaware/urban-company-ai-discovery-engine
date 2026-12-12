import React from 'react';
import { ClassificationBadge, EvidenceTypeBadge, SourceLink } from './ui/Badges';
import { Target, ShieldCheck, Info } from 'lucide-react';

export default function OpportunityAnalysisPage({ analyses }) {
  const oppData = analyses?.opportunities || {};
  const opportunities = oppData.opportunities || [];
  const weights = oppData.methodology?.weights || {};

  return (
    <div className="space-y-6">
      {/* Transparent Methodology & Guardrails */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Transparent Opportunity Analysis (90-Day Repeat Cohort)</h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Opportunities are ranked by weighted multi-criteria score—NOT automatically by highest complaint frequency.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
            <ShieldCheck className="w-4 h-4" /> Policy Guardrail Active
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {Object.entries(weights).map(([k, w]) => (
            <div key={k} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-slate-500 capitalize">{k.replace(/_score$/, '').replace(/_/g, ' ')}</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">{Math.round(w * 100)}% weight</div>
            </div>
          ))}
        </div>

        <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <Info className="w-4 h-4 text-indigo-600" /> Explicit Non-Recommendation Policy
          </div>
          {(oppData.methodology?.guardrails || []).map((g, i) => (
            <div key={i}>• {g}</div>
          ))}
        </div>
      </div>

      {/* Opportunity Cards */}
      <div className="space-y-4">
        {opportunities.map((opp, idx) => {
          const isMostFrequent = opp.id === oppData.highest_frequency_area_id;
          return (
            <div key={opp.id} className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-xs font-bold">
                      Rank #{idx + 1}
                    </span>
                    <h3 className="text-base font-semibold text-slate-900">{opp.title}</h3>
                    {isMostFrequent && idx !== 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px]">
                        Highest raw frequency, not #1 overall
                      </span>
                    )}
                    {opp.insufficient_evidence && (
                      <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[11px]">
                        Low Public Evidence — Primary Research Needed
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{opp.problem_statement}</p>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-2xl font-bold text-indigo-600">{opp.composite_score} / 100</div>
                  <div className="text-xs text-slate-500">
                    {opp.evidence_count} evidence ({opp.genuine_evidence_count} GENUINE)
                  </div>
                </div>
              </div>

              {/* 6-Criteria Score Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                {Object.entries(opp.criteria_scores || {}).map(([key, val]) => (
                  <div key={key} className="p-2 rounded bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 capitalize">
                      {key.replace(/_score$/, '').replace(/_/g, ' ')}
                    </div>
                    <div className="font-semibold text-slate-900">{val} / 5.0</div>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 text-xs text-slate-800">
                <span className="font-semibold text-emerald-900">Discovery Research Focus (Solution-Neutral):</span>{' '}
                {opp.discovery_focus}
                <span className="ml-2 text-[11px] text-emerald-700 font-medium">
                  [Policy Compliant: {opp.policy_check?.compliant ? 'Yes' : 'Violation'}]
                </span>
              </div>

              {opp.supporting_quotes?.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600">Linked Evidence Quotes</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {opp.supporting_quotes.slice(0, 4).map(q => (
                      <div key={q.record_id} className="p-3 rounded-lg border border-slate-200 text-xs">
                        <p className="text-slate-800">"{q.quote}"</p>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <EvidenceTypeBadge evidenceType={q.evidence_type} isSyntheticTest={q.is_synthetic_test} />
                            <ClassificationBadge value={q.data_classification} />
                            <span>{q.service_category}</span>
                            {q.user_number && <span className="font-mono text-slate-700">User {q.user_number}</span>}
                          </div>
                          {q.original_source_url ? (
                            <SourceLink url={q.original_source_url} platform={q.source_platform} />
                          ) : (
                            <span>{q.evidence_label}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
