import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResearchRepository } from '../../server/storage/repository.js';
import { validateAndNormalizeRecord } from '../../server/pipeline/normalizer.js';
import { analyzeRecordDeterministic } from '../../server/pipeline/analyzer.js';
import { computeValidationMetrics } from '../../server/services/evidenceLogService.js';

describe('Persistent Repository, Deduplication & Evidence Log', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uc-repo-test-'));

  after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('persists records across repository instances and deduplicates identical content', () => {
    const repo1 = new ResearchRepository(tempDir);
    const rec = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'AC technician did thorough foam jet cleaning in Hyderabad and explained filter care.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    }).record);

    const firstUpsert = repo1.upsertRecords([rec]);
    assert.equal(firstUpsert.inserted, 1);
    assert.equal(firstUpsert.duplicates, 0);

    // Duplicate insertion should be skipped
    const dupUpsert = repo1.upsertRecords([rec]);
    assert.equal(dupUpsert.inserted, 0);
    assert.equal(dupUpsert.duplicates, 1);

    // Simulate server restart with new ResearchRepository instance pointing to same tempDir
    const repo2 = new ResearchRepository(tempDir);
    const persisted = repo2.getAllRecords();
    assert.equal(persisted.length, 1);
    assert.equal(persisted[0].record_id, rec.record_id);
    assert.equal(persisted[0].city, 'Hyderabad');
  });

  it('computes accurate agreement and error rates from evidence log entries', () => {
    const entries = [
      {
        log_entry_id: 'e1',
        validation_status: 'validated_agreed',
        agreement: {
          overall_agreed: true,
          field_agreements: { sentiment: true, service_category: true, behavioural_theme: true, repeat_booking_evidence: true },
        },
      },
      {
        log_entry_id: 'e2',
        validation_status: 'corrected',
        agreement: {
          overall_agreed: false,
          field_agreements: { sentiment: true, service_category: false, behavioural_theme: true, repeat_booking_evidence: false },
        },
      },
    ];

    const metrics = computeValidationMetrics(entries);
    assert.equal(metrics.total_reviewed, 2);
    assert.equal(metrics.agreed_count, 1);
    assert.equal(metrics.corrected_count, 1);
    assert.equal(metrics.agreement_rate_pct, 50);
    assert.equal(metrics.error_rate_pct, 50);
  });
});
