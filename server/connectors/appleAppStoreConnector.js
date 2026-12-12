import { BaseConnector } from './baseConnector.js';
import { validateAndNormalizeRecord } from '../pipeline/normalizer.js';

export class AppleAppStoreConnector extends BaseConnector {
  constructor() {
    super({
      id: 'apple_app_store',
      name: 'Apple App Store Reviews (India)',
      category: 'App Stores',
      accessMode: 'public_rss_api',
      description: 'Collects real, publicly accessible iOS customer reviews for Urban Company (App ID 1032480595) via Apple iTunes RSS feed.',
    });
    this.defaultTrackId = '1032480595';
    this.appStoreUrl = 'https://apps.apple.com/in/app/urban-company-home-services/id1032480595';
  }

  async checkReadiness() {
    return {
      status: 'ready',
      message: 'Public Apple App Store RSS feed (India storefront) is active and requires no API key.',
    };
  }

  async retrieve({ query = '', category = '', maxRecords = 50, pages = 4 } = {}) {
    const timestamp = new Date().toISOString();
    const collected = [];
    const rejected = [];
    const seenExternalIds = new Set();

    try {
      const targetPages = Math.min(Math.max(Number(pages) || (category || query ? 6 : 3), 1), 10);

      for (let page = 1; page <= targetPages; page++) {
        const rssUrl = `https://itunes.apple.com/in/rss/customerreviews/page=${page}/id=${this.defaultTrackId}/sortBy=mostRecent/json`;
        const res = await fetch(rssUrl, {
          headers: { 'User-Agent': 'UC-Discovery-Engine/1.0' },
        });

        if (!res.ok) {
          if (page === 1) {
            return {
              status: 'failed',
              records: [],
              rejected: [],
              count: 0,
              error: `Apple App Store RSS returned HTTP ${res.status}`,
              timestamp,
            };
          }
          break;
        }

        const data = await res.json();
        const entries = Array.isArray(data?.feed?.entry) ? data.feed.entry : [];
        if (entries.length === 0) break;

        for (const entry of entries) {
          const content = entry?.content?.label || entry?.summary?.label || '';
          if (!content || String(content).trim().length < 8) continue;

          const title = entry?.title?.label ? String(entry.title.label).trim() : '';
          const fullText = title && !content.startsWith(title) ? `${title}. ${content}` : content;

          if (query) {
            const qTokens = String(query).toLowerCase().split(/\s+/).filter(Boolean);
            const lowerFull = fullText.toLowerCase();
            if (!qTokens.every(t => lowerFull.includes(t))) continue;
          }

          const externalId = entry?.id?.label ? `ios_${entry.id.label}` : null;
          if (externalId && seenExternalIds.has(externalId)) continue;
          if (externalId) seenExternalIds.add(externalId);

          const rating = parseInt(entry?.['im:rating']?.label || '0', 10) || null;
          const author = entry?.author?.name?.label || null;
          const publishedAt = entry?.updated?.label || null;
          const linkHref = entry?.link?.attributes?.href || this.appStoreUrl;

          const result = validateAndNormalizeRecord({
            external_id: externalId,
            title,
            original_text: fullText,
            original_source_url: linkHref,
            source_platform: 'apple_app_store',
            publication_date: publishedAt,
            collection_date: timestamp,
            rating,
            author_reference: author,
            metadata: {
              app_id: this.defaultTrackId,
              app_name: 'Urban Company: Home Services',
              title,
              storefront: 'in',
              rss_page: page,
              app_version: entry?.['im:version']?.label || null,
            },
          });

          if (result.valid) {
            if (category && result.record.service_category !== category) {
              continue;
            }
            collected.push(result.record);
          } else {
            rejected.push({ reason: result.reason, classification: result.classification });
          }

          if (collected.length >= maxRecords) break;
        }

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
