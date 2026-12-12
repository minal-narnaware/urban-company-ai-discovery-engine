import React from 'react';
import { ShieldCheck, ShieldAlert, Ban, ExternalLink, FlaskConical, BookOpen, MessageSquareQuote, ClipboardList } from 'lucide-react';

export function EvidenceTypeBadge({ evidenceType, isSyntheticTest = false }) {
  const styles = {
    customer_interview: {
      cls: 'bg-violet-50 text-violet-700 border-violet-200',
      label: 'Customer Interview',
      icon: MessageSquareQuote,
    },
    survey_response: {
      cls: 'bg-sky-50 text-sky-700 border-sky-200',
      label: 'Survey Response',
      icon: ClipboardList,
    },
    industry_research: {
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      label: 'Industry Research',
      icon: BookOpen,
    },
    public_customer: {
      cls: 'bg-slate-100 text-slate-700 border-slate-200',
      label: 'Public Feedback',
      icon: null,
    },
  };
  const cfg = styles[evidenceType] || styles.public_customer;
  const Icon = cfg.icon;
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${cfg.cls}`}>
        {Icon && <Icon className="w-3 h-3" />}
        {cfg.label}
      </span>
      {isSyntheticTest && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300">
          <FlaskConical className="w-3 h-3" />
          Synthetic Test Data
        </span>
      )}
    </span>
  );
}

export function ClassificationBadge({ value }) {
  if (value === 'GENUINE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
        <ShieldCheck className="w-3 h-3" />
        GENUINE
      </span>
    );
  }
  if (value === 'FIRST_PARTY_INTERVIEW') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-violet-50 text-violet-700 border border-violet-200">
        <ShieldCheck className="w-3 h-3" />
        FIRST_PARTY_INTERVIEW
      </span>
    );
  }
  if (value === 'FIRST_PARTY_SURVEY') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200">
        <ShieldCheck className="w-3 h-3" />
        FIRST_PARTY_SURVEY
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
      <ShieldAlert className="w-3 h-3" />
      UNVERIFIED
    </span>
  );
}

export function SentimentBadge({ value }) {
  const raw = String(value || '').toUpperCase();
  const upper = ['POSITIVE', 'NEGATIVE', 'NEUTRAL', 'MIXED'].includes(raw) ? raw : 'NEUTRAL';
  const styles = {
    POSITIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    NEGATIVE: 'bg-rose-50 text-rose-700 border-rose-200',
    MIXED: 'bg-amber-50 text-amber-700 border-amber-200',
    NEUTRAL: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${styles[upper]}`}>
      {upper}
    </span>
  );
}

export function RepeatEvidenceBadge({ value }) {
  const normalized = (!value || value === 'UNKNOWN') ? 'NO_EXPLICIT_REPEAT_EVIDENCE' : value;
  const styles = {
    CONFIRMED_REPEAT: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    CONFIRMED_NON_REPEAT: 'bg-rose-50 text-rose-700 border-rose-200',
    REPEAT_CONFIRMED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    NON_REPEAT_CONFIRMED: 'bg-rose-50 text-rose-700 border-rose-200',
    NO_EXPLICIT_REPEAT_EVIDENCE: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  const label = normalized === 'NO_EXPLICIT_REPEAT_EVIDENCE' ? 'No explicit repeat evidence' : normalized;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${styles[normalized] || styles.NO_EXPLICIT_REPEAT_EVIDENCE}`}>
      {label}
    </span>
  );
}

export function CustomerIntentBadge({ value }) {
  const intent = value || 'GENERAL_DISCUSSION';
  const styles = {
    SERVICE_EXPERIENCE: 'bg-sky-50 text-sky-700 border-sky-200',
    COMPLAINT: 'bg-rose-50 text-rose-700 border-rose-200',
    SUGGESTION: 'bg-teal-50 text-teal-700 border-teal-200',
    APP_FEEDBACK: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    CUSTOMER_SUPPORT_REQUEST: 'bg-amber-50 text-amber-800 border-amber-200',
    SERVICE_ENQUIRY: 'bg-violet-50 text-violet-700 border-violet-200',
    AVAILABILITY_ENQUIRY: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    PRICE_ENQUIRY: 'bg-amber-50 text-amber-700 border-amber-200',
    SERVICE_PROVIDER_PROMOTION: 'bg-orange-50 text-orange-700 border-orange-200',
    PRODUCT_PROMOTION: 'bg-orange-50 text-orange-700 border-orange-200',
    GENERAL_DISCUSSION: 'bg-slate-100 text-slate-700 border-slate-200',
    SPAM: 'bg-red-50 text-red-700 border-red-200',
    IRRELEVANT: 'bg-slate-100 text-slate-500 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${styles[intent] || styles.GENERAL_DISCUSSION}`}>
      {intent}
    </span>
  );
}

export function CohortExclusionBadge({ excluded }) {
  if (!excluded) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-purple-50 text-purple-700 border border-purple-200">
      <Ban className="w-3 h-3" />
      InstaHelp (Excluded)
    </span>
  );
}

export function SourceLink({ url, platform }) {
  if (!url) {
    return (
      <span className="text-xs text-slate-400 italic">No verifiable URL ({platform})</span>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 hover:underline font-medium"
    >
      <span>{platform || 'Source'}</span>
      <ExternalLink className="w-3 h-3" />
    </a>
  );
}
