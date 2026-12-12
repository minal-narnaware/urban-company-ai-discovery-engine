import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAndNormalizeRecord,
  computeContentHash,
  detectCity,
  detectServiceCategory,
  classifyFeedbackTopic,
  classifyCustomerIntent,
} from '../../server/pipeline/normalizer.js';

describe('Normalizer & Strict Real-Data Policy', () => {
  it('blocks records marked DEMO or synthetic', () => {
    const res1 = validateAndNormalizeRecord({
      original_text: 'Great AC cleaning experience in Bengaluru.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
      data_classification: 'DEMO',
    });
    assert.equal(res1.valid, false);
    assert.equal(res1.classification, 'DEMO');

    const res2 = validateAndNormalizeRecord({
      original_text: 'Dummy review for testing purposes only.',
      original_source_url: 'https://example.com/review/1',
      source_platform: 'manual_import',
    });
    assert.equal(res2.valid, false);
    assert.equal(res2.classification, 'DEMO');
  });

  it('rejects placeholder domains like example.com even if classification is omitted', () => {
    const res = validateAndNormalizeRecord({
      original_text: 'Technician came late for plumbing work in Pune.',
      original_source_url: 'https://example.com/fake-review',
      source_platform: 'trustpilot',
    });
    assert.equal(res.valid, false);
    assert.equal(res.classification, 'DEMO');
  });

  it('classifies valid public HTTP(S) records as GENUINE and missing-URL records as UNVERIFIED', () => {
    const genuine = validateAndNormalizeRecord({
      original_text: 'Booked AC foam jet service in Gurugram and the cooling improved immediately.',
      original_source_url: 'https://apps.apple.com/in/app/urban-company-home-services/id1032480595',
      source_platform: 'apple_app_store',
      publication_date: '2026-10-01T10:00:00Z',
    });
    assert.equal(genuine.valid, true);
    assert.equal(genuine.record.data_classification, 'GENUINE');
    assert.equal(genuine.record.city, 'Delhi NCR');
    assert.equal(genuine.record.service_category, 'AC Servicing & Repair');

    const unverified = validateAndNormalizeRecord({
      original_text: 'My neighbour said she prefers calling her local electrician instead of app bookings.',
      original_source_url: null,
      source_platform: 'manual_import',
    });
    assert.equal(unverified.valid, true);
    assert.equal(unverified.record.data_classification, 'UNVERIFIED');
    assert.equal(unverified.record.publication_date, 'Not stated');
    assert.equal(unverified.record.city, 'Not mentioned');
    assert.equal(unverified.record.service_category, 'Electrical Services');

    const platformWide = validateAndNormalizeRecord({
      original_text: 'App customer care bot keeps looping and wallet balance expired without reminder.',
      original_source_url: 'https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap',
      source_platform: 'google_play_store',
    });
    assert.equal(platformWide.valid, true);
    assert.equal(platformWide.record.service_category, 'General / Platform-wide Feedback');
    assert.equal(platformWide.record.feedback_topic, 'Wallet & Account');
    assert.ok(platformWide.record.topic_classification_reason);
    assert.ok(platformWide.record.category_classification_reason);
    assert.ok(typeof platformWide.record.category_confidence === 'number');

    const vague = validateAndNormalizeRecord({
      original_text: 'Mrs Ragini Sinha. Excellent',
      original_source_url: 'https://apps.apple.com/in/app/urban-company-home-services/id1032480595',
      source_platform: 'apple_app_store',
    });
    assert.equal(vague.valid, true);
    assert.equal(vague.record.service_category, 'Unspecified Service Category');
    assert.equal(vague.record.feedback_topic, 'General Customer Experience');
  });

  it('classifies feedback topics cleanly across all dimensions without inventing unsupported topics', () => {
    assert.equal(classifyFeedbackTopic('Only AI talking with us, no human interaction').feedback_topic, 'AI Chatbot');
    assert.equal(classifyFeedbackTopic('Hidden charges and exorbitant platform fee').feedback_topic, 'Pricing & Charges');
    assert.equal(classifyFeedbackTopic('Technician cancelled 5 minutes before slot').feedback_topic, 'Cancellation & Rescheduling');
    assert.equal(classifyFeedbackTopic('Paid in advance and never got my refund').feedback_topic, 'Payment & Refunds');
    assert.equal(classifyFeedbackTopic('Very polite and knowledgeable professional behaviour').feedback_topic, 'Professional Behaviour');
    assert.equal(classifyFeedbackTopic('Nothing specific here just checking').feedback_topic, 'Other Relevant Feedback');
  });

  it('classifies Indian English, Hinglish, and multi-signal contextual reviews accurately', () => {
    const laptop = detectServiceCategory('Booked laptop repair service and technician stole parts.');
    assert.equal(laptop.service_category, 'Appliance Repair');

    const salon = detectServiceCategory('Booked advanced hair styling and saree draping at home.');
    assert.equal(salon.service_category, 'Salon & Beauty Services');

    const hinglishAc = detectServiceCategory('AC thanda nahi ho raha tha, gas charging kiya.');
    assert.equal(hinglishAc.service_category, 'AC Servicing & Repair');

    const cleaning = detectServiceCategory('Did utensil washing and floor mopping in kitchen.');
    assert.equal(cleaning.service_category, 'Cleaning Services');

    const pest = detectServiceCategory('Booked deemak and cockroach gel treatment.');
    assert.equal(pest.service_category, 'Pest Control');
  });

  it('flags InstaHelp as excluded_cohort while keeping core categories unflagged', () => {
    const insta = detectServiceCategory('Tried InstaHelp for quick 15 minute maid help today.');
    assert.equal(insta.excluded_cohort, true);
    assert.equal(insta.service_category, 'InstaHelp (Excluded)');

    const salon = detectServiceCategory('Booked waxing and manicure salon service at home in Mumbai.');
    assert.equal(salon.excluded_cohort, false);
    assert.equal(salon.service_category, 'Salon & Beauty Services');
    assert.equal(detectCity('Booked in Andheri Mumbai'), 'Mumbai');
  });

  it('computes identical content hashes for whitespace/case duplicates', () => {
    const h1 = computeContentHash('  AC service was great!  ');
    const h2 = computeContentHash('ac service   was great!');
    assert.equal(h1, h2);
  });

  it('extracts explicit city names only and never infers location from assumptions', () => {
    assert.equal(detectCity('I am in Hyderabad'), 'Hyderabad');
    assert.equal(detectCity('Is this service available in London?'), 'London');
    assert.equal(detectCity('Can I get this deep cleaning service in Narsapur'), 'Narsapur');
    assert.equal(detectCity('How much will they charge?'), 'Not mentioned');
  });

  it('classifies customer intent and never assigns Cleaning Services solely from YouTube video title', () => {
    assert.equal(classifyCustomerIntent('How much will they charge?'), 'PRICE_ENQUIRY');
    assert.equal(classifyCustomerIntent('Is this service available in London?'), 'AVAILABILITY_ENQUIRY');
    assert.equal(classifyCustomerIntent('Can I get deep cleaning in Narsapur?'), 'SERVICE_ENQUIRY');
    assert.equal(classifyCustomerIntent('I am also a carpenter in Hyderabad.'), 'SERVICE_PROVIDER_PROMOTION');
    assert.equal(
      classifyCustomerIntent('Products used by Urban Clap ❤️ : Diversey : https://amzn.to/3mt1W5W'),
      'PRODUCT_PROMOTION'
    );

    const ytQuestion = detectServiceCategory('How much will they charge?', null, {
      sourcePlatform: 'youtube',
      videoTitle: 'Urban Company Deep Bathroom Cleaning Service Review',
    });
    assert.equal(ytQuestion.service_category, 'Unspecified Service Category');

    const ytPromo = detectServiceCategory('I am also a carpenter in Hyderabad.', null, {
      sourcePlatform: 'youtube',
      videoTitle: 'Bathroom Cleaning Service',
    });
    assert.equal(ytPromo.service_category, 'Unspecified Service Category');
  });
});
