import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateAndNormalizeRecord } from '../../server/pipeline/normalizer.js';
import { analyzeRecordDeterministic, synthesizeBehaviourInsights } from '../../server/pipeline/analyzer.js';
import { buildInternalDiagnostics, computeDashboardMetrics } from '../../server/services/discoveryService.js';
import { resetLlmRuntimeStatus } from '../../server/services/llmClient.js';
import { detectDatasetBiases } from '../../server/pipeline/biasDetector.js';
import { analyzeOpportunities, validateOpportunityPolicy } from '../../server/pipeline/opportunityAnalyzer.js';

describe('Analyzer, Bias Detector & Opportunity Guardrails', () => {
  it('never infers repeat_booking_evidence solely from positive or negative sentiment', () => {
    const posNoRepeat = validateAndNormalizeRecord({
      original_text: 'Excellent AC cleaning service, technician was polite and punctual.',
      original_source_url: 'https://apps.apple.com/in/app/urban-company-home-services/id1032480595',
      source_platform: 'apple_app_store',
      rating: 5,
    }).record;

    const negNoRepeat = validateAndNormalizeRecord({
      original_text: 'Terrible plumbing experience, arrived late and charged extra.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
      rating: 1,
    }).record;

    const analyzedPos = analyzeRecordDeterministic(posNoRepeat);
    const analyzedNeg = analyzeRecordDeterministic(negNoRepeat);

    assert.equal(analyzedPos.sentiment, 'POSITIVE');
    assert.equal(analyzedPos.repeat_booking_evidence, 'NO_EXPLICIT_REPEAT_EVIDENCE');

    assert.equal(analyzedNeg.sentiment, 'NEGATIVE');
    assert.equal(analyzedNeg.repeat_booking_evidence, 'NO_EXPLICIT_REPEAT_EVIDENCE');
  });

  it('classifies sentiment accurately across prompt examples including questions and mixed clauses', () => {
    const qCharge = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'How much will they charge?',
      original_source_url: 'https://www.youtube.com/watch?v=test1',
      source_platform: 'youtube',
    }).record);
    assert.equal(qCharge.sentiment, 'NEUTRAL');
    assert.equal(qCharge.customer_intent, 'PRICE_ENQUIRY');
    assert.equal(qCharge.service_category, 'Unspecified Service Category');
    assert.equal(qCharge.city, 'Not mentioned');

    const qLondon = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'Is this service available in London?',
      original_source_url: 'https://www.youtube.com/watch?v=test2',
      source_platform: 'youtube',
    }).record);
    assert.equal(qLondon.sentiment, 'NEUTRAL');
    assert.equal(qLondon.customer_intent, 'AVAILABILITY_ENQUIRY');
    assert.equal(qLondon.city, 'London');

    const lateAc = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'The technician arrived late and did not fix my AC.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    }).record);
    assert.equal(lateAc.sentiment, 'NEGATIVE');
    assert.equal(lateAc.customer_intent, 'COMPLAINT');
    assert.equal(lateAc.service_category, 'AC Servicing & Repair');
    assert.equal(lateAc.repeat_booking_evidence, 'NO_EXPLICIT_REPEAT_EVIDENCE');

    const mixedClean = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'The cleaning was excellent, but the professional arrived late.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    }).record);
    assert.equal(mixedClean.sentiment, 'MIXED');
    assert.equal(mixedClean.service_category, 'Cleaning Services');

    const happy = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'Very happy with the service.',
      original_source_url: 'https://apps.apple.com/in/app/urban-company-home-services/id1032480595',
      source_platform: 'apple_app_store',
    }).record);
    assert.equal(happy.sentiment, 'POSITIVE');
    assert.equal(happy.customer_intent, 'SERVICE_EXPERIENCE');
  });

  it('extracts service_category, feedback_topic, customer_problem, and sentiment accurately', () => {
    const acIssue = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'AC is still not cooling after servicing. Technician should have checked gas properly.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
      rating: 1,
    }).record);

    assert.equal(acIssue.service_category, 'AC Servicing & Repair');
    assert.equal(acIssue.feedback_topic, 'Service Quality');
    assert.equal(acIssue.sentiment, 'NEGATIVE');
    assert.ok(acIssue.customer_problem.toLowerCase().includes('not cooling'));
    assert.ok(acIssue.customer_expectation.toLowerCase().includes('should have'));
  });

  it('extracts explicit CONFIRMED_REPEAT and CONFIRMED_NON_REPEAT with verbatim supporting evidence', () => {
    const repeatAgain = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'I booked Urban Company again last week. Great service.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    }).record);
    assert.equal(repeatAgain.repeat_booking_evidence, 'CONFIRMED_REPEAT');
    assert.equal(repeatAgain.repeat_booking_supporting_evidence, 'I booked Urban Company again last week.');

    const repeatThreeTimes = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'I have used Urban Company three times.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    }).record);
    assert.equal(repeatThreeTimes.repeat_booking_evidence, 'CONFIRMED_REPEAT');
    assert.equal(repeatThreeTimes.repeat_booking_supporting_evidence, 'I have used Urban Company three times.');

    const nonRepeatNever = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'I will never book Urban Company again.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    }).record);
    assert.equal(nonRepeatNever.repeat_booking_evidence, 'CONFIRMED_NON_REPEAT');
    assert.equal(nonRepeatNever.repeat_booking_supporting_evidence, 'I will never book Urban Company again.');

    const nonRepeatAlt = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'I have decided to use another service provider instead.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    }).record);
    assert.equal(nonRepeatAlt.repeat_booking_evidence, 'CONFIRMED_NON_REPEAT');
    assert.equal(nonRepeatAlt.repeat_booking_supporting_evidence, 'I have decided to use another service provider instead.');

    const rec = validateAndNormalizeRecord({
      original_text: 'Bathroom cleaning was incomplete so I will never book again and switched to local plumber from our society WhatsApp group.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
      rating: 1,
    }).record;

    const analyzed = analyzeRecordDeterministic(rec);
    assert.equal(analyzed.repeat_booking_evidence, 'CONFIRMED_NON_REPEAT');
    assert.ok(analyzed.alternative_provider_behaviour.includes('local_provider'));
    assert.ok(analyzed.alternative_provider_behaviour.includes('whatsapp_group'));
    assert.ok(analyzed.repeat_booking_supporting_evidence);
    assert.ok(analyzed.original_text.includes(analyzed.repeat_booking_supporting_evidence));
  });

  it('excludes InstaHelp records from core cohort synthesis', () => {
    const core = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'Regular customer for salon waxing every month in Bengaluru.',
      original_source_url: 'https://apps.apple.com/in/app/urban-company-home-services/id1032480595',
      source_platform: 'apple_app_store',
    }).record);

    const insta = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'InstaHelp came quickly for kitchen dishes.',
      original_source_url: 'https://apps.apple.com/in/app/urban-company-home-services/id1032480595',
      source_platform: 'apple_app_store',
    }).record);

    const synth = synthesizeBehaviourInsights([core, insta]);
    assert.equal(synth.core_cohort_count, 1);
    assert.equal(synth.excluded_instahelp_count, 1);

    const bias = detectDatasetBiases([core, insta]);
    assert.equal(bias.sample_size, 1);
    assert.ok(bias.biases.length === 7);
  });

  it('enforces opportunity guardrails against discounts, coupons, memberships, and pro earnings', () => {
    const rec = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'Booked salon and did not know Urban Company also offers pest control and appliance repair.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    }).record);

    const oppReport = analyzeOpportunities([rec]);
    assert.ok(oppReport.opportunities.length >= 4);
    for (const opp of oppReport.opportunities) {
      assert.equal(opp.policy_check.compliant, true);
    }

    const badCheck = validateOpportunityPolicy({
      title: 'Offer 20% discount coupon',
      problem_statement: 'Users want lower price',
      discovery_focus: 'Launch a membership plan',
    });
    assert.equal(badCheck.compliant, false);
    assert.ok(badCheck.violations.length > 0);
  });

  it('excludes industry articles, promotions, and spam from customer-problem metrics and never reports Gemini active without verified success', () => {
    resetLlmRuntimeStatus();

    const realCustomerComplaint = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'Technician charged extra money and customer support did not refund.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
      rating: 1,
    }).record);

    const industryArticle = {
      ...analyzeRecordDeterministic(validateAndNormalizeRecord({
        original_text: 'Urban Company IPO filing shows strong growth despite market scam chatter.',
        original_source_url: 'https://example-news.org/uc-ipo',
        source_platform: 'public_article',
      }).record),
      sentiment: 'NEGATIVE',
      feedback_topic: 'Trust & Safety',
    };

    const promo = analyzeRecordDeterministic(validateAndNormalizeRecord({
      original_text: 'Products used by Urban Clap https://amzn.to/3mt1W5W bad experience with charger link',
      original_source_url: 'https://www.youtube.com/watch?v=testpromo',
      source_platform: 'youtube',
    }).record);

    const metrics = computeDashboardMetrics([realCustomerComplaint, industryArticle, promo], [], []);
    const problemTopics = metrics.most_reported_problems.map(p => p.topic);
    assert.ok(!problemTopics.includes('Trust & Safety'), 'Industry article must be excluded from customer-problem metrics');
    assert.equal(metrics.most_reported_problems.reduce((s, p) => s + p.count, 0), 1);

    // Public dashboard metrics omit technical classification_engine; internal diagnostics keep verified === false before live call
    assert.equal(metrics.classification_engine, undefined);
    const diag = buildInternalDiagnostics([realCustomerComplaint, industryArticle, promo]);
    assert.equal(diag.verified, false);
    assert.equal(diag.provider, 'deterministic');

    const synth = synthesizeBehaviourInsights([realCustomerComplaint, industryArticle, promo]);
    assert.ok(!synth.themes.some(t => t.linked_record_ids.includes(industryArticle.record_id)));
    assert.ok(!synth.themes.some(t => t.linked_record_ids.includes(promo.record_id)));
  });
});
