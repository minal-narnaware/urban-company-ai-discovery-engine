import React from 'react';
import { ShieldAlert, AlertTriangle, ClipboardList, CheckCircle2 } from 'lucide-react';

export default function DataQualityPage({ dashboard, analyses, rejectedAudit = [] }) {
  const biasReport = analyses?.biases || {};
  const biases = biasReport.biases || [];
  const obs = biasReport.observed_vs_unknown || {};
  const totals = dashboard?.metrics?.totals || {};

  return (
    <div className="space-y-6">
      {/* Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Overall Bias Risk</div>
          <div className={`text-xl font-bold mt-1 ${
            biasReport.overall_bias_risk === 'HIGH' ? 'text-rose-600' :
            biasReport.overall_bias_risk === 'MODERATE' ? 'text-amber-600' : 'text-emerald-600'
          }`}>
            {biasReport.overall_bias_risk || 'N/A'}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">GENUINE vs UNVERIFIED</div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {totals.total_genuine_records ?? 0} / {totals.total_unverified_records ?? 0}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">Unknown Repeat Evidence %</div>
          <div className="text-xl font-bold text-amber-600 mt-1">{obs.unknown_repeat_evidence_pct ?? 100}%</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs text-slate-500">DEMO / Policy Blocked Count</div>
          <div className="text-xl font-bold text-emerald-600 mt-1">{rejectedAudit.length}</div>
        </div>
      </div>

      {/* Explicit Bias Detection */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-600" />
          <h2 className="text-base font-semibold text-slate-900">Bias Detection & Coverage Gaps</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {biases.map(b => (
            <div key={b.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">{b.title}</h3>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  b.severity === 'HIGH' ? 'bg-rose-100 text-rose-800' :
                  b.severity === 'MODERATE' ? 'bg-amber-100 text-amber-800' :
                  'bg-emerald-100 text-emerald-800'
                }`}>
                  {b.severity}
                </span>
              </div>
              <div className="text-xs font-mono text-indigo-700">{b.metric}</div>
              <p className="text-xs text-slate-700 leading-relaxed">{b.explanation}</p>
              <div className="text-xs text-slate-800 bg-white border border-slate-200 rounded p-2">
                <span className="font-semibold">Primary Research Needed:</span> {b.primary_research_needed}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Observed vs Unknown + Primary Research Plan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">Observed Evidence vs Unknown Behaviour</h3>
          </div>
          <div className="text-xs space-y-2 text-slate-700">
            <div>Unknown City %: <strong>{obs.unknown_city_pct ?? 100}%</strong></div>
            <div>Unknown Category %: <strong>{obs.unknown_category_pct ?? 100}%</strong></div>
            <div>Unknown Repeat Status %: <strong>{obs.unknown_repeat_evidence_pct ?? 100}%</strong></div>
            <div>
              Missing Major Cities:{' '}
              <span className="text-slate-600">{(obs.missing_major_cities || []).join(', ') || 'None'}</span>
            </div>
            <div>
              Underrepresented Core Categories:{' '}
              <span className="text-rose-700">{(obs.underrepresented_categories || []).join(', ') || 'None'}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900">Recommended Primary Research Actions</h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-700">
            {(biasReport.primary_research_recommendations || []).map((rec, i) => (
              <li key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 leading-relaxed">
                {rec}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Blocked DEMO / Rejected Records Audit */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center gap-2 mb-3">
          <ShieldAlert className="w-4 h-4 text-rose-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Strict Real-Data Policy Audit (Rejected / Blocked DEMO Records)
          </h3>
        </div>
        {rejectedAudit.length === 0 ? (
          <p className="text-xs text-slate-500">Zero synthetic/DEMO records submitted or rejected so far.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Classification</th>
                  <th className="py-2 px-3">Preview</th>
                  <th className="py-2 px-3">Rejection Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rejectedAudit.slice(0, 20).map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 text-slate-500">{new Date(item.rejected_at).toLocaleString()}</td>
                    <td className="py-2 px-3 font-mono text-rose-700">{item.classification}</td>
                    <td className="py-2 px-3 text-slate-700 max-w-xs truncate">{item.raw_preview || 'N/A'}</td>
                    <td className="py-2 px-3 text-slate-600">{item.reason}</td>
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
