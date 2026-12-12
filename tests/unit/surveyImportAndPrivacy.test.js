import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResearchRepository } from '../../server/storage/repository.js';
import {
  getCsvTemplate,
  previewGoogleFormsCsv,
  importGoogleFormsCsv,
  listSurveyResponses,
  runSurveyAnalysis,
  scrubPii,
} from '../../server/services/surveyService.js';

describe('Google Forms Survey Import, PII Privacy & Separation', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uc-survey-test-'));

  after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('scrubs inline email and phone numbers while preserving non-PII text', () => {
    const res = scrubPii('Contact me at user@gmail.com or 9876543210 regarding AC leak.');
    assert.equal(res.redacted, true);
    assert.ok(!res.cleaned.includes('user@gmail.com'));
    assert.ok(!res.cleaned.includes('9876543210'));
    assert.ok(res.cleaned.includes('[EMAIL_REDACTED]'));
    assert.ok(res.cleaned.includes('[PHONE_REDACTED]'));
    assert.ok(res.cleaned.includes('AC leak'));
  });

  it('previews Google Forms CSV, detects PII columns, and rejects invalid CSV', () => {
    assert.throws(() => previewGoogleFormsCsv(''), /empty/i);

    const sampleCsv = [
      'Timestamp,Email Address,Your Name,Phone Number,Which service did you book?,Did you book again within 90 days?,What happened after your booking?',
      '2026-11-10 10:30:00,riya@example.org,Riya Sharma,9876543210,AC Servicing & Repair,No,AC started dripping again after 2 weeks so I called my local technician.',
    ].join('\n');

    const preview = previewGoogleFormsCsv(sampleCsv);
    assert.equal(preview.total_rows, 1);
    assert.equal(preview.suggested_mapping['Email Address'], 'pii_ignore');
    assert.equal(preview.suggested_mapping['Your Name'], 'pii_ignore');
    assert.equal(preview.suggested_mapping['Phone Number'], 'pii_ignore');
    assert.equal(preview.preview_rows[0]['Email Address'], '[EXCLUDED_PII]');
    assert.equal(preview.preview_rows[0]['Your Name'], '[EXCLUDED_PII]');
  });

  it('imports FIRST_PARTY_SURVEY responses separately from public records, strips PII, detects duplicates, and filters properly', async () => {
    const repo = new ResearchRepository(tempDir);

    const csvText = [
      'Timestamp,Response ID,Email Address,Full Name,Which service did you book?,Did you book again within 90 days?,What happened after your booking?,City',
      '2026-11-10T10:30:00Z,resp_001,a@test.in,Asha Rao,AC Servicing & Repair,No,Technician missed post-service leak check so I called local mechanic from my society WhatsApp group. Call 9811122233.,Bengaluru',
      '2026-11-15T14:00:00Z,resp_002,b@test.in,Vikram Sen,Salon & Beauty Services,Yes,Booked again within 30 days because hygiene and punctuality were reliable.,Mumbai',
      '2026-11-16T09:00:00Z,resp_003,c@test.in,Test User,Plumbing,,[DEMO] Dummy response for testing.,Pune',
      '2026-11-17T09:00:00Z,resp_004,d@test.in,Empty User,Plumbing,,ok,',
    ].join('\n');

    const preview = previewGoogleFormsCsv(csvText);
    const result = await importGoogleFormsCsv(
      {
        csvText,
        surveyName: 'Post-Service Q4',
        mapping: preview.suggested_mapping,
        useLlm: false,
      },
      repo
    );

    assert.equal(result.inserted_count, 2);
    assert.equal(result.rejected_count, 2); // 1 DEMO + 1 short/empty text
    assert.equal(result.duplicates_count, 0);

    // Must NOT touch public records
    assert.equal(repo.getAllRecords().length, 0);

    const stored = repo.getSurveyResponses();
    assert.equal(stored.length, 2);
    assert.ok(stored.every(r => r.data_classification === 'FIRST_PARTY_SURVEY'));
    assert.ok(stored.every(r => r.source_platform === 'google_forms_survey'));
    assert.ok(stored.every(r => !JSON.stringify(r).includes('Asha Rao')));
    assert.ok(stored.every(r => !JSON.stringify(r).includes('9811122233')));
    assert.ok(stored.every(r => r.import_date));

    // Re-importing same CSV detects duplicates
    const dupResult = await importGoogleFormsCsv(
      {
        csvText,
        surveyName: 'Post-Service Q4',
        mapping: preview.suggested_mapping,
        useLlm: false,
      },
      repo
    );
    assert.equal(dupResult.inserted_count, 0);
    assert.equal(dupResult.duplicates_count, 2);

    // Filter by surveyName, category, and date range
    const byCat = listSurveyResponses({ category: 'Salon & Beauty Services' }, repo);
    assert.equal(byCat.total_matching, 1);
    assert.equal(byCat.responses[0].repeat_booking_evidence, 'CONFIRMED_REPEAT');

    const byDate = listSurveyResponses({ dateFrom: '2026-11-14', dateTo: '2026-11-16' }, repo);
    assert.equal(byDate.total_matching, 1);
    assert.equal(byDate.responses[0].external_response_id, 'resp_002');
  });

  it('provides header-only Customer Interview & Survey CSV templates and separates participants from Q&A answers while preserving extra columns', async () => {
    const templateTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uc-template-test-'));
    try {
      const repo = new ResearchRepository(templateTempDir);

      // 1. Verify downloadable templates are exact header-only CSVs with 0 dummy rows
      const intvTpl = getCsvTemplate('customer_interview');
      assert.deepEqual(intvTpl.headers, [
        'User Number',
        'Customer Cohort (Repeat / Non-repeat)',
        'Services Booked',
        'Interview Questions',
        'Customer Responses',
      ]);
      assert.equal(intvTpl.csvText.trim().split('\n').length, 1);

      const survTpl = getCsvTemplate('survey_response');
      assert.deepEqual(survTpl.headers.slice(0, 3), [
        'User Number',
        'Customer Cohort (Repeat / Non-repeat)',
        'Service Category',
      ]);
      assert.equal(survTpl.csvText.trim().split('\n').length, 1);

      // 2. Customer Interview CSV (long format: multiple Q&A rows per User Number, renamed headers, extra column preserved)
      const interviewCsv = [
        'Participant ID,Customer Cohort (Repeat / Non-repeat),Services Booked,Interview Questions,Customer Responses,City Tier',
        'INT-101,Non-repeat,AC Servicing & Repair,"Why did you stop booking AC servicing?","Technician charged extra without explaining spare parts.",Tier 1',
        'INT-101,Non-repeat,AC Servicing & Repair,"Who did you call instead?","Called our local AC technician from society WhatsApp group.",Tier 1',
        'INT-102,Repeat,Cleaning Services,"Why do you book repeatedly?","Reliable team arrived on time and brought proper equipment.",Tier 1',
      ].join('\n');

      const intvPreview = previewGoogleFormsCsv(interviewCsv, { uploadType: 'customer_interview' });
      assert.equal(intvPreview.upload_type, 'customer_interview');
      assert.equal(intvPreview.validation.valid, true);
      assert.equal(intvPreview.distinct_users_count, 2);
      assert.equal(intvPreview.total_rows, 3);
      assert.equal(intvPreview.suggested_mapping['Participant ID'], 'user_number');
      assert.equal(intvPreview.suggested_mapping['City Tier'], 'preserve_extra');

      const intvImport = await importGoogleFormsCsv(
        {
          csvText: interviewCsv,
          surveyName: 'Dec Discovery Interviews',
          mapping: intvPreview.suggested_mapping,
          uploadType: 'customer_interview',
          useLlm: false,
        },
        repo
      );
      assert.equal(intvImport.inserted_count, 3);
      assert.equal(intvImport.unique_participants_or_respondents, 2);

      // Missing required interview column must reject clearly
      const missingColCsv = 'User Number,Services Booked,Customer Responses\nINT-1,Cleaning Services,Good job';
      await assert.rejects(
        () => importGoogleFormsCsv({ csvText: missingColCsv, uploadType: 'customer_interview', useLlm: false }, repo),
        /missing required mapped column.*Customer Cohort.*Interview Questions/i
      );

      // 3. Wide Survey Response CSV (4 Q&A pairs, optional blank answers allowed, extra column preserved)
      const wideSurveyCsv = [
        'User Number,Customer Cohort (Repeat / Non-repeat),Service Category,Question 1,Answer 1,Question 2,Answer 2,Question 3,Answer 3,Question 4,Answer 4,Acquisition Channel',
        'USR-201,Repeat,Salon & Beauty Services,"How was your service?","Loved the hygiene and polite beautician.","Would you use UC again?","Yes I booked twice already.","Any app suggestions?",,"Additional notes?","Keep the same beautician option.",Instagram',
        'USR-202,Non-repeat,Plumbing,"How was your service?","Tap leak returned the next day.","Would you use UC again?","No I will use our local plumber.",,,,,Google Search',
      ].join('\n');

      const widePreview = previewGoogleFormsCsv(wideSurveyCsv, { uploadType: 'survey_response' });
      assert.equal(widePreview.upload_type, 'survey_response');
      assert.equal(widePreview.validation.valid, true);
      assert.equal(widePreview.distinct_users_count, 2);
      assert.equal(widePreview.suggested_mapping['Acquisition Channel'], 'preserve_extra');

      const wideImport = await importGoogleFormsCsv(
        {
          csvText: wideSurveyCsv,
          surveyName: 'Wide Post-Service Survey',
          mapping: widePreview.suggested_mapping,
          uploadType: 'survey_response',
          useLlm: false,
        },
        repo
      );
      assert.equal(wideImport.inserted_count, 2);
      assert.equal(wideImport.unique_participants_or_respondents, 2);

      // Verify duplicate detection across re-import
      const dupWide = await importGoogleFormsCsv(
        {
          csvText: wideSurveyCsv,
          surveyName: 'Wide Post-Service Survey',
          mapping: widePreview.suggested_mapping,
          uploadType: 'survey_response',
          useLlm: false,
        },
        repo
      );
      assert.equal(dupWide.inserted_count, 0);
      assert.equal(dupWide.duplicates_count, 2);

      // Verify separate analytics & respondent vs answer counts
      const listed = listSurveyResponses({}, repo);
      assert.equal(listed.counts.interview_participants, 2);
      assert.equal(listed.counts.interview_qa_pairs, 3);
      assert.equal(listed.counts.survey_respondents, 2);
      assert.equal(listed.counts.survey_individual_answers, 5); // 3 answered in row 1 + 2 answered in row 2 (blanks allowed cleanly)

      const firstSurveyRow = listed.responses.find(r => r.user_number === 'USR-201');
      assert.equal(firstSurveyRow.extra_columns['Acquisition Channel'], 'Instagram');
      assert.equal(firstSurveyRow.data_classification, 'FIRST_PARTY_SURVEY');

      const firstIntvRow = listed.responses.find(r => r.user_number === 'INT-101');
      assert.equal(firstIntvRow.extra_columns['City Tier'], 'Tier 1');
      assert.equal(firstIntvRow.data_classification, 'FIRST_PARTY_INTERVIEW');

      const analysis = await runSurveyAnalysis({ reanalyzeAll: false, useLlm: false }, repo);
      assert.equal(analysis.interview_summary.unique_participants, 2);
      assert.equal(analysis.interview_summary.total_answer_entries, 3);
      assert.equal(analysis.survey_summary.unique_participants, 2);
      assert.equal(analysis.survey_summary.total_answer_entries, 5);
      assert.equal(analysis.comparison_with_public.interview_core_count, 3);
      assert.equal(analysis.comparison_with_public.survey_core_count, 2);
    } finally {
      fs.rmSync(templateTempDir, { recursive: true, force: true });
    }
  });
});
