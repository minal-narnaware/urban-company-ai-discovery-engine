import Papa from 'papaparse';
import { BaseConnector } from './baseConnector.js';
import { validateAndNormalizeRecord } from '../pipeline/normalizer.js';

export class ManualImportConnector extends BaseConnector {
  constructor() {
    super({
      id: 'manual_import',
      name: 'Manual URL, CSV & JSON Import',
      category: 'Manual Research',
      accessMode: 'direct_import',
      description: 'Imports real public quotes, interview notes, Reddit/Trustpilot/earnings excerpts via single-record form, CSV upload, or JSON import with strict DEMO rejection.',
    });
  }

  async checkReadiness() {
    return {
      status: 'ready',
      message: 'Manual record, URL, CSV, and JSON import pipelines are active.',
    };
  }

  parseCsvText(csvText, defaultPlatform = 'manual_import') {
    const parsed = Papa.parse(String(csvText || ''), {
      header: true,
      skipEmptyLines: true,
    });

    if (parsed.errors && parsed.errors.length > 0 && (!parsed.data || parsed.data.length === 0)) {
      throw new Error(`CSV parse error: ${parsed.errors[0].message}`);
    }

    return this.ingestItems(parsed.data || [], defaultPlatform);
  }

  parseJsonItems(jsonInput, defaultPlatform = 'manual_import') {
    const items = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
    const arr = Array.isArray(items) ? items : (Array.isArray(items?.records) ? items.records : [items]);
    return this.ingestItems(arr, defaultPlatform);
  }

  ingestItems(rawItems = [], defaultPlatform = 'manual_import') {
    const records = [];
    const rejected = [];

    for (const raw of rawItems) {
      const normalizedInput = {
        ...raw,
        original_text: raw.original_text ?? raw.text ?? raw.review ?? raw.comment ?? raw.quote ?? raw.body ?? '',
        original_source_url: raw.original_source_url ?? raw.source_url ?? raw.url ?? raw.link ?? null,
        source_platform: raw.source_platform ?? raw.platform ?? raw.source ?? defaultPlatform,
        publication_date: raw.publication_date ?? raw.published_at ?? raw.date ?? 'UNKNOWN',
        service_category: raw.service_category ?? raw.category ?? null,
        city: raw.city ?? raw.location ?? null,
      };

      const res = validateAndNormalizeRecord(normalizedInput);
      if (res.valid) {
        records.push(res.record);
      } else {
        rejected.push({
          raw_preview: String(normalizedInput.original_text || '').slice(0, 80),
          reason: res.reason,
          classification: res.classification,
        });
      }
    }

    return {
      status: records.length > 0 ? 'success' : 'empty',
      records,
      rejected,
      count: records.length,
      timestamp: new Date().toISOString(),
    };
  }
}
