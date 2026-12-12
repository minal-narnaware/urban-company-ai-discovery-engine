import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('End-to-End Backend API Integration', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uc-api-test-'));
  let server;
  let baseUrl;

  before(async () => {
    process.env.DATA_DIR = tempDir;
    process.env.YOUTUBE_API_KEY = '';
    process.env.GEMINI_API_KEY = '';
    process.env.AI_PROVIDER = 'deterministic';
    const { createApp } = await import('../../server/index.js');
    const app = createApp();
    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('starts healthy with zero fabricated records in empty state', async () => {
    const res = await fetch(`${baseUrl}/api/dashboard`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.metrics.totals.total_stored_records, 0);
    assert.equal(data.metrics.totals.total_genuine_records, 0);
  });

  it('handles source availability, two-dimensional metrics, evidence log, analysis invariance, and exports', async () => {
    // 1. Verify manual/bulk public import endpoint is removed (HTTP 410)
    const manualRemoved = await fetch(`${baseUrl}/api/import/manual`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText: 'original_text\n"Some bulk review"' }),
    });
    assert.equal(manualRemoved.status, 410);

    // 1b. Seed 1 GENUINE + 1 UNVERIFIED directly via repository and verify DEMO rejection via normalizer
    const { repository } = await import('../../server/storage/repository.js');
    const { validateAndNormalizeRecord } = await import('../../server/pipeline/normalizer.js');
    const { analyzeBatch } = await import('../../server/pipeline/analyzer.js');

    const r1 = validateAndNormalizeRecord({
      original_text: 'Used Urban Company for deep bathroom cleaning in Bengaluru, excellent service so I booked again after 2 months.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap&reviewId=test123',
      source_platform: 'google_play_store',
      publication_date: '2026-11-05T08:00:00Z',
    });
    const r2 = validateAndNormalizeRecord({
      original_text: 'Local plumber from society WhatsApp group fixed the sink faster.',
      original_source_url: null,
      source_platform: 'manual_import',
    });
    const rDemo = validateAndNormalizeRecord({
      original_text: 'Fake synthetic review for testing.',
      original_source_url: 'https://example.com/fake',
      source_platform: 'manual_import',
      data_classification: 'DEMO',
    });
    assert.equal(rDemo.valid, false);
    const analyzed = await analyzeBatch([r1.record, r2.record], { useLlm: false });
    repository.upsertRecords(analyzed);

    // 2. Check dashboard counts & dual-dimension classification coverage
    const dashRes = await fetch(`${baseUrl}/api/dashboard`);
    const dash = await dashRes.json();
    assert.equal(dash.metrics.totals.total_genuine_records, 1);
    assert.equal(dash.metrics.totals.total_unverified_records, 1);
    assert.equal(dash.metrics.totals.classification_coverage_pct, 100);
    assert.ok(dash.metrics.totals.topic_classification_coverage_pct >= 50);
    assert.ok(Array.isArray(dash.metrics.records_by_topic));
    assert.equal(dash.metrics.classification_engine, undefined);

    const diagRes = await fetch(`${baseUrl}/api/internal/diagnostics`);
    assert.equal(diagRes.status, 200);
    const diag = await diagRes.json();
    assert.equal(diag.classification_engine.mode, 'deterministic');

    // 2b. Verify only the 4 expected sources are listed and unconfigured/removed connectors cannot run
    const srcRes = await fetch(`${baseUrl}/api/sources`);
    const srcData = await srcRes.json();
    assert.deepEqual(
      srcData.sources.map(s => s.id),
      ['apple_app_store', 'google_play_store', 'youtube', 'public_articles', 'reddit']
    );
    assert.deepEqual(
      srcData.first_party_sources.map(s => s.id),
      ['customer_interview', 'google_forms_survey']
    );
    const ytSrc = srcData.sources.find(s => s.id === 'youtube');
    assert.equal(ytSrc.operational, false);
    assert.equal(ytSrc.availability, 'requires_configuration');

    const ytBlocked = await fetch(`${baseUrl}/api/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceId: 'youtube' }),
    });
    assert.equal(ytBlocked.status, 400);

    const tpBlocked = await fetch(`${baseUrl}/api/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceId: 'trustpilot_consumer' }),
    });
    assert.equal(tpBlocked.status, 400);

    const redditBlocked = await fetch(`${baseUrl}/api/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceId: 'reddit' }),
    });
    assert.equal(redditBlocked.status, 400);

    // 2d. Verify AI analysis preserves exact record count and never inserts new records
    const analyzeRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reanalyzeAll: true, useLlm: false }),
    });
    assert.equal(analyzeRes.status, 200);
    const dashAfterAnalyze = await (await fetch(`${baseUrl}/api/dashboard`)).json();
    assert.equal(dashAfterAnalyze.metrics.totals.total_stored_records, 2);

    // 3. Submit human correction in Evidence Log & verify sentiment/intent/repeat filters
    const filteredRepeatRes = await fetch(`${baseUrl}/api/records?repeatEvidence=CONFIRMED_REPEAT`);
    assert.equal(filteredRepeatRes.status, 200);
    const filteredRepeatJson = await filteredRepeatRes.json();
    assert.equal(filteredRepeatJson.total_matching, 1);

    const recRes = await fetch(`${baseUrl}/api/records`);
    const { records } = await recRes.json();
    const targetRec = records[0];

    const badEv = await fetch(`${baseUrl}/api/evidence-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        record_id: targetRec.record_id,
        validation_status: 'corrected',
        human_label: { sentiment: 'MIXED' },
        correction_reason: '',
      }),
    });
    assert.equal(badEv.status, 400);

    const goodEv = await fetch(`${baseUrl}/api/evidence-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        record_id: targetRec.record_id,
        validation_status: 'corrected',
        human_label: {
          sentiment: 'MIXED',
          service_category: targetRec.service_category,
          behavioural_theme: targetRec.behavioural_theme,
          repeat_booking_evidence: targetRec.repeat_booking_evidence,
        },
        correction_reason: 'Human reviewer noted mixed nuance.',
      }),
    });
    assert.equal(goodEv.status, 200);
    const evData = await goodEv.json();
    assert.equal(evData.metrics.corrected_count, 1);
    assert.equal(evData.entry.correction_history.length, 1);

    // 4. Grounded Ask Q&A
    const askRes = await fetch(`${baseUrl}/api/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'What do customers say about WhatsApp groups?' }),
    });
    assert.equal(askRes.status, 200);
    const askData = await askRes.json();
    assert.ok(askData.matched_count >= 1);

    // 5. Exports & Settings masking
    const csvRes = await fetch(`${baseUrl}/api/export/csv`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('original_source_url'));
    assert.ok(csvText.includes('customer_intent'));
    assert.ok(csvText.includes('repeat_booking_supporting_evidence'));

    const jsonRes = await fetch(`${baseUrl}/api/export/json`);
    assert.equal(jsonRes.status, 200);
    const jsonBundle = await jsonRes.json();
    assert.equal(jsonBundle.records.length, 2);

    const setRes = await fetch(`${baseUrl}/api/settings`);
    assert.equal(setRes.status, 200);
    const setJson = await setRes.json();
    assert.equal(JSON.stringify(setJson).includes('Masked'), false);
    assert.equal(setJson.config.connectors.apple_app_store.operational, true);
    assert.equal(setJson.config.connectors.youtube.requires_configuration, true);

    // 6. Google Forms Survey Empty State -> Preview -> Import -> Compare -> Export
    const emptySurveyRes = await fetch(`${baseUrl}/api/surveys`);
    assert.equal(emptySurveyRes.status, 200);
    const emptySurvey = await emptySurveyRes.json();
    assert.equal(emptySurvey.total_stored, 0);

    const surveyCsv = [
      'Timestamp,Email Address,Which service did you book?,Did you book again within 90 days?,What happened after your booking?',
      '2026-11-12T11:00:00Z,respondent@gmail.com,Cleaning Services,No,Bathroom corners were left uncleaned and customer care bot took too long so I went back to my regular maid.',
    ].join('\n');

    const prevRes = await fetch(`${baseUrl}/api/surveys/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText: surveyCsv }),
    });
    assert.equal(prevRes.status, 200);
    const prevJson = await prevRes.json();
    assert.equal(prevJson.suggested_mapping['Email Address'], 'pii_ignore');

    const impSurveyRes = await fetch(`${baseUrl}/api/surveys/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        csvText: surveyCsv,
        surveyName: 'Retention Survey Test',
        mapping: prevJson.suggested_mapping,
        useLlm: false,
      }),
    });
    assert.equal(impSurveyRes.status, 200);
    const impSurvey = await impSurveyRes.json();
    assert.equal(impSurvey.inserted_count, 1);

    // Verify public records count remained 2 (not mixed!) while dashboard reports 1 first-party survey
    const dashAfter = await (await fetch(`${baseUrl}/api/dashboard`)).json();
    assert.equal(dashAfter.metrics.totals.total_stored_records, 2);
    assert.equal(dashAfter.metrics.totals.first_party_survey_count, 1);

    // Verify template download endpoints return exact header-only CSVs (0 dummy rows)
    const intvTplRes = await fetch(`${baseUrl}/api/surveys/templates/customer_interview`);
    assert.equal(intvTplRes.status, 200);
    const intvTplCsv = await intvTplRes.text();
    assert.ok(intvTplCsv.includes('User Number'));
    assert.ok(intvTplCsv.includes('Interview Questions'));
    assert.equal(intvTplCsv.trim().split('\n').length, 1);

    const survTplRes = await fetch(`${baseUrl}/api/surveys/templates/survey_response`);
    assert.equal(survTplRes.status, 200);
    const survTplCsv = await survTplRes.text();
    assert.ok(survTplCsv.includes('Service Category'));
    assert.ok(survTplCsv.includes('Question 1'));
    assert.equal(survTplCsv.trim().split('\n').length, 1);

    // Verify public vs survey comparison works and PII is absent
    const surveyList = await (await fetch(`${baseUrl}/api/surveys`)).json();
    assert.equal(surveyList.total_stored, 1);
    assert.equal(surveyList.analysis.comparison_with_public.has_survey_data, true);
    assert.ok(!JSON.stringify(surveyList).includes('respondent@gmail.com'));

    // Verify unified Explorer returns Survey & Interview records with evidenceType filter & participant deduplication
    const interviewCsv = [
      'User Number,Customer Cohort (Repeat / Non-repeat),Services Booked,Interview Questions,Customer Responses',
      'U-901,Repeat,Cleaning Services,Why did you book again?,The bathroom cleaning was spotless and on time.',
      'U-901,Repeat,Cleaning Services,Any issues?,Slot availability on weekends could be better.',
    ].join('\n');
    const intvImportRes = await fetch(`${baseUrl}/api/surveys/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText: interviewCsv, surveyName: 'Audit Interview Batch', useLlm: false }),
    });
    const intvImport = await intvImportRes.json();
    assert.equal(intvImport.inserted_count, 2);
    assert.equal(intvImport.unique_participants_or_respondents, 1);

    // Duplicate interview CSV import must be blocked
    const dupIntv = await (await fetch(`${baseUrl}/api/surveys/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText: interviewCsv, surveyName: 'Audit Interview Batch', useLlm: false }),
    })).json();
    assert.equal(dupIntv.inserted_count, 0);
    assert.equal(dupIntv.duplicates_count, 2);

    const unifiedIntv = await (await fetch(`${baseUrl}/api/records?evidenceType=customer_interview`)).json();
    assert.equal(unifiedIntv.total_matching, 2);
    assert.equal(unifiedIntv.unique_participants_matching, 1);

    const unifiedSurv = await (await fetch(`${baseUrl}/api/records?evidenceType=survey_response`)).json();
    assert.equal(unifiedSurv.total_matching, 1);

    const postDash = await (await fetch(`${baseUrl}/api/dashboard`)).json();
    assert.equal(postDash.metrics.totals.first_party_interview_participants, 1);
    assert.equal(postDash.metrics.totals.first_party_interview_qa_count, 2);
    assert.equal(postDash.metrics.totals.first_party_survey_respondents, 1);
    assert.ok(postDash.analyses.behaviour.cohort_analysis.repeat_cohort.unique_participants_count >= 1);
  });
});
