/**
 * Domain Constants, Taxonomies, and Guardrail Policies
 * Urban Company — 90-Day Repeat Booking Discovery Engine
 */

export const CORE_SERVICE_CATEGORIES = [
  'Cleaning Services',
  'AC Servicing & Repair',
  'Plumbing',
  'Electrical Services',
  'Appliance Repair',
  'Salon & Beauty Services',
  'Pest Control',
  'Other Core Services',
];

export const EXCLUDED_COHORT_CATEGORY = 'InstaHelp (Excluded)';

export const MISSING_FIELD_DEFAULTS = {
  SERVICE_CATEGORY: 'Unspecified Service Category',
  PLATFORM_WIDE_CATEGORY: 'General / Platform-wide Feedback',
  CITY: 'Not mentioned',
  REPEAT_EVIDENCE: 'NO_EXPLICIT_REPEAT_EVIDENCE',
  CUSTOMER_PROBLEM: 'No specific problem stated',
  TEXT_FIELD: 'Not stated',
};

export const ALL_CATEGORIES = [
  ...CORE_SERVICE_CATEGORIES,
  EXCLUDED_COHORT_CATEGORY,
  MISSING_FIELD_DEFAULTS.PLATFORM_WIDE_CATEGORY,
  MISSING_FIELD_DEFAULTS.SERVICE_CATEGORY,
];

export const FEEDBACK_TOPICS = [
  'App Experience & Usability',
  'Booking & Scheduling',
  'Payment & Refunds',
  'Pricing & Charges',
  'Customer Support',
  'Professional Behaviour',
  'Service Quality',
  'Trust & Safety',
  'Cancellation & Rescheduling',
  'Availability & Coverage',
  'AI Chatbot',
  'Wallet & Account',
  'General Customer Experience',
  'Other Relevant Feedback',
  'Promotional Content',
  'Spam / Irrelevant Content',
];

export const DATA_CLASSIFICATIONS = {
  GENUINE: 'GENUINE',
  UNVERIFIED: 'UNVERIFIED',
  FIRST_PARTY_SURVEY: 'FIRST_PARTY_SURVEY',
  FIRST_PARTY_INTERVIEW: 'FIRST_PARTY_INTERVIEW',
  DEMO: 'DEMO', // Never permitted in the research database
};

export const CSV_TEMPLATES = {
  customer_interview: {
    filename: 'urban-company-customer-interview-template.csv',
    headers: [
      'User Number',
      'Customer Cohort (Repeat / Non-repeat)',
      'Services Booked',
      'Interview Questions',
      'Customer Responses',
    ],
  },
  survey_response: {
    filename: 'urban-company-survey-response-template.csv',
    headers: [
      'User Number',
      'Customer Cohort (Repeat / Non-repeat)',
      'Service Category',
      'Question 1',
      'Answer 1',
      'Question 2',
      'Answer 2',
      'Question 3',
      'Answer 3',
    ],
  },
};

export const INTERVIEW_FIELD_TARGETS = [
  { id: 'user_number', label: 'User Number (Required)' },
  { id: 'customer_cohort', label: 'Customer Cohort — Repeat / Non-repeat (Required)' },
  { id: 'service_category', label: 'Services Booked (Required)' },
  { id: 'interview_question', label: 'Interview Questions (Required)' },
  { id: 'interview_answer', label: 'Customer Responses (Required)' },
  { id: 'response_timestamp', label: 'Interview Date / Timestamp (Optional)' },
  { id: 'city', label: 'City / Location (Optional)' },
  { id: 'preserve_extra', label: 'Preserve as Extra Column' },
  { id: 'pii_ignore', label: 'Personal Info (Strip & Exclude PII)' },
];

