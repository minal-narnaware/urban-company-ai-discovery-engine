import * as cheerio from 'cheerio';
import { BaseConnector } from './baseConnector.js';
import { validateAndNormalizeRecord, isValidPublicHttpUrl } from '../pipeline/normalizer.js';

export class TrustpilotConsumerConnector extends BaseConnector {
  constructor() {
    super({
      id: 'trustpilot_consumer',
      name: 'Trustpilot & Consumer Complaint Platforms',
      category: 'Review & Complaint Platforms',
      accessMode: 'public_fetch_or_manual_import',
      description: 'Collects publicly accessible reviews from permitted Trustpilot/consumer pages by URL or manual import. Strictly respects anti-bot/Cloudflare boundaries and reports unavailable sources honestly.',
    });
    this.defaultTrustpilotUrl = 'https://www.trustpilot.com/review/urbancompany.com';
  }

  async checkReadiness() {
    return {
      status: 'ready_with_limits',
      message: 'Supports public URL fetch (when permitted by host) and manual/CSV import from Trustpilot, MouthShut, or ConsumerComplaints.',
    };
  }

  async retrieve({ url = '', maxRecords = 20 } = {}) {
    const timestamp = new Date().toISOString();
    const targetUrl = url && isValidPublicHttpUrl(url) ? url.trim() : this.defaultTrustpilotUrl;

    try {
      const res = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; UC-Discovery-Engine/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (res.status === 403 || res.status === 429 || res.status === 503) {
        return {
          status: 'unavailable',
          records: [],
          rejected: [],
          count: 0,
          error: `Source returned HTTP ${res.status} (access restricted / anti-bot protection). Respecting site access policy—use Manual URL / Quote Import or CSV import instead.`,
          timestamp,
        };
      }

      if (!res.ok) {
        return {
          status: 'failed',
          records: [],
          rejected: [],
          count: 0,
          error: `HTTP ${res.status} fetching ${targetUrl}`,
          timestamp,
        };
      }

      const html = await res.text();
      if (/cf-turnstile|just a moment|verify you are human|captcha/i.test(html)) {
        return {
          status: 'unavailable',
          records: [],
          rejected: [],
          count: 0,
          error: 'Target page is gated by anti-bot verification. Stopping per policy; use Manual Quote/CSV import.',
          timestamp,
        };
      }

      const $ = cheerio.load(html);
      const collected = [];
      const rejected = [];

      // Attempt JSON-LD review extraction first (standard schema.org Review)
      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const parsed = JSON.parse($(el).text());
          const items = Array.isArray(parsed) ? parsed : (parsed['@graph'] || [parsed]);
          for (const item of items) {
            const reviews = item['@type'] === 'Review' ? [item] : (Array.isArray(item.review) ? item.review : []);
            for (const rev of reviews) {
              const text = [rev.headline, rev.reviewBody].filter(Boolean).join('. ').trim();
              if (text.length < 15) continue;
              const rating = rev.reviewRating?.ratingValue ? Number(rev.reviewRating.ratingValue) : null;
              const platform = targetUrl.includes('trustpilot') ? 'trustpilot' : 'consumer_complaints';

              const result = validateAndNormalizeRecord({
                original_text: text,
                original_source_url: targetUrl,
                source_platform: platform,
                publication_date: rev.datePublished || 'UNKNOWN',
                collection_date: timestamp,
                rating,
                author_reference: rev.author?.name || null,
              });

              if (result.valid) collected.push(result.record);
              else rejected.push({ reason: result.reason, classification: result.classification });
            }
          }
        } catch {
          // ignore invalid JSON-LD blocks
        }
      });

      const finalRecords = collected.slice(0, maxRecords);
      return {
        status: finalRecords.length > 0 ? 'success' : 'empty',
        records: finalRecords,
        rejected,
        count: finalRecords.length,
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
}
