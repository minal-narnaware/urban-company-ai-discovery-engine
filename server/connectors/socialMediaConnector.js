import { BaseConnector } from './baseConnector.js';
import { getConfig } from '../config.js';
import { validateAndNormalizeRecord } from '../pipeline/normalizer.js';

export class SocialMediaConnector extends BaseConnector {
  constructor() {
    super({
      id: 'social_media',
      name: 'Public Social Media (X / Discussions)',
      category: 'Video & Social',
      accessMode: 'bearer_token_or_manual_import',
      description: 'Searches public posts mentioning Urban Company via X API v2 when X_BEARER_TOKEN is configured, or accepts manual social post imports.',
    });
  }

  async checkReadiness() {
    const token = getConfig().connectors.x.bearerToken;
    if (!token) {
      return {
        status: 'not_configured',
        message: 'X_BEARER_TOKEN not configured. Configure it in Settings/.env or use Manual URL / CSV import for public social posts.',
      };
    }
    return {
      status: 'ready',
      message: 'X API v2 Bearer Token configured.',
    };
  }

  async retrieve({ query = '("Urban Company" OR UrbanClap) -is:retweet lang:en', maxRecords = 20 } = {}) {
    const timestamp = new Date().toISOString();
    const token = getConfig().connectors.x.bearerToken;

    if (!token) {
      return {
        status: 'not_configured',
        records: [],
        rejected: [],
        count: 0,
        error: 'X_BEARER_TOKEN is not configured.',
        timestamp,
      };
    }

    const collected = [];
    const rejected = [];

    try {
      const url = `https://api.twitter.com/2/tweets/search/recent?query=${encodeURIComponent(query)}&max_results=${Math.min(Math.max(Number(maxRecords) || 20, 10), 100)}&tweet.fields=created_at,author_id`;
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const errText = await res.text();
        return {
          status: res.status === 401 || res.status === 403 ? 'auth_failed' : res.status === 429 ? 'rate_limited' : 'failed',
          records: [],
          rejected: [],
          count: 0,
          error: `X API v2 HTTP ${res.status}: ${errText.slice(0, 180)}`,
          timestamp,
        };
      }

      const data = await res.json();
      const tweets = Array.isArray(data?.data) ? data.data : [];

      for (const tweet of tweets) {
        const result = validateAndNormalizeRecord({
          external_id: tweet.id ? `x_${tweet.id}` : null,
          original_text: tweet.text,
          original_source_url: tweet.id ? `https://x.com/i/web/status/${tweet.id}` : null,
          source_platform: 'social_media',
          publication_date: tweet.created_at || 'UNKNOWN',
          collection_date: timestamp,
          author_reference: tweet.author_id ? `x_user_${tweet.author_id}` : null,
        });

        if (result.valid) collected.push(result.record);
        else rejected.push({ reason: result.reason, classification: result.classification });
      }

      return {
        status: collected.length > 0 ? 'success' : 'empty',
        records: collected,
        rejected,
        count: collected.length,
        timestamp,
      };
    } catch (err) {
      return {
        status: 'failed',
        records: [],
        rejected,
        count: 0,
        error: err.message,
        timestamp,
      };
    }
  }
}
