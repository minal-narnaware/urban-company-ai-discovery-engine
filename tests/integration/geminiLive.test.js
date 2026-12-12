import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getConfig } from '../../server/config.js';
import { validateAndNormalizeRecord } from '../../server/pipeline/normalizer.js';
import { analyzeRecord, analyzeBatch } from '../../server/pipeline/analyzer.js';
import { getLlmRuntimeStatus } from '../../server/services/llmClient.js';

describe('Live Gemini Semantic Classification Integration', () => {
  it('verifies Gemini primary configuration and classifies real feedback via live API calls', async () => {
    const cfg = getConfig();
    assert.equal(cfg.ai.provider, 'gemini', 'Expected GEMINI_API_KEY to resolve gemini as primary AI provider');
    assert.ok(cfg.ai.geminiKey, 'GEMINI_API_KEY must be set in root .env for live Gemini test');
    assert.equal(cfg.ai.model, 'gemini-3.5-flash-lite');

    // 1. Live single-record semantic classification on mixed/explicit non-repeat complaint
    const complaintRec = validateAndNormalizeRecord({
      original_text:
        'AC cooling stopped again two days after servicing and the technician arrived 2 hours late. I have decided to use another service provider instead.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap&reviewId=livecheck1',
      source_platform: 'google_play_store',
    }).record;

    const analyzedComplaint = await analyzeRecord(complaintRec, { useLlm: true });

    assert.equal(
      analyzedComplaint.analysis_metadata.provider,
      'gemini',
      `Expected live Gemini classification, got fallback: ${analyzedComplaint.analysis_metadata.llm_fallback_reason || 'none'}`
    );
    assert.equal(analyzedComplaint.analysis_metadata.model, 'gemini-3.5-flash-lite');
    assert.equal(analyzedComplaint.sentiment, 'NEGATIVE');
    assert.equal(analyzedComplaint.customer_intent, 'COMPLAINT');
    assert.equal(analyzedComplaint.service_category, 'AC Servicing & Repair');
    assert.equal(analyzedComplaint.repeat_booking_evidence, 'CONFIRMED_NON_REPEAT');
    assert.ok(
      analyzedComplaint.repeat_booking_supporting_evidence &&
        complaintRec.original_text.includes(analyzedComplaint.repeat_booking_supporting_evidence),
      'Repeat evidence quote must be a verbatim substring of original_text'
    );
    assert.equal(
      analyzedComplaint.city,
      'Not mentioned',
      'City must be "Not mentioned" when not present in text'
    );
    assert.ok(!JSON.stringify(analyzedComplaint).includes(cfg.ai.geminiKey), 'API key must never leak into record output');

    // 2. Live batch classification verifying neutral question & promotional filtering
    const batchInputs = [
      validateAndNormalizeRecord({
        original_text: 'How much will they charge?',
        original_source_url: 'https://www.youtube.com/watch?v=livecheck2',
        source_platform: 'youtube',
      }).record,
      validateAndNormalizeRecord({
        original_text: 'I am also a carpenter in Hyderabad.',
        original_source_url: 'https://www.youtube.com/watch?v=livecheck3',
        source_platform: 'youtube',
      }).record,
    ];

    const batchOut = await analyzeBatch(batchInputs, { useLlm: true, maxLlmRecords: Infinity });
    assert.equal(batchOut.length, 2);

    const [priceQ, promo] = batchOut;
    assert.equal(priceQ.analysis_metadata.provider, 'gemini');
    assert.equal(priceQ.sentiment, 'NEUTRAL');
    assert.equal(priceQ.customer_intent, 'PRICE_ENQUIRY');
    assert.equal(priceQ.service_category, 'Unspecified Service Category');
    assert.equal(priceQ.repeat_booking_evidence, 'NO_EXPLICIT_REPEAT_EVIDENCE');

    assert.equal(promo.analysis_metadata.provider, 'gemini');
    assert.equal(promo.sentiment, 'NEUTRAL');
    assert.equal(promo.customer_intent, 'SERVICE_PROVIDER_PROMOTION');
    assert.equal(promo.service_category, 'Unspecified Service Category');
    assert.equal(promo.feedback_topic, 'Promotional Content');
    assert.equal(promo.city, 'Hyderabad');

    const status = getLlmRuntimeStatus();
    assert.equal(status.verified, true);
    assert.equal(status.provider, 'gemini');
    assert.equal(status.model, 'gemini-3.5-flash-lite');
    assert.ok(status.successes >= 2);
  });
});
