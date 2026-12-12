import {
  ANALYSIS_DIMENSIONS,
  CORE_SERVICE_CATEGORIES,
  CUSTOMER_INTENTS,
  EXCLUDED_COHORT_CATEGORY,
  FEEDBACK_TOPICS,
  MISSING_FIELD_DEFAULTS,
  RESEARCH_QUESTIONS,
  SENTIMENT_VALUES,
} from './schema.js';
import {
  NON_CUSTOMER_INTENTS,
  countUniqueParticipants,
  enrichRecordEvidence,
  summarizeEvidenceBreakdown,
} from './evidenceUtils.js';
import {
  classifyCustomerIntent,
  classifyFeedbackTopic,
  detectCity,
  detectServiceCategory,
  normalizeFeedbackTopic,
  normalizeServiceCategory,
} from './normalizer.js';
import { callConfiguredLlm } from '../services/llmClient.js';

const POSITIVE_CLAUSE_PATTERNS = [
  /\b(?:very\s+)?happy\b/, /\bexcellent\b/, /\bexcellant\b/, /\bamazing\b/, /\bsuperb\b/,
  /\bfantastic\b/, /\bwonderful\b/, /\bawesome\b/, /\bsatisfied\b/, /\bsatisfactory\b/,
  /\bgreat\s*(?:job|service|experience|work)\b/, /\bgood\s*(?:job|service|experience|work|behavior|behaviour|app)\b/,
  /\bbest\s*(?:service|app)\b/, /\bvery\s*good\b/, /\btoo\s*good\b/, /\bvery\s*relaxing\b/, /(?:[-:]\s*good\b)/,
  /\bpolite\b/, /\bpunctual\b/, /\bon\s*time\b/, /\bswift\s*and\s*smooth\b/, /\bachha\s*kam\b/,
  /\bworth\s*the\s*money\b/, /\bhighly\s*recommend\b/, /\bfound\s*satisfactory\b/, /\bgood\s*start.?up\b/,
];

const NEGATIVE_CLAUSE_PATTERNS = [
  /\bterrible\b/, /\bworst\b/, /\bhorrible\b/, /\bpathetic\b/, /\buseless\b/, /\bbad\s*(?:experience|experiences|service|job|policy)\b/, /(?:[-:]\s*bad\b)/,
  /\bpoor\s*(?:quality|service|work|management)\b/, /\bun\s*happy\b/, /\bunhappy\b/, /\bdisappointed\b/, /\bdisappointing\b/, /\bfrustrat/,
  /\bscam\b/, /\bfraud\b/, /\bfruad\b/, /\bfroad\b/, /\bchor\b/, /\bloot/, /\bcheat/, /\bfooled\b/,
  /\bstolen\b/, /\bsteal\b/, /\brude\b/, /\bunprofessional\b/, /\buntrained\b/, /\bmanipulative\b/,
  /\bcancell?ed\b/, /\breschedul(?:ed|ing)\b/, /\bno.?show\b/, /\barrived\s*late\b/, /\bcame\s*late\b/,
  /\bdid\s*not\s*(?:fix|come|visit|arrive|resolve|refund)\b/, /\bdidn'?t\s*(?:fix|come|visit|arrive|resolve|refund)\b/, /\bdidn\s*come\b/,
  /\bnot\s*(?:cooling|working|clean|satisfied|happy|good|available|helpful|supportive|reliable|worth|up to the mark)\b/,
  /\bnever\s*(?:came|arrived|gave|resolved)\b/, /\bstopped\s*working\b/, /\bwaste\s*of\s*money\b/, /\bwest\s*of\s*money\b/,
  /\bovercharg/, /\bhidden\s*charge/, /\bcharged\s*extra\b/, /\bexorbitant\b/, /\bno\s*(?:human|customer\s*care|response|reply)\b/,
  /\bmissing\b/, /\bincomplete\b/, /\bwrong\s*address\b/, /\bcomplicated\b/, /\bconfusing\b/,
  /\bkaam\s*theek\s*se\s*nahi\b/, /\bpareshan\b/, /\bbadduva\b/, /\bbura\s*kiya\b/, /\bdont\s*(?:get|buy|trust|use)\b/, /\bdon'?t\s*(?:buy|trust|download|use)\b/,
];

