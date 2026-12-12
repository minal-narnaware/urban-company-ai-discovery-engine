import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LabelList,
} from 'recharts';
import { ShieldCheck, Layers, AlertTriangle, HelpCircle, Users, MessageSquareQuote, ClipboardList, BookOpen } from 'lucide-react';

const COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#ec4899'];

function KpiCard({ title, value, subtitle, icon: Icon, accent = 'indigo' }) {
  const accentMap = {
    indigo: 'bg-indigo-50 text-indigo-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    sky: 'bg-sky-50 text-sky-600',
    violet: 'bg-violet-50 text-violet-600',
  };
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">{title}</p>
          <p className="text-xl font-bold text-slate-900 mt-1">{value}</p>
        </div>
        {Icon && (
          <div className={`p-2 rounded-lg shrink-0 ${accentMap[accent] || accentMap.indigo}`}>
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>
      {subtitle && <p className="text-[11px] text-slate-500 mt-2">{subtitle}</p>}
    </div>
  );
}

function HorizontalBarSection({ title, subtitle, data = [], color = '#4f46e5', emptyMessage = 'No classified records yet.' }) {
  const cleanData = (data || []).filter(d => (d.count || 0) > 0);
  const dynamicHeight = Math.max(200, cleanData.length * 36);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {cleanData.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-slate-400 text-center px-4">
          {emptyMessage}
        </div>
      ) : (
        <div style={{ height: `${dynamicHeight}px`, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={cleanData} layout="vertical" margin={{ left: 8, right: 36, top: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
              <YAxis
                type="category"
                dataKey="name"
                width={215}
                tick={{ fontSize: 11, fill: '#334155' }}
                interval={0}
              />
              <Tooltip
                formatter={(val) => [`${val} records`, 'Count']}
                contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#e2e8f0' }}
              />
              <Bar dataKey="count" fill={color} radius={[0, 4, 4, 0]} barSize={20}>
                <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: '#334155', fontWeight: 600 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export default function OverviewPage({ dashboard, onNavigate }) {
  const metrics = dashboard?.metrics;
  const analyses = dashboard?.analyses;
  const totals = metrics?.totals || {};
  const coverage = metrics?.research_coverage || {};

  const sourceData = (metrics?.evidence_source_breakdown || []).filter(s => s.count > 0);
  const categoryData = (metrics?.records_by_category || []).filter(c => c.count > 0);
  const topicData = (metrics?.records_by_topic || []).filter(t => t.count > 0);
  const problemData = (metrics?.most_reported_problems || []).filter(p => p.count > 0);
  const themeData = (metrics?.behavioural_themes || []).slice(0, 8);
  const sentimentData = (metrics?.sentiment_distribution || []).filter(s => s.count > 0);
  const repeatData = (metrics?.repeat_evidence_distribution || []).filter(r => r.count > 0);
  const cohortData = (metrics?.cohort_distribution || []).filter(c => c.count > 0);
  const expectations = metrics?.customer_expectations || [];
  const unmetNeeds = metrics?.emerging_unmet_needs || [];
  const trustBarriers = metrics?.trust_and_booking_barriers || [];
  const opportunities = analyses?.opportunities?.opportunities || [];

  return (
    <div className="space-y-6">
      {/* Synthetic test data notice if present */}
      {(totals.first_party_synthetic_count || 0) > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <strong>First-Party Test Data Notice:</strong> {totals.first_party_synthetic_count} uploaded first-party record(s) carry synthetic test markers (`[SYNTHETIC TEST DATA]` / `TEST-`). They are clearly badged in Explorer and separated from genuine counts ({totals.first_party_genuine_count ?? 0} genuine first-party).
            </div>
          </div>
          <button
            onClick={() => onNavigate('explorer')}
            className="text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100"
          >
            Inspect in Explorer
          </button>
        </div>
      )}

      {/* Primary KPIs: Public vs First-Party vs Coverage (never merged into one customer count) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Public Customer Feedback"
          value={totals.public_customer_feedback_count ?? 0}
          subtitle={`${totals.industry_research_articles_count ?? 0} Industry Articles · ${totals.excluded_instahelp_count ?? 0} InstaHelp Excluded`}
          icon={ShieldCheck}
          accent="emerald"
        />
        <KpiCard
          title="Interview Participants"
          value={totals.first_party_interview_participants ?? 0}
          subtitle={`${totals.first_party_interview_qa_count ?? 0} Interview Q&A records`}
          icon={MessageSquareQuote}
          accent="violet"
        />
        <KpiCard
          title="Survey Respondents"
          value={totals.first_party_survey_respondents ?? 0}
          subtitle={`${totals.first_party_survey_answers ?? 0} Individual survey answers`}
          icon={ClipboardList}
          accent="sky"
        />
        <KpiCard
          title="Research Question Coverage"
          value={`${coverage.research_questions_with_evidence ?? 0} / ${coverage.research_questions_total ?? 10}`}
          subtitle={`${coverage.core_categories_covered ?? 0}/${coverage.core_categories_total ?? 8} core service verticals`}
          icon={HelpCircle}
          accent="indigo"
        />
      </div>

      {/* Classification Coverage & Confidence Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Service Category Coverage"
          value={`${totals.classification_coverage_pct ?? 0}%`}
          subtitle={`${totals.classified_core_count ?? 0} of ${totals.core_cohort_count ?? 0} core records`}
          icon={Layers}
          accent="indigo"
        />
        <KpiCard
          title="Feedback Topic Coverage"
          value={`${totals.topic_classification_coverage_pct ?? 0}%`}
          subtitle={`${totals.topic_classified_count ?? 0} of ${totals.core_cohort_count ?? 0} core records`}
          icon={BookOpen}
          accent="sky"
        />
        <KpiCard
          title="Average Confidence"
          value={`${Math.round((totals.average_ai_confidence ?? 0) * 100)}%`}
          subtitle={`Across ${totals.core_cohort_count ?? 0} core evidence records`}
          icon={Users}
          accent="emerald"
        />
      </div>

      {/* Evidence Source Breakdown + Sentiment */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <HorizontalBarSection
            title="Evidence Breakdown by Source"
            subtitle="Public Customer Feedback, Industry Research Articles, Customer Interviews, and Survey Responses kept distinct"
            data={sourceData}
            color="#4f46e5"
            emptyMessage="No evidence records stored yet."
          />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Sentiment Distribution</h3>
            <p className="text-xs text-slate-500 mt-0.5">Customer feedback &amp; first-party evidence (articles &amp; spam excluded)</p>
          </div>
          {sentimentData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">No sentiment records yet.</div>
          ) : (
            <div className="h-52 mt-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={sentimentData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={72}
                    paddingAngle={2}
                    label={({ name, count }) => `${name} (${count})`}
                  >
                    {sentimentData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Service Category + Feedback Topic */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <HorizontalBarSection
          title="Feedback Distribution by Service Category"
          subtitle="Core cohort records with an identified service category (InstaHelp & Unspecified excluded)"
          data={categoryData}
          color="#4f46e5"
          emptyMessage="No categorized records yet."
        />
        <HorizontalBarSection
          title="Feedback Topic Distribution"
          subtitle="All classified topics across public customer feedback, interviews, and surveys"
          data={topicData}
          color="#0ea5e9"
          emptyMessage="No topic classifications yet."
        />
      </div>

      {/* Top Behavioural Themes + Repeat & Cohort Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <HorizontalBarSection
          title="Top Behavioural Themes"
          subtitle="Recurring themes across core customer feedback, interviews, and surveys"
          data={themeData}
          color="#8b5cf6"
          emptyMessage="No behavioural themes extracted yet."
        />

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Repeat Evidence &amp; Self-Reported Cohorts</h3>
            <p className="text-xs text-slate-500 mt-0.5">Explicit textual repeat evidence vs self-reported interview/survey cohorts</p>
          </div>
          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Customer Cohort Split</div>
            {cohortData.map(c => (
              <div key={c.name} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <span className="font-medium text-slate-800">{c.name}</span>
                <span className="text-slate-600">
                  <strong>{c.count}</strong> records · <strong>{c.unique_participants}</strong> unique participants
                </span>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Textual Repeat Evidence</div>
            {repeatData.map(r => (
              <div key={r.name} className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded border border-slate-100">
                <span className="text-slate-700">{r.name === 'NO_EXPLICIT_REPEAT_EVIDENCE' ? 'No explicit repeat evidence' : r.name}</span>
                <span className="font-semibold text-slate-900">{r.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Major Customer Problems */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Most Frequently Reported Customer Problems</h3>
            <p className="text-xs text-slate-500 mt-0.5">Negative &amp; mixed customer experiences across public reviews, interviews, and surveys (articles &amp; promos excluded)</p>
          </div>
          <button
            onClick={() => onNavigate('explorer')}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Explore Records →
          </button>
        </div>
        {problemData.length === 0 ? (
          <p className="text-xs text-slate-400">No negative/mixed customer problem records stored yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {problemData.slice(0, 6).map(p => (
              <div key={p.topic} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{p.topic}</span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold shrink-0">
                    {p.count} ({p.unique_participants} people)
                  </span>
                </div>
                {p.sample_quote && <p className="text-slate-600 line-clamp-2">"{p.sample_quote}"</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Expectations, Trust Barriers, Unmet Needs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Customer Expectations</h3>
          {expectations.length === 0 ? (
            <p className="text-xs text-slate-400">No explicit expectations extracted yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {expectations.slice(0, 4).map(e => (
                <li key={e.record_id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
                  <div className="font-medium text-slate-900 mb-0.5">
                    {e.service_category} · {e.evidence_label}
                    {e.user_number ? ` (User ${e.user_number})` : ''}
                  </div>
                  {e.expectation}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Trust &amp; Booking Barriers</h3>
          {trustBarriers.length === 0 ? (
            <p className="text-xs text-slate-400">No trust or booking barriers flagged yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {trustBarriers.slice(0, 4).map(b => (
                <li key={b.record_id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
                  <div className="font-medium text-slate-900 mb-0.5">
                    {b.theme} · {b.evidence_label}
                  </div>
                  "{b.quote}"
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Emerging Unmet Needs</h3>
          {unmetNeeds.length === 0 ? (
            <p className="text-xs text-slate-400">No unmet needs extracted yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {unmetNeeds.slice(0, 4).map(u => (
                <li key={u.record_id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
                  <div className="font-medium text-slate-900 mb-0.5">
                    {u.service_category} · {u.evidence_label}
                  </div>
                  {u.need}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Top Opportunity Areas Summary */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Top Opportunity Areas (Multi-Criteria Ranked)</h3>
            <p className="text-xs text-slate-500">Ranked by impact, severity, confidence, and product influenceability across unified evidence</p>
          </div>
          <button
            onClick={() => onNavigate('opportunities')}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            View All Opportunities →
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {opportunities.slice(0, 3).map((opp, idx) => (
            <div key={opp.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-indigo-700">#{idx + 1} · {opp.composite_score}/100</span>
                <span className="text-slate-500">
                  {opp.unique_participants_count ?? opp.evidence_count} people ({opp.evidence_count} records)
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-900">{opp.title}</div>
              <p className="text-[11px] text-slate-600 line-clamp-2">{opp.problem_statement}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
