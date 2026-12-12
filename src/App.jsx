import React, { useState, useEffect, useCallback } from 'react';
import { api } from './services/api';
import OverviewPage from './components/OverviewPage';
import DataFeedbackCollectionPage from './components/DataFeedbackCollectionPage';
import ResearchSourcesPage from './components/ResearchSourcesPage';
import FeedbackExplorerPage from './components/FeedbackExplorerPage';
import BehaviourAnalysisPage from './components/BehaviourAnalysisPage';
import ThemeClassificationPage from './components/ThemeClassificationPage';
import OpportunityAnalysisPage from './components/OpportunityAnalysisPage';
import {
  LayoutDashboard,
  DownloadCloud,
  Globe,
  Search,
  Brain,
  Tags,
  Target,
  Menu,
  X,
  Download,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview Dashboard', icon: LayoutDashboard },
  { id: 'collection', label: 'Data & Feedback Collection', icon: DownloadCloud },
  { id: 'sources', label: 'Data Sources', icon: Globe },
  { id: 'explorer', label: 'Customer Feedback Explorer', icon: Search },
  { id: 'behaviour', label: 'Behaviour Analysis', icon: Brain },
  { id: 'themes', label: 'Theme Classification', icon: Tags },
  { id: 'opportunities', label: 'Opportunity Analysis', icon: Target },
];

export default function App() {
  const [activePage, setActivePage] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [sourcesData, setSourcesData] = useState({ sources: [], first_party_sources: [] });
  const [errorBanner, setErrorBanner] = useState('');

  const refreshAll = useCallback(async () => {
    try {
      setErrorBanner('');
      const [dashRes, srcRes] = await Promise.all([
        api.getDashboard(),
        api.getSources(),
      ]);
      setDashboard(dashRes);
      setSourcesData(srcRes);
    } catch (err) {
      setErrorBanner(`Backend API connection error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const totals = dashboard?.metrics?.totals || {};
  const activeNav = NAV_ITEMS.find(n => n.id === activePage) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex">
      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-900 text-slate-200 flex flex-col transition-transform lg:static lg:translate-x-0 ${
        mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <div className="px-5 py-5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-indigo-400">
              Urban Company
            </div>
            <div className="text-sm font-semibold text-white mt-0.5">
              AI Discovery Engine
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              90-Day Repeat Cohort (Excl. InstaHelp)
            </div>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(item => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActivePage(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
          <div className="flex justify-between">
            <span>Genuine Public Records:</span>
            <strong className="text-emerald-400">{totals.total_genuine_records ?? 0}</strong>
          </div>
          <div className="flex justify-between">
            <span>First-Party Surveys:</span>
            <strong className="text-sky-400">{totals.first_party_survey_count ?? 0}</strong>
          </div>
          <div className="flex justify-between">
            <span>Category Classified:</span>
            <strong className="text-indigo-400">{totals.classification_coverage_pct ?? 0}%</strong>
          </div>
          <div className="flex justify-between">
            <span>Topic Classified:</span>
            <strong className="text-violet-400">{totals.topic_classification_coverage_pct ?? 0}%</strong>
          </div>
          <div className="flex justify-between">
            <span>InstaHelp Excluded:</span>
            <strong className="text-purple-400">{totals.excluded_instahelp_count ?? 0}</strong>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900">{activeNav.label}</h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Discover drivers of 90-day repeat vs non-repeat booking using genuine public &amp; first-party research evidence
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/export/csv"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> Export Unified CSV
            </a>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {errorBanner && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {errorBanner}
            </div>
          )}

          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Loading Urban Company Discovery Engine...
            </div>
          ) : (
            <>
              {activePage === 'overview' && (
                <OverviewPage dashboard={dashboard} onNavigate={setActivePage} />
              )}
              {activePage === 'collection' && (
                <DataFeedbackCollectionPage
                  sources={sourcesData.sources}
                  metrics={dashboard?.metrics}
                  onRefresh={refreshAll}
                />
              )}
              {activePage === 'sources' && (
                <ResearchSourcesPage
                  sources={sourcesData.sources}
                  firstPartySources={sourcesData.first_party_sources || []}
                  onNavigate={setActivePage}
                />
              )}
              {activePage === 'explorer' && (
                <FeedbackExplorerPage onRefresh={refreshAll} />
              )}
              {activePage === 'behaviour' && (
                <BehaviourAnalysisPage analyses={dashboard?.analyses} />
              )}
              {activePage === 'themes' && (
                <ThemeClassificationPage analyses={dashboard?.analyses} />
              )}
              {activePage === 'opportunities' && (
                <OpportunityAnalysisPage analyses={dashboard?.analyses} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
