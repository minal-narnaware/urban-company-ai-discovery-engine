import { AppleAppStoreConnector } from './appleAppStoreConnector.js';
import { GooglePlayConnector } from './googlePlayConnector.js';
import { YouTubeConnector } from './youtubeConnector.js';
import { WebArticlesConnector } from './webArticlesConnector.js';
import { countUniqueParticipants, enrichRecordEvidence } from '../pipeline/evidenceUtils.js';

/**
 * Active & Supported Public Data Sources (Requirement 1 & 7):
 * 1. Apple App Store Reviews (India)
 * 2. Google Play Store Reviews (India)
 * 3. YouTube Comments (requires YOUTUBE_API_KEY)
 * 4. Public Articles (for accessible public article URLs)
 * 5. Reddit Discussions (preserved historical evidence; live OAuth disabled)
 */
export const connectors = {
  apple_app_store: new AppleAppStoreConnector(),
  google_play_store: new GooglePlayConnector(),
  youtube: new YouTubeConnector(),
  public_articles: new WebArticlesConnector(),
};

function findLastSuccessfulCollection(id, records, collectionLogs) {
  const successLog = (collectionLogs || []).find(
    l => l.source_id === id && ['success', 'completed', 'partial'].includes(String(l.status || '').toLowerCase())
  );
  if (successLog?.timestamp) return successLog.timestamp;

  const matching = (records || []).filter(r =>
    id === 'public_articles' ? r.source_platform === 'public_article' : r.source_platform === id
  );
  if (matching.length === 0) return null;
  const dates = matching
    .map(r => r.collection_date)
    .filter(Boolean)
    .sort()
    .reverse();
  return dates[0] || null;
}

export async function getAllSourceStatuses(records = [], collectionLogs = []) {
  const result = [];

  for (const [id, connector] of Object.entries(connectors)) {
    const readiness = await connector.checkReadiness();
    const operational = readiness.status === 'ready';
    const availability = operational
      ? 'operational'
      : readiness.status === 'requires_configuration'
        ? 'requires_configuration'
        : 'unavailable';

    const lastLog = collectionLogs.find(l => l.source_id === id) || null;
    const count = records.filter(r => {
      if (id === 'public_articles') return r.source_platform === 'public_article';
      return r.source_platform === id;
    }).length;

    result.push({
      id,
      name: connector.name,
      category: connector.category,
      description: connector.description,
      enabled: operational,
      operational,
      availability,
      missing_credentials: readiness.missing_credential ? [readiness.missing_credential] : [],
      readiness,
      stored_records_count: count,
      last_status: lastLog?.status || (count > 0 ? 'collected' : null),
      last_successful_collection: findLastSuccessfulCollection(id, records, collectionLogs),
    });
  }

  // Preserved Reddit evidence (live API disabled pending OAuth; preserved records remain active in research dataset)
  const redditRecords = records.filter(r => r.source_platform === 'reddit');
  result.push({
    id: 'reddit',
    name: 'Reddit Discussions',
    category: 'Community Forums (Preserved Evidence)',
    description: 'Preserved public Reddit household service discussions. Live Reddit API collection is disabled without OAuth credentials.',
    enabled: false,
    operational: false,
    availability: 'archived',
    missing_credentials: ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET'],
    readiness: {
      status: 'archived',
      message: `Preserved ${redditRecords.length} curated public Reddit record(s). Live automated collection is disabled pending OAuth.`,
    },
    stored_records_count: redditRecords.length,
    last_status: redditRecords.length > 0 ? 'preserved' : 'disabled',
    last_successful_collection: findLastSuccessfulCollection('reddit', records, collectionLogs),
  });

  return result;
}

export function getFirstPartySourceStatuses(surveyResponses = [], collectionLogs = []) {
  const enriched = (surveyResponses || []).map(enrichRecordEvidence);
  const interviews = enriched.filter(r => r.evidence_type === 'customer_interview');
  const surveys = enriched.filter(r => r.evidence_type === 'survey_response');

  const lastInterviewLog = (collectionLogs || []).find(l => l.source_id === 'customer_interview');
  const lastSurveyLog = (collectionLogs || []).find(l => l.source_id === 'google_forms_survey');

  const latestDate = (items, fallbackLog) => {
    const dates = items.map(r => r.import_date || r.collection_date).filter(Boolean).sort().reverse();
    return dates[0] || fallbackLog?.timestamp || null;
  };

  const surveyAnswersCount = surveys.reduce(
    (sum, r) => sum + (Number(r.answered_count) || (Array.isArray(r.qa_pairs) ? r.qa_pairs.filter(q => !q.is_blank).length : 1)),
    0
  );

  return [
    {
      id: 'customer_interview',
      name: 'Customer Interviews (CSV Upload)',
      category: 'First-Party Qualitative Research',
      description: 'Long-format participant interview Q&A transcripts uploaded via the approved Customer Interview CSV template.',
      upload_mode: 'manual_csv',
      import_status: interviews.length > 0 ? 'imported' : 'ready_for_upload',
      unique_participants_count: countUniqueParticipants(interviews),
      answer_records_count: interviews.length,
      genuine_records_count: interviews.filter(r => !r.is_synthetic_test).length,
      synthetic_test_count: interviews.filter(r => r.is_synthetic_test).length,
      last_import_date: latestDate(interviews, lastInterviewLog),
    },
    {
      id: 'google_forms_survey',
      name: 'Survey Responses (CSV Upload)',
      category: 'First-Party Quantitative & Qualitative Survey',
      description: 'Wide-format Google Forms / respondent survey CSVs with dynamic question-answer pairs.',
      upload_mode: 'manual_csv',
      import_status: surveys.length > 0 ? 'imported' : 'ready_for_upload',
      unique_respondents_count: countUniqueParticipants(surveys),
      answer_records_count: surveyAnswersCount,
      respondent_rows_count: surveys.length,
      genuine_records_count: surveys.filter(r => !r.is_synthetic_test).length,
      synthetic_test_count: surveys.filter(r => r.is_synthetic_test).length,
      last_import_date: latestDate(surveys, lastSurveyLog),
    },
  ];
}
