const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export async function fetchJson(url, options = {}) {
  const targetUrl = API_BASE && url.startsWith('/api') ? `${API_BASE}${url}` : url;
  const res = await fetch(targetUrl, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Invalid JSON response from ${url} (HTTP ${res.status})`);
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed with HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  getDashboard: () => fetchJson('/api/dashboard'),
  getRecords: (params = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    return fetchJson(`/api/records?${qs.toString()}`);
  },
  deleteRecord: (id) => fetchJson(`/api/records/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getSources: () => fetchJson('/api/sources'),
  collectFromSource: (payload) =>
    fetchJson('/api/collect', { method: 'POST', body: JSON.stringify(payload) }),
  importManual: (payload) =>
    fetchJson('/api/import/manual', { method: 'POST', body: JSON.stringify(payload) }),
  runAnalysis: (payload = {}) =>
    fetchJson('/api/analyze', { method: 'POST', body: JSON.stringify(payload) }),
  askGrounded: (question) =>
    fetchJson('/api/ask', { method: 'POST', body: JSON.stringify({ question }) }),
  getSettings: () => fetchJson('/api/settings'),
  getSurveys: (params = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    return fetchJson(`/api/surveys?${qs.toString()}`);
  },
  previewSurveyCsv: (csvText, uploadType = 'auto') =>
    fetchJson('/api/surveys/preview', { method: 'POST', body: JSON.stringify({ csvText, uploadType }) }),
  importSurveyCsv: (payload) =>
    fetchJson('/api/surveys/import', { method: 'POST', body: JSON.stringify(payload) }),
  analyzeSurveys: (payload = {}) =>
    fetchJson('/api/surveys/analyze', { method: 'POST', body: JSON.stringify(payload) }),
  deleteSurveyResponse: (id) =>
    fetchJson(`/api/surveys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
