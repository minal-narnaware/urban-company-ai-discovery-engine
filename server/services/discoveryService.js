import { getPublicConfig } from '../config.js';
import { repository } from '../storage/repository.js';
import { analyzeBatch, synthesizeBehaviourInsights, detectExplicitRepeatEvidence } from '../pipeline/analyzer.js';
import { detectDatasetBiases } from '../pipeline/biasDetector.js';
import { analyzeOpportunities } from '../pipeline/opportunityAnalyzer.js';
import {
  classifyFeedbackTopic,
  classifyCustomerIntent,
  detectCity,
  normalizeFeedbackTopic,
  normalizeServiceCategory,
} from '../pipeline/normalizer.js';
import { CORE_SERVICE_CATEGORIES, MISSING_FIELD_DEFAULTS, RESEARCH_QUESTIONS } from '../pipeline/schema.js';
import {
  NON_CUSTOMER_INTENTS,
  countUniqueParticipants,
  enrichRecordEvidence,
} from '../pipeline/evidenceUtils.js';
import { computeValidationMetrics } from './evidenceLogService.js';
import { callConfiguredLlm, getLlmRuntimeStatus } from './llmClient.js';

function tally(arr, keyFn, fallbackLabel = 'Not stated') {
  const counts = {};
  for (const item of arr) {
    const key = keyFn(item) || fallbackLabel;
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

const isMissingValue = (v, sentinel) =>
  !v ||
  String(v).toUpperCase() === 'UNKNOWN' ||
  String(v).toUpperCase() === 'NEEDS_REVIEW' ||
  v === sentinel;

export function buildInternalDiagnostics(allRecords = []) {
  const runtimeStatus = getLlmRuntimeStatus();
  const pubCfg = getPublicConfig(runtimeStatus);
  const llmRecords = allRecords.filter(
    r => r.analysis_metadata?.provider && r.analysis_metadata.provider !== 'deterministic'
  );
  const deterministicRecords = allRecords.filter(
    r => !r.analysis_metadata || r.analysis_metadata.provider === 'deterministic'
  );
  const fallbackRecords = allRecords.filter(r => r.analysis_metadata?.llm_fallback_reason);
  const latestLlmRec = llmRecords[llmRecords.length - 1];
  const latestFallbackRec = fallbackRecords[fallbackRecords.length - 1];

  const verifiedLiveOrPersisted = Boolean(
    (runtimeStatus.verified && runtimeStatus.provider !== 'deterministic') || llmRecords.length > 0
  );

  return {
    ...pubCfg.classification_engine,
    mode: verifiedLiveOrPersisted ? 'llm' : 'deterministic',
    provider: verifiedLiveOrPersisted
      ? (runtimeStatus.provider || latestLlmRec?.analysis_metadata?.provider || 'deterministic')
      : 'deterministic',
    model: verifiedLiveOrPersisted
      ? (runtimeStatus.model || latestLlmRec?.analysis_metadata?.model || 'uc_rule_engine_v4')
      : 'uc_rule_engine_v4',
    verified: verifiedLiveOrPersisted,
    records_classified_by_llm: llmRecords.length,
    records_classified_by_deterministic: deterministicRecords.length,
    fallback_count: fallbackRecords.length,
    last_error: runtimeStatus.last_error || latestFallbackRec?.analysis_metadata?.llm_fallback_reason || null,
    last_success_at: runtimeStatus.last_success_at || latestLlmRec?.analysis_metadata?.analyzed_at || null,
    runtime_attempts: runtimeStatus.attempts,
    runtime_successes: runtimeStatus.successes,
    runtime_failures: runtimeStatus.failures,
    runtime_retries_used: runtimeStatus.retries_used,
  };
}

export function computeDashboardMetrics(allRecords = [], evidenceEntries = [], surveyResponses = []) {
  const enrichedPublic = (allRecords || []).map(enrichRecordEvidence);
  const enrichedFirstParty = (surveyResponses || []).map(enrichRecordEvidence);
  const enrichedCombined = [...enrichedPublic, ...enrichedFirstParty];

  const publicCoreRecords = enrichedPublic.filter(r => !r.excluded_cohort);
  const firstPartyCoreRecords = enrichedFirstParty.filter(r => !r.excluded_cohort);
  const combinedCoreRecords = enrichedCombined.filter(r => !r.excluded_cohort);
  const excludedRecords = enrichedCombined.filter(r => r.excluded_cohort);

  const publicCustomerCount = enrichedPublic.filter(r => r.evidence_type === 'public_customer').length;
  const industryArticleCount = enrichedPublic.filter(r => r.evidence_type === 'industry_research').length;

  const surveyNames = new Set(enrichedFirstParty.map(s => s.survey_name).filter(Boolean));
  const interviewItems = enrichedFirstParty.filter(r => r.evidence_type === 'customer_interview');
  const surveyItems = enrichedFirstParty.filter(r => r.evidence_type === 'survey_response');

  const interviewParticipantsCount = countUniqueParticipants(interviewItems);
  const surveyRespondentsCount = countUniqueParticipants(surveyItems);
  const surveyAnswersCount = surveyItems.reduce(
    (sum, r) => sum + (Number(r.answered_count) || (Array.isArray(r.qa_pairs) ? r.qa_pairs.filter(p => !p.is_blank).length : 1)),
    0
  );
  const firstPartySyntheticCount = enrichedFirstParty.filter(r => r.is_synthetic_test).length;
  const firstPartyGenuineCount = enrichedFirstParty.length - firstPartySyntheticCount;

  const genuineCount = enrichedPublic.filter(r => r.data_classification === 'GENUINE').length;
  const unverifiedCount = enrichedPublic.filter(r => r.data_classification === 'UNVERIFIED').length;

  const coreGenuine = publicCoreRecords.filter(r => r.data_classification === 'GENUINE').length;
  const coreUnverified = publicCoreRecords.filter(r => r.data_classification === 'UNVERIFIED').length;

  const confidenceValues = combinedCoreRecords
    .map(r => r.ai_confidence)
    .filter(v => typeof v === 'number');
  const avgConfidence = confidenceValues.length > 0
    ? Number((confidenceValues.reduce((a, b) => a + b, 0) / confidenceValues.length).toFixed(2))
    : 0;

  // Preserve full source counts across public + first-party records
  const recordsBySource = tally(enrichedCombined, r => r.source_platform);

  const SOURCE_DISPLAY_LABELS = {
    apple_app_store: 'Apple App Store Reviews',
    google_play_store: 'Google Play Store Reviews',
    youtube: 'YouTube Comments',
    reddit: 'Reddit Discussions',
    public_article: 'Industry Research (Articles)',
    customer_interview: 'Customer Interviews (Q&A)',
    google_forms_survey: 'Survey Responses',
  };
  const evidenceSourceBreakdown = recordsBySource.map(item => ({
    id: item.name,
    name: SOURCE_DISPLAY_LABELS[item.name] || item.name,
    count: item.count,
    evidence_group:
      item.name === 'public_article'
        ? 'Industry Research'
        : item.name === 'customer_interview' || item.name === 'google_forms_survey'
          ? 'First-Party Research'
          : 'Public Customer Feedback',
  }));

  // Category distribution across all core evidence (Public + Customer Interviews + Surveys, excluding InstaHelp & Unspecified)
  const classifiedCoreRecords = combinedCoreRecords.filter(r => {
    const cat = r.service_category;
    return (
      cat &&
      cat !== MISSING_FIELD_DEFAULTS.SERVICE_CATEGORY &&
      cat !== 'NEEDS_REVIEW' &&
      cat !== 'UNKNOWN'
    );
  });
  const unspecifiedCategoryCount = combinedCoreRecords.length - classifiedCoreRecords.length;
  const classificationCoveragePct = combinedCoreRecords.length > 0
    ? Number(((classifiedCoreRecords.length / combinedCoreRecords.length) * 100).toFixed(1))
    : 0;

  const recordsByCategory = tally(classifiedCoreRecords, r => r.service_category);

  // Feedback Topic distribution across all core evidence (Public + First-Party)
  const classifiedTopicRecords = combinedCoreRecords.filter(
    r => r.feedback_topic && r.feedback_topic !== 'Needs review' && r.feedback_topic !== 'UNKNOWN'
  );
  const topicClassificationCoveragePct = combinedCoreRecords.length > 0
    ? Number(((classifiedTopicRecords.length / combinedCoreRecords.length) * 100).toFixed(1))
    : 0;
  const recordsByTopic = tally(classifiedTopicRecords, r => r.feedback_topic);

  const normSentiment = (s) => {
    const u = String(s || '').toUpperCase();
    return ['POSITIVE', 'NEGATIVE', 'NEUTRAL', 'MIXED'].includes(u) ? u : 'NEUTRAL';
  };
  // Exclude industry articles, promotional posts, irrelevant comments, and spam from direct customer-problem metrics
  const customerRecords = combinedCoreRecords.filter(
    r => r.evidence_type !== 'industry_research' && !NON_CUSTOMER_INTENTS.has(r.customer_intent)
  );

  // Most frequently reported customer problems (strictly customer experiences/complaints across public & first-party, never articles/promos/spam)
  const nonProblemTopics = new Set([
    'Needs review',
    'Other',
    'Other Relevant Feedback',
    'General Customer Experience',
    'Promotional Content',
    'Spam / Irrelevant Content',
  ]);
  const problemRecords = customerRecords.filter(
    r =>
      ['NEGATIVE', 'MIXED'].includes(normSentiment(r.sentiment)) &&
      r.customer_intent !== 'GENERAL_DISCUSSION' &&
      r.feedback_topic &&
      !nonProblemTopics.has(r.feedback_topic)
  );
  const problemBuckets = new Map();
  for (const r of problemRecords) {
    if (!problemBuckets.has(r.feedback_topic)) problemBuckets.set(r.feedback_topic, []);
    problemBuckets.get(r.feedback_topic).push(r);
  }
  const mostReportedProblems = Array.from(problemBuckets.entries())
    .map(([topic, recs]) => {
      const sample = recs[0];
      const problemText = !isMissingValue(sample?.customer_problem, MISSING_FIELD_DEFAULTS.CUSTOMER_PROBLEM)
        ? sample.customer_problem
        : (sample?.supporting_evidence?.[0] || sample?.original_text?.slice(0, 160) || '');
      return {
        topic,
        count: recs.length,
        unique_participants: countUniqueParticipants(recs),
        sample_quote: problemText,
        evidence_label: sample?.evidence_label || 'Public Customer Feedback',
        original_source_url: sample?.original_source_url || null,
      };
    })
    .sort((a, b) => b.count - a.count);

  const recordsByCity = tally(
    combinedCoreRecords.filter(r => !isMissingValue(r.city, MISSING_FIELD_DEFAULTS.CITY)),
    r => r.city
  );
  const sentimentDist = tally(customerRecords, r => normSentiment(r.sentiment));
  const repeatEvidenceDist = tally(customerRecords, r => {
    if (r.repeat_booking_evidence === 'REPEAT_CONFIRMED' || r.repeat_booking_evidence === 'CONFIRMED_REPEAT') {
      return 'CONFIRMED_REPEAT';
    }
    if (
      r.repeat_booking_evidence === 'NON_REPEAT_CONFIRMED' ||
      r.repeat_booking_evidence === 'SWITCHED_TO_ALTERNATIVE' ||
      r.repeat_booking_evidence === 'CONFIRMED_NON_REPEAT'
    ) {
      return 'CONFIRMED_NON_REPEAT';
    }
    return MISSING_FIELD_DEFAULTS.REPEAT_EVIDENCE;
  });
  const cohortDist = ['Repeat', 'Non-repeat', 'No explicit repeat evidence'].map(name => {
    const matched = customerRecords.filter(r => r.customer_cohort_normalized === name);
    return {
      name,
      count: matched.length,
      unique_participants: countUniqueParticipants(matched),
    };
  }).filter(x => x.count > 0);
  const recordsByIntent = tally(combinedCoreRecords, r => r.customer_intent || 'GENERAL_DISCUSSION');

  // Alternative provider breakdown (split comma-separated signals, excluding missing defaults)
  const altCounts = {};
  for (const r of customerRecords) {
    const raw = r.alternative_provider_behaviour;
    if (isMissingValue(raw, MISSING_FIELD_DEFAULTS.TEXT_FIELD)) {
      altCounts[MISSING_FIELD_DEFAULTS.TEXT_FIELD] = (altCounts[MISSING_FIELD_DEFAULTS.TEXT_FIELD] || 0) + 1;
    } else {
      for (const part of String(raw).split(',').map(s => s.trim()).filter(Boolean)) {
        altCounts[part] = (altCounts[part] || 0) + 1;
      }
    }
  }
  const altProviderDist = Object.entries(altCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  // Behavioural themes
  const themeCounts = {};
  for (const r of customerRecords) {
    const list = Array.isArray(r.behavioural_themes) && r.behavioural_themes.length > 0
      ? r.behavioural_themes
      : [r.behavioural_theme || 'General Customer Experience'];
    for (const t of new Set(list)) {
      if (!t || t === 'UNKNOWN' || t === 'Not stated') continue;
      themeCounts[t] = (themeCounts[t] || 0) + 1;
    }
  }
  const behaviouralThemes = Object.entries(themeCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  // Customer expectations (top explicitly stated expectations)
  const expectations = customerRecords
    .filter(r => !isMissingValue(r.customer_expectation, MISSING_FIELD_DEFAULTS.TEXT_FIELD))
    .slice(0, 12)
    .map(r => ({
      record_id: r.record_id,
      expectation: r.customer_expectation,
      service_category: r.service_category,
      source_platform: r.source_platform,
      evidence_label: r.evidence_label,
      user_number: r.user_number || null,
      is_synthetic_test: Boolean(r.is_synthetic_test),
      original_source_url: r.original_source_url || null,
    }));

  // Emerging unmet needs
  const unmetNeeds = customerRecords
    .filter(r =>
      (r.research_questions_mapped || []).includes('RQ10') ||
      (!isMissingValue(r.customer_need, MISSING_FIELD_DEFAULTS.TEXT_FIELD) && ['NEGATIVE', 'MIXED'].includes(normSentiment(r.sentiment)))
    )
    .slice(0, 12)
    .map(r => ({
      record_id: r.record_id,
      need: !isMissingValue(r.customer_need, MISSING_FIELD_DEFAULTS.TEXT_FIELD)
        ? r.customer_need
        : (r.supporting_evidence?.[0] || r.original_text.slice(0, 160)),
      service_category: r.service_category,
      source_platform: r.source_platform,
      evidence_label: r.evidence_label,
      user_number: r.user_number || null,
      is_synthetic_test: Boolean(r.is_synthetic_test),
      original_source_url: r.original_source_url || null,
    }));

  // Trust & Booking Barriers
  const trustAndBookingBarriers = customerRecords
    .filter(r => {
      const th = r.behavioural_themes || [];
      return (
        th.includes('Trust, Safety & Technician Verification') ||
        th.includes('Billing Transparency & Surprise Add-ons') ||
        th.includes('Cancellation & Slot Reliability') ||
        th.includes('App Booking & UX Friction')
      );
    })
    .slice(0, 12)
    .map(r => ({
      record_id: r.record_id,
      theme: r.behavioural_theme,
      quote: r.supporting_evidence?.[0] || r.original_text.slice(0, 180),
      service_category: r.service_category,
      source_platform: r.source_platform,
      evidence_label: r.evidence_label,
      user_number: r.user_number || null,
      is_synthetic_test: Boolean(r.is_synthetic_test),
      original_source_url: r.original_source_url || null,
    }));

  // Major Customer Problems (top recurring negative/mixed themes)
  const majorProblems = behaviouralThemes
    .filter(t => t.name !== 'Consistent Execution & Repeat Satisfaction' && t.name !== 'General Service Experience' && t.name !== 'General Customer Experience')
    .slice(0, 6);

  // Coverage calculations across unified core evidence
  const coveredCoreCategories = CORE_SERVICE_CATEGORIES.filter(cat =>
    combinedCoreRecords.some(r => r.service_category === cat)
  );
  const coveredRqs = RESEARCH_QUESTIONS.filter(rq =>
    combinedCoreRecords.some(r => (r.research_questions_mapped || []).includes(rq.id))
  );

  const validationMetrics = computeValidationMetrics(evidenceEntries);

  return {
    generated_at: new Date().toISOString(),
    totals: {
      total_stored_records: enrichedPublic.length,
      public_customer_feedback_count: publicCustomerCount,
      industry_research_articles_count: industryArticleCount,
      core_cohort_count: combinedCoreRecords.length,
      public_core_cohort_count: publicCoreRecords.length,
      first_party_core_cohort_count: firstPartyCoreRecords.length,
      excluded_instahelp_count: excludedRecords.length,
      total_genuine_records: genuineCount,
      total_unverified_records: unverifiedCount,
      core_genuine_records: coreGenuine,
      core_unverified_records: coreUnverified,
      first_party_survey_count: enrichedFirstParty.length,
      first_party_surveys_count: surveyNames.size,
      first_party_interview_participants: interviewParticipantsCount,
      first_party_interview_qa_count: interviewItems.length,
      first_party_survey_respondents: surveyRespondentsCount,
      first_party_survey_answers: surveyAnswersCount,
      first_party_genuine_count: firstPartyGenuineCount,
      first_party_synthetic_count: firstPartySyntheticCount,
      classified_core_count: classifiedCoreRecords.length,
      unspecified_category_count: unspecifiedCategoryCount,
      classification_coverage_pct: classificationCoveragePct,
      topic_classified_count: classifiedTopicRecords.length,
      topic_classification_coverage_pct: topicClassificationCoveragePct,
      average_ai_confidence: avgConfidence,
    },
    evidence_source_breakdown: evidenceSourceBreakdown,
    records_by_source: recordsBySource,
    records_by_category: recordsByCategory,
    records_by_topic: recordsByTopic,
    most_reported_problems: mostReportedProblems,
    records_by_city: recordsByCity,
    sentiment_distribution: sentimentDist,
    repeat_evidence_distribution: repeatEvidenceDist,
    cohort_distribution: cohortDist,
    records_by_intent: recordsByIntent,
    alternative_provider_behaviour: altProviderDist,
    behavioural_themes: behaviouralThemes,
    major_problems: majorProblems,
    trust_and_booking_barriers: trustAndBookingBarriers,
    customer_expectations: expectations,
    emerging_unmet_needs: unmetNeeds,
    research_coverage: {
      core_categories_covered: coveredCoreCategories.length,
      core_categories_total: CORE_SERVICE_CATEGORIES.length,
      covered_category_names: coveredCoreCategories,
      missing_category_names: CORE_SERVICE_CATEGORIES.filter(c => !coveredCoreCategories.includes(c)),
      active_sources_count: recordsBySource.length,
      research_questions_with_evidence: coveredRqs.length,
      research_questions_total: RESEARCH_QUESTIONS.length,
    },
    validation: validationMetrics,
  };
}

function migrateHumanLockedRecord(r) {
  const intent = CUSTOMER_INTENTS_SET.has(r.customer_intent)
    ? r.customer_intent
    : classifyCustomerIntent(r.original_text, { title: r.metadata?.title, sourcePlatform: r.source_platform });
  const topicRes = classifyFeedbackTopic(
    r.original_text,
    r.feedback_topic && r.feedback_topic !== 'Needs review' && r.feedback_topic !== 'UNKNOWN'
      ? normalizeFeedbackTopic(r.feedback_topic)
      : null,
    { title: r.metadata?.title, sourcePlatform: r.source_platform, customerIntent: intent }
  );
  const rawSent = String(r.sentiment || '').toUpperCase();
  const migratedSentiment = ['POSITIVE', 'NEGATIVE', 'NEUTRAL', 'MIXED'].includes(rawSent) ? rawSent : 'NEUTRAL';

  let migratedRepeat = MISSING_FIELD_DEFAULTS.REPEAT_EVIDENCE;
  if (r.repeat_booking_evidence === 'CONFIRMED_REPEAT' || r.repeat_booking_evidence === 'REPEAT_CONFIRMED') {
    migratedRepeat = 'CONFIRMED_REPEAT';
  } else if (
    r.repeat_booking_evidence === 'CONFIRMED_NON_REPEAT' ||
    r.repeat_booking_evidence === 'NON_REPEAT_CONFIRMED' ||
    r.repeat_booking_evidence === 'SWITCHED_TO_ALTERNATIVE'
  ) {
    migratedRepeat = 'CONFIRMED_NON_REPEAT';
  }

  const migratedCategory = normalizeServiceCategory(r.service_category);
  const enrichedCity = (!r.city || r.city === 'UNKNOWN' || r.city === MISSING_FIELD_DEFAULTS.CITY)
    ? detectCity(r.original_text)
    : r.city;
  const repInfo = detectExplicitRepeatEvidence(r.original_text);

  return {
    ...r,
    sentiment: migratedSentiment,
    service_category: migratedCategory,
    best_predicted_category: normalizeServiceCategory(r.best_predicted_category || migratedCategory),
    feedback_topic: topicRes.feedback_topic,
    feedback_topics: topicRes.feedback_topics,
    topic_confidence: topicRes.topic_confidence,
    topic_classification_reason: topicRes.topic_classification_reason,
    customer_intent: intent,
    city: enrichedCity,
    repeat_booking_evidence: migratedRepeat,
    repeat_booking_supporting_evidence:
      migratedRepeat === MISSING_FIELD_DEFAULTS.REPEAT_EVIDENCE
        ? null
        : (r.repeat_booking_supporting_evidence || repInfo.repeat_booking_supporting_evidence),
    customer_problem: isMissingValue(r.customer_problem, MISSING_FIELD_DEFAULTS.CUSTOMER_PROBLEM)
      ? MISSING_FIELD_DEFAULTS.CUSTOMER_PROBLEM
      : r.customer_problem,
    customer_expectation: isMissingValue(r.customer_expectation, MISSING_FIELD_DEFAULTS.TEXT_FIELD)
      ? MISSING_FIELD_DEFAULTS.TEXT_FIELD
      : r.customer_expectation,
    customer_need: isMissingValue(r.customer_need, MISSING_FIELD_DEFAULTS.TEXT_FIELD)
      ? MISSING_FIELD_DEFAULTS.TEXT_FIELD
      : r.customer_need,
    alternative_provider_behaviour: isMissingValue(r.alternative_provider_behaviour, MISSING_FIELD_DEFAULTS.TEXT_FIELD)
      ? MISSING_FIELD_DEFAULTS.TEXT_FIELD
      : r.alternative_provider_behaviour,
    publication_date: !r.publication_date || r.publication_date === 'UNKNOWN' ? 'Not stated' : r.publication_date,
    behavioural_theme: !r.behavioural_theme || r.behavioural_theme === 'UNKNOWN' ? 'General Customer Experience' : r.behavioural_theme,
  };
}

const CUSTOMER_INTENTS_SET = new Set([
  'SERVICE_EXPERIENCE',
  'SERVICE_ENQUIRY',
  'AVAILABILITY_ENQUIRY',
  'PRICE_ENQUIRY',
  'COMPLAINT',
  'SUGGESTION',
  'APP_FEEDBACK',
  'CUSTOMER_SUPPORT_REQUEST',
  'SERVICE_PROVIDER_PROMOTION',
  'PRODUCT_PROMOTION',
  'GENERAL_DISCUSSION',
  'SPAM',
  'IRRELEVANT',
]);

export const discoveryService = {
  getInternalDiagnostics() {
    const combined = [...repository.getAllRecords(), ...repository.getSurveyResponses()];
    return buildInternalDiagnostics(combined);
  },

  async runAnalysis({ reanalyzeAll = false, useLlm = true, maxLlmRecords = Infinity } = {}) {
    const records = repository.getAllRecords();
    const surveyResponses = repository.getSurveyResponses();
    if (records.length === 0 && surveyResponses.length === 0) {
      const emptyResult = {
        source_fingerprint: { public_count: 0, survey_count: 0 },
        behaviour: synthesizeBehaviourInsights([]),
        biases: detectDatasetBiases([]),
        opportunities: analyzeOpportunities([]),
      };
      repository.saveAnalyses(emptyResult);
      return emptyResult;
    }

    const toAnalyze = [];
    const untouched = [];

    for (const r of records) {
      const isHumanLocked =
        r.human_validation_status === 'corrected' ||
        r.human_validation_status === 'rejected' ||
        r.human_validation_status === 'validated_agreed';
      const needsAnalysis = !isHumanLocked && (
        reanalyzeAll ||
        !r.analysis_metadata ||
        r.sentiment === 'UNKNOWN' ||
        r.service_category === 'NEEDS_REVIEW' ||
        r.service_category === 'UNKNOWN'
      );
      if (needsAnalysis) {
        toAnalyze.push(r);
      } else if (isHumanLocked) {
        untouched.push(migrateHumanLockedRecord(r));
      } else {
        untouched.push(r);
      }
    }

    const analyzedSubset = toAnalyze.length > 0
      ? await analyzeBatch(toAnalyze, { useLlm, maxLlmRecords })
      : [];

    const mergedMap = new Map(untouched.map(r => [r.record_id, r]));
    for (const r of analyzedSubset) {
      mergedMap.set(r.record_id, r);
    }

    // Preserve original ordering, original_text, and original_source_url; NEVER insert new records during analysis
    const updatedRecords = records.map(orig => {
      const next = mergedMap.get(orig.record_id);
      if (!next) return orig;
      return {
        ...next,
        record_id: orig.record_id,
        original_text: orig.original_text,
        original_source_url: orig.original_source_url,
        data_classification: orig.data_classification,
      };
    });
    if (updatedRecords.length !== records.length) {
      throw new Error('Analysis integrity violation: record count must remain invariant.');
    }
    if (records.length > 0) {
      repository.saveAllRecords(updatedRecords);
    }

    const unifiedRecords = [...updatedRecords, ...surveyResponses];
    const behaviour = synthesizeBehaviourInsights(unifiedRecords);
    const biases = detectDatasetBiases(unifiedRecords);
    const opportunities = analyzeOpportunities(unifiedRecords);

    const payload = {
      source_fingerprint: {
        public_count: updatedRecords.length,
        survey_count: surveyResponses.length,
      },
      behaviour,
      biases,
      opportunities,
    };
    repository.saveAnalyses(payload);
    return payload;
  },

  getAnalysisOrCompute() {
    const cached = repository.getAnalyses();
    const records = repository.getAllRecords();
    const surveyResponses = repository.getSurveyResponses();
    const isFresh =
      cached &&
      cached.behaviour &&
      cached.behaviour.cohort_analysis &&
      cached.biases &&
      cached.opportunities &&
      cached.source_fingerprint?.public_count === records.length &&
      cached.source_fingerprint?.survey_count === surveyResponses.length;

    if (isFresh) {
      return cached;
    }

    const unifiedRecords = [...records, ...surveyResponses];
    const behaviour = synthesizeBehaviourInsights(unifiedRecords);
    const biases = detectDatasetBiases(unifiedRecords);
    const opportunities = analyzeOpportunities(unifiedRecords);
    const payload = {
      source_fingerprint: {
        public_count: records.length,
        survey_count: surveyResponses.length,
      },
      behaviour,
      biases,
      opportunities,
    };
    if (unifiedRecords.length > 0) {
      repository.saveAnalyses(payload);
    }
    return payload;
  },

  async askGroundedQuestion(question) {
    const q = String(question || '').trim();
    if (!q) {
      return { answer: 'Please enter a research question.', cited_records: [], provider: 'none' };
    }

    const records = [...repository.getAllRecords(), ...repository.getSurveyResponses()]
      .map(enrichRecordEvidence)
      .filter(r => !r.excluded_cohort);
    if (records.length === 0) {
      return {
        answer: 'No core-cohort research records are stored yet. Collect public evidence or import interviews/surveys first.',
        cited_records: [],
        provider: 'none',
      };
    }

    const stop = new Set(['what', 'why', 'how', 'who', 'where', 'when', 'is', 'are', 'the', 'a', 'an', 'and', 'or', 'in', 'on', 'for', 'to', 'of', 'do', 'does', 'urban', 'company', 'customers']);
    const tokens = q.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !stop.has(w));

    const scored = records
      .map(r => {
        const hay = `${r.original_text} ${r.service_category} ${r.behavioural_theme} ${r.alternative_provider_behaviour} ${r.customer_cohort || ''}`.toLowerCase();
        const hits = tokens.filter(t => hay.includes(t)).length;
        return { record: r, hits };
      })
      .filter(x => x.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 8);

    const candidates = scored.length > 0 ? scored.map(s => s.record) : records.slice(0, 5);

    // Attempt configured LLM grounded synthesis
    const systemPrompt = `You are a Principal Product Discovery Analyst for Urban Company (90-day repeat booking).
Answer ONLY using the provided real evidence records (Public Customer Feedback, Industry Research, Customer Interviews, Survey Responses).
Always preserve evidence-source boundaries and cite record_ids explicitly (e.g. [uc_...]).
Distinguish observed facts from interpretations.
Do NOT invent statistics or claim population representativeness.
Do NOT recommend discounts, coupons, memberships, pricing changes, or changes to pro earnings/management.`;

    const userPrompt = `Question: ${q}\n\nEvidence Records:\n${candidates.map(r => `[${r.record_id}] (${r.evidence_label} / ${r.source_platform}${r.user_number ? ` / User ${r.user_number} / Cohort ${r.customer_cohort_normalized}` : ''}, ${r.data_classification}, ${r.service_category}, repeat=${r.repeat_booking_evidence}): "${r.original_text.slice(0, 400)}"`).join('\n')}`;

    const llmRes = await callConfiguredLlm({ systemPrompt, userPrompt, expectJson: false });

    const cited = candidates.slice(0, 5).map(r => ({
      record_id: r.record_id,
      quote: r.supporting_evidence?.[0] || r.original_text.slice(0, 220),
      source_platform: r.source_platform,
      evidence_label: r.evidence_label,
      user_number: r.user_number || null,
      customer_cohort: r.customer_cohort || null,
      is_synthetic_test: Boolean(r.is_synthetic_test),
      original_source_url: r.original_source_url || null,
      data_classification: r.data_classification,
      service_category: r.service_category,
    }));

    if (llmRes.ok && llmRes.data) {
      return {
        answer: llmRes.data,
        cited_records: cited,
        matched_count: scored.length,
        provider: llmRes.provider,
        model: llmRes.model,
      };
    }

    // Deterministic grounded response
    if (scored.length === 0) {
      return {
        answer: `Searched ${records.length} core-cohort records, but found no direct keyword matches for "${q}". Try refining your query or collecting additional category/source evidence.`,
        cited_records: [],
        matched_count: 0,
        provider: 'deterministic',
      };
    }

    const neg = candidates.filter(r => ['NEGATIVE', 'MIXED'].includes(String(r.sentiment || '').toUpperCase())).length;
    const pos = candidates.filter(r => String(r.sentiment || '').toUpperCase() === 'POSITIVE').length;
    const cats = [...new Set(candidates.map(r => r.service_category).filter(c => c && c !== 'UNKNOWN' && c !== 'NEEDS_REVIEW' && c !== MISSING_FIELD_DEFAULTS.SERVICE_CATEGORY))];

    return {
      answer: `Found ${scored.length} matching core-cohort record(s) out of ${records.length} analyzed records (${pos} positive, ${neg} negative, ${candidates.length - pos - neg} mixed/neutral in top matches). Categories represented: ${cats.join(', ') || MISSING_FIELD_DEFAULTS.SERVICE_CATEGORY}. Note: Public evidence shows vocal experiences and is not statistically representative of all UC customers.`,
      cited_records: cited,
      matched_count: scored.length,
    };
  },
};
