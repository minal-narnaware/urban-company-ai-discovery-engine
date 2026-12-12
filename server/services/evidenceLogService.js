import { repository } from '../storage/repository.js';

function compareLabels(aiPred, humanLabel) {
  const fields = ['sentiment', 'service_category', 'behavioural_theme', 'repeat_booking_evidence'];
  const fieldAgreements = {};
  const disagreementFields = [];

  for (const field of fields) {
    const aiVal = String(aiPred?.[field] || 'UNKNOWN').trim().toLowerCase();
    const huVal = String(humanLabel?.[field] || 'UNKNOWN').trim().toLowerCase();
    const match = aiVal === huVal;
    fieldAgreements[field] = match;
    if (!match) {
      disagreementFields.push(field);
    }
  }

  return {
    overall_agreed: disagreementFields.length === 0,
    field_agreements: fieldAgreements,
    disagreement_fields: disagreementFields,
  };
}

export function computeValidationMetrics(entries = []) {
  const reviewed = entries.filter(e => e.validation_status !== 'pending');
  const agreed = reviewed.filter(e => e.validation_status === 'validated_agreed' || (e.agreement?.overall_agreed && e.validation_status !== 'rejected'));
  const corrected = reviewed.filter(e => e.validation_status === 'corrected');
  const rejected = reviewed.filter(e => e.validation_status === 'rejected');

  const totalReviewed = reviewed.length;
  const agreementRate = totalReviewed > 0 ? Number(((agreed.length / totalReviewed) * 100).toFixed(1)) : 0;
  const errorRate = totalReviewed > 0 ? Number((100 - agreementRate).toFixed(1)) : 0;

  const fields = ['sentiment', 'service_category', 'behavioural_theme', 'repeat_booking_evidence'];
  const fieldAccuracy = {};
  for (const field of fields) {
    if (totalReviewed === 0) {
      fieldAccuracy[field] = { agreed: 0, total: 0, rate_pct: 0 };
    } else {
      const ok = reviewed.filter(e => e.agreement?.field_agreements?.[field] === true && e.validation_status !== 'rejected').length;
      fieldAccuracy[field] = {
        agreed: ok,
        total: totalReviewed,
        rate_pct: Number(((ok / totalReviewed) * 100).toFixed(1)),
      };
    }
  }

  return {
    total_entries: entries.length,
    total_reviewed: totalReviewed,
    pending_count: entries.length - totalReviewed,
    agreed_count: agreed.length,
    corrected_count: corrected.length,
    rejected_count: rejected.length,
    agreement_rate_pct: agreementRate,
    error_rate_pct: errorRate,
    field_accuracy: fieldAccuracy,
    disagreement_count: reviewed.filter(e => !e.agreement?.overall_agreed || e.validation_status === 'corrected' || e.validation_status === 'rejected').length,
  };
}

export const evidenceLogService = {
  listEntries() {
    const entries = repository.getEvidenceLog();
    return {
      entries,
      metrics: computeValidationMetrics(entries),
    };
  },

  submitValidation({
    record_id,
    validation_status,
    human_label,
    correction_reason = '',
    actor = 'PM / Research Analyst',
  }) {
    const record = repository.getRecordById(record_id);
    if (!record) {
      throw new Error(`Record not found: ${record_id}`);
    }

    if ((validation_status === 'corrected' || validation_status === 'rejected') && !String(correction_reason || '').trim()) {
      throw new Error('A correction_reason is required when correcting or rejecting an AI classification.');
    }

    const entries = repository.getEvidenceLog();
    const existingIdx = entries.findIndex(e => e.record_id === record_id);
    const now = new Date().toISOString();

    const originalAiPrediction = existingIdx !== -1
      ? entries[existingIdx].original_ai_prediction
      : {
          sentiment: record.sentiment || 'UNKNOWN',
          service_category: record.service_category || 'UNKNOWN',
          behavioural_theme: record.behavioural_theme || 'UNKNOWN',
          repeat_booking_evidence: record.repeat_booking_evidence || 'UNKNOWN',
          alternative_provider_behaviour: record.alternative_provider_behaviour || 'UNKNOWN',
          ai_confidence: record.ai_confidence,
          model_version: record.analysis_metadata?.model || 'uc_rule_engine_v1',
        };

    const nextHumanLabel = {
      sentiment: human_label?.sentiment || originalAiPrediction.sentiment,
      service_category: human_label?.service_category || originalAiPrediction.service_category,
      behavioural_theme: human_label?.behavioural_theme || originalAiPrediction.behavioural_theme,
      repeat_booking_evidence: human_label?.repeat_booking_evidence || originalAiPrediction.repeat_booking_evidence,
      alternative_provider_behaviour: human_label?.alternative_provider_behaviour || originalAiPrediction.alternative_provider_behaviour,
      reviewer_notes: human_label?.reviewer_notes || '',
    };

    const agreement = compareLabels(originalAiPrediction, nextHumanLabel);
    const resolvedStatus = validation_status || (agreement.overall_agreed ? 'validated_agreed' : 'corrected');

    let entry;
    if (existingIdx !== -1) {
      const prev = entries[existingIdx];
      const historyItem = {
        timestamp: now,
        actor,
        action: resolvedStatus,
        previous_label: prev.human_label,
        new_label: nextHumanLabel,
        reason: correction_reason || (resolvedStatus === 'validated_agreed' ? 'Human reviewer confirmed AI prediction.' : ''),
      };
      entry = {
        ...prev,
        human_label: nextHumanLabel,
        validation_status: resolvedStatus,
        agreement,
        correction_reason: correction_reason || prev.correction_reason,
        correction_history: [...(prev.correction_history || []), historyItem],
        updated_at: now,
      };
      entries[existingIdx] = entry;
    } else {
      entry = {
        log_entry_id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        record_id,
        original_text_snapshot: record.original_text,
        original_source_url: record.original_source_url,
        source_platform: record.source_platform,
        data_classification: record.data_classification,
        original_ai_prediction: originalAiPrediction,
        human_label: nextHumanLabel,
        validation_status: resolvedStatus,
        agreement,
        correction_reason: correction_reason || (resolvedStatus === 'validated_agreed' ? 'Human reviewer confirmed AI prediction.' : ''),
        correction_history: [
          {
            timestamp: now,
            actor,
            action: resolvedStatus,
            previous_label: null,
            new_label: nextHumanLabel,
            reason: correction_reason || 'Initial human validation label recorded.',
          },
        ],
        labeled_at: now,
        updated_at: now,
      };
      entries.unshift(entry);
    }

    repository.saveEvidenceLog(entries);

    // Sync validated/corrected classification onto the record while preserving original AI prediction
    repository.updateRecord(record_id, rec => ({
      ...rec,
      human_validation_status: resolvedStatus,
      ...(resolvedStatus === 'corrected'
        ? {
            sentiment: nextHumanLabel.sentiment,
            service_category: nextHumanLabel.service_category,
            excluded_cohort: nextHumanLabel.service_category === 'InstaHelp (Excluded)',
            behavioural_theme: nextHumanLabel.behavioural_theme,
            repeat_booking_evidence: nextHumanLabel.repeat_booking_evidence,
            alternative_provider_behaviour: nextHumanLabel.alternative_provider_behaviour,
          }
        : {}),
      analysis_metadata: {
        ...rec.analysis_metadata,
        original_ai_prediction: originalAiPrediction,
        last_human_validation_at: now,
      },
    }));

    return {
      entry,
      metrics: computeValidationMetrics(entries),
    };
  },
};
