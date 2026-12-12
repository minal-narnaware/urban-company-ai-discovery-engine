import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Globe,
  ArrowRight,
  Archive,
  MessageSquareQuote,
  ClipboardList,
  Upload,
} from 'lucide-react';

function formatTimestamp(ts) {
  if (!ts) return 'Not recorded yet';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return String(ts);
  }
}

export default function ResearchSourcesPage({ sources = [], firstPartySources = [], onNavigate }) {
  const statusBadge = (src) => {
    if (src.operational || src.availability === 'operational' || src.readiness?.status === 'ready') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5" /> Operational
        </span>
      );
    }
    if (src.availability === 'archived' || src.readiness?.status === 'archived') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
          <Archive className="w-3.5 h-3.5" /> Preserved Archive
        </span>
      );
    }
    if (src.availability === 'requires_configuration' || src.readiness?.status === 'requires_configuration') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
          <AlertTriangle className="w-3.5 h-3.5" /> Requires Configuration
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
        <XCircle className="w-3.5 h-3.5" /> Unavailable
      </span>
    );
  };

  return (
    <div className="space-y-8">
      {/* Section 1: Public Evidence Sources */}
      <section className="space-y-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Public Evidence Sources</h2>
            <p className="text-xs text-slate-500 mt-1">
              Connection status, collection status, stored record counts, and last successful retrieval for public research sources.
            </p>
          </div>
          <button
            onClick={() => onNavigate('collection')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
          >
            Collect Public Feedback <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sources.map(src => {
            const isOp = Boolean(src.operational || src.availability === 'operational' || src.readiness?.status === 'ready');
            const isArchived = src.availability === 'archived' || src.readiness?.status === 'archived';
            return (
              <div
                key={src.id}
                className={`rounded-xl border p-5 shadow-xs flex flex-col justify-between ${
                  isOp ? 'bg-white border-slate-200' : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <Globe className={`w-4 h-4 shrink-0 ${isOp ? 'text-indigo-600' : isArchived ? 'text-indigo-500' : 'text-slate-400'}`} />
                      <h3 className="text-sm font-semibold text-slate-900">{src.name}</h3>
                    </div>
                    {statusBadge(src)}
                  </div>

                  <div className="text-[11px] font-medium text-slate-500 mb-2">{src.category}</div>
                  <p className="text-xs text-slate-600 leading-relaxed mb-3">{src.description}</p>

                  <div className={`p-2.5 rounded-lg border text-xs ${
                    isOp
                      ? 'bg-emerald-50/50 border-emerald-200 text-emerald-900'
                      : isArchived
                        ? 'bg-indigo-50/60 border-indigo-200 text-indigo-900'
                        : 'bg-amber-50/60 border-amber-200 text-amber-900'
                  }`}>
                    {src.readiness?.message}
                    {src.missing_credentials?.length > 0 && !isArchived && (
                      <div className="mt-1 font-mono text-[11px]">
                        Missing env variable: {src.missing_credentials.join(', ')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500">Stored records: </span>
                    <strong className="text-slate-900">{src.stored_records_count ?? 0}</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500">Last collection: </span>
                    <span className="font-medium text-slate-800">{formatTimestamp(src.last_successful_collection)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: First-Party Research Sources */}
      <section className="space-y-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">First-Party Research Sources</h2>
            <p className="text-xs text-slate-500 mt-1">
              Manually uploaded qualitative Customer Interviews and quantitative/qualitative Survey Responses (separate from public API connectors).
            </p>
          </div>
          <button
            onClick={() => onNavigate('collection')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-600 text-indigo-700 text-xs font-medium hover:bg-indigo-50"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Interviews / Surveys
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {firstPartySources.map(fp => {
            const isInterview = fp.id === 'customer_interview';
            const Icon = isInterview ? MessageSquareQuote : ClipboardList;
            const hasData = (fp.answer_records_count || 0) > 0;

            return (
              <div key={fp.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 shrink-0 text-violet-600" />
                      <h3 className="text-sm font-semibold text-slate-900">{fp.name}</h3>
                    </div>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${
                      hasData
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-sky-50 text-sky-700 border-sky-200'
                    }`}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {hasData ? 'Data Imported' : 'Ready for CSV Upload'}
                    </span>
                  </div>

                  <div className="text-[11px] font-medium text-slate-500 mb-2">{fp.category}</div>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">{fp.description}</p>

                  <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">
                        {isInterview ? 'Unique Participants' : 'Unique Respondents'}
                      </div>
                      <div className="text-lg font-bold text-slate-900 mt-0.5">
                        {isInterview ? (fp.unique_participants_count ?? 0) : (fp.unique_respondents_count ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">
                        {isInterview ? 'Interview Q&A Records' : 'Individual Survey Answers'}
                      </div>
                      <div className="text-lg font-bold text-slate-900 mt-0.5">
                        {fp.answer_records_count ?? 0}
                      </div>
                    </div>
                  </div>

                  {fp.synthetic_test_count > 0 && (
                    <div className="mt-2.5 text-[11px] px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
                      Includes <strong>{fp.synthetic_test_count}</strong> synthetic test record(s) alongside{' '}
                      <strong>{fp.genuine_records_count}</strong> genuine record(s).
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    Last import: <strong className="text-slate-800">{formatTimestamp(fp.last_import_date)}</strong>
                  </span>
                  <span className="text-slate-600 font-medium">Manual CSV Upload</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
