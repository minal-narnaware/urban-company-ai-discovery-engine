import express from 'express';
import { getConfig, getPublicConfig } from '../config.js';
import { getLlmRuntimeStatus } from '../services/llmClient.js';
import { repository } from '../storage/repository.js';
import { connectors, getAllSourceStatuses, getFirstPartySourceStatuses } from '../connectors/index.js';
import { countUniqueParticipants, enrichRecordEvidence, summarizeEvidenceBreakdown } from '../pipeline/evidenceUtils.js';
import { analyzeBatch } from '../pipeline/analyzer.js';
import { computeDashboardMetrics, discoveryService } from '../services/discoveryService.js';
import { evidenceLogService } from '../services/evidenceLogService.js';
import {
  getCsvTemplate,
  previewGoogleFormsCsv,
  importGoogleFormsCsv,
  listSurveyResponses,
  runSurveyAnalysis,
} from '../services/surveyService.js';

const router = express.Router();

// 1. Overview & Dashboard Metrics
router.get('/dashboard', (req, res) => {
  const records = repository.getAllRecords();
  const evidenceEntries = repository.getEvidenceLog();
  const surveyResponses = repository.getSurveyResponses();
  const metrics = computeDashboardMetrics(records, evidenceEntries, surveyResponses);
  const analyses = discoveryService.getAnalysisOrCompute();
  const rejectedAudit = repository.getRejectedAudit();

  res.json({
    metrics,
    analyses,
    rejected_count: rejectedAudit.length,
    collection_logs_count: repository.getCollectionLogs().length,
  });
});

// 2. Unified Records Explorer (Public Feedback + Industry Research + Customer Interviews + Survey Responses)
router.get('/records', (req, res) => {
  const {
    q = '',
    evidenceType = '',
    customerCohort = '',
    platform = '',
    category = '',
    feedbackTopic = '',
    city = '',
    sentiment = '',
    customerIntent = '',
    classification = '',
    repeatEvidence = '',
    includeExcluded = 'true',
    limit = '200',
    offset = '0',
  } = req.query;

  let list = [
    ...repository.getAllRecords(),
    ...repository.getSurveyResponses(),
  ].map(enrichRecordEvidence);

  if (includeExcluded === 'false') {
    list = list.filter(r => !r.excluded_cohort);
  }
  if (evidenceType) {
    if (evidenceType === 'public') {
      list = list.filter(r => r.evidence_type === 'public_customer' || r.evidence_type === 'industry_research');
    } else if (evidenceType === 'first_party') {
      list = list.filter(r => r.evidence_type === 'customer_interview' || r.evidence_type === 'survey_response');
    } else {
      list = list.filter(r => r.evidence_type === evidenceType);
    }
  }
  if (customerCohort) {
    list = list.filter(r => r.customer_cohort_normalized === customerCohort);
  }
  if (platform) list = list.filter(r => r.source_platform === platform);
  if (category) list = list.filter(r => r.service_category === category);
  if (feedbackTopic) list = list.filter(r => r.feedback_topic === feedbackTopic);
  if (city) list = list.filter(r => r.city === city);
  if (sentiment) {
    const sUpper = String(sentiment).toUpperCase();
    list = list.filter(r => String(r.sentiment || '').toUpperCase() === sUpper);
  }
  if (customerIntent) list = list.filter(r => r.customer_intent === customerIntent);
  if (classification) list = list.filter(r => r.data_classification === classification);
  if (repeatEvidence) {
    list = list.filter(r => {
      if (repeatEvidence === 'CONFIRMED_REPEAT') {
        return r.repeat_booking_evidence === 'CONFIRMED_REPEAT' || r.repeat_booking_evidence === 'REPEAT_CONFIRMED';
      }
      if (repeatEvidence === 'CONFIRMED_NON_REPEAT') {
        return (
          r.repeat_booking_evidence === 'CONFIRMED_NON_REPEAT' ||
          r.repeat_booking_evidence === 'NON_REPEAT_CONFIRMED' ||
          r.repeat_booking_evidence === 'SWITCHED_TO_ALTERNATIVE'
        );
      }
      if (repeatEvidence === 'NO_EXPLICIT_REPEAT_EVIDENCE') {
        return (
          r.repeat_booking_evidence === 'NO_EXPLICIT_REPEAT_EVIDENCE' ||
          r.repeat_booking_evidence === 'UNKNOWN' ||
          !r.repeat_booking_evidence
        );
      }
      return r.repeat_booking_evidence === repeatEvidence;
    });
  }

  if (q) {
    const ql = String(q).toLowerCase().trim();
    list = list.filter(r =>
      String(r.original_text || '').toLowerCase().includes(ql) ||
      String(r.behavioural_theme || '').toLowerCase().includes(ql) ||
      String(r.customer_need || '').toLowerCase().includes(ql) ||
      String(r.record_id || '').toLowerCase().includes(ql) ||
      String(r.user_number || '').toLowerCase().includes(ql) ||
      String(r.survey_name || '').toLowerCase().includes(ql) ||
      String(r.customer_cohort || '').toLowerCase().includes(ql)
    );
  }

  // Sort newest collected/published first
  list.sort((a, b) => new Date(b.collection_date || b.import_date || 0) - new Date(a.collection_date || a.import_date || 0));

  const start = Math.max(parseInt(offset, 10) || 0, 0);
  const lim = Math.min(Math.max(parseInt(limit, 10) || 200, 1), 1000);

  res.json({
    total_matching: list.length,
    unique_participants_matching: countUniqueParticipants(list),
    evidence_breakdown: summarizeEvidenceBreakdown(list),
    records: list.slice(start, start + lim),
  });
});

