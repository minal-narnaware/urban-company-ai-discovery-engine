import { PROHIBITED_OPPORTUNITY_TERMS } from './schema.js';
import {
  NON_CUSTOMER_INTENTS,
  countUniqueParticipants,
  enrichRecordEvidence,
  summarizeEvidenceBreakdown,
} from './evidenceUtils.js';

/**
 * Transparent Multi-Criteria Opportunity Scoring Engine (Section 10)
 *
 * Scoring Weights (Total = 100%):
 * - Frequency of supporting evidence: 15% (explicitly capped so raw complaint volume never auto-wins)
 * - Severity of customer need:          20%
 * - Customer impact (90d repeat):       25%
 * - Evidence confidence:                15%
 * - Product influenceability (UX/flow): 15%
 * - Segment relevance (cross-category): 10%
 *
 * HARD GUARDRAIL:
 * Never recommend discounts, coupons, memberships, pricing changes,
 * or changes to professional earnings or management.
 */

export const OPPORTUNITY_WEIGHTS = {
  frequency_score: 0.15,
  severity_score: 0.20,
  customer_impact_score: 0.25,
  evidence_confidence_score: 0.15,
  product_influenceability_score: 0.15,
  segment_relevance_score: 0.10,
};

const OPPORTUNITY_HYPOTHESES = [
  {
    id: 'opp_cross_category_discovery',
    title: 'Post-Service Cross-Category Discovery & Need Anticipation',
    problem_statement:
      'Customers often anchor Urban Company to a single category (e.g. only AC or only Salon) and remain unaware of adjacent core home services or forget UC when a new household need arises within 90 days.',
    discovery_focus:
      'Explore contextual, organic discovery of relevant adjacent core services tied to household lifecycle triggers.',
    matcher: r =>
      r.repeat_booking_evidence === 'CROSS_CATEGORY_DISCOVERY' ||
      (r.behavioural_themes || []).includes('Cross-Category & Service Discovery') ||
      (r.research_questions_mapped || []).includes('RQ9') ||
      (r.research_questions_mapped || []).includes('RQ2'),
    baseScores: {
      severity: 3.8,
      customer_impact: 4.7,
      product_influenceability: 4.8,
      segment_relevance: 4.6,
    },
  },
  {
    id: 'opp_post_service_assurance',
    title: 'Post-Service Verification, Warranty Clarity & Rework Resolution',
    problem_statement:
      'When customers experience incomplete fixes, post-service defects, or opaque support resolution after a booking, trust erodes and they revert to known local providers instead of booking again within 90 days.',
    discovery_focus:
      'Investigate structured post-job completion checklists, transparent service warranty status, and faster defect-revisit self-service flows.',
    matcher: r =>
      (r.behavioural_themes || []).includes('Post-Service Quality & Rework') ||
      (r.behavioural_themes || []).includes('Customer Support & Resolution Friction') ||
      (r.research_questions_mapped || []).includes('RQ1'),
    baseScores: {
      severity: 4.6,
      customer_impact: 4.4,
      product_influenceability: 4.3,
      segment_relevance: 4.2,
    },
  },
  {
    id: 'opp_rebook_trusted_pro_continuity',
    title: 'Trusted Provider Continuity vs Off-Platform Bypass & Local Alternatives',
    problem_statement:
      'Customers value predictability and known professionals—either calling neighbours/RWA WhatsApp referrals or saving a good UC technician’s personal number—because re-experiencing stranger variability feels risky.',
    discovery_focus:
      'Research product mechanisms that preserve continuity with previously liked service experiences and reduce perceived stranger risk on repeat bookings.',
    matcher: r =>
      (r.behavioural_themes || []).includes('Local Provider & Community Alternatives') ||
      (r.behavioural_themes || []).includes('Direct Technician Bypass (Off-Platform)') ||
      (r.behavioural_themes || []).includes('Trust, Safety & Technician Verification') ||
      (r.alternative_provider_behaviour &&
        r.alternative_provider_behaviour !== 'UNKNOWN' &&
        r.alternative_provider_behaviour !== 'Not stated'),
    baseScores: {
      severity: 4.2,
      customer_impact: 4.5,
      product_influenceability: 4.1,
      segment_relevance: 4.5,
    },
  },
  {
    id: 'opp_slot_reliability_expectation',
    title: 'Booking Reliability, Arrival Predictability & Last-Minute Cancellation Recovery',
    problem_statement:
      'Last-minute slot reschedules or no-shows force urgent household tasks back to street-corner local providers or society contacts, breaking the habit loop before a second 90-day booking occurs.',
    discovery_focus:
      'Investigate real-time reliability signals, proactive backup-slot UX, and transparent arrival confidence before booking confirmation.',
    matcher: r =>
      (r.behavioural_themes || []).includes('Cancellation & Slot Reliability') ||
      (r.behavioural_themes || []).includes('App Booking & UX Friction'),
    baseScores: {
      severity: 4.3,
      customer_impact: 4.1,
      product_influenceability: 3.7,
      segment_relevance: 4.0,
    },
  },
  {
    id: 'opp_scope_and_diagnostic_clarity',
    title: 'Upfront Service Scope Clarity & Inspection-to-Repair Transparency',
    problem_statement:
      'Ambiguity around what is included in a base inspection vs spare parts or add-on tasks triggers surprise billing anxiety and distrust during the first visit, deterring future repeat usage.',
    discovery_focus:
      'Investigate pre-visit diagnostic checklists, itemized digital scope sign-off UX, and clearer expectation setting.',
    matcher: r =>
      (r.behavioural_themes || []).includes('Billing Transparency & Surprise Add-ons'),
    baseScores: {
      severity: 4.1,
      customer_impact: 3.9,
      product_influenceability: 4.0,
      segment_relevance: 3.8,
    },
  },
];

