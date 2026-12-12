import { DATA_CLASSIFICATIONS } from './schema.js';

export const NON_CUSTOMER_INTENTS = new Set([
  'SPAM',
  'IRRELEVANT',
  'PRODUCT_PROMOTION',
  'SERVICE_PROVIDER_PROMOTION',
]);

export function classifyEvidenceType(record) {
  if (!record) return 'public_customer';
  if (
    record.first_party_type === 'customer_interview' ||
    record.data_classification === DATA_CLASSIFICATIONS.FIRST_PARTY_INTERVIEW ||
    record.source_platform === 'customer_interview'
  ) {
    return 'customer_interview';
  }
  if (
    record.first_party_type === 'survey_response' ||
    record.data_classification === DATA_CLASSIFICATIONS.FIRST_PARTY_SURVEY ||
    record.source_platform === 'google_forms_survey'
  ) {
    return 'survey_response';
  }
  if (record.source_platform === 'public_article') {
    return 'industry_research';
  }
  return 'public_customer';
}

export function getEvidenceLabel(evidenceType) {
  switch (evidenceType) {
    case 'customer_interview':
      return 'Customer Interview';
    case 'survey_response':
      return 'Survey Response';
    case 'industry_research':
      return 'Industry Research';
    default:
      return 'Public Customer Feedback';
  }
}

export function isSyntheticTestRecord(record) {
  if (!record) return false;
  if (record.data_classification === DATA_CLASSIFICATIONS.DEMO) return true;
  if (record.is_synthetic_test === true) return true;
  const txt = String(record.original_text || '');
  if (/\[SYNTHETIC(?:\s+TEST)?\s*DATA\]|\[SAMPLE\s*DATA\]/i.test(txt)) return true;
  const userNum = String(record.user_number || '').trim();
  if (/^TEST[-_]/i.test(userNum)) return true;
  return false;
}

export function normalizeCohortLabel(record) {
  const raw = String(record?.customer_cohort || '').trim();
  if (raw === 'Repeat' || raw === 'Non-repeat') return raw;
  const rep = record?.repeat_booking_evidence;
  if (rep === 'CONFIRMED_REPEAT' || rep === 'REPEAT_CONFIRMED') return 'Repeat';
  if (rep === 'CONFIRMED_NON_REPEAT' || rep === 'NON_REPEAT_CONFIRMED' || rep === 'SWITCHED_TO_ALTERNATIVE') {
    return 'Non-repeat';
  }
  return 'No explicit repeat evidence';
}

export function getParticipantKey(record) {
  const type = classifyEvidenceType(record);
  if (type === 'customer_interview') {
    const uid = String(record.user_number || record.external_response_id || record.record_id).trim();
    const cohortName = String(record.survey_name || 'interview').trim().toLowerCase();
    return `interview::${cohortName}::${uid.toLowerCase()}`;
  }
  if (type === 'survey_response') {
    const uid = String(record.user_number || record.external_response_id || record.record_id).trim();
    const cohortName = String(record.survey_name || 'survey').trim().toLowerCase();
    return `survey::${cohortName}::${uid.toLowerCase()}`;
  }
  return `public::${record.record_id}`;
}

export function enrichRecordEvidence(record) {
  const evidenceType = classifyEvidenceType(record);
  const synthetic = isSyntheticTestRecord(record);
  const participantKey = getParticipantKey(record);
  const cohortNorm = normalizeCohortLabel(record);
  return {
    ...record,
    evidence_type: evidenceType,
    evidence_label: getEvidenceLabel(evidenceType),
    is_industry_research: evidenceType === 'industry_research',
    is_first_party: evidenceType === 'customer_interview' || evidenceType === 'survey_response',
    is_synthetic_test: synthetic,
    participant_key: participantKey,
    customer_cohort_normalized: cohortNorm,
  };
}

export function countUniqueParticipants(records = []) {
  const keys = new Set();
  for (const r of records) {
    keys.add(r.participant_key || getParticipantKey(r));
  }
  return keys.size;
}

export function summarizeEvidenceBreakdown(records = []) {
  const enriched = records.map(r => (r.evidence_type ? r : enrichRecordEvidence(r)));
  const publicCustomer = enriched.filter(r => r.evidence_type === 'public_customer');
  const industryResearch = enriched.filter(r => r.evidence_type === 'industry_research');
  const interviews = enriched.filter(r => r.evidence_type === 'customer_interview');
  const surveys = enriched.filter(r => r.evidence_type === 'survey_response');

  const surveyAnswersCount = surveys.reduce(
    (sum, r) => sum + (Number(r.answered_count) || (Array.isArray(r.qa_pairs) ? r.qa_pairs.filter(q => !q.is_blank).length : 1)),
    0
  );

  return {
    public_customer_records: publicCustomer.length,
    industry_research_records: industryResearch.length,
    customer_interview_records: interviews.length,
    customer_interview_participants: countUniqueParticipants(interviews),
    survey_response_records: surveys.length,
    survey_respondents: countUniqueParticipants(surveys),
    survey_answers: surveyAnswersCount,
    unique_participants_total: countUniqueParticipants(enriched),
    synthetic_test_records: enriched.filter(r => r.is_synthetic_test).length,
  };
}
