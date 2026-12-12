import React, { useState } from 'react';
import { ClassificationBadge, EvidenceTypeBadge, SentimentBadge, SourceLink } from './ui/Badges';
import { Tags, ChevronDown, ChevronUp } from 'lucide-react';

export default function ThemeClassificationPage({ analyses }) {
  const themes = analyses?.behaviour?.themes || [];
  const [expandedTheme, setExpandedTheme] = useState(themes[0]?.theme_name || null);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Tags className="w-5 h-5 text-indigo-600" />
          <h2 className="text-base font-semibold text-slate-900">Behavioural Theme Classification</h2>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Every theme below is dynamically clustered from stored core-cohort records (excluding InstaHelp) with verbatim quotes and original source URLs.
          Share of analyzed sample does not imply population prevalence.
        </p>
      </div>

      {themes.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No themes classified yet. Collect or import records first.
        </div>
      ) : (
        <div className="space-y-3">
          {themes.map(theme => {
            const isOpen = expandedTheme === theme.theme_name;
            return (
              <div key={theme.theme_name} className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                <button
                  onClick={() => setExpandedTheme(isOpen ? null : theme.theme_name)}
                  className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-50"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{theme.theme_name}</h3>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                      <span><strong>{theme.unique_participants_count ?? theme.evidence_count}</strong> unique people ({theme.evidence_count} records · {theme.genuine_count} GENUINE)</span>
                      <span>Sample share: {theme.share_of_analyzed_pct}%</span>
                      <span>Confidence: {Math.round((theme.confidence || 0) * 100)}%</span>
                      {theme.contradictory_count > 0 && (
                        <span className="text-amber-700">{theme.contradictory_count} contradictory</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">+{theme.sentiment_breakdown?.positive || 0}</span>
                      <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700">-{theme.sentiment_breakdown?.negative || 0}</span>
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700">~{theme.sentiment_breakdown?.mixed || 0}</span>
                    </div>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-4 bg-slate-50/50">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div>
                        <div className="font-semibold text-slate-700 mb-1.5">Categories Covered</div>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(theme.categories || {}).map(([cat, cnt]) => (
                            <span key={cat} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                              {cat}: {cnt}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-700 mb-1.5">Source Platforms</div>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(theme.platforms || {}).map(([plat, cnt]) => (
                            <span key={plat} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                              {plat}: {cnt}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-700">Linked Verbatim Evidence</div>
                      {(theme.supporting_quotes || []).map(q => (
                        <div key={q.record_id} className="p-3 rounded-lg bg-white border border-slate-200 text-xs">
                          <p className="text-slate-800 leading-relaxed">"{q.quote}"</p>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <EvidenceTypeBadge evidenceType={q.evidence_type} isSyntheticTest={q.is_synthetic_test} />
                            <ClassificationBadge value={q.data_classification} />
                            <SentimentBadge value={q.sentiment} />
                            <span>{q.service_category}</span>
                            {q.user_number && <span className="font-mono text-slate-700">User {q.user_number}</span>}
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
      )}
    </div>
  );
}