const NEGATION_PREFIX_RX = /\b(?:not|never|no|un|didn'?t|didn|didnt|did not|don'?t|dont|do not|cannot|can'?t|cant|hardly|barely)\s+(?:\w+\s+){0,2}$/i;

function evaluateClauseSentiment(clauseLower) {
  let hasPos = false;
  let hasNeg = false;

  for (const rx of NEGATIVE_CLAUSE_PATTERNS) {
    if (rx.test(clauseLower)) {
      hasNeg = true;
      break;
    }
  }

  for (const rx of POSITIVE_CLAUSE_PATTERNS) {
    const m = clauseLower.match(rx);
    if (m) {
      const idx = m.index || 0;
      const prefix = clauseLower.slice(Math.max(0, idx - 25), idx);
      if (NEGATION_PREFIX_RX.test(prefix)) {
        hasNeg = true;
      } else {
        hasPos = true;
      }
    }
  }

  return { hasPos, hasNeg };
}

export function classifySentimentContextual(text, rating = null, customerIntent = 'GENERAL_DISCUSSION') {
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase();

  // Split into clauses on sentence punctuation and contrast conjunctions (but, however, yet, although, though)
  const clauses = lower
    .split(/(?<=[.!?])\s+|\n+|,\s*(?:but|however|yet|although|though)\s+|\s+(?:but|however|yet|although|though)\s+/)
    .map(c => c.trim())
    .filter(Boolean);

  let posClauses = 0;
  let negClauses = 0;

  for (const clause of clauses) {
    const { hasPos, hasNeg } = evaluateClauseSentiment(clause);
    if (hasPos) posClauses++;
    if (hasNeg) negClauses++;
  }

  // Enquiries, promotions, spam, and irrelevant comments without evaluative customer praise/complaints are NEUTRAL
  if (
    ['PRICE_ENQUIRY', 'AVAILABILITY_ENQUIRY', 'SERVICE_ENQUIRY', 'PRODUCT_PROMOTION', 'SPAM', 'IRRELEVANT'].includes(customerIntent) &&
    negClauses === 0 &&
    posClauses === 0
  ) {
    return { sentiment: 'NEUTRAL', confidence: 0.85, posClauses, negClauses };
  }

  // Even if a service enquiry mentions "deep cleaning", it is still a NEUTRAL question unless it praises/complains
  if (['PRICE_ENQUIRY', 'AVAILABILITY_ENQUIRY', 'SERVICE_ENQUIRY', 'PRODUCT_PROMOTION', 'SPAM'].includes(customerIntent) && negClauses === 0) {
    return { sentiment: 'NEUTRAL', confidence: 0.85, posClauses, negClauses };
  }

  if (posClauses > 0 && negClauses > 0) {
    return { sentiment: 'MIXED', confidence: 0.82, posClauses, negClauses };
  }

  if (typeof rating === 'number' && rating > 0) {
    if (rating <= 2) {
      if (posClauses > 0) return { sentiment: 'MIXED', confidence: 0.8, posClauses, negClauses };
      return { sentiment: 'NEGATIVE', confidence: 0.88, posClauses, negClauses };
    }
    if (rating >= 4) {
      if (negClauses > 0 && posClauses === 0) return { sentiment: 'NEGATIVE', confidence: 0.8, posClauses, negClauses };
      if (negClauses > 0) return { sentiment: 'MIXED', confidence: 0.8, posClauses, negClauses };
      return { sentiment: 'POSITIVE', confidence: 0.88, posClauses, negClauses };
    }
    // 3-star rating
    if (negClauses > 0 && posClauses === 0) return { sentiment: 'NEGATIVE', confidence: 0.78, posClauses, negClauses };
    if (posClauses > 0 && negClauses === 0) return { sentiment: 'POSITIVE', confidence: 0.75, posClauses, negClauses };
    return { sentiment: 'NEUTRAL', confidence: 0.7, posClauses, negClauses };
  }

  if (negClauses > 0) {
    return { sentiment: 'NEGATIVE', confidence: Math.min(0.75 + negClauses * 0.05, 0.92), posClauses, negClauses };
  }
  if (posClauses > 0) {
    return { sentiment: 'POSITIVE', confidence: Math.min(0.75 + posClauses * 0.05, 0.92), posClauses, negClauses };
  }

  if (customerIntent === 'COMPLAINT') {
    return { sentiment: 'NEGATIVE', confidence: 0.78, posClauses, negClauses };
  }

  return { sentiment: 'NEUTRAL', confidence: 0.72, posClauses, negClauses };
}

const THEME_RULES = [
  {
    theme: 'Post-Service Quality & Rework',
    patterns: [/rework/, /not clean/, /incomplete/, /still leaking/, /still not cooling/, /broken again/, /warranty/, /follow.?up/, /poor quality/, /damaged/, /bad job/, /half.?done/],
  },
  {
    theme: 'Cancellation & Slot Reliability',
    patterns: [/cancel/, /reschedul/, /no.?show/, /didn'?t arrive/, /never showed/, /late/, /delay/, /slot/, /last minute/, /wait/],
  },
  {
    theme: 'Trust, Safety & Technician Verification',
    patterns: [/trust/, /safe/, /safety/, /verified/, /background/, /stranger/, /theft/, /harass/, /untrained/, /inexperienced/, /fake/, /fraud/, /scam/],
  },
  {
    theme: 'Customer Support & Resolution Friction',
    patterns: [/support/, /customer care/, /helpline/, /chatbot/, /bot/, /ticket/, /refund/, /no response/, /escalation/, /unresolved/, /automated reply/],
  },
  {
    theme: 'Billing Transparency & Surprise Add-ons',
    patterns: [/extra charge/, /hidden charge/, /overcharg/, /upsell/, /forced to buy/, /spare part/, /inflated/, /inspection fee/, /visiting charge/, /surge/, /bill/],
  },
  {
    theme: 'Local Provider & Community Alternatives',
    patterns: [/\blocal\b/, /\bneighbourhood\b/, /\bneighborhood\b/, /\bneighbours?\b/, /\bneighbors?\b/, /\bwhatsapp\b/, /\bsociety\b/, /\bwatchman\b/, /\blocal maid\b/, /\bfriends?\b/, /\bfamily\b/, /\boffline\b/, /\bregular plumber\b/, /\bregular electrician\b/],
  },
  {
    theme: 'Direct Technician Bypass (Off-Platform)',
    patterns: [/personal number/, /direct number/, /directly/, /outside the app/, /off.?platform/, /cash directly/, /asked for my number/],
  },
  {
    theme: 'Cross-Category & Service Discovery',
    patterns: [/other service/, /didn'?t know/, /did not know/, /also offer/, /multiple services/, /only use for/, /used only for/, /try other/],
  },
  {
    theme: 'Consistent Execution & Repeat Satisfaction',
    patterns: [/always book/, /regular/, /every time/, /multiple times/, /booked again/, /dependable/, /hassle.?free/, /peace of mind/, /punctual/, /hygienic/],
  },
  {
    theme: 'App Booking & UX Friction',
    patterns: [/app crash/, /bug/, /login/, /otp/, /payment fail/, /ui/, /interface/, /glitches/, /location/, /address/],
  },
];

function verifyVerbatimQuotes(originalText, candidateQuotes = []) {
  const lowerOriginal = originalText.toLowerCase();
  const verified = [];
  for (const q of candidateQuotes) {
    const clean = String(q || '').trim();
    if (clean.length < 8) continue;
    const idx = lowerOriginal.indexOf(clean.toLowerCase());
    if (idx !== -1) {
      verified.push(originalText.slice(idx, idx + clean.length));
    }
  }
  return [...new Set(verified)].slice(0, 4);
}

export function detectExplicitRepeatEvidence(originalText) {
  // STRICT RULE: Never infer repeat/non-repeat from sentiment, ratings, or assumptions.
  // Require explicit textual statements and return the exact verbatim supporting sentence.
  const sentences = String(originalText || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(s => s.length >= 6);

  const nonRepeatPatterns = [
    /\bnever\s+(?:ever\s+)?(?:book|booking|use|using|opt|opting)\s+(?:for\s+)?(?:urban\s*company|uc|them)?\s*again\b/i,
    /\b(?:won'?t|will\s+not|not\s+going\s+to)\s+(?:book|use)\s+(?:urban\s*company|uc|them)?\s*again\b/i,
    /\b(?:decided|planning|going)\s+to\s+(?:use|switch\s+to|find|try)\s+(?:another|other|local)\s*(?:service\s*provider|provider|salon|plumber|electrician|app)\b/i,
    /\bnow\s+it'?s\s+time\s+to\s+find\s+local\b/i,
    /\b(?:switched\s+to|moved\s+to|go\s+back\s+to|stick\s+to)\s+(?:a\s+|my\s+)?local\b/i,
    /\b(?:uninstalled|deleted\s+the\s+app|stopped\s+using\s+(?:urban\s*company|uc))\b/i,
    /\bnot\s+returning\b/i,
  ];

  // Check explicit non-repeat / churn first (overrides past usage if customer states they will not return)
  for (const s of sentences) {
    if (nonRepeatPatterns.some(rx => rx.test(s))) {
      return {
        repeat_booking_evidence: 'CONFIRMED_NON_REPEAT',
        repeat_booking_supporting_evidence: s,
      };
    }
  }
  // Check full text in case statement spans sentence punctuation
  if (nonRepeatPatterns.some(rx => rx.test(originalText))) {
    return {
      repeat_booking_evidence: 'CONFIRMED_NON_REPEAT',
      repeat_booking_supporting_evidence: String(originalText).slice(0, 220),
    };
  }

  const repeatPatterns = [
    /\bi\s+(?:have\s+)?booked\s+(?:urban\s*company|uc|them|it)?\s*again\b/i,
    /\bbooked\s+(?:urban\s*company|uc|them)\s+again\b/i,
    /\bi\s+(?:have\s+)?used\s+(?:urban\s*company|uc)\s+(?:twice|three\s+times|four\s+times|multiple\s+times|many\s+times|several\s+times|\d+\s+times)\b/i,
    /\b(?:am|was)\s+a\s+regular\s+(?:customer|user)\s+of\s+(?:urban\s*company|uc)\b/i,
    /\bi\s+have\s+been\s+using\s+(?:urban\s*company|uc)\s+for\b/i,
    /\bi\s+(?:booked|used)\s+(?:multiple\s+services|multiple\s+times|\d+\s+times)\b/i,
    /\b4\s+times\s+it\s+happened\b/i,
    /\bi\s+have\s+a\s+.*subscription\b/i,
    /\b(?:second|2nd|third|3rd)\s+time\s+(?:i\s+)?booked\b/i,
    /\btoday\s+again\s+.*booked\b/i,
    /\bbooked\s+(?:urban\s*company|uc)\s+for\s+(?:the\s+)?(?:second|2nd|third|3rd)\s+time\b/i,
  ];

  for (const s of sentences) {
    if (repeatPatterns.some(rx => rx.test(s))) {
      return {
        repeat_booking_evidence: 'CONFIRMED_REPEAT',
        repeat_booking_supporting_evidence: s,
      };
    }
  }

  return {
    repeat_booking_evidence: MISSING_FIELD_DEFAULTS.REPEAT_EVIDENCE,
    repeat_booking_supporting_evidence: null,
  };
}

function detectAlternativeProvider(lowerText) {
  const signals = [];
  if (/\b(local|neighbourhood|neighborhood|nearby shop|street|local plumber|local electrician|local mechanic|local salon|parlour|parlor)\b/.test(lowerText)) {
    signals.push('local_provider');
  }
  if (/\b(neighbour|neighbor|friend|family|relative|colleague|word of mouth|recommend)\b/.test(lowerText)) {
    signals.push('neighbour_friend_referral');
  }
  if (/\b(whatsapp|society group|rwa|apartment group|mygate|nobrokerhood)\b/.test(lowerText)) {
    signals.push('whatsapp_group');
  }
  if (/\b(yes madam|yesmadam|nobroker|justdial|sulekha|mr right|snabbit|pronto|housejoy|bro4u)\b/.test(lowerText)) {
    signals.push('competitor_app');
  }
  if (/\b(personal number|direct number|booked directly|outside app|off platform|without app)\b/.test(lowerText)) {
    signals.push('direct_technician_bypass');
  }
  if (/\b(diy|myself|self|youtube tutorial)\b/.test(lowerText)) {
    signals.push('self_diy');
  }
  return signals.length > 0 ? signals.join(', ') : MISSING_FIELD_DEFAULTS.TEXT_FIELD;
}

function mapResearchQuestions(lowerText, repeatEvidence, altBehaviour, themes) {
  const mapped = new Set();
  if (/\b(expect|warranty|follow.?up|after service|post.?service|clean up|rework|guarantee|support)\b/.test(lowerText) || themes.includes('Post-Service Quality & Rework')) {
    mapped.add('RQ1');
  }
  if (/\b(need|breakdown|broken|summer|festival|moving|leak|emergency|urgent|annual|maintenance|notice)\b/.test(lowerText)) {
    mapped.add('RQ2');
  }
  if (repeatEvidence === 'CONFIRMED_REPEAT' || themes.includes('Consistent Execution & Repeat Satisfaction')) {
    mapped.add('RQ3');
  }
  if (repeatEvidence === 'CONFIRMED_NON_REPEAT') {
    mapped.add('RQ4');
  }
  if (altBehaviour !== MISSING_FIELD_DEFAULTS.TEXT_FIELD && altBehaviour !== 'UNKNOWN') {
    mapped.add('RQ5');
  }
  if (altBehaviour.includes('local_provider')) mapped.add('RQ6');
  if (altBehaviour.includes('neighbour_friend_referral')) mapped.add('RQ7');
  if (altBehaviour.includes('whatsapp_group')) mapped.add('RQ8');
  if (themes.includes('Cross-Category & Service Discovery')) {
    mapped.add('RQ9');
  }
  if (/\b(wish|should have|need an option|missing|no option|unmet|why doesn'?t uc|can'?t find)\b/.test(lowerText)) {
    mapped.add('RQ10');
  }
  return Array.from(mapped);
}

/**
 * Deterministic evidence-first extraction (transparent baseline / fallback).
 */
export function analyzeRecordDeterministic(record) {
  const text = String(record.original_text || '');
  const lower = text.toLowerCase();

  // 1. Customer Intent, Service Category, Feedback Topic & City
  const ctx = {
    title: record.metadata?.title,
    videoTitle: record.metadata?.video_title,
    subreddit: record.metadata?.subreddit,
    rating: typeof record.rating === 'number' ? record.rating : (record.rating ? Number(record.rating) || null : null),
    sourcePlatform: record.source_platform,
  };
  const customerIntent = classifyCustomerIntent(text, ctx);
  ctx.customerIntent = customerIntent;

  // 2. Context-aware Sentiment (never used to infer repeat booking!)
  const sentRes = classifySentimentContextual(text, ctx.rating, customerIntent);
  const sentiment = sentRes.sentiment;
  const confidence = sentRes.confidence;

  const explicitSourceCategory = record.metadata?.explicit_category || null;
  const catInfo = detectServiceCategory(text, explicitSourceCategory, ctx);
  const explicitSourceTopic = record.metadata?.explicit_topic || null;
  const topicInfo = classifyFeedbackTopic(text, explicitSourceTopic, ctx);
  const city = (record.city && record.city !== 'UNKNOWN' && record.city !== MISSING_FIELD_DEFAULTS.CITY)
    ? record.city
    : detectCity(text);

  // 3. Behavioural Themes
  const matchedThemes = [];
  for (const rule of THEME_RULES) {
    if (rule.patterns.some(rx => rx.test(lower))) {
      matchedThemes.push(rule.theme);
    }
  }
  const primaryTheme = matchedThemes[0] || 'General Customer Experience';

  // 4. Explicit Repeat Evidence (with verbatim supporting quote) & Alternative Provider Behaviour
  const repeatResult = detectExplicitRepeatEvidence(text);
  const repeatBookingEvidence = repeatResult.repeat_booking_evidence;
  const repeatSupportingEvidence = repeatResult.repeat_booking_supporting_evidence;
  const alternativeProviderBehaviour = detectAlternativeProvider(lower);

  // 5. Sentences -> Supporting Evidence, Expectations, Needs, Problems
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(s => s.length >= 12);

  const supportingEvidence = [];
  let customerExpectation = MISSING_FIELD_DEFAULTS.TEXT_FIELD;
  let customerNeed = MISSING_FIELD_DEFAULTS.TEXT_FIELD;
  let customerProblem = MISSING_FIELD_DEFAULTS.CUSTOMER_PROBLEM;

  const isNonCustomerNoise = ['SPAM', 'IRRELEVANT', 'PRODUCT_PROMOTION', 'SERVICE_PROVIDER_PROMOTION'].includes(customerIntent);

  for (const s of sentences) {
    const sl = s.toLowerCase();
    if (
      !isNonCustomerNoise &&
      customerExpectation === MISSING_FIELD_DEFAULTS.TEXT_FIELD &&
      /\b(expect|expected|should|supposed to|promised|guarantee|warranty|on time|punctual|transparent|clean up)\b/.test(sl)
    ) {
      customerExpectation = s.slice(0, 180);
      supportingEvidence.push(s);
    }

    if (
      !isNonCustomerNoise &&
      customerProblem === MISSING_FIELD_DEFAULTS.CUSTOMER_PROBLEM &&
      (NEGATIVE_CLAUSE_PATTERNS.some(rx => rx.test(sl)) ||
        /\b(not cooling|still leaking|didn'?t come|didn\s*come|never came|no human|only ai|wrong address|not available|slots? (?:are )?full|charged extra|hidden charge|not working|stopped working|unable to|failed to|problem|issue|stuck|expired|incomplete|steal|stolen)\b/.test(sl))
    ) {
      customerProblem = s.slice(0, 200);
      supportingEvidence.push(s);
    }

    if (
      !isNonCustomerNoise &&
      customerNeed === MISSING_FIELD_DEFAULTS.TEXT_FIELD &&
      /\b(need|needed|want|wanted|looking for|required|fix|repair|clean|issue|problem)\b/.test(sl)
    ) {
      customerNeed = s.slice(0, 180);
      supportingEvidence.push(s);
    } else if (
      NEGATIVE_CLAUSE_PATTERNS.some(rx => rx.test(sl)) ||
      /\b(booked again|never again|local|whatsapp|neighbour|didn'?t know|other service)\b/.test(sl)
    ) {
      supportingEvidence.push(s);
    }
  }

  if (
    !isNonCustomerNoise &&
    customerProblem === MISSING_FIELD_DEFAULTS.CUSTOMER_PROBLEM &&
    (sentiment === 'NEGATIVE' || sentiment === 'MIXED') &&
    sentences.length > 0
  ) {
    customerProblem = sentences[0].slice(0, 200);
  }

  if (supportingEvidence.length === 0 && sentences.length > 0) {
    supportingEvidence.push(sentences[0].slice(0, 220));
  }

  const verifiedQuotes = verifyVerbatimQuotes(text, supportingEvidence);
  const researchQuestionsMapped = mapResearchQuestions(lower, repeatBookingEvidence, alternativeProviderBehaviour, matchedThemes);

  const contradictionSignal =
    sentiment === 'MIXED' ||
    (sentRes.posClauses > 0 && sentRes.negClauses > 0) ||
    (typeof ctx.rating === 'number' && ctx.rating >= 4 && sentRes.negClauses > 0) ||
    (typeof ctx.rating === 'number' && ctx.rating <= 2 && sentRes.posClauses > 0);

  return {
    ...record,
    publication_date: (!record.publication_date || record.publication_date === 'UNKNOWN') ? 'Not stated' : record.publication_date,
    customer_intent: customerIntent,
    service_category: catInfo.service_category,
    best_predicted_category: catInfo.best_predicted_category,
    category_confidence: catInfo.category_confidence,
    category_classification_reason: catInfo.category_classification_reason,
    secondary_categories: catInfo.secondary_categories || [],
    feedback_topic: topicInfo.feedback_topic,
    feedback_topics: topicInfo.feedback_topics,
    topic_confidence: topicInfo.topic_confidence,
    topic_classification_reason: topicInfo.topic_classification_reason,
    excluded_cohort: catInfo.excluded_cohort,
    exclusion_reason: catInfo.exclusion_reason,
    city,
    sentiment,
    customer_problem: customerProblem,
    customer_expectation: customerExpectation,
    customer_need: customerNeed,
    behavioural_theme: primaryTheme,
    behavioural_themes: matchedThemes.length > 0 ? matchedThemes : [primaryTheme],
    alternative_provider_behaviour: alternativeProviderBehaviour,
    repeat_booking_evidence: repeatBookingEvidence,
    repeat_booking_supporting_evidence: repeatSupportingEvidence,
    ai_confidence: Number(confidence.toFixed(2)),
    supporting_evidence: verifiedQuotes,
    research_questions_mapped: researchQuestionsMapped,
    analysis_metadata: {
      provider: 'deterministic',
      model: 'uc_rule_engine_v4',
      analyzed_at: new Date().toISOString(),
      fact_summary: `Verbatim record from ${record.source_platform} (${record.data_classification}, intent=${customerIntent})${![MISSING_FIELD_DEFAULTS.SERVICE_CATEGORY, MISSING_FIELD_DEFAULTS.PLATFORM_WIDE_CATEGORY].includes(catInfo.service_category) ? ` mentioning ${catInfo.service_category}` : ''}.`,
      interpretation_note: repeatBookingEvidence === MISSING_FIELD_DEFAULTS.REPEAT_EVIDENCE
        ? 'No explicit repeat-booking statement found in the customer text.'
        : `Explicit textual evidence classified as ${repeatBookingEvidence}: "${repeatSupportingEvidence || ''}".`,
      contradiction_signal: contradictionSignal,
    },
  };
}

const SEMANTIC_CLASSIFICATION_PROMPT = `You are a Principal UX & Consumer Growth Research Analyst investigating Urban Company 90-day repeat booking behaviour in India.

STRICT GROUNDING RULES:
1. Independently classify ONLY what is explicitly evidenced in original_text (and review_title ONLY when source_platform is an app store review, NEVER assign a service category from a YouTube video title!). Do NOT hallucinate or infer unstated facts.
2. NEVER output "UNKNOWN" or "NEEDS_REVIEW". Use explicit missing-information values:
   - service_category: "Unspecified Service Category" when text does not establish a specific service OR is general platform-wide ("General / Platform-wide Feedback" when discussing UC app/support/chatbot/payments/platform across services).
   - city: "Not mentioned" when no city or town is explicitly stated in original_text.
   - repeat_booking_evidence: "NO_EXPLICIT_REPEAT_EVIDENCE" when no explicit repeat/non-repeat statement exists.
   - customer_problem: "No specific problem stated" when no problem is described.
   - customer_expectation / customer_need / alternative_provider_behaviour: "Not stated" when absent.
3. SENTIMENT RULES:
   - Use ONLY: "POSITIVE", "NEGATIVE", "NEUTRAL", "MIXED".
   - Enquiries/questions without praise or complaints ("How much will they charge?", "Is this service available in London?") MUST be "NEUTRAL".
   - Conflicting positive + negative feedback clauses ("The cleaning was excellent, but the professional arrived late.") MUST be "MIXED".
4. CUSTOMER INTENT RULES:
   - Use ONLY: "SERVICE_EXPERIENCE", "SERVICE_ENQUIRY", "AVAILABILITY_ENQUIRY", "PRICE_ENQUIRY", "COMPLAINT", "SUGGESTION", "APP_FEEDBACK", "CUSTOMER_SUPPORT_REQUEST", "SERVICE_PROVIDER_PROMOTION", "PRODUCT_PROMOTION", "GENERAL_DISCUSSION", "SPAM", "IRRELEVANT".
   - Self-promotions ("I am also a carpenter in Hyderabad") -> "SERVICE_PROVIDER_PROMOTION". Affiliate/shopping links -> "PRODUCT_PROMOTION". Job-seeker/off-topic -> "IRRELEVANT".
   - Editorial/news/IPO articles -> "GENERAL_DISCUSSION". Feature/city requests -> "SUGGESTION". Pure app UX praise/bug -> "APP_FEEDBACK". Help/refund/ticket requests -> "CUSTOMER_SUPPORT_REQUEST".
5. SERVICE CATEGORY & COHORT RULES:
   - Use ONLY: "Cleaning Services", "AC Servicing & Repair", "Plumbing", "Electrical Services", "Appliance Repair", "Salon & Beauty Services", "Pest Control", "Other Core Services", "InstaHelp (Excluded)", "General / Platform-wide Feedback", "Unspecified Service Category".
   - If the comment is SPAM, IRRELEVANT, PRODUCT_PROMOTION, or SERVICE_PROVIDER_PROMOTION, set service_category to "Unspecified Service Category".
   - A generic question without a specific service vertical must be "Unspecified Service Category", NEVER forced into Cleaning Services.
6. REPEAT BOOKING EVIDENCE RULES:
   - NEVER infer repeat behaviour from sentiment, ratings, positive praise, or general statements of having used UC before without repeat frequency/rebooking evidence.
   - Use "CONFIRMED_REPEAT" ONLY when explicit repeat usage is stated by the author (e.g. "booked Urban Company again last week", "used 3 times", "regular customer", "booked multiple services").
   - Use "CONFIRMED_NON_REPEAT" ONLY when the author explicitly states they will not book/return or have decided/switched to another provider (e.g. "I will never book Urban Company again", "I have decided to use another service provider instead"). Do NOT mark mere third-party advice ("stay away", "don't buy") as CONFIRMED_NON_REPEAT unless the author explicitly states they won't return or are switching.
   - Otherwise use "NO_EXPLICIT_REPEAT_EVIDENCE".
   - Copy the exact verbatim substring from original_text supporting CONFIRMED_REPEAT / CONFIRMED_NON_REPEAT into repeat_booking_supporting_evidence (or null when NO_EXPLICIT_REPEAT_EVIDENCE).
7. FEEDBACK TOPIC RULES:
   - Use ONLY: "App Experience & Usability", "Booking & Scheduling", "Payment & Refunds", "Pricing & Charges", "Customer Support", "Professional Behaviour", "Service Quality", "Trust & Safety", "Cancellation & Rescheduling", "Availability & Coverage", "AI Chatbot", "Wallet & Account", "General Customer Experience", "Other Relevant Feedback", "Promotional Content", "Spam / Irrelevant Content".
8. CITY RULES:
   - Extract city ONLY if explicitly written in original_text (otherwise "Not mentioned").
9. VERBATIM QUOTES: supporting_evidence MUST be exact substrings copied from original_text.

Return ONLY valid JSON matching the requested schema.`;

const RECORD_JSON_KEYS_SPEC = `{
  "record_id": string,
  "sentiment": "POSITIVE"|"NEGATIVE"|"NEUTRAL"|"MIXED",
  "customer_intent": "SERVICE_EXPERIENCE"|"SERVICE_ENQUIRY"|"AVAILABILITY_ENQUIRY"|"PRICE_ENQUIRY"|"COMPLAINT"|"SUGGESTION"|"APP_FEEDBACK"|"CUSTOMER_SUPPORT_REQUEST"|"SERVICE_PROVIDER_PROMOTION"|"PRODUCT_PROMOTION"|"GENERAL_DISCUSSION"|"SPAM"|"IRRELEVANT",
  "service_category": "Cleaning Services"|"AC Servicing & Repair"|"Plumbing"|"Electrical Services"|"Appliance Repair"|"Salon & Beauty Services"|"Pest Control"|"Other Core Services"|"InstaHelp (Excluded)"|"General / Platform-wide Feedback"|"Unspecified Service Category",
  "best_predicted_category": string,
  "category_classification_reason": string,
  "feedback_topic": "App Experience & Usability"|"Booking & Scheduling"|"Payment & Refunds"|"Pricing & Charges"|"Customer Support"|"Professional Behaviour"|"Service Quality"|"Trust & Safety"|"Cancellation & Rescheduling"|"Availability & Coverage"|"AI Chatbot"|"Wallet & Account"|"General Customer Experience"|"Other Relevant Feedback"|"Promotional Content"|"Spam / Irrelevant Content",
  "topic_classification_reason": string,
  "city": string|"Not mentioned",
  "customer_problem": string|"No specific problem stated",
  "customer_expectation": string|"Not stated",
  "customer_need": string|"Not stated",
  "behavioural_theme": string,
  "behavioural_themes": string[],
  "alternative_provider_behaviour": string|"Not stated",
  "repeat_booking_evidence": "CONFIRMED_REPEAT"|"CONFIRMED_NON_REPEAT"|"NO_EXPLICIT_REPEAT_EVIDENCE",
  "repeat_booking_supporting_evidence": string|null,
  "supporting_evidence": string[],
  "research_questions_mapped": string[],
  "fact_summary": string,
  "interpretation_note": string,
  "contradiction_signal": boolean,
  "confidence": number
}`;

function sanitizeMissingText(val, fallback) {
  const s = String(val || '').trim();
  if (!s || s.toUpperCase() === 'UNKNOWN' || s.toUpperCase() === 'NEEDS_REVIEW' || s.toLowerCase() === 'needs review') {
    return fallback;
  }
  return s;
}

function validateLlmCity(originalText, llmCity, baselineCity) {
  const clean = String(llmCity || '').trim();
  if (!clean || clean.toUpperCase() === 'UNKNOWN' || clean.toLowerCase() === 'not mentioned') {
    return MISSING_FIELD_DEFAULTS.CITY;
  }
  if (baselineCity && baselineCity !== 'UNKNOWN' && baselineCity !== MISSING_FIELD_DEFAULTS.CITY) {
    return baselineCity;
  }
  if (originalText.toLowerCase().includes(clean.toLowerCase())) {
    const redetected = detectCity(originalText);
    return redetected !== MISSING_FIELD_DEFAULTS.CITY ? redetected : clean;
  }
  return MISSING_FIELD_DEFAULTS.CITY;
}

function applyLlmPredictionToRecord(record, baseline, d, llmRes) {
  const normalizedSent = String(d?.sentiment || '').toUpperCase();
  const validSentiment = SENTIMENT_VALUES.includes(normalizedSent) ? normalizedSent : baseline.sentiment;
  const validIntent = CUSTOMER_INTENTS.includes(d?.customer_intent) ? d.customer_intent : baseline.customer_intent;
  const isNonCustomerNoise = ['SPAM', 'IRRELEVANT', 'PRODUCT_PROMOTION', 'SERVICE_PROVIDER_PROMOTION'].includes(validIntent);

  // Enforce InstaHelp exclusion & non-customer-noise rules regardless of LLM output
  const catCheck = detectServiceCategory(record.original_text, null, {
    title: record.metadata?.title,
    videoTitle: record.metadata?.video_title,
    subreddit: record.metadata?.subreddit,
    sourcePlatform: record.source_platform,
    customerIntent: validIntent,
  });

  const allowedCategories = new Set([
    ...CORE_SERVICE_CATEGORIES,
    EXCLUDED_COHORT_CATEGORY,
    MISSING_FIELD_DEFAULTS.PLATFORM_WIDE_CATEGORY,
    MISSING_FIELD_DEFAULTS.SERVICE_CATEGORY,
  ]);
  const llmCatNormalized = normalizeServiceCategory(d?.service_category);
  let finalCategory = allowedCategories.has(llmCatNormalized) ? llmCatNormalized : baseline.service_category;

  if (catCheck.excluded_cohort) {
    finalCategory = EXCLUDED_COHORT_CATEGORY;
  } else if (isNonCustomerNoise) {
    finalCategory = MISSING_FIELD_DEFAULTS.SERVICE_CATEGORY;
  }

  let validTopic = d?.feedback_topic ? normalizeFeedbackTopic(d.feedback_topic) : baseline.feedback_topic;
  if (!FEEDBACK_TOPICS.includes(validTopic)) {
    validTopic = baseline.feedback_topic;
  }
  if (['PRODUCT_PROMOTION', 'SERVICE_PROVIDER_PROMOTION'].includes(validIntent)) {
    validTopic = 'Promotional Content';
  } else if (['SPAM', 'IRRELEVANT'].includes(validIntent)) {
    validTopic = 'Spam / Irrelevant Content';
  }

  const verifiedQuotes = verifyVerbatimQuotes(
    record.original_text,
    Array.isArray(d?.supporting_evidence) ? d.supporting_evidence : []
  );

  // Repeat evidence requires verbatim text verification inside original_text AND substantive repeat/churn evidence
  let repeatEvidence = MISSING_FIELD_DEFAULTS.REPEAT_EVIDENCE;
  let repeatQuote = null;
  if (d?.repeat_booking_evidence === 'CONFIRMED_REPEAT' || d?.repeat_booking_evidence === 'CONFIRMED_NON_REPEAT') {
    const candidateQuote = verifyVerbatimQuotes(
      record.original_text,
      d.repeat_booking_supporting_evidence ? [d.repeat_booking_supporting_evidence] : []
    )[0];
    const isWeakShortQuote =
      candidateQuote &&
      candidateQuote.length < 15 &&
      !/\b(?:twice|3\s*times|\d+\s*times|never\s+again|won'?t\s+book)\b/i.test(candidateQuote);
    const isProductOwnershipNotServiceRepeat =
      d.repeat_booking_evidence === 'CONFIRMED_REPEAT' &&
      candidateQuote &&
      /\busing\s+(?:the\s+)?(?:urban\s*company\s*)?(?:native\s+)?water\s*purifier\b/i.test(candidateQuote);

    if (candidateQuote && !isWeakShortQuote && !isProductOwnershipNotServiceRepeat && !isNonCustomerNoise) {
      repeatEvidence = d.repeat_booking_evidence;
      repeatQuote = candidateQuote;
    } else if (
      baseline.repeat_booking_evidence === d.repeat_booking_evidence &&
      baseline.repeat_booking_supporting_evidence
    ) {
      repeatEvidence = baseline.repeat_booking_evidence;
      repeatQuote = baseline.repeat_booking_supporting_evidence;
    }
  } else if (
    d?.repeat_booking_evidence === 'NO_EXPLICIT_REPEAT_EVIDENCE' ||
    d?.repeat_booking_evidence === 'UNKNOWN'
  ) {
    repeatEvidence = MISSING_FIELD_DEFAULTS.REPEAT_EVIDENCE;
    repeatQuote = null;
  } else {
    repeatEvidence = baseline.repeat_booking_evidence;
    repeatQuote = baseline.repeat_booking_supporting_evidence;
  }

  const city = validateLlmCity(record.original_text, d?.city, baseline.city);
  const confidence = typeof d?.confidence === 'number'
    ? Math.max(0, Math.min(1, Number(d.confidence.toFixed(2))))
    : baseline.ai_confidence;

  return {
    ...baseline,
    customer_intent: validIntent,
    service_category: finalCategory,
    best_predicted_category: normalizeServiceCategory(d?.best_predicted_category || catCheck.best_predicted_category),
    category_confidence: confidence,
    category_classification_reason: d?.category_classification_reason || catCheck.category_classification_reason,
    feedback_topic: validTopic,
    feedback_topics: [validTopic],
    topic_confidence: confidence,
    topic_classification_reason: d?.topic_classification_reason || baseline.topic_classification_reason,
    excluded_cohort: finalCategory === EXCLUDED_COHORT_CATEGORY,
    exclusion_reason: finalCategory === EXCLUDED_COHORT_CATEGORY
      ? (catCheck.exclusion_reason || 'InstaHelp is excluded from the 90-day core repeat-booking metric cohort per research scope.')
      : null,
    city,
    sentiment: validSentiment,
    customer_problem: isNonCustomerNoise
      ? MISSING_FIELD_DEFAULTS.CUSTOMER_PROBLEM
      : sanitizeMissingText(d?.customer_problem, MISSING_FIELD_DEFAULTS.CUSTOMER_PROBLEM),
    customer_expectation: isNonCustomerNoise
      ? MISSING_FIELD_DEFAULTS.TEXT_FIELD
      : sanitizeMissingText(d?.customer_expectation, MISSING_FIELD_DEFAULTS.TEXT_FIELD),
    customer_need: isNonCustomerNoise
      ? MISSING_FIELD_DEFAULTS.TEXT_FIELD
      : sanitizeMissingText(d?.customer_need, MISSING_FIELD_DEFAULTS.TEXT_FIELD),
    behavioural_theme: sanitizeMissingText(d?.behavioural_theme, baseline.behavioural_theme),
    behavioural_themes: Array.isArray(d?.behavioural_themes) && d.behavioural_themes.length > 0
      ? d.behavioural_themes.map(t => sanitizeMissingText(t, 'General Customer Experience'))
      : baseline.behavioural_themes,
    alternative_provider_behaviour: sanitizeMissingText(d?.alternative_provider_behaviour, MISSING_FIELD_DEFAULTS.TEXT_FIELD),
    repeat_booking_evidence: repeatEvidence,
    repeat_booking_supporting_evidence: repeatEvidence === MISSING_FIELD_DEFAULTS.REPEAT_EVIDENCE ? null : repeatQuote,
    ai_confidence: confidence,
    supporting_evidence: verifiedQuotes.length > 0 ? verifiedQuotes : baseline.supporting_evidence,
    research_questions_mapped: Array.isArray(d?.research_questions_mapped)
      ? d.research_questions_mapped
      : baseline.research_questions_mapped,
    analysis_metadata: {
      provider: llmRes.provider,
      model: llmRes.model,
      analyzed_at: new Date().toISOString(),
      fact_summary: sanitizeMissingText(d?.fact_summary, baseline.analysis_metadata.fact_summary),
      interpretation_note: sanitizeMissingText(d?.interpretation_note, baseline.analysis_metadata.interpretation_note),
      contradiction_signal: Boolean(d?.contradiction_signal),
    },
  };
}

/**
 * Analyzes a single record using configured LLM (Gemini primary) if enabled,
 * falling back cleanly to deterministic engine with recorded failure reason.
 */
export async function analyzeRecord(record, { useLlm = true } = {}) {
  const baseline = analyzeRecordDeterministic(record);
  if (!useLlm) return baseline;

  const userPrompt = `Analyze this single record and return one JSON object matching:\n${RECORD_JSON_KEYS_SPEC}\n\nInput:\n${JSON.stringify({
    record_id: record.record_id,
    source_platform: record.source_platform,
    rating: record.rating ?? null,
    review_title: record.source_platform !== 'youtube' ? (record.metadata?.title || null) : null,
    original_text: record.original_text,
  })}`;

  const llmRes = await callConfiguredLlm({
    systemPrompt: SEMANTIC_CLASSIFICATION_PROMPT,
    userPrompt,
    expectJson: true,
  });
  const unwrappedSingle = Array.isArray(llmRes.data)
    ? llmRes.data[0]
    : (llmRes.data?.record || llmRes.data);
  if (!llmRes.ok || !unwrappedSingle || typeof unwrappedSingle !== 'object' || Array.isArray(unwrappedSingle)) {
    return {
      ...baseline,
      analysis_metadata: {
        ...baseline.analysis_metadata,
        provider: 'deterministic',
        llm_attempted_provider: llmRes.provider || 'gemini',
        llm_attempted_model: llmRes.model || null,
        llm_fallback_reason: llmRes.error || 'LLM returned unusable response',
      },
    };
  }

  return applyLlmPredictionToRecord(record, baseline, unwrappedSingle, llmRes);
}

function buildCharBudgetChunks(records, maxItems = 12, maxChars = 7500) {
  const chunks = [];
  let current = [];
  let chars = 0;

  for (const r of records) {
    const len = String(r.original_text || '').length;
    if (current.length > 0 && (current.length >= maxItems || chars + len > maxChars)) {
      chunks.push(current);
      current = [];
      chars = 0;
    }
    current.push(r);
    chars += len;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * Routes all eligible records through configured LLM in size-controlled batches
 * with single-record retry fallback and deterministic error logging on failure.
 */
export async function analyzeBatch(records, { useLlm = true, maxLlmRecords = Infinity } = {}) {
  if (!Array.isArray(records) || records.length === 0) return [];

  if (!useLlm || maxLlmRecords <= 0) {
    return records.map(r => analyzeRecordDeterministic(r));
  }

  const llmEligible = Number.isFinite(maxLlmRecords) ? records.slice(0, maxLlmRecords) : records;
  const remainder = Number.isFinite(maxLlmRecords) ? records.slice(maxLlmRecords) : [];

  const resultMap = new Map();
  const chunks = buildCharBudgetChunks(llmEligible, 12, 7500);
  const CONCURRENCY = 2;

  const processChunk = async (chunk) => {
    const payload = chunk.map(r => ({
      record_id: r.record_id,
      source_platform: r.source_platform,
      rating: r.rating ?? null,
      review_title: r.source_platform !== 'youtube' ? (r.metadata?.title || null) : null,
      original_text: String(r.original_text || '').slice(0, 2800),
    }));

    const userPrompt = `Analyze ALL ${chunk.length} input records independently.
Return a JSON array of ${chunk.length} objects matching this schema (preserve exact "record_id" for each item):\n${RECORD_JSON_KEYS_SPEC}\n\nInputs:\n${JSON.stringify(payload)}`;

    const llmRes = await callConfiguredLlm({
      systemPrompt: SEMANTIC_CLASSIFICATION_PROMPT,
      userPrompt,
      expectJson: true,
      timeoutMs: 45000,
    });

    const llmItems = Array.isArray(llmRes.data)
      ? llmRes.data
      : (llmRes.data?.records || llmRes.data?.results || llmRes.data?.items || null);

    if (llmRes.ok && Array.isArray(llmItems)) {
      const byId = new Map(llmItems.filter(x => x?.record_id).map(x => [x.record_id, x]));
      for (const rec of chunk) {
        const baseline = analyzeRecordDeterministic(rec);
        const item = byId.get(rec.record_id);
        if (item) {
          resultMap.set(rec.record_id, applyLlmPredictionToRecord(rec, baseline, item, llmRes));
        } else {
          // Single-record retry if omitted from batch output
          resultMap.set(rec.record_id, await analyzeRecord(rec, { useLlm: true }));
        }
      }
      return;
    }

    // If chunk failed even after transient retries: if chunk size > 1 and not a permanent config/auth error,
    // fall back to deterministic only for failed records while surfacing exact failure reason
    for (const rec of chunk) {
      if (llmRes.error && /401|403|404|not configured/i.test(llmRes.error)) {
        const baseline = analyzeRecordDeterministic(rec);
        resultMap.set(rec.record_id, {
          ...baseline,
          analysis_metadata: {
            ...baseline.analysis_metadata,
            provider: 'deterministic',
            llm_attempted_provider: llmRes.provider || 'gemini',
            llm_attempted_model: llmRes.model || null,
            llm_fallback_reason: llmRes.error,
          },
        });
      } else {
        resultMap.set(rec.record_id, await analyzeRecord(rec, { useLlm: true }));
      }
    }
  };

  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    const wave = chunks.slice(i, i + CONCURRENCY);
    await Promise.all(wave.map(chunk => processChunk(chunk)));
  }

  for (const rec of remainder) {
    resultMap.set(rec.record_id, analyzeRecordDeterministic(rec));
  }

  return records.map(r => resultMap.get(r.record_id) || analyzeRecordDeterministic(r));
}

/**
 * Builds Dimensions A-J, Theme Clusters, Cohort Comparison, Contradictory Evidence, and RQ1-RQ10 Coverage.
 * Unifies Public Customer Feedback, Customer Interviews, and Survey Responses while preserving source boundaries,
 * distinguishing unique participants/respondents from Q&A record counts, and keeping Industry Articles separate.
 */
export function synthesizeBehaviourInsights(allRecords) {
  const enrichedAll = (allRecords || []).map(enrichRecordEvidence);
  const excludedRecords = enrichedAll.filter(r => r.excluded_cohort);
  const coreRecords = enrichedAll.filter(r => !r.excluded_cohort);
  const industryArticles = coreRecords.filter(r => r.evidence_type === 'industry_research');
  const customerRecords = coreRecords.filter(
    r => r.evidence_type !== 'industry_research' && !NON_CUSTOMER_INTENTS.has(r.customer_intent)
  );

  const buildEvidenceList = (subset) =>
    subset.slice(0, 6).map(r => ({
      record_id: r.record_id,
      quote: r.supporting_evidence?.[0] || r.original_text.slice(0, 220),
      source_platform: r.source_platform,
      evidence_type: r.evidence_type,
      evidence_label: r.evidence_label,
      user_number: r.user_number || null,
      customer_cohort: r.customer_cohort || r.customer_cohort_normalized || null,
      survey_name: r.survey_name || null,
      is_synthetic_test: Boolean(r.is_synthetic_test),
      original_source_url: r.original_source_url || null,
      publication_date: r.publication_date,
      service_category: r.service_category,
      data_classification: r.data_classification,
      sentiment: r.sentiment,
    }));

  const avgConfidence = (subset) => {
    const vals = subset.map(r => r.ai_confidence).filter(v => typeof v === 'number');
    if (vals.length === 0) return 0;
    return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
  };

  const isPresent = (val, sentinel) => Boolean(val && val !== 'UNKNOWN' && val !== 'NEEDS_REVIEW' && val !== sentinel);

  const buildCohortSplit = (subset) => ({
    repeat_records: subset.filter(r => r.customer_cohort_normalized === 'Repeat').length,
    non_repeat_records: subset.filter(r => r.customer_cohort_normalized === 'Non-repeat').length,
    no_explicit_records: subset.filter(r => r.customer_cohort_normalized === 'No explicit repeat evidence').length,
    repeat_participants: countUniqueParticipants(subset.filter(r => r.customer_cohort_normalized === 'Repeat')),
    non_repeat_participants: countUniqueParticipants(subset.filter(r => r.customer_cohort_normalized === 'Non-repeat')),
  });

  // Dimension matchers A..J
  const dimensionMatchers = {
    A: r => isPresent(r.customer_need, MISSING_FIELD_DEFAULTS.TEXT_FIELD) || (r.behavioural_themes || []).includes('Post-Service Quality & Rework'),
    B: r => isPresent(r.customer_expectation, MISSING_FIELD_DEFAULTS.TEXT_FIELD) || (r.research_questions_mapped || []).includes('RQ1'),
    C: r => r.customer_cohort_normalized === 'Repeat' || r.repeat_booking_evidence === 'CONFIRMED_REPEAT' || r.repeat_booking_evidence === 'REPEAT_CONFIRMED' || (r.behavioural_themes || []).includes('Consistent Execution & Repeat Satisfaction'),
    D: r => r.customer_cohort_normalized === 'Non-repeat' || r.repeat_booking_evidence === 'CONFIRMED_NON_REPEAT' || r.repeat_booking_evidence === 'NON_REPEAT_CONFIRMED' || r.repeat_booking_evidence === 'SWITCHED_TO_ALTERNATIVE',
    E: r => (r.behavioural_themes || []).includes('Trust, Safety & Technician Verification') || (r.behavioural_themes || []).includes('Billing Transparency & Surprise Add-ons'),
    F: r => (r.behavioural_themes || []).includes('Cross-Category & Service Discovery'),
    G: r => String(r.alternative_provider_behaviour || '').includes('local_provider') || String(r.alternative_provider_behaviour || '').includes('neighbour'),
    H: r => String(r.alternative_provider_behaviour || '').includes('whatsapp') || (r.behavioural_themes || []).includes('Direct Technician Bypass (Off-Platform)'),
    I: r => (r.research_questions_mapped || []).includes('RQ9'),
    J: r => (r.research_questions_mapped || []).includes('RQ10') || /unmet|missing|wish|should have/i.test(r.original_text),
  };

  const dimensions = ANALYSIS_DIMENSIONS.map(dim => {
    const matched = customerRecords.filter(dimensionMatchers[dim.code]);
    const genuineCount = matched.filter(r => r.data_classification === 'GENUINE').length;
    const firstPartyCount = matched.filter(r => r.is_first_party).length;
    const uniqueParticipants = countUniqueParticipants(matched);
    const sourceBreakdown = summarizeEvidenceBreakdown(matched);
    const positiveCount = matched.filter(r => String(r.sentiment || '').toUpperCase() === 'POSITIVE').length;
    const negativeCount = matched.filter(r => String(r.sentiment || '').toUpperCase() === 'NEGATIVE').length;
    const mixedCount = matched.filter(r => String(r.sentiment || '').toUpperCase() === 'MIXED').length;

    const contradictions = matched.filter(r => r.analysis_metadata?.contradiction_signal);

    return {
      code: dim.code,
      key: dim.key,
      label: dim.label,
      evidence_count: matched.length,
      unique_participants_count: uniqueParticipants,
      genuine_count: genuineCount,
      first_party_count: firstPartyCount,
      unverified_count: matched.filter(r => r.data_classification === 'UNVERIFIED').length,
      confidence_level: avgConfidence(matched),
      sentiment_split: { positive: positiveCount, negative: negativeCount, mixed: mixedCount },
      source_breakdown: sourceBreakdown,
      cohort_split: buildCohortSplit(matched),
      observed_fact: matched.length > 0
        ? `${matched.length} evidence records across ${uniqueParticipants} unique participant(s)/reviewer(s) contain direct signals mapped to ${dim.label}.`
        : `No collected records currently contain explicit evidence for ${dim.label}. Primary research or targeted source imports are needed.`,
      analyst_interpretation: matched.length > 0
        ? `Observed patterns reflect collected public feedback and self-reported first-party participants only, and must NOT be treated as Urban Company population prevalence.`
        : `Insufficient evidence to form an interpretation.`,
      contradictory_evidence: buildEvidenceList(contradictions),
      supporting_records: buildEvidenceList(matched),
      linked_record_ids: matched.map(r => r.record_id),
    };
  });

  // Theme clusters (strictly customer records across public reviews, interviews & surveys; excludes industry articles, spam & promos)
  const themeMap = new Map();
  for (const r of customerRecords) {
    const themes = Array.isArray(r.behavioural_themes) && r.behavioural_themes.length > 0
      ? r.behavioural_themes
      : [r.behavioural_theme || 'General Customer Experience'];

    for (const t of new Set(themes)) {
      if (!t || t === 'UNKNOWN' || t === 'Not stated') continue;
      if (!themeMap.has(t)) {
        themeMap.set(t, []);
      }
      themeMap.get(t).push(r);
    }
  }

  const themes = Array.from(themeMap.entries())
    .map(([themeName, recs]) => {
      const genuine = recs.filter(r => r.data_classification === 'GENUINE').length;
      const neg = recs.filter(r => String(r.sentiment || '').toUpperCase() === 'NEGATIVE').length;
      const pos = recs.filter(r => String(r.sentiment || '').toUpperCase() === 'POSITIVE').length;
      const mixed = recs.filter(r => String(r.sentiment || '').toUpperCase() === 'MIXED').length;
      const neutral = recs.length - pos - neg - mixed;
      const categories = {};
      const platforms = {};
      for (const r of recs) {
        categories[r.service_category] = (categories[r.service_category] || 0) + 1;
        platforms[r.source_platform] = (platforms[r.source_platform] || 0) + 1;
      }
      return {
        theme_name: themeName,
        evidence_count: recs.length,
        unique_participants_count: countUniqueParticipants(recs),
        genuine_count: genuine,
        share_of_analyzed_pct: customerRecords.length > 0 ? Number(((recs.length / customerRecords.length) * 100).toFixed(1)) : 0,
        confidence: avgConfidence(recs),
        sentiment_breakdown: { positive: pos, negative: neg, mixed, neutral },
        source_breakdown: summarizeEvidenceBreakdown(recs),
        cohort_split: buildCohortSplit(recs),
        categories,
        platforms,
        contradictory_count: recs.filter(r => r.analysis_metadata?.contradiction_signal).length,
        supporting_quotes: buildEvidenceList(recs),
        linked_record_ids: recs.map(r => r.record_id),
      };
    })
    .sort((a, b) => b.unique_participants_count - a.unique_participants_count || b.evidence_count - a.evidence_count);

  // Research Questions RQ1..RQ10 coverage (public customer + first-party interviews/surveys + industry article context kept attributed)
  const researchQuestions = RESEARCH_QUESTIONS.map(rq => {
    const matched = coreRecords.filter(r => (r.research_questions_mapped || []).includes(rq.id));
    const customerMatched = matched.filter(r => r.evidence_type !== 'industry_research');
    return {
      ...rq,
      evidence_count: matched.length,
      unique_participants_count: countUniqueParticipants(customerMatched),
      genuine_count: matched.filter(r => r.data_classification === 'GENUINE').length,
      first_party_count: matched.filter(r => r.is_first_party).length,
      source_breakdown: summarizeEvidenceBreakdown(matched),
      coverage_status: matched.length >= 5 ? 'covered' : matched.length > 0 ? 'partial' : 'gap',
      supporting_quotes: buildEvidenceList(matched),
    };
  });

  // Explicit Cohort Comparison (Repeat vs Non-repeat vs No Explicit Repeat Evidence)
  const summarizeCohortGroup = (subset, cohortName) => {
    const topicCounts = {};
    const catCounts = {};
    const bookingFriction = [];
    const serviceExp = [];
    const expectations = [];
    for (const r of subset) {
      if (r.feedback_topic && r.feedback_topic !== 'Spam / Irrelevant Content' && r.feedback_topic !== 'Promotional Content') {
        topicCounts[r.feedback_topic] = (topicCounts[r.feedback_topic] || 0) + 1;
      }
      if (r.service_category && r.service_category !== 'Unspecified Service Category' && r.service_category !== 'General / Platform-wide Feedback') {
        catCounts[r.service_category] = (catCounts[r.service_category] || 0) + 1;
      }
      if (['Booking & Scheduling', 'Cancellation & Rescheduling', 'App Experience & Usability', 'Availability & Coverage', 'Payment & Refunds'].includes(r.feedback_topic)) {
        bookingFriction.push(r);
      }
      if (['Service Quality', 'Professional Behaviour', 'Trust & Safety', 'Pricing & Charges', 'Customer Support'].includes(r.feedback_topic)) {
        serviceExp.push(r);
      }
      if (isPresent(r.customer_expectation, MISSING_FIELD_DEFAULTS.TEXT_FIELD)) {
        expectations.push({
          record_id: r.record_id,
          expectation: r.customer_expectation,
          evidence_label: r.evidence_label,
          user_number: r.user_number || null,
          is_synthetic_test: Boolean(r.is_synthetic_test),
        });
      }
    }
    const toSortedList = obj => Object.entries(obj).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    return {
      cohort: cohortName,
      evidence_count: subset.length,
      unique_participants_count: countUniqueParticipants(subset),
      source_breakdown: summarizeEvidenceBreakdown(subset),
      sentiment_split: {
        positive: subset.filter(r => r.sentiment === 'POSITIVE').length,
        negative: subset.filter(r => r.sentiment === 'NEGATIVE').length,
        mixed: subset.filter(r => r.sentiment === 'MIXED').length,
        neutral: subset.filter(r => r.sentiment === 'NEUTRAL').length,
      },
      top_topics: toSortedList(topicCounts).slice(0, 5),
      top_categories: toSortedList(catCounts).slice(0, 5),
      booking_journey_friction_count: bookingFriction.length,
      service_experience_signals_count: serviceExp.length,
      sample_expectations: expectations.slice(0, 4),
      supporting_quotes: buildEvidenceList(subset),
    };
  };

  const repeatCohortRecords = customerRecords.filter(r => r.customer_cohort_normalized === 'Repeat');
  const nonRepeatCohortRecords = customerRecords.filter(r => r.customer_cohort_normalized === 'Non-repeat');
  const noExplicitCohortRecords = customerRecords.filter(r => r.customer_cohort_normalized === 'No explicit repeat evidence');

  const cohortAnalysis = {
    disclaimer:
      'Cohort labels come strictly from self-reported first-party participant cohorts or explicit textual statements. Public review sentiment NEVER establishes Urban Company’s true 90-day transaction repeat rate.',
    repeat_cohort: summarizeCohortGroup(repeatCohortRecords, 'Repeat cohort'),
    non_repeat_cohort: summarizeCohortGroup(nonRepeatCohortRecords, 'Non-repeat cohort'),
    no_explicit_cohort: summarizeCohortGroup(noExplicitCohortRecords, 'No explicit repeat evidence'),
  };

  // Contradictory evidence showcase across customer corpus
  const contradictoryPairs = customerRecords
    .filter(r => r.analysis_metadata?.contradiction_signal || r.sentiment === 'MIXED')
    .slice(0, 10)
    .map(r => ({
      record_id: r.record_id,
      service_category: r.service_category,
      source_platform: r.source_platform,
      evidence_type: r.evidence_type,
      evidence_label: r.evidence_label,
      user_number: r.user_number || null,
      customer_cohort: r.customer_cohort_normalized,
      is_synthetic_test: Boolean(r.is_synthetic_test),
      rating: r.rating,
      sentiment: r.sentiment,
      quote: r.original_text.slice(0, 260),
      original_source_url: r.original_source_url || null,
      note: 'Record contains co-occurring positive and negative signals or rating-text divergence.',
    }));

  return {
    generated_at: new Date().toISOString(),
    core_cohort_count: coreRecords.length,
    customer_evidence_count: customerRecords.length,
    unique_customer_participants: countUniqueParticipants(customerRecords),
    industry_articles_count: industryArticles.length,
    excluded_instahelp_count: excludedRecords.length,
    source_summary: summarizeEvidenceBreakdown(coreRecords),
    representativeness_disclaimer:
      'IMPORTANT METHODOLOGICAL NOTICE: Publicly collected reviews, forum threads, articles, and small-sample first-party uploads are non-representative of all Urban Company customers. Mention counts must NOT be treated as population prevalence or actual 90-day transaction repeat rates.',
    cohort_analysis: cohortAnalysis,
    dimensions,
    themes,
    research_questions: researchQuestions,
    contradictory_evidence: contradictoryPairs,
  };
}