export function validateOpportunityPolicy(opportunity) {
  const text = `${opportunity.title} ${opportunity.problem_statement} ${opportunity.discovery_focus}`.toLowerCase();
  const violations = PROHIBITED_OPPORTUNITY_TERMS.filter(term => text.includes(term));
  return {
    compliant: violations.length === 0,
    violations,
  };
}

export function analyzeOpportunities(allRecords = []) {
  const enriched = (allRecords || []).map(enrichRecordEvidence);
  const coreCustomerRecords = enriched.filter(
    r => !r.excluded_cohort && r.evidence_type !== 'industry_research' && !NON_CUSTOMER_INTENTS.has(r.customer_intent)
  );
  const totalUniquePeople = Math.max(countUniqueParticipants(coreCustomerRecords), 1);

  const scored = OPPORTUNITY_HYPOTHESES.map(hyp => {
    const matched = coreCustomerRecords.filter(hyp.matcher);
    const uniqueParticipants = countUniqueParticipants(matched);
    const genuineMatched = matched.filter(r => r.data_classification === 'GENUINE');
    const firstPartyMatched = matched.filter(r => r.is_first_party);
    const sourceBreakdown = summarizeEvidenceBreakdown(matched);
    const categoriesCovered = [...new Set(
      matched
        .map(r => r.service_category)
        .filter(c => c && c !== 'UNKNOWN' && c !== 'NEEDS_REVIEW' && c !== 'Unspecified Service Category' && c !== 'General / Platform-wide Feedback')
    )];
    const platformsCovered = [...new Set(matched.map(r => r.source_platform))];

    // Frequency score 1..5 uses unique participants so multi-question interviews don't inflate weights
    const share = matched.length > 0 ? uniqueParticipants / totalUniquePeople : 0;
    const freqScore = matched.length === 0
      ? 1.0
      : Number(Math.min(5, 1.5 + Math.sqrt(share) * 4.5).toFixed(2));

    // Evidence confidence 1..5 based on genuine/first-party ratio + multi-source corroboration + unique participants
    const verifiedRatio = matched.length > 0
      ? (genuineMatched.length + firstPartyMatched.filter(r => !r.is_synthetic_test).length) / matched.length
      : 0;
    const platformBonus = Math.min(1, platformsCovered.length * 0.35);
    const volumeBonus = Math.min(1, uniqueParticipants / 10);
    const confidenceScore = matched.length === 0
      ? 1.0
      : Number(Math.min(5, 1.5 + verifiedRatio * 1.5 + platformBonus + volumeBonus).toFixed(2));

    // Dynamic adjustment of segment relevance based on observed categories when evidence exists
    const segmentScore = categoriesCovered.length >= 3
      ? Math.min(5, Number(((hyp.baseScores.segment_relevance + 4.8) / 2).toFixed(2)))
      : hyp.baseScores.segment_relevance;

    const criteria = {
      frequency_score: freqScore,
      severity_score: hyp.baseScores.severity,
      customer_impact_score: hyp.baseScores.customer_impact,
      evidence_confidence_score: confidenceScore,
      product_influenceability_score: hyp.baseScores.product_influenceability,
      segment_relevance_score: segmentScore,
    };

    const weightedComposite = Number((
      (criteria.frequency_score * OPPORTUNITY_WEIGHTS.frequency_score +
        criteria.severity_score * OPPORTUNITY_WEIGHTS.severity_score +
        criteria.customer_impact_score * OPPORTUNITY_WEIGHTS.customer_impact_score +
        criteria.evidence_confidence_score * OPPORTUNITY_WEIGHTS.evidence_confidence_score +
        criteria.product_influenceability_score * OPPORTUNITY_WEIGHTS.product_influenceability_score +
        criteria.segment_relevance_score * OPPORTUNITY_WEIGHTS.segment_relevance_score) * 20
    ).toFixed(1));

    const policyCheck = validateOpportunityPolicy(hyp);

    return {
      id: hyp.id,
      title: hyp.title,
      problem_statement: hyp.problem_statement,
      discovery_focus: hyp.discovery_focus,
      evidence_count: matched.length,
      unique_participants_count: uniqueParticipants,
      genuine_evidence_count: genuineMatched.length,
      first_party_evidence_count: firstPartyMatched.length,
      source_breakdown: sourceBreakdown,
      categories_covered: categoriesCovered,
      platforms_covered: platformsCovered,
      criteria_scores: criteria,
      composite_score: weightedComposite,
      insufficient_evidence: uniqueParticipants < 2,
      policy_check: policyCheck,
      supporting_quotes: matched.slice(0, 6).map(r => ({
        record_id: r.record_id,
        quote: r.supporting_evidence?.[0] || r.original_text.slice(0, 220),
        source_platform: r.source_platform,
        evidence_type: r.evidence_type,
        evidence_label: r.evidence_label,
        user_number: r.user_number || null,
        customer_cohort: r.customer_cohort || r.customer_cohort_normalized || null,
        is_synthetic_test: Boolean(r.is_synthetic_test),
        original_source_url: r.original_source_url || null,
        service_category: r.service_category,
        data_classification: r.data_classification,
      })),
    };
  });

  // Sort by composite multi-factor score descending (NOT raw frequency!)
  const rankedByScore = [...scored].sort((a, b) => b.composite_score - a.composite_score);
  const rankedByRawFreq = [...scored].sort((a, b) => b.unique_participants_count - a.unique_participants_count || b.evidence_count - a.evidence_count);

  return {
    generated_at: new Date().toISOString(),
    methodology: {
      weights: OPPORTUNITY_WEIGHTS,
      guardrails: [
        'Raw mention frequency carries only 15% weight and counts unique participants/reviewers so multiple answers from one interviewee never inflate rankings.',
        'Discounts, coupons, memberships, pricing changes, and changes to professional earnings or management are strictly excluded.',
        'Industry research articles, promotional posts, and spam are excluded from customer problem opportunity counts.',
      ],
    },
    highest_frequency_area_id: rankedByRawFreq[0]?.id || null,
    top_scored_opportunity_id: rankedByScore[0]?.id || null,
    opportunities: rankedByScore,
  };
}
