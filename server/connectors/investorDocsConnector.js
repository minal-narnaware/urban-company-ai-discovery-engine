import * as cheerio from 'cheerio';
import { BaseConnector } from './baseConnector.js';
import { validateAndNormalizeRecord, isValidPublicHttpUrl } from '../pipeline/normalizer.js';

export class InvestorDocsConnector extends BaseConnector {
  constructor() {
    super({
      id: 'shareholder_letters_earnings',
      name: 'Urban Company Shareholder Letters & Earnings Transcripts',
      category: 'Investor & Company Filings',
      accessMode: 'public_url_fetch_and_excerpt_import',
      description: 'Extracts public, verifiable paragraphs from Urban Company shareholder letters, DRHP/filing summaries, or earnings-call transcript URLs and manual excerpt imports.',
    });
  }

  async checkReadiness() {
    return {
      status: 'ready',
      message: 'Ready to parse supplied public Urban Company shareholder letter / earnings transcript URLs or pasted verbatim excerpts.',
    };
  }

  async retrieve({ url = '', sourceType = 'shareholder_letter', publicationDate = 'UNKNOWN', maxRecords = 20 } = {}) {
    const timestamp = new Date().toISOString();

    if (!url || !isValidPublicHttpUrl(url)) {
      return {
        status: 'empty',
        records: [],
        rejected: [],
        count: 0,
        error: 'Provide a valid public HTTP(S) URL to an Urban Company shareholder letter or earnings transcript.',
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
          error: `HTTP ${res.status} fetching investor document URL`,
          timestamp,
        };
      }

      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text();
      if (/cf-turnstile|verify you are human|captcha/i.test(rawText)) {
        return {
          status: 'unavailable',
          records: [],
          rejected: [],
          count: 0,
          error: 'Target document page is gated by anti-bot verification.',
          timestamp,
        };
      }

      let paragraphs = [];
      let detectedDate = publicationDate;

      if (contentType.includes('html')) {
        const $ = cheerio.load(rawText);
        $('script, style, nav, footer, header').remove();
        if (detectedDate === 'UNKNOWN') {
          const metaDate = $('meta[property="article:published_time"]').attr('content') || $('time').first().attr('datetime');
          if (metaDate) detectedDate = metaDate;
        }
        $('p, li').each((_, el) => {
          const txt = $(el).text().replace(/\s+/g, ' ').trim();
          if (txt.length >= 60 && /\b(urban company|customer|repeat|retention|booking|category|ac|salon|cleaning|plumbing|household|frequency|trust)\b/i.test(txt)) {
            paragraphs.push(txt);
          }
        });
      } else {
        paragraphs = rawText
          .split(/\n{2,}/)
          .map(p => p.replace(/\s+/g, ' ').trim())
          .filter(p => p.length >= 60 && /\b(urban company|customer|repeat|retention|booking|category|household)\b/i.test(p));
      }

      const collected = [];
      const rejected = [];

      for (const p of paragraphs.slice(0, maxRecords)) {
        const result = validateAndNormalizeRecord({
          original_text: p.slice(0, 1500),
          original_source_url: url.trim(),
          source_platform: sourceType === 'earnings_call' ? 'earnings_call' : 'shareholder_letter',
          publication_date: detectedDate,
          collection_date: timestamp,
          author_reference: 'Urban Company Public Filing / Transcript',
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
}
