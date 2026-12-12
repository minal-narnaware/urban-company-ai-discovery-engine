import { CORE_SERVICE_CATEGORIES, INDIAN_CITIES } from './schema.js';
import { enrichRecordEvidence, summarizeEvidenceBreakdown } from './evidenceUtils.js';

/**
 * Bias Detection & Research Coverage Diagnostics (Section 9)
 * Explicitly identifies sampling, platform, sentiment, city, category,
 * silent non-returner, and household-context gaps across stored public & first-party evidence.
 */
export function detectDatasetBiases(allRecords = []) {
  const enriched = (allRecords || []).map(enrichRecordEvidence);
  const coreRecords = enriched.filter(r => !r.excluded_cohort);
  const total = coreRecords.length;
  const sourceSummary = summarizeEvidenceBreakdown(coreRecords);

  if (total === 0) {
    return {
      generated_at: new Date().toISOString(),
      sample_size: 0,
      overall_bias_risk: 'CRITICAL_EMPTY',
      biases: [],
      observed_vs_unknown: {
        observed_count: 0,
        unknown_city_pct: 100,
        unknown_category_pct: 100,
        unknown_repeat_evidence_pct: 100,
      },
      primary_research_recommendations: [
        'Collect real public evidence first (App Store, Play Store, Articles, Earnings Calls, Manual Imports) before running bias diagnostics.',
        'Run primary interviews with recent 1-time UC customers (30–90 days post-service) to capture silent non-returner behaviour.',
      ],
    };
  }

  const negCount = coreRecords.filter(r => ['NEGATIVE', 'MIXED'].includes(String(r.sentiment || '').toUpperCase())).length;
  const posCount = coreRecords.filter(r => String(r.sentiment || '').toUpperCase() === 'POSITIVE').length;
  const negPct = Number(((negCount / total) * 100).toFixed(1));
  const posPct = Number(((posCount / total) * 100).toFixed(1));

  // Platform distribution
  const platformCounts = {};
  for (const r of coreRecords) {
    platformCounts[r.source_platform] = (platformCounts[r.source_platform] || 0) + 1;
  }
  const sortedPlatforms = Object.entries(platformCounts).sort((a, b) => b[1] - a[1]);
  const topPlatform = sortedPlatforms[0] || ['none', 0];
  const topPlatformShare = Number(((topPlatform[1] / total) * 100).toFixed(1));

  // City gaps
  const unknownCityCount = coreRecords.filter(r => !r.city || r.city === 'UNKNOWN' || r.city === 'Not mentioned').length;
  const unknownCityPct = Number(((unknownCityCount / total) * 100).toFixed(1));
  const coveredCities = [...new Set(coreRecords.map(r => r.city).filter(c => c && c !== 'UNKNOWN' && c !== 'Not mentioned'))];
  const missingMajorCities = INDIAN_CITIES
    .slice(0, 10)
    .map(c => c.canonical)
    .filter(name => !coveredCities.includes(name));

  // Category gaps
  const categoryCounts = {};
  for (const cat of CORE_SERVICE_CATEGORIES) categoryCounts[cat] = 0;
  for (const r of coreRecords) {
    if (
      r.service_category &&
      r.service_category !== 'UNKNOWN' &&
      r.service_category !== 'NEEDS_REVIEW' &&
      r.service_category !== 'Unspecified Service Category' &&
      r.service_category !== 'General / Platform-wide Feedback'
    ) {
      categoryCounts[r.service_category] = (categoryCounts[r.service_category] || 0) + 1;
    }
  }
  const unknownCatCount = coreRecords.filter(
    r => !r.service_category || r.service_category === 'UNKNOWN' || r.service_category === 'NEEDS_REVIEW' || r.service_category === 'Unspecified Service Category'
  ).length;
  const unknownCatPct = Number(((unknownCatCount / total) * 100).toFixed(1));
  const underrepresentedCategories = CORE_SERVICE_CATEGORIES.filter(c => (categoryCounts[c] || 0) < 3);

  // Silent non-returner gap
  const unknownRepeatCount = coreRecords.filter(
    r => !r.repeat_booking_evidence || r.repeat_booking_evidence === 'UNKNOWN' || r.repeat_booking_evidence === 'NO_EXPLICIT_REPEAT_EVIDENCE'
  ).length;
  const unknownRepeatPct = Number(((unknownRepeatCount / total) * 100).toFixed(1));
  const nonRepeatExplicitCount = coreRecords.filter(r =>
    r.repeat_booking_evidence === 'CONFIRMED_NON_REPEAT' ||
    r.repeat_booking_evidence === 'NON_REPEAT_CONFIRMED' ||
    r.repeat_booking_evidence === 'SWITCHED_TO_ALTERNATIVE'
  ).length;

  // Household context gap
  const householdMentionCount = coreRecords.filter(r =>
    /\b(family|wife|husband|mother|father|parents|maid|cook|society|apartment|watchman|neighbour|neighbor|household|whatsapp group|kids)\b/i.test(r.original_text)
  ).length;
  const householdMentionPct = Number(((householdMentionCount / total) * 100).toFixed(1));

  const biases = [
    {
      id: 'negative_review_bias',
      title: 'Negative Review Bias',
      severity: negPct >= 55 ? 'HIGH' : negPct >= 35 ? 'MODERATE' : 'LOW',
      metric: `${negPct}% negative (${negCount}/${total})`,
      explanation:
        'Public app stores and complaint portals overrepresent dissatisfied users experiencing acute service failures, cancellations, or billing disputes, while silent satisfied or mildly dissatisfied non-repeaters rarely post.',
      primary_research_needed:
        'Sample a balanced cohort of 1-time vs 2+ time completed bookings from internal CRM cohorts to measure true dissatisfaction prevalence.',
    },
    {
      id: 'positive_review_bias',
      title: 'Positive Review Bias',
      severity: posPct >= 55 ? 'HIGH' : posPct >= 35 ? 'MODERATE' : 'LOW',
      metric: `${posPct}% positive (${posCount}/${total})`,
      explanation:
        'In-app rating prompts right after smooth service delivery often generate brief 5-star praise ("good service") without revealing whether the customer booked again within 90 days or used another category.',
      primary_research_needed:
        'Follow up 45–60 days after high-CSAT first bookings to uncover why satisfied customers still do not trigger a second booking within 90 days.',
    },
    {
      id: 'platform_selection_bias',
      title: 'Platform Selection Bias',
      severity: topPlatformShare >= 65 || Object.keys(platformCounts).length <= 2 ? 'HIGH' : 'MODERATE',
      metric: `${topPlatform[0]} accounts for ${topPlatformShare}% across ${Object.keys(platformCounts).length} source(s)`,
      explanation:
        'App Store / Play Store reviews skew toward smartphone-fluent, digitally vocal users and miss older household decision-makers, RWA WhatsApp referrals, and offline local-provider comparisons.',
      primary_research_needed:
        'Conduct qualitative household interviews and society-group ethnography across Tier-1 and Tier-2 residential complexes.',
    },
    {
      id: 'city_representation_gaps',
      title: 'City Representation Gaps',
      severity: unknownCityPct >= 70 || missingMajorCities.length >= 4 ? 'HIGH' : 'MODERATE',
      metric: `${unknownCityPct}% city not mentioned; ${coveredCities.length} city/metro(s) identified`,
      explanation:
        `Public reviews rarely state the customer's city (${unknownCityCount}/${total} not mentioned). Major markets missing or sparse: ${missingMajorCities.slice(0, 6).join(', ') || 'None'}. Service supply density and local alternatives differ sharply across cities.`,
      primary_research_needed:
        'Stratify primary user surveys by city tier (Metro Tier-1 vs Tier-2) and housing type (gated society vs standalone home).',
    },
    {
      id: 'category_representation_gaps',
      title: 'Service Category Representation Gaps',
      severity: underrepresentedCategories.length >= 4 || unknownCatPct >= 50 ? 'HIGH' : 'MODERATE',
      metric: `${unknownCatPct}% category unspecified; ${underrepresentedCategories.length} core categories have <3 records`,
      explanation:
        `Underrepresented core categories (<3 records): ${underrepresentedCategories.join(', ') || 'None'}. Different categories have naturally different repeat intervals (e.g., Salon ~30d vs AC ~180d), so uncategorized reviews mask true 90-day behaviour.`,
      primary_research_needed:
        'Run category-segmented discovery interviews especially in high-frequency repeat candidates (Cleaning, Salon, Pest Control, Plumbing/Electrical).',
    },
    {
      id: 'missing_non_returner_evidence',
      title: 'Missing Non-Returner Evidence (Silent Churn)',
      severity: unknownRepeatPct >= 75 ? 'HIGH' : 'MODERATE',
      metric: `${unknownRepeatPct}% have no explicit repeat evidence; only ${nonRepeatExplicitCount} explicit non-repeat records`,
      explanation:
        'Most customers who do not return within 90 days never leave a complaint—they simply forget, had no immediate trigger, called a known local provider, or did not realize UC covers other household tasks.',
      primary_research_needed:
        'Targeted exit/dormancy interviews with users at Day 60–95 post-first booking who have 0 second bookings and 0 support tickets.',
    },
    {
      id: 'missing_household_context',
      title: 'Missing Household Context',
      severity: householdMentionPct < 15 ? 'HIGH' : 'MODERATE',
      metric: `Only ${householdMentionPct}% (${householdMentionCount}/${total}) mention household decision context`,
      explanation:
        'Public reviews are written by an individual account holder and omit household dynamics: who spots the maintenance need, whether domestic help/watchman handles local vendors, or whether another family member booked under a different phone number.',
      primary_research_needed:
        'Diary studies or contextual inquiry with multi-member Indian urban households to map household service triggers and account sharing.',
    },
  ];

  const highCount = biases.filter(b => b.severity === 'HIGH').length;
  const overallRisk = highCount >= 4 ? 'HIGH' : highCount >= 2 ? 'MODERATE' : 'LOW';

  return {
    generated_at: new Date().toISOString(),
    sample_size: total,
    overall_bias_risk: overallRisk,
    biases,
    observed_vs_unknown: {
      observed_records: total,
      unique_participants: sourceSummary.unique_participants_total,
      genuine_records: coreRecords.filter(r => r.data_classification === 'GENUINE').length,
      unverified_records: coreRecords.filter(r => r.data_classification === 'UNVERIFIED').length,
      first_party_interview_participants: sourceSummary.customer_interview_participants,
      first_party_survey_respondents: sourceSummary.survey_respondents,
      unknown_city_pct: unknownCityPct,
      unknown_category_pct: unknownCatPct,
      unknown_repeat_evidence_pct: unknownRepeatPct,
      missing_major_cities: missingMajorCities,
      underrepresented_categories: underrepresentedCategories,
    },
    primary_research_recommendations: [
      '1. Dormancy Interviews (Day 45–90): Interview 25–30 customers with 1 completed core booking (e.g., AC or Cleaning) and 0 repeat bookings despite positive/neutral ratings.',
      '2. Category-Stratified Diary Study: Track how urban households detect and resolve Plumbing, Electrical, Appliance, and Salon needs over 90 days (UC vs WhatsApp RWA groups vs local vendors).',
      '3. Household Decision-Maker Mapping: Validate multi-person booking leakage (e.g., spouse/parents booking separately or bypassing via technician personal phone numbers).',
      '4. Service Discovery Audit: Test unprompted recall of Urban Company’s non-anchor categories immediately after an AC or Salon booking.',
    ],
  };
}
