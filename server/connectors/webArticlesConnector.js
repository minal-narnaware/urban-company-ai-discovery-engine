import * as cheerio from 'cheerio';
import { BaseConnector } from './baseConnector.js';
import { getConfig } from '../config.js';
import { validateAndNormalizeRecord, isValidPublicHttpUrl } from '../pipeline/normalizer.js';

export class WebArticlesConnector extends BaseConnector {
  constructor() {
    super({
      id: 'public_articles',
      name: 'Public Articles & Indian Household Service Studies',
      category: 'Editorial & Research',
      accessMode: 'api_or_public_url_fetch',
      description: 'Collects relevant public excerpts from permitted article URLs or search APIs (Tavily/Brave/SerpAPI when configured) covering Urban Company & Indian household service behaviour.',
    });
  }

  async checkReadiness() {
    const ws = getConfig().connectors.webSearch;
    if (ws.tavilyKey || ws.braveKey || ws.serpApiKey) {
      return {
        status: 'ready',
        message: 'Web Search API key configured + direct public article URL fetching active.',
      };
    }
    return {
      status: 'ready',
      message: 'Direct public article URL fetching is active. Configure Tavily/Brave/SerpAPI in Settings for automated web search discovery.',
    };
  }

  async retrieve({ url = '', query = 'Urban Company repeat customers Indian home services behaviour', maxRecords = 15 } = {}) {
    const timestamp = new Date().toISOString();
    const collected = [];
    const rejected = [];

    // Mode 1: Direct public article URL fetch
    if (url) {
      if (!isValidPublicHttpUrl(url)) {
        return {
          status: 'failed',
          records: [],
          rejected: [],
          count: 0,
          error: 'Invalid or placeholder URL provided.',
          timestamp,
        };
      }

      try {
        const res = await fetch(url.trim(), {
          headers: { 'User-Agent': 'UC-Discovery-Engine/1.0' },
        });
        if (!res.ok) {
          return {
            status: res.status === 403 ? 'unavailable' : 'failed',
            records: [],
            rejected: [],
            count: 0,
            error: `Article URL returned HTTP ${res.status}`,
            timestamp,
          };
        }

        const html = await res.text();
        if (/cf-turnstile|verify you are human|captcha/i.test(html)) {
          return {
            status: 'unavailable',
            records: [],
            rejected: [],
            count: 0,
            error: 'Article page gated by anti-bot verification.',
            timestamp,
          };
        }

        const $ = cheerio.load(html);
        $('script, style, nav, footer, header, aside').remove();
        const title = $('title').text().trim();
        const pubDate = $('meta[property="article:published_time"]').attr('content') || $('time').first().attr('datetime') || 'UNKNOWN';

        const chunks = [];
        $('p').each((_, el) => {
          const txt = $(el).text().replace(/\s+/g, ' ').trim();
          if (txt.length >= 60 && /\b(urban|home service|household|cleaning|salon|ac|plumber|electrician|repeat|local|maid|trust|booking)\b/i.test(txt)) {
            chunks.push(txt);
          }
        });

        for (const chunk of chunks.slice(0, maxRecords)) {
          const result = validateAndNormalizeRecord({
            original_text: chunk.slice(0, 1500),
            original_source_url: url.trim(),
            source_platform: 'public_article',
            publication_date: pubDate,
            collection_date: timestamp,
            author_reference: title ? title.slice(0, 120) : null,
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
          rejected: [],
          count: 0,
          error: err.message,
          timestamp,
        };
      }
    }

    // Mode 2: Configured Web Search API (Tavily)
    const ws = getConfig().connectors.webSearch;
    if (ws.tavilyKey) {
      try {
        const res = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: ws.tavilyKey,
            query,
            max_results: Math.min(maxRecords, 10),
            include_raw_content: false,
          }),
        });
        if (!res.ok) {
          return {
            status: 'failed',
            records: [],
            rejected: [],
            count: 0,
            error: `Tavily search returned HTTP ${res.status}`,
            timestamp,
          };
        }
        const data = await res.json();
        for (const item of data.results || []) {
          const text = [item.title, item.content].filter(Boolean).join('\n\n').trim();
          if (text.length < 20) continue;
          const result = validateAndNormalizeRecord({
            original_text: text,
            original_source_url: item.url,
            source_platform: 'public_article',
            publication_date: item.published_date || 'UNKNOWN',
            collection_date: timestamp,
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
          rejected: [],
          count: 0,
          error: err.message,
          timestamp,
        };
      }
    }

    return {
      status: 'not_configured',
      records: [],
      rejected: [],
      count: 0,
      error: 'Provide a specific public article URL to extract, or configure TAVILY_API_KEY in Settings/.env for automated search.',
      timestamp,
    };
  }
}