router.get('/records/:id', (req, res) => {
  const pub = repository.getRecordById(req.params.id);
  const fp = pub ? null : repository.getSurveyResponses().find(r => r.record_id === req.params.id);
  const rec = pub || fp;
  if (!rec) return res.status(404).json({ error: 'Record not found' });
  res.json({ record: enrichRecordEvidence(rec) });
});

router.delete('/records/:id', (req, res) => {
  const ok = repository.deleteRecord(req.params.id) || repository.deleteSurveyResponse(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Record not found' });
  discoveryService.runAnalysis({ reanalyzeAll: false, useLlm: false }).catch(() => {});
  res.json({ deleted: true });
});

// 3. Research Sources (Public Evidence Sources + First-Party Research Sources)
router.get('/sources', async (req, res) => {
  const records = repository.getAllRecords();
  const surveyResponses = repository.getSurveyResponses();
  const logs = repository.getCollectionLogs();
  const statuses = await getAllSourceStatuses(records, logs);
  const firstPartyStatuses = getFirstPartySourceStatuses(surveyResponses, logs);
  res.json({
    sources: statuses,
    first_party_sources: firstPartyStatuses,
  });
});

// 4. Live Connector Collection (strictly gated to operational connectors)
router.post('/collect', async (req, res) => {
  const { sourceId, options = {} } = req.body || {};
  const records = repository.getAllRecords();
  const statuses = await getAllSourceStatuses(records, repository.getCollectionLogs());
  const srcStatus = statuses.find(s => s.id === sourceId);
  const connector = connectors[sourceId];

  if (!connector || !srcStatus || !srcStatus.enabled) {
    return res.status(400).json({
      status: srcStatus?.availability || 'unavailable',
      error: srcStatus?.readiness?.message || `Connector "${sourceId}" is disabled or unavailable.`,
    });
  }

  const result = await connector.retrieve(options);

  let upsertStats = { inserted: 0, duplicates: 0, total: repository.getAllRecords().length };

  if (result.rejected && result.rejected.length > 0) {
    repository.appendRejectedAudit(result.rejected.map(item => ({ source_id: sourceId, ...item })));
  }

  if (result.records && result.records.length > 0) {
    const cfg = getConfig();
    const shouldUseLlm = cfg.ai.provider !== 'deterministic';
    const analyzedRecords = await analyzeBatch(result.records, { useLlm: shouldUseLlm, maxLlmRecords: Infinity });
    upsertStats = repository.upsertRecords(analyzedRecords);
    if (upsertStats.inserted > 0) {
      await discoveryService.runAnalysis({ reanalyzeAll: false, useLlm: shouldUseLlm });
    }
  }

  repository.appendCollectionLog({
    source_id: sourceId,
    source_name: connector.name,
    method: 'connector_retrieve',
    options,
    status: result.status,
    fetched_count: result.count || 0,
    collected_count: upsertStats.inserted,
    duplicates_count: upsertStats.duplicates,
    rejected_count: (result.rejected || []).length,
    error: result.error || null,
  });

  res.json({
    status: result.status,
    error: result.error || null,
    http_status: result.http_status ?? null,
    videos_found: result.videos_found ?? null,
    fetched_count: result.count || 0,
    inserted_count: upsertStats.inserted,
    duplicates_count: upsertStats.duplicates,
    rejected_count: (result.rejected || []).length,
    rejected_details: result.rejected || [],
    total_records: upsertStats.total,
  });
});

// 5. Removed Manual URL & Bulk Feedback Import routes per source simplification
router.post('/import/manual', (req, res) => {
  res.status(410).json({
    error: 'Manual URL and bulk public feedback import have been removed. Use operational connectors or Google Forms CSV import.',
  });
});

// 6. AI Analysis & Grounded Q&A
router.post('/analyze', async (req, res) => {
  const { reanalyzeAll = false, useLlm = true, maxLlmRecords } = req.body || {};
  const limit = Number.isFinite(Number(maxLlmRecords)) && Number(maxLlmRecords) > 0
    ? Number(maxLlmRecords)
    : Infinity;
  const result = await discoveryService.runAnalysis({
    reanalyzeAll: Boolean(reanalyzeAll),
    useLlm: Boolean(useLlm),
    maxLlmRecords: limit,
  });
  res.json({ status: 'completed', analyses: result });
});

router.get('/analysis', (req, res) => {
  const analyses = discoveryService.getAnalysisOrCompute();
  res.json({ analyses });
});

router.post('/ask', async (req, res) => {
  const { question } = req.body || {};
  const result = await discoveryService.askGroundedQuestion(question);
  res.json(result);
});

// 7. Evidence Log & Human Validation
router.get('/evidence-log', (req, res) => {
  res.json(evidenceLogService.listEntries());
});

router.post('/evidence-log', (req, res) => {
  try {
    const result = evidenceLogService.submitValidation(req.body || {});
    discoveryService.runAnalysis({ reanalyzeAll: false, useLlm: false }).catch(() => {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 8. Non-sensitive Operational Status & Internal Audit Diagnostics (read from server env only; zero secrets exposed)
router.get('/settings', (req, res) => {
  res.json({ config: getPublicConfig(getLlmRuntimeStatus()) });
});

router.get('/internal/diagnostics', (req, res) => {
  res.json({
    classification_engine: discoveryService.getInternalDiagnostics(),
    config: getPublicConfig(getLlmRuntimeStatus()),
  });
});

// 9. Data Exports & Backups (Section 14 Persistence)
router.get('/export/json', (req, res) => {
  const bundle = repository.exportFullBundle();
  res.setHeader('Content-Disposition', 'attachment; filename="uc-discovery-export.json"');
  res.json(bundle);
});

router.get('/export/csv', (req, res) => {
  const { evidenceType = '' } = req.query;
  let records = [
    ...repository.getAllRecords(),
    ...repository.getSurveyResponses(),
  ].map(enrichRecordEvidence);

  if (evidenceType) {
    records = records.filter(r => r.evidence_type === evidenceType);
  }

  const headers = [
    'record_id',
    'evidence_label',
    'data_classification',
    'is_synthetic_test',
    'source_platform',
    'user_number',
    'customer_cohort',
    'publication_date',
    'collection_date',
    'service_category',
    'feedback_topic',
    'excluded_cohort',
    'city',
    'rating',
    'sentiment',
    'customer_intent',
    'repeat_booking_evidence',
    'repeat_booking_supporting_evidence',
    'behavioural_theme',
    'alternative_provider_behaviour',
    'customer_expectation',
    'customer_need',
    'ai_confidence',
    'human_validation_status',
    'original_source_url',
    'original_text',
  ];

  const escapeCsv = (val) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };

  const lines = [
    headers.join(','),
    ...records.map(r => headers.map(h => escapeCsv(r[h])).join(',')),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="uc-discovery-records.csv"');
  res.send(lines.join('\n'));
});

router.get('/backups', (req, res) => {
  res.json({ backups: repository.listBackups() });
});

router.post('/backups', (req, res) => {
  const filename = repository.createBackupSnapshot('manual');
  res.json({ created: Boolean(filename), filename, backups: repository.listBackups() });
});

// 10. First-Party Customer Interviews & Survey Responses (strictly separated from public feedback)
router.get('/surveys/templates/:type', (req, res) => {
  const { type } = req.params;
  if (type !== 'customer_interview' && type !== 'survey_response') {
    return res.status(400).json({ error: 'Unknown template type. Use customer_interview or survey_response.' });
  }
  const tpl = getCsvTemplate(type);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${tpl.filename}"`);
  res.send(tpl.csvText);
});

router.get('/surveys', async (req, res) => {
  const { surveyName = '', category = '', uploadType = '', dateFrom = '', dateTo = '', q = '' } = req.query;
  const listed = listSurveyResponses({ surveyName, category, uploadType, dateFrom, dateTo, q });
  const analysis = repository.getSurveyAnalyses() || await runSurveyAnalysis({ reanalyzeAll: false, useLlm: false });
  res.json({
    ...listed,
    analysis,
  });
});

router.post('/surveys/preview', (req, res) => {
  try {
    const { csvText, uploadType = 'auto' } = req.body || {};
    const preview = previewGoogleFormsCsv(csvText, { uploadType });
    res.json(preview);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/surveys/import', async (req, res) => {
  try {
    const { csvText, surveyName, mapping, useLlm, uploadType = 'auto' } = req.body || {};
    const effectiveUseLlm = typeof useLlm === 'boolean' ? useLlm : (getConfig().ai.provider !== 'deterministic');
    const result = await importGoogleFormsCsv({
      csvText,
      surveyName,
      mapping,
      uploadType,
      useLlm: effectiveUseLlm,
    });
    await discoveryService.runAnalysis({ reanalyzeAll: false, useLlm: false });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/surveys/analyze', async (req, res) => {
  const { reanalyzeAll = true, useLlm = true } = req.body || {};
  const analysis = await runSurveyAnalysis({
    reanalyzeAll: Boolean(reanalyzeAll),
    useLlm: Boolean(useLlm),
  });
  res.json({ status: 'completed', analysis });
});

router.delete('/surveys/:id', async (req, res) => {
  const ok = repository.deleteSurveyResponse(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Survey response not found' });
  const analysis = await runSurveyAnalysis({ reanalyzeAll: false, useLlm: false });
  await discoveryService.runAnalysis({ reanalyzeAll: false, useLlm: false });
  res.json({ deleted: true, analysis });
});

router.get('/surveys/export/csv', (req, res) => {
  const items = repository.getSurveyResponses();
  const headers = [
    'record_id',
    'first_party_type',
    'user_number',
    'customer_cohort',
    'external_response_id',
    'data_classification',
    'survey_name',
    'response_date',
    'import_date',
    'service_category',
    'feedback_topic',
    'excluded_cohort',
    'city',
    'sentiment',
    'customer_intent',
    'repeat_booking_evidence',
    'repeat_booking_supporting_evidence',
    'answered_count',
    'behavioural_theme',
    'customer_expectation',
    'trust_barrier_signal',
    'alternative_provider_behaviour',
    'extra_columns',
    'original_text',
  ];
  const escapeCsv = (val) => {
    const serialized = val && typeof val === 'object' ? JSON.stringify(val) : String(val ?? '');
    return `"${serialized.replace(/"/g, '""')}"`;
  };
  const lines = [
    headers.join(','),
    ...items.map(r => headers.map(h => escapeCsv(r[h])).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="uc-first-party-survey-responses.csv"');
  res.send(lines.join('\n'));
});

export default router;
