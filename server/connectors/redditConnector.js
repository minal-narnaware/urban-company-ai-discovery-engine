import { BaseConnector } from './baseConnector.js';
import { getConfig } from '../config.js';
import { validateAndNormalizeRecord } from '../pipeline/normalizer.js';

export class RedditConnector extends BaseConnector {
  constructor() {
    super({
      id: 'reddit',
      name: 'Reddit Discussions',
      category: 'Community Forums',
      accessMode: 'oauth_or_manual_import',
      description: 'Collects public Reddit discussions mentioning Urban Company via Reddit OAuth API when configured; falls back cleanly to Manual URL/CSV import when Reddit blocks unauthenticated JSON.',
    });
  }

  async checkReadiness() {
    const { clientId, clientSecret } = getConfig().connectors.reddit;
    if (clientId && clientSecret) {
      return {
        status: 'ready',
        message: 'Reddit OAuth credentials configured.',
      };
    }
    return {
      status: 'not_configured',
      message: 'Reddit blocks unauthenticated JSON (HTTP 403). Configure REDDIT_CLIENT_ID & REDDIT_CLIENT_SECRET or import public Reddit threads via Manual URL / CSV.',
    };
  }

  async getOAuthToken() {
    const { clientId, clientSecret, userAgent } = getConfig().connectors.reddit;
    if (!clientId || !clientSecret) return null;

    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await fetch('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': userAgent,
      },
      body: 'grant_type=client_credentials',
    });

    if (!res.ok) {
      throw new Error(`Reddit OAuth returned HTTP ${res.status}`);
    }
    const data = await res.json();
    return data.access_token || null;
  }

  async retrieve({ query = '"Urban Company" OR UrbanClap', maxRecords = 25 } = {}) {
    const timestamp = new Date().toISOString();
    const { clientId, clientSecret, userAgent } = getConfig().connectors.reddit;

    if (!clientId || !clientSecret) {
      return {
        status: 'unavailable',
        records: [],
        rejected: [],
        count: 0,
        error: 'Reddit OAuth credentials not configured (unauthenticated Reddit JSON returns HTTP 403). Use Manual URL / CSV import or configure Reddit OAuth in Settings.',
        timestamp,
      };
    }

    const collected = [];
    const rejected = [];

    try {
      const token = await this.getOAuthToken();
      if (!token) {
        return {
          status: 'auth_failed',
          records: [],
          rejected: [],
          count: 0,
          error: 'Unable to obtain Reddit OAuth access token.',
          timestamp,
        };
      }

      const searchUrl = `https://oauth.reddit.com/search?q=${encodeURIComponent(query)}&sort=new&limit=${Math.min(maxRecords, 50)}&type=link`;
      const res = await fetch(searchUrl, {
        headers: {
          Authorization: `Bearer ${token}`,
          'User-Agent': userAgent,
        },
      });

      if (!res.ok) {
        return {
          status: res.status === 429 ? 'rate_limited' : 'failed',
          records: [],
          rejected: [],
          count: 0,
          error: `Reddit OAuth search returned HTTP ${res.status}`,
          timestamp,
        };
      }

      const data = await res.json();
      const children = data?.data?.children || [];

      for (const child of children) {
        const post = child?.data;
        if (!post) continue;
        const body = [post.title, post.selftext].filter(Boolean).join('\n\n').trim();
        if (body.length < 15) continue;

        const permalink = post.permalink ? `https://www.reddit.com${post.permalink}` : null;
        const pubDate = post.created_utc ? new Date(post.created_utc * 1000).toISOString() : 'UNKNOWN';

        const result = validateAndNormalizeRecord({
          external_id: post.id ? `reddit_${post.id}` : null,
          original_text: body,
          original_source_url: permalink,
          source_platform: 'reddit',
          publication_date: pubDate,
          collection_date: timestamp,
          author_reference: post.author ? `u/${post.author}` : null,
          metadata: {
            subreddit: post.subreddit || null,
            score: post.score || 0,
            num_comments: post.num_comments || 0,
          },
        });

        if (result.valid) collected.push(result.record);
        else rejected.push({ reason: result.reason, classification: result.classification });

        if (collected.length >= maxRecords) break;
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