export const SURVEY_FIELD_TARGETS = [
  { id: 'user_number', label: 'User Number (Required)' },
  { id: 'customer_cohort', label: 'Customer Cohort — Repeat / Non-repeat (Required)' },
  { id: 'service_category', label: 'Service Category (Required)' },
  { id: 'survey_question', label: 'Survey Question Column (Wide Pair)' },
  { id: 'survey_answer', label: 'Survey Answer Column (Wide Pair)' },
  { id: 'feedback_text', label: 'Survey Q&A Column (Header = Question, Cell = Answer)' },
  { id: 'response_timestamp', label: 'Response Timestamp / Date' },
  { id: 'response_id', label: 'Response ID (Optional)' },
  { id: 'repeat_status', label: 'Repeat Booking Status (90-day)' },
  { id: 'repeat_non_repeat_reason', label: 'Reason for Repeat / Non-Repeat' },
  { id: 'expectation_text', label: 'Customer Expectation' },
  { id: 'trust_barrier_text', label: 'Trust Issues / Booking Barriers' },
  { id: 'alternative_provider', label: 'Alternative Provider Used' },
  { id: 'city', label: 'City / Location' },
  { id: 'preserve_extra', label: 'Preserve as Extra Column' },
  { id: 'ignore', label: 'Ignore Column' },
  { id: 'pii_ignore', label: 'Personal Info (Strip & Exclude PII)' },
];

export const REPEAT_EVIDENCE_VALUES = [
  'CONFIRMED_REPEAT',
  'CONFIRMED_NON_REPEAT',
  'NO_EXPLICIT_REPEAT_EVIDENCE',
];

export const SENTIMENT_VALUES = ['POSITIVE', 'NEGATIVE', 'NEUTRAL', 'MIXED'];

export const CUSTOMER_INTENTS = [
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
];

export const HUMAN_VALIDATION_STATUSES = [
  'pending',
  'validated_agreed',
  'corrected',
  'rejected',
];

export const SOURCE_PLATFORMS = [
  { id: 'apple_app_store', label: 'Apple App Store', group: 'App Stores' },
  { id: 'google_play_store', label: 'Google Play Store', group: 'App Stores' },
  { id: 'reddit', label: 'Reddit Discussions', group: 'Community Forums' },
  { id: 'youtube', label: 'YouTube Comments', group: 'Video & Social' },
  { id: 'trustpilot', label: 'Trustpilot', group: 'Review & Complaint Platforms' },
  { id: 'consumer_complaints', label: 'Consumer Complaint Platforms', group: 'Review & Complaint Platforms' },
  { id: 'social_media', label: 'Public Social Media (X / LinkedIn)', group: 'Video & Social' },
  { id: 'shareholder_letter', label: 'Urban Company Shareholder Letters', group: 'Investor & Company Filings' },
  { id: 'earnings_call', label: 'Urban Company Earnings Calls', group: 'Investor & Company Filings' },
  { id: 'public_article', label: 'Public Articles & Household Studies', group: 'Editorial & Research' },
  { id: 'manual_import', label: 'Manual Import / Documented URL', group: 'Manual Research' },
];

