import gplay from 'google-play-scraper';
import { BaseConnector } from './baseConnector.js';
import { validateAndNormalizeRecord } from '../pipeline/normalizer.js';

export class GooglePlayConnector extends BaseConnector {
  constructor() {
    super({
      id: 'google_play_store',
      name: 'Google Play Store Reviews (India)',
      category: 'App Stores',
      accessMode: 'public_scraper_api',
      description: 'Collects public Android Play Store reviews for Urban Company (com.urbanclap.urbanclap) in India.',
    });
    this.defaultAppId = 'com.urbanclap.urbanclap';
  }

  async checkReadiness() {
    return {
      status: 'ready',
      message: 'Google Play public review integration (com.urbanclap.urbanclap, India) is active.',
    };
  }

  async retrieve({ query = '', category = '', maxRecords = 60, sort = 'newest' } = {}) {
    const timestamp = new Date().toISOString();
    const collected = [];
    const rejected = [];

    try {
      const fetchNum = Math.min(Math.max(category || query ? 200 : Number(maxRecords) * 2 || 80, 50), 250);
      const sortMode = sort === 'helpful' ? gplay.sort.HELPFULNESS : gplay.sort.NEWEST;

      const res = await gplay.reviews({
        appId: this.defaultAppId,
        sort: sortMode,
        num: fetchNum,
        country: 'in',
        lang: 'en',
      });

      const rawReviews = Array.isArray(res?.data) ? res.data : [];

      for (const review of rawReviews) {
        const text = String(review.text || '').trim();
        if (text.length < 8) continue;

        if (query) {
          const qTokens = String(query).toLowerCase().split(/\s+/).filter(Boolean);
          const lowerText = text.toLowerCase();
          if (!qTokens.every(t => lowerText.includes(t))) continue;
        }

        const reviewUrl = review.url || `https://play.google.com/store/apps/details?id=${this.defaultAppId}&reviewId=${encodeURIComponent(review.id || '')}`;

        const result = validateAndNormalizeRecord({
          external_id: review.id ? `gplay_${review.id}` : null,
          title: review.title || null,
          original_text: text,
          original_source_url: reviewUrl,
          source_platform: 'google_play_store',
          publication_date: review.date ? new Date(review.date).toISOString() : 'UNKNOWN',
          collection_date: timestamp,
          rating: typeof review.score === 'number' ? review.score : null,
          author_reference: review.userName || null,
          metadata: {
            app_id: this.defaultAppId,
            app_name: 'Urban Company (formerly UrbanClap)',
            thumbs_up: review.thumbsUp || 0,
            reply_text: review.replyText || null,
            app_version: review.version || null,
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
