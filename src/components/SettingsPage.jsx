import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import {
  Settings,
  Save,
  Zap,
  Download,
  HardDrive,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export default function SettingsPage({ onRefresh }) {
  const [config, setConfig] = useState(null);
  const [form, setForm] = useState({
    aiProvider: 'deterministic',
    aiModel: '',
    geminiKey: '',
    openaiKey: '',
    anthropicKey: '',
    youtubeApiKey: '',
    redditClientId: '',
    redditClientSecret: '',
    xBearerToken: '',
    tavilyKey: '',
  });
  const [backups, setBackups] = useState([]);
  const [saveMsg, setSaveMsg] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);

  const loadSettings = async () => {
    const [cfgRes, bkpRes] = await Promise.all([api.getSettings(), api.getBackups()]);
    const c = cfgRes.config;
    setConfig(c);
    setForm({
      aiProvider: c.ai?.provider || 'deterministic',
      aiModel: c.ai?.model || '',
      geminiKey: c.ai?.geminiKeyMasked || '',
      openaiKey: c.ai?.openaiKeyMasked || '',
      anthropicKey: c.ai?.anthropicKeyMasked || '',
      youtubeApiKey: c.connectors?.youtube?.keyMasked || '',
      redditClientId: c.connectors?.reddit?.clientIdMasked || '',
      redditClientSecret: '',
      xBearerToken: c.connectors?.x?.tokenMasked || '',
      tavilyKey: c.connectors?.webSearch?.tavilyKeyMasked || '',
    });
    setBackups(bkpRes.backups || []);
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaveMsg('');
    const payload = { ...form };
    if (!payload.redditClientSecret) delete payload.redditClientSecret;
    const res = await api.updateSettings(payload);
    setConfig(res.config);
    setSaveMsg('Configuration saved securely on server (keys remain masked and never exposed in frontend code).');
    if (onRefresh) await onRefresh();
  };

  const handleTestLlm = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testLlmConnection();
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, error: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleCreateBackup = async () => {
    const res = await api.createBackup();
    setBackups(res.backups || []);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">AI Provider & Connector API Configuration</h2>
          </div>
          {config && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
              Active Engine: {config.ai?.provider}
            </span>
          )}
        </div>

        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">AI Provider</label>
              <select
                value={form.aiProvider}
                onChange={(e) => setForm(f => ({ ...f, aiProvider: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="deterministic">Deterministic Evidence Engine (No external API key needed)</option>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic Claude</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Model Override (Optional)</label>
              <input
                type="text"
                value={form.aiModel}
                onChange={(e) => setForm(f => ({ ...f, aiModel: e.target.value }))}
                placeholder="e.g., gemini-2.5-flash, gpt-4o-mini, claude-3-5-haiku-latest"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gemini API Key</label>
              <input
                type="password"
                value={form.geminiKey}
                onChange={(e) => setForm(f => ({ ...f, geminiKey: e.target.value }))}
                placeholder="AIza..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">OpenAI API Key</label>
              <input
                type="password"
                value={form.openaiKey}
                onChange={(e) => setForm(f => ({ ...f, openaiKey: e.target.value }))}
                placeholder="sk-..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Anthropic (Claude) API Key</label>
              <input
                type="password"
                value={form.anthropicKey}
                onChange={(e) => setForm(f => ({ ...f, anthropicKey: e.target.value }))}
                placeholder="sk-ant-..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <hr className="border-slate-200" />
          <div className="text-xs font-semibold text-slate-700">Optional Source Connector Credentials</div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">YouTube Data API v3 Key</label>
              <input
                type="password"
                value={form.youtubeApiKey}
                onChange={(e) => setForm(f => ({ ...f, youtubeApiKey: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reddit Client ID</label>
              <input
                type="text"
                value={form.redditClientId}
                onChange={(e) => setForm(f => ({ ...f, redditClientId: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reddit Client Secret</label>
              <input
                type="password"
                value={form.redditClientSecret}
                onChange={(e) => setForm(f => ({ ...f, redditClientSecret: e.target.value }))}
                placeholder="Enter to update"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tavily Web Search Key</label>
              <input
                type="password"
                value={form.tavilyKey}
                onChange={(e) => setForm(f => ({ ...f, tavilyKey: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
            >
              <Save className="w-4 h-4" /> Save Configuration
            </button>
            <button
              type="button"
              onClick={handleTestLlm}
              disabled={testing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              <Zap className="w-4 h-4 text-amber-500" /> {testing ? 'Testing...' : 'Test Configured LLM'}
            </button>
          </div>
        </form>

        {saveMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {saveMsg}
          </div>
        )}

        {testResult && (
          <div className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            testResult.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}>
            {testResult.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {testResult.ok
              ? `Connected successfully to ${testResult.provider} (${testResult.model})`
              : `${testResult.provider}: ${testResult.error}`}
          </div>
        )}
      </div>

      {/* Persistence, Exports & Backups */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-indigo-600" />
              <h3 className="text-base font-semibold text-slate-900">Data Persistence, Exports & Backups</h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Persistent storage directory: <code className="bg-slate-100 px-1.5 py-0.5 rounded">{config?.dataDir || './data'}</code> (set <code className="bg-slate-100 px-1 rounded">DATA_DIR</code> to a Render Persistent Disk mount in deployment).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/export/csv"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </a>
            <a
              href="/api/export/json"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> Export Full JSON Bundle
            </a>
            <button
              onClick={handleCreateBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
            >
              Create Snapshot Backup
            </button>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3">
          <div className="text-xs font-semibold text-slate-700 mb-2">Available Backup Snapshots ({backups.length})</div>
          {backups.length === 0 ? (
            <p className="text-xs text-slate-500">No backup snapshots yet.</p>
          ) : (
            <div className="space-y-1 max-h-48 overflow-y-auto text-xs">
              {backups.map(b => (
                <div key={b.filename} className="flex items-center justify-between py-1.5 px-2.5 rounded bg-slate-50 border border-slate-200">
                  <span className="font-mono text-slate-700">{b.filename}</span>
                  <span className="text-slate-500">
                    {(b.size_bytes / 1024).toFixed(1)} KB · {new Date(b.modified_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