export const INDIAN_CITIES = [
  { canonical: 'Bengaluru', aliases: ['bengaluru', 'bangalore', 'blr', 'whitefield', 'indiranagar', 'koramangala', 'hsr layout', 'marathahalli', 'electronic city'] },
  { canonical: 'Delhi NCR', aliases: ['delhi', 'new delhi', 'ncr', 'gurgaon', 'gurugram', 'noida', 'greater noida', 'faridabad', 'ghaziabad', 'dwarka', 'rohini', 'saket'] },
  { canonical: 'Mumbai', aliases: ['mumbai', 'bombay', 'navi mumbai', 'thane', 'bandra', 'andheri', 'powai', 'dadar', 'borivali'] },
  { canonical: 'Hyderabad', aliases: ['hyderabad', 'hyd', 'secunderabad', 'gachibowli', 'hitec city', 'madhapur', 'jubilee hills', 'banjara hills', 'kukatpally'] },
  { canonical: 'Pune', aliases: ['pune', 'hinjewadi', 'wakad', 'kothrud', 'baner', 'viman nagar', 'pimpri'] },
  { canonical: 'Chennai', aliases: ['chennai', 'madras', 'adyar', 'velachery', 'anna nagar', 'omr', 'tambaram'] },
  { canonical: 'Kolkata', aliases: ['kolkata', 'calcutta', 'salt lake', 'new town', 'howrah', 'ballygunge'] },
  { canonical: 'Ahmedabad', aliases: ['ahmedabad', 'gandhinagar', 'sg highway', 'bopal'] },
  { canonical: 'Jaipur', aliases: ['jaipur', 'vaishali nagar', 'malviya nagar'] },
  { canonical: 'Chandigarh', aliases: ['chandigarh', 'mohali', 'panchkula'] },
  { canonical: 'Lucknow', aliases: ['lucknow', 'gomti nagar'] },
  { canonical: 'Kochi', aliases: ['kochi', 'cochin', 'ernakulam'] },
  { canonical: 'Indore', aliases: ['indore'] },
  { canonical: 'Surat', aliases: ['surat'] },
  { canonical: 'Nagpur', aliases: ['nagpur'] },
  { canonical: 'Coimbatore', aliases: ['coimbatore'] },
  { canonical: 'Vadodara', aliases: ['vadodara', 'baroda'] },
  { canonical: 'Visakhapatnam', aliases: ['visakhapatnam', 'vizag'] },
  { canonical: 'Bhopal', aliases: ['bhopal'] },
  { canonical: 'Bhubaneswar', aliases: ['bhubaneswar'] },
  { canonical: 'Agra', aliases: ['agra'] },
  { canonical: 'Udaipur', aliases: ['udaipur'] },
  { canonical: 'Narsapur', aliases: ['narsapur'] },
  { canonical: 'Mysuru', aliases: ['mysuru', 'mysore'] },
  { canonical: 'Dehradun', aliases: ['dehradun'] },
  { canonical: 'Nashik', aliases: ['nashik'] },
  { canonical: 'Patna', aliases: ['patna'] },
  { canonical: 'Guwahati', aliases: ['guwahati'] },
  { canonical: 'Ranchi', aliases: ['ranchi'] },
  { canonical: 'Ludhiana', aliases: ['ludhiana'] },
  { canonical: 'Kanpur', aliases: ['kanpur'] },
  { canonical: 'Varanasi', aliases: ['varanasi'] },
  { canonical: 'Vijayawada', aliases: ['vijayawada'] },
  { canonical: 'Tirupati', aliases: ['tirupati'] },
  { canonical: 'Mangaluru', aliases: ['mangaluru', 'mangalore'] },
  { canonical: 'Madurai', aliases: ['madurai'] },
  { canonical: 'London', aliases: ['london'] },
  { canonical: 'Dubai', aliases: ['dubai'] },
  { canonical: 'Singapore', aliases: ['singapore'] },
  { canonical: 'Abu Dhabi', aliases: ['abu dhabi'] },
];

export const RESEARCH_QUESTIONS = [
  { id: 'RQ1', question: 'What do customers expect after service completion?' },
  { id: 'RQ2', question: 'How do households identify service requirements?' },
  { id: 'RQ3', question: 'Why do customers return?' },
  { id: 'RQ4', question: 'Why do customers not return?' },
  { id: 'RQ5', question: 'What alternatives do they use?' },
  { id: 'RQ6', question: 'Do customers use local providers?' },
  { id: 'RQ7', question: 'Do they ask neighbours, friends or family?' },
  { id: 'RQ8', question: 'Do they use WhatsApp groups?' },
  { id: 'RQ9', question: 'Do customers know about other UC services?' },
  { id: 'RQ10', question: 'What unmet needs emerge consistently?' },
];

export const ANALYSIS_DIMENSIONS = [
  { code: 'A', key: 'customer_needs', label: 'Customer Needs' },
  { code: 'B', key: 'customer_expectations', label: 'Customer Expectations' },
  { code: 'C', key: 'repeat_motivations', label: 'Repeat Booking Motivations' },
  { code: 'D', key: 'non_repeat_motivations', label: 'Non-Repeat Booking Motivations' },
  { code: 'E', key: 'trust_concerns', label: 'Trust-Related Concerns' },
  { code: 'F', key: 'service_discovery', label: 'Service Discovery Issues' },
  { code: 'G', key: 'local_provider_preferences', label: 'Local Provider Preferences' },
  { code: 'H', key: 'customer_workarounds', label: 'Customer Workarounds' },
  { code: 'I', key: 'cross_category_behaviour', label: 'Cross-Category Behaviour' },
  { code: 'J', key: 'unmet_needs', label: 'Unmet Customer Needs' },
];

export const PROHIBITED_OPPORTUNITY_TERMS = [
  'discount',
  'discounts',
  'coupon',
  'coupons',
  'promo code',
  'cashback',
  'membership',
  'subscription plan',
  'uc plus',
  'price cut',
  'pricing change',
  'reduce price',
  'lower price',
  'dynamic pricing',
  'professional earnings',
  'partner commission',
  'payout',
  'technician wage',
  'partner penalty',
  'professional management',
];
