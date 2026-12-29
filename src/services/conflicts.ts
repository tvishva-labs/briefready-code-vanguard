import { getChecklistForCategory } from "../data/checklist.ts";
import { isPointInjectionLike, type QuoteSource, verifyQuoteAcrossSources } from "./validator.ts";
import type {
  ChecklistId,
  DependencyRelation,
  IssueEvidenceQuote,
  IssueSeverity,
  IssueType,
  Point,
  ProjectCategory,
  ProjectIssue,
  RawConflictSuggestion,
  SubFieldKey,
  SubFieldState,
} from "../types.ts";

export function splitSourceSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function findSentenceQuote(
  sources: QuoteSource[],
  regex: RegExp,
  decisionId: ChecklistId,
): IssueEvidenceQuote | null {
  for (const src of sources) {
    if (!src.text) continue;
    const sentences = splitSourceSentences(src.text);
    for (const sentence of sentences) {
      if (!regex.test(sentence)) continue;
      const verified = verifyQuoteAcrossSources(sentence, [src]);
      if (!verified) continue;
      const replyNumber = src.sourceId.startsWith("reply-")
        ? Number(src.sourceId.replace("reply-", "")) || undefined
        : undefined;
      return {
        quote: verified.matchedQuote,
        sourceType: src.sourceId.startsWith("reply-") ? "reply" : "request",
        sourceId: src.sourceId,
        sourceLabel: src.sourceLabel,
        decisionId,
        replyNumber,
      };
    }
  }
  return findSnippetQuote(sources, regex, decisionId);
}

function findAllMatchingSentences(
  sources: QuoteSource[],
  decisionId: ChecklistId,
): Array<{ quote: IssueEvidenceQuote; text: string }> {
  const out: Array<{ quote: IssueEvidenceQuote; text: string }> = [];
  for (const src of sources) {
    if (!src.text) continue;
    const sentences = splitSourceSentences(src.text);
    for (const sentence of sentences) {
      const verified = verifyQuoteAcrossSources(sentence, [src]);
      if (!verified) continue;
      const replyNumber = src.sourceId.startsWith("reply-")
        ? Number(src.sourceId.replace("reply-", "")) || undefined
        : undefined;
      out.push({
        text: sentence,
        quote: {
          quote: verified.matchedQuote,
          sourceType: src.sourceId.startsWith("reply-") ? "reply" : "request",
          sourceId: src.sourceId,
          sourceLabel: src.sourceLabel,
          decisionId,
          replyNumber,
        },
      });
    }
  }
  return out;
}

export interface ParsedBudget {
  value: number;
  currency: string;
  raw: string;
}

export function parseSingleBudgetFromSentence(sentence: string): ParsedBudget | null {
  // Skip explicit budget ranges like "₹15,000 to ₹25,000", "between 10k and 20k", "Rs 20k-30k".
  const isRange =
    /\bbetween\s+(?:₹|rs\.?|inr|\$|usd|€|£)?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?|rupees?|dollars?|euros?|pounds?)?\s+and\s+(?:₹|rs\.?|inr|\$|usd|€|£)?\s*\d/i.test(
      sentence,
    ) ||
    /(?:₹|rs\.?|inr|\$|usd|€|£)?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?)?\s*(?:to|[-–—])\s*(?:₹|rs\.?|inr|\$|usd|€|£)?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?|rupees?|dollars?|euros?|pounds?)/i.test(
      sentence,
    );
  if (isRange) return null;

  // Skip phase-2 / future / per-item pricing unless it's clearly a project budget.
  if (
    /\b(?:phase\s*2|phase\s*two|v2|version\s*2|second\s+phase|next\s+phase|per\s+(?:month|year|item|kg|order|unit)|\/month|\/mo|\/yr|shipping\s+fee|delivery\s+fee|delivery\s+charge|cake\s+price)\b/i.test(
      sentence,
    )
  ) {
    return null;
  }

  const hasBudgetCue =
    /\b(?:budget|spend|spending|afford|cost|maximum|max|limit|cap|around|about|roughly|under|below|up\s+to|allocated|set\s+aside|total|build|project|website|site|app|store)\b|बजट|खर्च|रुपये|रुपए|रु\.|பட்ஜெட்|செலவு|ரூபாய்|ரூ\./i.test(
      sentence,
    );
  if (!hasBudgetCue) return null;

  const amountRegex =
    /(?:(₹|rs\.?|inr|\$|usd|€|eur|£|gbp|रु\.?|ரூ\.?)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|crores?|हज़ार|हजार|लाख|करोड़|ஆயிரம்|லட்சம்|கோடி)?|\b(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|crores?|हज़ार|हजार|लाख|करोड़|ஆயிரம்|லட்சம்|கோடி)?\s*(rupees?|inr|dollars?|usd|euros?|eur|pounds?|gbp|रुपये|रुपए|ரூபாய்)|(?:\b(?:budget|afford|spend|up\s+to|limit|cap|max(?:imum)?)\b|बजट|खर्च|பட்ஜெட்|செலவு)[^.!?\n\d]{0,25}(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|crores?|हज़ार|हजार|लाख|करोड़|ஆயிரம்|லட்சம்|கோடி)?)/i;
  const m = sentence.match(amountRegex);
  if (!m) return null;

  const rawCurrency = (m[1] || m[6] || "").toLowerCase();
  const numStr = (m[2] || m[4] || m[7] || "").replace(/,/g, "");
  const multStr = (m[3] || m[5] || m[8] || "").toLowerCase();
  const base = Number(numStr);
  if (!Number.isFinite(base) || base <= 0) return null;

  let mult = 1;
  if (multStr === "k" || multStr === "हज़ार" || multStr === "हजार" || multStr === "ஆயிரம்") {
    mult = 1000;
  } else if (
    multStr.startsWith("lakh") ||
    multStr.startsWith("lac") ||
    multStr === "लाख" ||
    multStr === "லட்சம்"
  ) {
    mult = 100000;
  } else if (multStr.startsWith("crore") || multStr === "करोड़" || multStr === "கோடி") {
    mult = 10000000;
  }

  let currency = "GENERIC";
  if (
    /^(₹|rs\.?|inr|rupees?|रु\.?|रुपये|रुपए|ரூ\.?|ரூபாய்)$/.test(rawCurrency) ||
    /^(हज़ार|हजार|लाख|करोड़|ஆயிரம்|லட்சம்|கோடி)$/.test(multStr)
  ) {
    currency = "INR";
  } else if (/^(\$|usd|dollars?)$/.test(rawCurrency)) {
    currency = "USD";
  } else if (/^(€|eur|euros?)$/.test(rawCurrency)) {
    currency = "EUR";
  } else if (/^(£|gbp|pounds?)$/.test(rawCurrency)) {
    currency = "GBP";
  }

  return { value: Math.round(base * mult), currency, raw: m[0].trim() };
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

export interface ParsedDeadlineDate {
  month: number;
  day: number;
  year?: number;
  raw: string;
}

export function parseDeadlineDateFromSentence(sentence: string): ParsedDeadlineDate | null {
  // Compatible case: a later phase-2 / v2 / second-phase date MUST NOT be flagged as contradicting launch.
  if (
    /\b(?:phase\s*2|phase\s*two|v2|version\s*2|second\s+phase|next\s+phase|later\s+phase|follow[\s-]?up|after\s+launch|post[\s-]?launch|since\s+\d{4}|established|founded|booked\s+for\s+\d+\s+years?)\b/i.test(
      sentence,
    )
  ) {
    return null;
  }

  const hasDeadlineCue =
    /\b(?:deadline|launch|live|deliver|delivery|finish|complete|ready|release|due|target|go[\s-]?live|submit|ship|by|before|on|until|must\s+be\s+done)\b/i.test(
      sentence,
    );
  if (!hasDeadlineCue) return null;

  const monthNames =
    "january|february|march|april|may|june|july|august|september|sept|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec";

  // ISO YYYY-MM-DD
  const iso = sentence.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day, raw: iso[0] };
    }
  }

  // Month DD[, YYYY] e.g. "May 15, 2027" or "June 1"
  const mdy = sentence.match(new RegExp(`\\b(${monthNames})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b`, "i"));
  if (mdy) {
    const month = MONTH_MAP[mdy[1].toLowerCase()];
    const day = Number(mdy[2]);
    const year = mdy[3] ? Number(mdy[3]) : undefined;
    if (month && day >= 1 && day <= 31) {
      return { month, day, year, raw: mdy[0] };
    }
  }

  // DD Month[ YYYY] e.g. "15 May 2027" or "10th June"
  const dmy = sentence.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${monthNames})\\.?(?:,?\\s+(20\\d{2}))?\\b`, "i"));
  if (dmy) {
    const day = Number(dmy[1]);
    const month = MONTH_MAP[dmy[2].toLowerCase()];
    const year = dmy[3] ? Number(dmy[3]) : undefined;
    if (month && day >= 1 && day <= 31) {
      return { month, day, year, raw: dmy[0] };
    }
  }

  // DD/MM/YYYY
  const slash = sentence.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (slash) {
    const first = Number(slash[1]);
    const second = Number(slash[2]);
    const year = Number(slash[3]);
    if (first >= 1 && first <= 31 && second >= 1 && second <= 31) {
      const month = first > 12 ? second : second > 12 ? first : second;
      const day = first > 12 ? first : second > 12 ? second : first;
      return { year, month, day, raw: slash[0] };
    }
  }

  return null;
}

function datesConflict(a: ParsedDeadlineDate, b: ParsedDeadlineDate): boolean {
  if (a.month !== b.month || a.day !== b.day) return true;
  if (a.year && b.year && a.year !== b.year) return true;
  return false;
}

const NO_LOGIN_REGEX =
  /\b(?:no\s+(?:user\s+|customer\s+|member\s+)?(?:logins?|sign[\s-]?in|accounts?)(?:\s+(?:needed|required))?|(?:don'?t|do\s+not)\s+(?:need|want|require)\s+(?:any\s+)?(?:user\s+|customer\s+|member\s+)?(?:logins?|accounts?|sign[\s-]?in)|without\s+(?:any\s+)?(?:user\s+|customer\s+|member\s+)?(?:logins?|accounts?|sign[\s-]?in|authentication)|(?:login|sign[\s-]?in|accounts?)\s+(?:is|are)\s+not\s+(?:needed|required)|(?:koi\s+)?(?:login|logins?|sign[\s-]?in|accounts?)\s+nahi(?:\s+chahiye)?|(?:login|logins?|sign[\s-]?in|sign[\s-]?up|accounts?)\s+(?:venda|vendam|venam|thevai\s*illa|thevaiyilla|illa|illai|kidaiyathu))\b|லாக்கின்\s*வேண்டாம்|உள்நுழைவு\s*வேண்டாம்|கணக்கு\s*வேண்டாம்/i;

const VISITOR_NO_LOGIN_ADMIN_ONLY_REGEX =
  /\b(?:no\s+(?:login|sign[\s-]?in|accounts?)(?:\s+(?:needed|required))?\s+for\s+(?:visitors?|guests?|public|browsers?|readers?|customers?)|(?:visitors?|guests?|customers?)[\s-]?ku\s+(?:login|account)\s+(?:venda|vendam|venam|thevai\s*illa))\b/i;

const ADMIN_LOGIN_ONLY_REGEX =
  /\b(?:only\s+(?:an?\s+)?(?:admin|staff|owner|internal|team)\s+(?:login|account|sign[\s-]?in|panel|portal)|(?:admin|staff|owner|internal|team)\s+(?:login|account|sign[\s-]?in)\s+(?:only|mattum(?:\s+podhum)?))\b/i;

const MEMBER_LOGIN_REGEX =
  /\b(?:members?[\s-]only(?:\s+access|\s+area|\s+pages?)?|require\s+(?:users?\s+|members?\s+|customers?\s+)?(?:to\s+)?(?:log\s?in|sign\s?in)|mandatory\s+login|(?:each|every|all)\s+(?:user|customer|member|visitor|client|buyer)s?\s+(?:should|must|will|needs?\s+to|can|has\s+to)\s+(?:have\s+|create\s+|register\s+)?(?:their\s+|an?\s+)?(?:own\s+)?(?:account|login|profile|password)(?:\s+and\s+(?:password|login))?|(?<!no\s)(?<!without\s)(?:users?|members?|customers?|buyers?)\s+(?:(?:must|should|needs?\s+to|have\s+to|has\s+to|will|can|ko)\s+)?(?:sign\s?in|log\s?in|sign\s?up|create\s+(?:an?\s+)?accounts?|have\s+(?:an?\s+)?accounts?)|own\s+account\s+and\s+password|(?:user|customer|member)\s+accounts?\s+(?:with|and)\s+(?:passwords?|logins?|sign[\s-]?in)|create\s+(?:an?\s+)?accounts?|user\s+profiles?|sign\s?up\s+and\s+(?:log|sign)\s?in|accounts?\s+with\s+passwords?|track\s+their\s+progress\s+across\s+devices|cross[\s-]device\s+sync|(?:ovvoru|ella|ellam)\s+(?:user|customer|member|client)s?[\s-]?kum?\s+(?:account|login|sign[\s-]?in)\s+(?:venum|vendum|irukanum|thevai)|(?:users?|customers?|members?)[\s-]?ku\s+(?:account|login|sign[\s-]?in)\s+(?:venum|vendum|irukanum)|(?:account|login|sign[\s-]?in)\s+(?:venum|vendum|irukanum|pannanum|create\s+pannanum))\b|ஒவ்வொரு\s+பயனருக்கும்\s+கணக்கு\s+வேண்டும்|லாக்கின்\s*வேண்டும்|உள்நுழைவு\s*வேண்டும்/i;

const NO_ONLINE_ORDERING_REGEX =
  /\b(?:no\s+(?:online\s+(?:food\s+)?(?:ordering|orders?|buying|purchasing)|(?:food\s+)?(?:ordering|orders?)\s+(?:online|on\s+the\s+(?:site|website|app))|(?:orders?|ordering)\s+from\s+the\s+(?:site|website|app))|online\s+(?:food\s+)?(?:ordering|orders?)\s+(?:is|are)\s+not\s+(?:needed|required|wanted|allowed|available|enabled|accepted)|(?:we\s+|customers?\s+)?(?:don'?t|do\s+not|cannot|can'?t)\s+(?:want|need|allow|accept|offer|enable|support|take)\s+(?:any\s+)?(?:online\s+(?:food\s+)?(?:ordering|orders?|buying|purchasing)|(?:food\s+)?orders?\s+(?:online|on\s+(?:the\s+|our\s+)?(?:site|website|app)))|(?:we\s+)?(?:don'?t|do\s+not)\s+take\s+(?:any\s+)?orders?\s+(?:online|on\s+(?:the\s+|our\s+)?(?:site|website|app))|(?:don'?t|do\s+not)\s+(?:allow|let)\s+(?:visitors?|customers?|users?|buyers?|people)\s+(?:to\s+)?(?:order|buy|purchase)\b[^.!?\n]{0,35}\s+(?:online|(?:from|on)\s+(?:the\s+|our\s+)?(?:site|website|app))|not\s+(?:taking|accepting)\s+(?:food\s+)?orders?\s+(?:online|from\s+the\s+(?:site|website|app))|orders?\s+(?:by|via|on)\s+(?:phone|call|whatsapp)\s+only|only\s+(?:take\s+)?orders?\s+(?:by|via|on)\s+(?:phone|call|whatsapp))\b/i;

const YES_ONLINE_ORDERING_REGEX =
  /\b(?:(?:customers?|users?|visitors?|guests?|people|buyers?|shoppers?)\s+(?:should|must|can|will|need\s+to|have\s+to)\s+(?:be\s+able\s+to\s+)?(?:place\s+orders?|buy|purchase|order)(?:\s+(?:[a-z]+\s+){0,3}(?:cakes?|food|meals?|items?|products?|goods?|dishes?|groceries?|pastries|sweets|flowers|clothes|tickets|[a-z]+))?\s+(?:online|(?:directly\s+)?(?:from|on|via|through)\s+(?:the\s+|our\s+|this\s+)?(?:site|website|web\s*site|app|store|page))|(?:buy|purchase|order)\s+(?:(?:our|the|your|fresh|custom|any)\s+)?(?:[a-z]+\s+){0,2}(?:cakes?|food|meals?|items?|products?|goods?|dishes?|groceries?|pastries|sweets)\s+(?:online|(?:from|on|via|through)\s+(?:the\s+|our\s+|this\s+)?(?:site|website|app|store))|(?:allow|enable|accept|add|support|want|need)\s+(?:online\s+(?:food\s+)?ordering|food\s+orders?\s+online|online\s+orders?|online\s+(?:buying|purchasing)|(?:customers?|visitors?|users?|people)\s+to\s+(?:buy|purchase|order)\b[^.!?\n]{0,35}\s+(?:online|(?:from|on|via|through)\s+(?:the\s+|our\s+|this\s+)?(?:site|website|app|store)))|(?:buy|purchase|order|place\s+orders?)\s+(?:online|(?:from|on|via|through)\s+(?:the\s+|our\s+|this\s+)?(?:site|website|web\s*site|app|store)))\b/i;

const MINIMAL_STYLE_REGEX =
  /\b(?:keep\s+(?:it|the\s+(?:site|website|app|design|ui|look|pages?))?\s*(?:very\s+|super\s+)?(?:minimal|minimalist|lightweight|ultra[\s-]?simple|bare[\s-]?bones|simple\s+and\s+fast)|minimal(?:ist)?\s+(?:design|look|style|website|site|app|ui|layout)|simple\s+and\s+(?:lightweight|fast)|fast[\s-]loading\s+(?:and\s+)?minimal|lightweight\s+(?:and\s+)?minimal|clean\s+and\s+minimal|clean,?\s+simple\s+(?:site|website|app|design|page)?|clean\s+and\s+simple\s+(?:site|website|app|design|page)?|low[\s-]bandwidth|no\s+heavy\s+(?:animations?|videos?|graphics?))\b/i;

const HEAVY_MEDIA_ANIM_REGEX =
  /\b(?:(?:lots?\s+of|heavy|many|tons?\s+of|flashy|rich|complex|elaborate|3d|full[\s-]?screen|big|large)\s+(?:animations?|videos?|motion|effects?|parallax|visuals?|graphics?|video\s+backgrounds?)|heavy\s+video(?:s)?(?:\s+on\s+every\s+page)?|auto[\s-]?play(?:ing)?\s+videos?|(?:background\s+)?videos?\s+on\s+every\s+page|animations?\s+(?:and\s+)?(?:heavy\s+)?videos?\s+(?:on\s+every\s+page|everywhere)|(?:big|large|full[\s-]?screen)\s+video\s+backgrounds?(?:\s+and\s+animations?\s+everywhere)?|animations?\s+everywhere|every\s+page\s+(?:should|must|needs?\s+to|to)\s+(?:have|include|feature)\s+(?:lots?\s+of\s+)?(?:animations?|videos?|heavy\s+media))\b/i;

const NO_COD_REGEX =
  /\b(?:no|without|don'?t\s+(?:need|want|offer|accept|allow|support)|do\s+not\s+(?:need|want|offer|accept|allow|support)|disable|remove)\s+(?:any\s+)?(?:cash[\s-]on[\s-]delivery|cod)\b|\b(?:cash[\s-]on[\s-]delivery|cod)\s+(?:is\s+|are\s+)?(?:not\s+(?:allowed|accepted|offered|available|supported|needed|required))|\b(?:cash[\s-]on[\s-]delivery|cod)\s+nahi(?:\s+(?:chahiye|lena|rakhna|hona))?\b/i;

const YES_COD_REGEX =
  /(?<!n't\s)(?<!not\s)(?<!no\s)(?<!without\s)\b(?:(?:allow|accept|offer|enable|include|need|want|support|require|provide)\s+(?:cash[\s-]on[\s-]delivery|cod)|(?:cash[\s-]on[\s-]delivery|cod)\s+(?:is\s+|are\s+)?(?:required|mandatory|needed|must\s+be\s+available|should\s+be\s+(?:available|offered|allowed|enabled)|available\s+hona\s+chahiye|hona\s+chahiye|chahiye)|(?:customers?|buyers?|users?)\s+(?:must|should|can|need\s+to)\s+(?:pay\s+)?(?:via\s+|by\s+|with\s+)?(?:cash[\s-]on[\s-]delivery|cod))\b/i;

const NO_RETURNS_REGEX =
  /\b(?:no\s+returns?(?:\s+(?:policy|allowed|accepted))?|no\s+refunds?\s+or\s+returns?|returns?\s+(?:are\s+)?not\s+(?:allowed|accepted|permitted|available)|(?:don'?t|do\s+not)\s+(?:allow|accept|offer)\s+(?:any\s+)?returns?|non[\s-]?returnable|all\s+sales\s+(?:are\s+)?final|without\s+(?:any\s+)?returns?|returns?\s+nahi(?:\s+(?:hoga|honge|milega|chahiye|allowed))?)\b/i;

const YES_RETURNS_DAYS_REGEX =
  /(?<!n't\s)(?<!not\s)(?<!no\s)\b(?:(?:returns?|refunds?)\s+(?:are\s+)?(?:allowed|accepted|available|possible|permitted)\s+(?:within|for|up\s+to)\s+\d+\s*(?:days?|weeks?)|(?:allow|accept|offer|support)\s+(?:easy\s+|free\s+)?returns?\s+(?:within|for|up\s+to)\s+\d+\s*(?:days?|weeks?)|(?:can|may|should\s+be\s+able\s+to)\s+return\s+[^.!?\n]{0,30}(?:within|for|up\s+to)\s+\d+\s*(?:days?|weeks?)|(?:easy|free|\d+[\s-]?days?)\s+returns?(?:\s+policy)?|\breturn\s+(?:policy\s+)?(?:of\s+|within\s+)\d+\s*(?:days?|weeks?)|\d+\s*(?:days?|din|weeks?)\s+ke\s+andar\s+returns?(?:\s+(?:allowed|hoga|milega|hai))?)\b/i;

const NO_ONLINE_PAYMENT_REGEX =
  /\b(?:no\s+online\s+payments?(?:\s+(?:needed|required))?(?!\s+(?:fee|fees|charge|charges|gateway\s+fee))|online\s+payments?\s+(?:are\s+|is\s+)?not\s+(?:required|needed|wanted|accepted|allowed|enabled)|(?:don'?t|do\s+not)\s+(?:need|want|require|wish)(?:\s+to\s+(?:take|accept|collect|process|handle))?\s+(?:any\s+)?(?:online\s+payments?|payments?\s+online)|without\s+(?:any\s+)?(?:online\s+payments?|payments?\s+online)|no\s+payments?\s+(?:on\s+the\s+site|online)(?:\s+(?:needed|required))?|no\s+(?:taking|accepting)\s+payments?\s+online)\b/i;

const COD_ONLY_REGEX =
  /\b(?:cod\s+only|cash[\s-]on[\s-]delivery\s+only|only\s+(?:accept\s+|allow\s+|offer\s+|take\s+|support\s+)?(?:cash[\s-]on[\s-]delivery|cod)|strictly\s+(?:cash[\s-]on[\s-]delivery|cod)|(?:cash[\s-]on[\s-]delivery|cod)\s+exclusively|pay(?:ment)?\s+only\s+(?:on|at)\s+delivery)\b/i;

const ONLINE_PAYMENT_REQ_REGEX =
  /\b(?:mandatory\s+online\s+checkout|online\s+payment\s+checkout|(?:customers?|users?|buyers?|visitors?)\s+(?:should|must|can|will|need\s+to|have\s+to)\s+(?:be\s+able\s+to\s+)?pay\s+(?:in\s+full\s+online|upfront\s+online|online|(?:by|via|with|using)\s+(?:their\s+|a\s+|the\s+)?(?:upi|gpay|google\s+pay|phonepe|paytm|cards?|credit\s+cards?|debit\s+cards?|net\s?banking|razorpay|stripe|paypal))|pay\s+in\s+full\s+online|full\s+payment\s+online|prepaid\s+only|must\s+pay\s+(?:in\s+full\s+)?online|pay\s+(?:online\s+)?(?:by|via|with|using)\s+(?:their\s+|a\s+|the\s+)?(?:upi|gpay|google\s+pay|phonepe|paytm|cards?|credit\s+cards?|debit\s+cards?|net\s?banking|razorpay|stripe|paypal)(?:\s+at\s+checkout)?|(?<!to\s)(?<!not\s)(?<!don't\s)accept\s+(?:online\s+payments?|upi|cards?|razorpay|stripe|paypal)|pay\s+online)\b/i;

const DIGITAL_ONLY_REGEX =
  /\b(?:only\s+(?:sells?|offers?|provides?|have|has)\s+digital\s+(?:downloads?|products?|goods?|files?|items?|ebooks?)|(?:sells?|offers?|provides?)\s+digital\s+(?:downloads?|products?|goods?|files?|items?)\s+only|digital[\s-]only\s+(?:downloads?|products?|goods?|store|shop|items?)|exclusively\s+digital\s+(?:downloads?|products?|goods?|items?)|strictly\s+digital\s+(?:downloads?|products?|goods?)|no\s+physical\s+(?:products?|goods?|items?|shipping|parcels?))\b/i;

const PHYSICAL_SHIPPING_REGEX =
  /(?<!no\s)(?<!without\s)(?<!not\s)\b(?:ship\s+(?:every|all|each|physical|the|customer)?\s*(?:orders?|products?|items?|parcels?|packages?)(?:\s+(?:by|via|through)\s+(?:courier|post|mail))?|courier\s+delivery|send\s+(?:every|all|each|physical|the)?\s*(?:orders?|products?|items?|parcels?)\s+(?:by|via|through)\s+(?:courier|post|mail|shipping)|dispatch\s+(?:every|all|each|physical|the)?\s*(?:orders?|products?|items?|parcels?)\s+(?:by|via|through)\s+(?:courier|post|shipping)|physical\s+(?:delivery|shipping|dispatch)|deliver\s+(?:every|all|each)?\s*(?:orders?|products?|parcels?)?\s*(?:by|via)\s+courier|nationwide\s+shipping)\b/i;

const NO_RUSH_REGEX =
  /\b(?:no\s+rush|no\s+hurry|no\s+urgency|not\s+urgent|whenever\s+(?:it'?s\s+)?ready|no\s+strict\s+deadline)\b/i;

const URGENT_DEADLINE_REGEX =
  /\b(?:launch\s+next\s+week|next\s+week|immediately|(?<!not\s)(?<!no\s)urgent(?:ly)?|in\s+[1-5]\s+days?|within\s+(?:a\s+week|\d\s+days?)|by\s+tomorrow|tonight|asap|(?:must|needs?\s+to|has\s+to|should)\s+be\s+(?:live|ready|launched|done|finished)\s+(?:by|before)\s+(?:this\s+|next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|the\s+weekend|end\s+of\s+(?:the\s+)?week)|(?:live|launch|ready|due|finish|deliver|ship)\s+(?:by|before)\s+(?:this\s+|next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|by\s+(?:this\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i;

const NO_USER_DATA_REGEX =
  /\b(?:(?:don'?t|do\s+not)(?:\s+(?:want|need|wish)\s+to)?\s+(?:store|save|keep|collect|retain|record)\s+(?:any\s+)?(?:user|customer|personal|member|buyer)\s+(?:data|info(?:rmation)?|details?|records?)|no\s+(?:user|customer|personal|member|buyer)\s+(?:data|info(?:rmation)?|details?)\s+(?:should\s+be\s+|is\s+|will\s+be\s+)?(?:stored|saved|kept|collected|retained)|store\s+no\s+(?:user|customer|personal|member)\s+(?:data|info(?:rmation)?|details?)|zero\s+(?:user|customer|personal)\s+data\s+(?:storage|retention|collection)|(?:don'?t|do\s+not)\s+(?:save|store|keep|collect)\s+anything\s+about\s+(?:users?|customers?|members?|buyers?)|nothing\s+(?:about|from)\s+(?:users?|customers?)\s+(?:is|should\s+be)\s+(?:stored|saved|kept))\b/i;

const ORDER_HISTORY_REGEX =
  /(?<!don't\s)(?<!do\s+not\s)(?<!no\s)(?<!without\s)\b(?:(?:remember|save|store|keep|track|record|retain|show|view|access|maintain)\s+(?:each|every|all|the|their|a)?\s*(?:customer'?s?|user'?s?|member'?s?|buyer'?s?)?\s*(?:past\s+|previous\s+|old\s+|full\s+|entire\s+|complete\s+)?(?:order\s+history|purchase\s+history|past\s+orders?|previous\s+orders?|booking\s+history|saved\s+preferences|saved\s+addresses|profile\s+details)|(?:customer|user|member|buyer)s?'?\s+(?:order\s+history|purchase\s+history|past\s+orders?|previous\s+orders?|booking\s+history|saved\s+addresses))\b/i;

function findUnnegatedSentenceQuote(
  sources: QuoteSource[],
  matchRegex: RegExp,
  negationRegex: RegExp,
  decisionId: ChecklistId,
): IssueEvidenceQuote | null {
  for (const src of sources) {
    if (!src.text) continue;
    const sentences = splitSourceSentences(src.text);
    for (const sentence of sentences) {
      if (!matchRegex.test(sentence)) continue;
      if (negationRegex.test(sentence)) continue;
      const verified = verifyQuoteAcrossSources(sentence, [src]);
      if (!verified) continue;
      const replyNumber = src.sourceId.startsWith("reply-")
        ? Number(src.sourceId.replace("reply-", "")) || undefined
        : undefined;
      return {
        quote: verified.matchedQuote,
        sourceType: src.sourceId.startsWith("reply-") ? "reply" : "request",
        sourceId: src.sourceId,
        sourceLabel: src.sourceLabel,
        decisionId,
        replyNumber,
      };
    }
  }
  return null;
}

function findSnippetQuote(
  sources: QuoteSource[],
  regex: RegExp,
  decisionId: ChecklistId,
): IssueEvidenceQuote | null {
  for (const src of sources) {
    if (!src.text) continue;
    const match = src.text.match(regex);
    if (!match || !match[0]) continue;
    const verified = verifyQuoteAcrossSources(match[0], [src]);
    if (!verified) continue;
    const replyNumber = src.sourceId.startsWith("reply-")
      ? Number(src.sourceId.replace("reply-", "")) || undefined
      : undefined;
    return {
      quote: verified.matchedQuote,
      sourceType: src.sourceId.startsWith("reply-") ? "reply" : "request",
      sourceId: src.sourceId,
      sourceLabel: src.sourceLabel,
      decisionId,
      replyNumber,
    };
  }
  return null;
}

function getDecisionIdSet(category: ProjectCategory): Set<ChecklistId> {
  return new Set(getChecklistForCategory(category).map((c) => c.id));
}

function mergeIssueStatus(
  candidate: ProjectIssue,
  existingById: Map<string, ProjectIssue>,
): ProjectIssue {
  const prev = existingById.get(candidate.id);
  if (!prev) return candidate;
  // Preserve human resolution so re-running deterministic rules never re-opens a resolved issue.
  if (prev.status === "resolved") {
    return {
      ...candidate,
      status: "resolved",
      resolution: prev.resolution,
      timestamp: prev.timestamp,
    };
  }
  return {
    ...candidate,
    timestamp: prev.timestamp,
  };
}

/**
 * Returns true if any unresolved blocking contradiction exists.
 */
export function hasBlockingOpenContradiction(issues: ProjectIssue[] = []): boolean {
  return issues.some(
    (issue) =>
      issue.status === "open" &&
      issue.type === "contradiction" &&
      issue.severity === "blocking",
  );
}

/**
 * Returns the set of checklist IDs currently involved in an open blocking contradiction.
 */
export function getOpenContradictionChecklistIds(
  issues: ProjectIssue[] = [],
): Set<ChecklistId> {
  const ids = new Set<ChecklistId>();
  for (const issue of issues) {
    if (
      issue.status === "open" &&
      issue.type === "contradiction" &&
      issue.severity === "blocking"
    ) {
      for (const did of issue.involvedDecisionIds) {
        ids.add(did);
      }
    }
  }
  return ids;
}

/**
 * Returns true if an unresolved changed_decision issue exists for the given decision.
 */
export function getOpenChangedDecisions(issues: ProjectIssue[] = []): ProjectIssue[] {
  return issues.filter((i) => i.status === "open" && i.type === "changed_decision");
}

function makeIssue(params: {
  id: string;
  type: IssueType;
  severity: IssueSeverity;
  origin?: "deterministic" | "ai_suggested";
  relationType?: DependencyRelation;
  involvedDecisionIds: ChecklistId[];
  evidenceQuotes: IssueEvidenceQuote[];
  plainLanguageExplanation: string;
  whyItMatters: string;
  clarificationQuestion: string;
  labelA?: string;
  labelB?: string;
  valueA?: string;
  valueB?: string;
  targetChecklistId?: ChecklistId;
  targetSubField?: SubFieldKey;
}): ProjectIssue {
  return {
    id: params.id,
    type: params.type,
    severity: params.severity,
    origin: params.origin ?? "deterministic",
    relationType: params.relationType,
    involvedDecisionIds: Array.from(new Set(params.involvedDecisionIds)),
    evidenceQuotes: params.evidenceQuotes,
    plainLanguageExplanation: params.plainLanguageExplanation,
    whyItMatters: params.whyItMatters,
    clarificationQuestion: params.clarificationQuestion,
    status: "open",
    labelA: params.labelA,
    labelB: params.labelB,
    valueA: params.valueA,
    valueB: params.valueB,
    targetChecklistId: params.targetChecklistId,
    targetSubField: params.targetSubField,
    timestamp: Date.now(),
  };
}

function isConfirmedLike(sf: SubFieldState | undefined): boolean {
  return Boolean(sf && (sf.state === "confirmed" || sf.state === "not_required"));
}

/**
 * Collects distinct confirmed/requested page names from verified points belonging to `pages`.
 */
export function collectPageNames(points: Point[]): { names: string[]; pointIds: string[] } {
  const seen = new Set<string>();
  const names: string[] = [];
  const pointIds: string[] = [];
  const skipPhrases = /\b(one[\s-]?page|single[\s-]?page|separate\s+pages?|multiple\s+pages?)\b/i;

  for (const p of points) {
    if (p.reviewStatus === "rejected" || !p.quoteVerified) continue;
    if (p.checklistId !== "pages") continue;
    if (p.kind === "unclear") continue;
    if (skipPhrases.test(p.quote)) continue;

    // Preserve concise page labels
    const cleaned = p.quote.replace(/\s+pages?$/i, "").trim();
    const label = cleaned
      ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
      : p.text;
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      names.push(label);
      pointIds.push(p.id);
    }
  }

  return { names, pointIds };
}

/**
 * Deterministic category-specific contradiction, tension, and dependency rules.
 * Preserves existing human resolutions and previously accepted AI-suggested/changed-decision issues.
 */
export function detectDeterministicIssues(
  category: ProjectCategory,
  sources: QuoteSource[],
  points: Point[],
  subFields: Partial<Record<SubFieldKey, SubFieldState>>,
  existingIssues: ProjectIssue[] = [],
): ProjectIssue[] {
  const existingById = new Map(existingIssues.map((i) => [i.id, i]));
  const combined = sources.map((s) => s.text).join("\n");
  const validIds = getDecisionIdSet(category);
  const detected: ProjectIssue[] = [];

  const hasLowBudgetWord = /\b(cheap|very\s+low\s+budget|extremely\s+limited|tight\s+budget|minimal\s+budget|low\s+cost|super\s+cheap)\b/i.test(
    combined,
  );
  const lowNumericBudgetMatch = findAllMatchingSentences(sources, "budget")
    .map((entry) => ({ ...entry, parsed: parseSingleBudgetFromSentence(entry.text) }))
    .find((entry) => {
      if (!entry.parsed) return false;
      const { value, currency } = entry.parsed;
      if (currency === "USD" || currency === "EUR" || currency === "GBP") {
        return value > 0 && value <= 500;
      }
      return value >= 1000 && value <= 25000;
    });
  const hasLowBudget = hasLowBudgetWord || Boolean(lowNumericBudgetMatch);

  const largeScopeRegex =
    /\b(?:premium\s+luxury(?:\s+brand)?|luxury(?:\s+brand)?|complete\s+premium|advanced\s+(?:payment|features?)|(?:full\s+)?inventory(?:\s+management|\s+tracking|\s+sync|\s+system)?|multiple\s+integrations?|enterprise|large\s+(?:product\s+)?(?:catalogue|catalog|inventory|store)|(?:[1-9]\d{2,}|hundreds?\s+of|thousands?\s+of)\s+(?:products?|items?|skus?|listings?|pages?|users?))\b/i;
  const hasPremiumOrLargeScope = largeScopeRegex.test(combined);
  const hasUrgentDeadline = URGENT_DEADLINE_REGEX.test(combined);
  const hasNoRush = NO_RUSH_REGEX.test(combined);
  const pagesResolvedOnePage =
    subFields.pages?.state === "confirmed" &&
    /\b(?:one|single|1)[\s-]?page\b/i.test(subFields.pages.value || "");
  const countSeparatePageList = (): number | null => {
    const m = combined.match(/\bseparate\s+pages?\s+(?:for|including|like|such\s+as)\s+([^.!?\n;]+)/i);
    if (m && m[1]) {
      const cleaned = m[1]
        .replace(/\b(?:and|or)\b/gi, ",")
        .replace(/\b(?:with|plus|on|in|for)\s+(?:a|the|no|launch|budget)\b.*$/i, "")
        .trim();
      const items = cleaned
        .split(/\s*[,&]\s*/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      if (items.length > 0) return items.length;
    }
    const collected = collectPageNames(points).names;
    return collected.length > 0 ? collected.length : null;
  };
  const separatePageCount = countSeparatePageList();
  const separatePagesCountsAsLargeScope =
    !pagesResolvedOnePage &&
    !(separatePageCount !== null && separatePageCount <= 3);
  const extensiveScopeRegex = separatePagesCountsAsLargeScope
    ? /\b(?:separate\s+pages|(?:full\s+)?inventory(?:\s+management|\s+tracking|\s+sync|\s+system)?|customer\s+accounts|advanced\s+payment|complete\s+premium|e-?commerce\s+platform|large\s+(?:product\s+)?(?:catalogue|catalog|inventory|store)|(?:[1-9]\d{2,}|hundreds?\s+of|thousands?\s+of)\s+(?:products?|items?|skus?|listings?|pages?|users?))\b/i
    : /\b(?:(?:full\s+)?inventory(?:\s+management|\s+tracking|\s+sync|\s+system)?|customer\s+accounts|advanced\s+payment|complete\s+premium|e-?commerce\s+platform|large\s+(?:product\s+)?(?:catalogue|catalog|inventory|store)|(?:[1-9]\d{2,}|hundreds?\s+of|thousands?\s+of)\s+(?:products?|items?|skus?|listings?|pages?|users?))\b/i;
  const hasExtensiveScope = extensiveScopeRegex.test(combined);

  // ---------------- WEBSITE RULES ----------------
  if (category === "website") {
    // 1. One-page / single-page website vs multiple/separate/different pages
    const onePageQ = findSnippetQuote(
      sources,
      /\b(?:(?:one|single|1)[\s-]?page(?:r)?(?:\s+website|\s+site|\s+layout|\s+only)?|(?:just|only)\s+(?:one|a\s+single|1)\s+page(?:\s+website|\s+site)?)\b/i,
      "pages",
    );
    const multiPageQ = findSnippetQuote(
      sources,
      /\b(?:separate|different|multiple|individual|dedicated|several|distinct|alag(?:[\s-]alag)?)\s+(?:[a-z,\s]{0,40}\s+)?pages?\b|\bmulti[\s-]?page(?:\s+website|\s+site)?\b|\b(?:home|about|menu|contact|shop|blog|careers|gallery|services|pricing|faq|portfolio)\s+page\s*(?:,|and|&)\s*(?:[a-z,\s]{0,25}\s*)?(?:home|about|menu|contact|shop|blog|careers|gallery|services|pricing|faq|portfolio)\s+page\b|\bown\s+pages?\b/i,
      "pages",
    );
    const { names: pageNames } = collectPageNames(points);
    if (onePageQ && (multiPageQ || pageNames.length >= 2)) {
      const secondaryEvidence =
        multiPageQ ??
        findSnippetQuote(
          sources,
          new RegExp(`\\b${pageNames[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"),
          "pages",
        );
      if (secondaryEvidence) {
        const listSummary = pageNames.length > 0 ? ` (${pageNames.join(", ")})` : "";
        detected.push(
          mergeIssueStatus(
            makeIssue({
              id: "det-web-onepage-vs-multipage",
              type: "contradiction",
              severity: "blocking",
              relationType: "conflicts_with",
              involvedDecisionIds: ["pages"],
              evidenceQuotes: [onePageQ, secondaryEvidence],
              plainLanguageExplanation: `The request asks for both a single one-page layout and separate pages${listSummary}.`,
              whyItMatters: "Navigation structure, design effort, and timeline change significantly between a one-page site and a multi-page site.",
              clarificationQuestion: `Should this be a single scrolling page with sections${listSummary}, or separate pages with their own URLs?`,
              labelA: "One-page website",
              labelB: pageNames.length > 0 ? `Separate pages: ${pageNames.join(", ")}` : "Separate pages",
              valueA: "One-page website",
              valueB: pageNames.length > 0 ? pageNames.join(", ") : "Multiple separate pages",
              targetChecklistId: "pages",
              targetSubField: "pages",
            }),
            existingById,
          ),
        );
      }
    }

    // 2. Informational-only website vs online checkout
    const infoOnlyQ = findSnippetQuote(
      sources,
      /\b(?:informational(?:\s+only)?|brochure(?:\s+only)?|display\s+only|showcase\s+only|no\s+online\s+(?:sales|selling|orders?))\s*(?:website|site)?\b/i,
      "order_fulfilment_payment",
    );
    const checkoutQ = findSnippetQuote(
      sources,
      /\b(?:online\s+checkout|shopping\s+cart|add\s+to\s+cart|buy\s+online|accept\s+online\s+payments?)\b/i,
      "order_fulfilment_payment",
    );
    if (infoOnlyQ && checkoutQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-web-info-vs-checkout",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["pages", "order_fulfilment_payment"],
            evidenceQuotes: [infoOnlyQ, checkoutQ],
            plainLanguageExplanation: "The request describes an informational-only site while also asking for online checkout or cart functionality.",
            whyItMatters: "Online checkout adds payment security, order handling, and legal/policy requirements beyond a showcase website.",
            clarificationQuestion: "Should the site only showcase information, or do visitors need to pay and check out online?",
            labelA: "Informational only (no checkout)",
            labelB: "Enable online checkout",
            valueA: "Not required",
            valueB: "Online checkout required",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "online_payment",
          }),
          existingById,
        ),
      );
    }

    // 3. Handled cross-category below with sentence-level verbatim quotes (det-web-nologin-vs-memberonly).

    // 4. Online payment "not required / don't want to take payments online" vs pay online/card at checkout
    const webNoPayRegex = new RegExp(`${NO_ONLINE_PAYMENT_REGEX.source}|${COD_ONLY_REGEX.source}`, "i");
    const webNoPayQ = findSentenceQuote(sources, webNoPayRegex, "order_fulfilment_payment");
    const webPayOnlineReqQ =
      findUnnegatedSentenceQuote(sources, ONLINE_PAYMENT_REQ_REGEX, webNoPayRegex, "order_fulfilment_payment") ??
      findSnippetQuote(sources, ONLINE_PAYMENT_REQ_REGEX, "order_fulfilment_payment");
    if (
      (webNoPayQ || subFields.online_payment?.state === "not_required") &&
      webPayOnlineReqQ
    ) {
      const sideA =
        webNoPayQ ?? {
          quote: subFields.online_payment?.value || "Not required",
          sourceType: "request" as const,
          sourceId: "request",
          sourceLabel: subFields.online_payment?.sourceLabel || "Earlier decision",
          decisionId: "order_fulfilment_payment" as const,
        };
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-web-nopay-vs-payonline",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["order_fulfilment_payment"],
            evidenceQuotes: [sideA, webPayOnlineReqQ],
            plainLanguageExplanation: "One statement excludes online payment while another requires customers to pay online.",
            whyItMatters: "Payment gateway onboarding, checkout flows, and refund terms depend on whether online payment is enabled.",
            clarificationQuestion: "Should online payment be turned off completely, or do you want customers to pay online?",
            labelA: "Online payment not required",
            labelB: "Accept online payment",
            valueA: "Not required",
            valueB: "Online payment enabled",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "online_payment",
          }),
          existingById,
        ),
      );
    }

    // Dependencies (Website)
    const bookingQ = findSnippetQuote(sources, /\bonline\s+(?:booking|appointments?|reservations?|table\s+booking)\b/i, "order_fulfilment_payment");
    if (bookingQ && !isConfirmedLike(subFields.order_fulfilment)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-web-booking-workflow",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["order_fulfilment_payment"],
            evidenceQuotes: [bookingQ],
            plainLanguageExplanation: "Online booking requires a defined booking workflow and availability management.",
            whyItMatters: "Without slot rules and confirmation handling, visitors could double-book or submit unhandled requests.",
            clarificationQuestion: "How should booking availability, time slots, and confirmations be managed?",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "order_fulfilment",
          }),
          existingById,
        ),
      );
    }

    const orderingQ = findSnippetQuote(sources, /\bplace\s+orders?\s+online\b|\bonline\s+ordering\b/i, "order_fulfilment_payment");
    if (orderingQ && (!isConfirmedLike(subFields.order_fulfilment) || !isConfirmedLike(subFields.online_payment))) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-web-ordering-process",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["order_fulfilment_payment"],
            evidenceQuotes: [orderingQ],
            plainLanguageExplanation: "Online ordering requires deciding both the payment method and the fulfilment option (delivery or pickup).",
            whyItMatters: "Whether customers pay online or at pickup, and whether orders are picked up or delivered, drives checkout and logistics.",
            clarificationQuestion: "Once a customer places an order online, how will they pay and will it be store pickup or delivery?",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "order_fulfilment",
          }),
          existingById,
        ),
      );
    }

    const onlinePayQ = findUnnegatedSentenceQuote(
      sources,
      /\b(?:online\s+payments?|pay\s+online|upi|credit\s+cards?|debit\s+cards?|razorpay|stripe)\b/i,
      webNoPayRegex,
      "order_fulfilment_payment",
    );
    if (onlinePayQ && subFields.online_payment?.state !== "not_required" && !/razorpay|stripe|paypal|cashfree|paytm/i.test(combined)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-web-payment-config",
            type: "dependency",
            severity: "info",
            relationType: "depends_on",
            involvedDecisionIds: ["order_fulfilment_payment"],
            evidenceQuotes: [onlinePayQ],
            plainLanguageExplanation: "Accepting online payments requires choosing and configuring a payment gateway account.",
            whyItMatters: "Merchant verification and gateway fees affect launch timelines and ongoing cost.",
            clarificationQuestion: "Which payment provider (for example Razorpay, Stripe, or Cashfree) will you use?",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "online_payment",
          }),
          existingById,
        ),
      );
    }

    const noLoginQ = findSnippetQuote(sources, NO_LOGIN_REGEX, "pages");
    const accountQ = findSnippetQuote(sources, /\b(?:customer\s+accounts?|member\s+accounts?|user\s+accounts?|member\s+login)\b/i, "pages");
    if (accountQ && !noLoginQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-web-accounts-auth",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["pages"],
            evidenceQuotes: [accountQ],
            plainLanguageExplanation: "Customer accounts require authentication (login, signup, password reset, and secure storage).",
            whyItMatters: "Account security adds backend setup and ongoing maintenance beyond a static website.",
            clarificationQuestion: "How should users sign in (email/password, phone OTP, or Google sign-in)?",
            targetChecklistId: "pages",
            targetSubField: "pages",
          }),
          existingById,
        ),
      );
    }
  }

  // ---------------- MOBILE APP RULES ----------------
  if (category === "mobile_app") {
    const androidOnlyQ = findSentenceQuote(
      sources,
      /\b(?:android[\s-]only|only\s+(?:on|for)\s+android|only\s+(?:want|need|build|support|target|make)\s+(?:an?\s+|the\s+|this\s+)?(?:app|version|release)?\s*(?:on|for)\s+android|(?<!not\s)only\s+android(?!\s+(?:and|or)\b)|exclusively\s+(?:on|for)\s+android|just\s+(?:on|for)\s+android|sirf\s+android)\b/i,
      "target_platforms",
    );
    const iosConflictQ = findUnnegatedSentenceQuote(
      sources,
      /\b(?:ios[\s-]only|iphone[\s-]only|ipad[\s-]only|only\s+(?:on|for)\s+(?:ios|iphone|ipad)|(?:should|must|needs?\s+to|has\s+to|will|also)\s+(?:also\s+)?(?:work|run|be\s+available|launch|support)\s+(?:on\s+)?(?:ios|iphone|ipad)|(?:works?|runs?|usable|compatible|available)\s+(?:on|with|for)\s+(?:ios|iphone|ipad)|support\s+(?:for\s+)?(?:ios|iphone|ipad)|on\s+(?:an?\s+)?(?:ios|iphone|ipad)\s+(?:too|as\s+well)|also\s+(?:need|want)\s+(?:it\s+)?(?:on|for)\s+(?:ios|iphone|ipad)|(?:ios|iphone|ipad)(?:\s+(?:and|or|&|,)\s+(?:ios|iphone|ipad))*\s+(?:users?|customers?|buyers?|people|owners?|devices?)\s+(?:must|should|need(?:s)?\s+to|have\s+to|has\s+to|can|will|may)\s+(?:be\s+able\s+to\s+)?(?:use|access|open|install|download|run|get)|(?:ios|iphone|ipad)\s+(?:par|pe)\s+bhi\s+chal(?:na|ega|e)?|(?:ios|iphone|ipad)\s+bhi\s+chahiye)\b/i,
      /\b(?:don'?t|do\s+not|not|no|without|skip|exclude)\s+(?:need|want|require|for|on)?\s*(?:ios|iphone|ipad)\b/i,
      "target_platforms",
    );
    const iosOnlyQ = findSentenceQuote(
      sources,
      /\b(?:ios[\s-]only|iphone[\s-]only|only\s+(?:on|for)\s+(?:ios|iphone)|only\s+(?:want|need|build|support|target|make)\s+(?:an?\s+|the\s+|this\s+)?(?:app|version|release)?\s*(?:on|for)\s+(?:ios|iphone)|exclusively\s+(?:on|for)\s+(?:ios|iphone)|sirf\s+(?:ios|iphone))\b/i,
      "target_platforms",
    );
    const androidConflictQ = findUnnegatedSentenceQuote(
      sources,
      /\b(?:(?:should|must|needs?\s+to|has\s+to|will|also)\s+(?:also\s+)?(?:work|run|be\s+available|launch|support)\s+(?:on\s+)?android|(?:works?|runs?|usable|compatible|available)\s+(?:on|with|for)\s+android|support\s+(?:for\s+)?android|on\s+android\s+(?:too|as\s+well)|also\s+(?:need|want)\s+(?:it\s+)?(?:on|for)\s+android|android\s+(?:users?|customers?|buyers?|people|owners?|devices?)\s+(?:must|should|need(?:s)?\s+to|have\s+to|has\s+to|can|will|may)\s+(?:be\s+able\s+to\s+)?(?:use|access|open|install|download|run|get)|android\s+(?:par|pe)\s+bhi\s+chal(?:na|ega|e)?|android\s+bhi\s+chahiye)\b/i,
      /\b(?:don'?t|do\s+not|not|no|without|skip|exclude)\s+(?:need|want|require|for|on)?\s*android\b/i,
      "target_platforms",
    );
    const isDeferredIosPhase =
      /\b(?:iphone|ios)\s+(?:later|in\s+phase\s*2|phase\s*2|afterwards|next\s+phase|down\s+the\s+road|eventually)\b/i.test(
        combined,
      ) && !/\bios[\s-]only\b/i.test(combined);
    const isDeferredAndroidPhase =
      /\bandroid\s+(?:later|in\s+phase\s*2|phase\s*2|afterwards|next\s+phase|down\s+the\s+road|eventually)\b/i.test(
        combined,
      ) && !/\bandroid[\s-]only\b/i.test(combined);

    if (androidOnlyQ && iosConflictQ && !isDeferredIosPhase) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-mob-android-only-vs-ios-only",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["target_platforms"],
            evidenceQuotes: [androidOnlyQ, iosConflictQ],
            plainLanguageExplanation: "The request states Android-only while also asking for iOS/iPhone support.",
            whyItMatters: "Target platforms determine the tech stack, store accounts, QA effort, and budget.",
            clarificationQuestion: "Should the app launch on Android only, iOS only, or both platforms?",
            labelA: "Android only",
            labelB: "Both Android and iOS",
            valueA: "Android only",
            valueB: "Android and iOS",
            targetChecklistId: "target_platforms",
            targetSubField: "target_platforms",
          }),
          existingById,
        ),
      );
    } else if (iosOnlyQ && androidConflictQ && !isDeferredAndroidPhase) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-mob-ios-only-vs-android",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["target_platforms"],
            evidenceQuotes: [iosOnlyQ, androidConflictQ],
            plainLanguageExplanation: "The request states iOS/iPhone-only while also asking for Android support.",
            whyItMatters: "Target platforms determine the tech stack, store accounts, QA effort, and budget.",
            clarificationQuestion: "Should the app launch on iOS only, Android only, or both platforms?",
            labelA: "iOS only",
            labelB: "Both iOS and Android",
            valueA: "iOS only",
            valueB: "Android and iOS",
            targetChecklistId: "target_platforms",
            targetSubField: "target_platforms",
          }),
          existingById,
        ),
      );
    }

    const offlineOnlyQ = findSnippetQuote(sources, /\boffline[\s-]only\b|\bno\s+internet\s+required\s+ever\b/i, "backend_data");
    const realtimeSyncQ = findSnippetQuote(sources, /\breal[\s-]?time\s+(?:cloud\s+)?sync(?:ing|hronization)?\b|\blive\s+cloud\s+sync\b/i, "backend_data");
    if (offlineOnlyQ && realtimeSyncQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-mob-offline-vs-sync",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["backend_data"],
            evidenceQuotes: [offlineOnlyQ, realtimeSyncQ],
            plainLanguageExplanation: "Offline-only operation directly conflicts with mandatory real-time cloud synchronization.",
            whyItMatters: "Real-time cloud sync requires backend infrastructure, network conflict resolution, and ongoing hosting.",
            clarificationQuestion: "Should data stay strictly local on the device, or sync to the cloud whenever online?",
            labelA: "Offline-only (local device)",
            labelB: "Cloud sync (offline-first)",
            valueA: "Offline-only local storage",
            valueB: "Offline-capable with real-time cloud sync",
            targetChecklistId: "backend_data",
            targetSubField: "backend_data",
          }),
          existingById,
        ),
      );
    }

    // No login vs accounts handled cross-category below with sentence-level verbatim quotes.
    const noAccountsQ = findSnippetQuote(sources, NO_LOGIN_REGEX, "user_accounts");

    // Dependencies (Mobile App)
    const acctQ = findSnippetQuote(sources, /\b(?:create\s+accounts?|sign\s?up|log\s?in|user\s+accounts?)\b/i, "user_accounts");
    if (acctQ && !noAccountsQ && !isConfirmedLike(subFields.backend_data)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-mob-accounts-backend",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["user_accounts", "backend_data"],
            evidenceQuotes: [acctQ],
            plainLanguageExplanation: "User accounts require an authentication method and backend/identity infrastructure.",
            whyItMatters: "Account security, data syncing, and password recovery depend on backend setup.",
            clarificationQuestion: "Which sign-in methods and cloud backend should power user accounts?",
            targetChecklistId: "backend_data",
            targetSubField: "backend_data",
          }),
          existingById,
        ),
      );
    }

    const pushQ = findSnippetQuote(sources, /\bpush\s+notifications?\b/i, "core_features");
    if (pushQ && !isConfirmedLike(subFields.backend_data)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-mob-push-service",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["core_features", "backend_data"],
            evidenceQuotes: [pushQ],
            plainLanguageExplanation: "Push notifications require a notification service (such as Firebase Cloud Messaging / APNs) and backend triggers.",
            whyItMatters: "Delivery rules, opt-in permissions, and backend credentials are needed before launch.",
            clarificationQuestion: "What events should trigger push notifications, and do you have a backend service planned?",
            targetChecklistId: "backend_data",
            targetSubField: "backend_data",
          }),
          existingById,
        ),
      );
    }

    const payQ = findSnippetQuote(sources, /\b(?:in[\s-]?app\s+purchases?|subscriptions?|payments?|pay\s+online)\b/i, "payments");
    if (payQ && subFields.payments?.state !== "not_required") {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-mob-payment-provider",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["payments"],
            evidenceQuotes: [payQ],
            plainLanguageExplanation: "In-app payments require selecting store billing (Play/App Store) or a compliant payment provider.",
            whyItMatters: "App store policies restrict which payment gateways can be used for digital goods and subscriptions.",
            clarificationQuestion: "Are payments for physical goods/services or digital subscriptions (which require store billing)?",
            targetChecklistId: "payments",
            targetSubField: "payments",
          }),
          existingById,
        ),
      );
    }

    const releaseQ = findSnippetQuote(sources, /\b(?:android|ios|play\s?store|app\s?store|beta|launch|publish)\b/i, "store_publishing");
    if (releaseQ && !isConfirmedLike(subFields.store_publishing)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-mob-store-accounts",
            type: "dependency",
            severity: "info",
            relationType: "blocks",
            involvedDecisionIds: ["store_publishing", "target_platforms"],
            evidenceQuotes: [releaseQ],
            plainLanguageExplanation: "App release requires Google Play and/or Apple Developer accounts and store review preparation.",
            whyItMatters: "Store account approval can take several days to weeks and involves annual/one-time developer fees.",
            clarificationQuestion: "Do you already own Google Play and Apple Developer accounts, or should we guide setup?",
            targetChecklistId: "store_publishing",
            targetSubField: "store_publishing",
          }),
          existingById,
        ),
      );
    }
  }

  // ---------------- E-COMMERCE RULES ----------------
  if (category === "ecommerce") {
    const ecomNoPayRegex = new RegExp(`${NO_ONLINE_PAYMENT_REGEX.source}|${COD_ONLY_REGEX.source}`, "i");
    const noOnlinePayQ = findSentenceQuote(sources, ecomNoPayRegex, "payment_methods");
    const onlineCheckoutQ =
      findUnnegatedSentenceQuote(sources, ONLINE_PAYMENT_REQ_REGEX, ecomNoPayRegex, "payment_methods") ??
      findSnippetQuote(sources, ONLINE_PAYMENT_REQ_REGEX, "payment_methods");
    if (noOnlinePayQ && onlineCheckoutQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-ecom-nopay-vs-checkout",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["payment_methods"],
            evidenceQuotes: [noOnlinePayQ, onlineCheckoutQ],
            plainLanguageExplanation: "The request excludes online payments while also requiring online payment checkout.",
            whyItMatters: "Payment gateway setup, fraud controls, and refund flows depend on whether online payment is enabled.",
            clarificationQuestion: "Should customers pay online at checkout (UPI/cards), or only Cash on Delivery?",
            labelA: "No online payment (COD only)",
            labelB: "Online payment checkout",
            valueA: "Cash on Delivery only (no online payment)",
            valueB: "Online payment enabled at checkout",
            targetChecklistId: "payment_methods",
            targetSubField: "payment_methods",
          }),
          existingById,
        ),
      );
    }

    // No COD vs COD required handled cross-category below with sentence-level verbatim quotes.

    const noDeliveryQ = findSnippetQuote(sources, /\bno\s+delivery\b|\bpickup\s+only\b|\bno\s+shipping\b/i, "shipping_delivery");
    const shippingQ = findSnippetQuote(sources, /\b(?:courier\s+delivery|shipping\s+zones?|nationwide\s+shipping|ship\s+(?:orders?|products?)|home\s+delivery)\b/i, "shipping_delivery");
    if (noDeliveryQ && shippingQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-ecom-nodelivery-vs-shipping",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["shipping_delivery"],
            evidenceQuotes: [noDeliveryQ, shippingQ],
            plainLanguageExplanation: "The request excludes delivery/shipping while also asking for courier delivery or shipping.",
            whyItMatters: "Shipping rates, courier APIs, and service zones are completely different from pickup-only orders.",
            clarificationQuestion: "Will orders be pickup only, courier/shipping delivery, or both?",
            labelA: "No delivery / pickup only",
            labelB: "Shipping & courier delivery",
            valueA: "Store pickup only (no shipping)",
            valueB: "Shipping and courier delivery enabled",
            targetChecklistId: "shipping_delivery",
            targetSubField: "shipping_delivery",
          }),
          existingById,
        ),
      );
    }

    const noInventoryQ = findSnippetQuote(sources, /\bno\s+inventory\s+tracking\b|\bno\s+stock\s+tracking\b/i, "inventory_management");
    const autoStockQ = findSnippetQuote(sources, /\b(?:automatic\s+stock\s+management|real[\s-]?time\s+inventory|auto[\s-]?sync\s+stock|low[\s-]stock\s+alerts?)\b/i, "inventory_management");
    if (noInventoryQ && autoStockQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-ecom-noinv-vs-autostock",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["inventory_management"],
            evidenceQuotes: [noInventoryQ, autoStockQ],
            plainLanguageExplanation: "The request states no inventory tracking while also asking for automatic stock management.",
            whyItMatters: "Inventory automation requires SKU rules, warehouse sync, and oversell protection.",
            clarificationQuestion: "Should stock be managed manually with no tracking, or automated per SKU?",
            labelA: "No inventory tracking",
            labelB: "Automated stock management",
            valueA: "Not required",
            valueB: "Automated stock tracking and alerts",
            targetChecklistId: "inventory_management",
            targetSubField: "inventory_management",
          }),
          existingById,
        ),
      );
    }

    // Dependencies (E-commerce)
    const orderQ = findSnippetQuote(sources, /\b(?:add\s+to\s+cart|shopping\s+cart|online\s+orders?|sell\s+\w+)\b/i, "product_catalogue");
    if (orderQ && !isConfirmedLike(subFields.product_catalogue)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-order-catalogue",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["product_catalogue"],
            evidenceQuotes: [orderQ],
            plainLanguageExplanation: "Online ordering requires a structured product catalogue (products, prices, and variants).",
            whyItMatters: "SKU count and variant complexity directly drive database design and setup time.",
            clarificationQuestion: "How many products, categories, and variants (size/color) will the store launch with?",
            targetChecklistId: "product_catalogue",
            targetSubField: "product_catalogue",
          }),
          existingById,
        ),
      );
    }

    const payOnlineQ = findSnippetQuote(sources, /\b(?:pay\s+online|online\s+payment|razorpay|stripe|upi|cards?|checkout)\b/i, "payment_methods");
    if (payOnlineQ && !isConfirmedLike(subFields.payment_methods)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-checkout-payment",
            type: "dependency",
            severity: "info",
            relationType: "blocks",
            involvedDecisionIds: ["payment_methods"],
            evidenceQuotes: [payOnlineQ],
            plainLanguageExplanation: "Online checkout depends on deciding exact payment methods and gateway credentials.",
            whyItMatters: "Gateways differ in fees, supported payment modes (UPI/cards/COD), and onboarding time.",
            clarificationQuestion: "Which payment methods (UPI, cards, netbanking, COD) and gateway should we integrate?",
            targetChecklistId: "payment_methods",
            targetSubField: "payment_methods",
          }),
          existingById,
        ),
      );
    }

    if (payOnlineQ && !isConfirmedLike(subFields.returns_refunds)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-payment-refunds",
            type: "dependency",
            severity: "info",
            relationType: "optional_prerequisite",
            involvedDecisionIds: ["payment_methods", "returns_refunds"],
            evidenceQuotes: [payOnlineQ],
            plainLanguageExplanation: "Accepting online payments requires a clear returns, cancellation, and refund policy.",
            whyItMatters: "Payment gateways and consumer protection rules typically require published refund terms.",
            clarificationQuestion: "What are your return window, cancellation rules, and refund method (original source or store credit)?",
            targetChecklistId: "returns_refunds",
            targetSubField: "returns_refunds",
          }),
          existingById,
        ),
      );
    }

    const delivQ = findSnippetQuote(sources, /\b(?:delivery|shipping|track\s+orders?|order\s+tracking)\b/i, "shipping_delivery");
    if (delivQ && !isConfirmedLike(subFields.shipping_delivery)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-delivery-shipping",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["shipping_delivery"],
            evidenceQuotes: [delivQ],
            plainLanguageExplanation: "Order delivery requires shipping zones, delivery fees, and courier/pickup rules.",
            whyItMatters: "Checkout totals and customer notifications cannot be configured without delivery rules.",
            clarificationQuestion: "Which areas do you ship to, how are shipping fees calculated, and which courier do you use?",
            targetChecklistId: "shipping_delivery",
            targetSubField: "shipping_delivery",
          }),
          existingById,
        ),
      );
    }

    const invQ = findSnippetQuote(sources, /\binventory\s+(?:management|tracking|automation)|stock\s+management\b/i, "inventory_management");
    if (invQ && !isConfirmedLike(subFields.inventory_management)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-inventory-rules",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["inventory_management"],
            evidenceQuotes: [invQ],
            plainLanguageExplanation: "Inventory automation requires SKU stock data and rules for out-of-stock handling.",
            whyItMatters: "Prevents overselling and decides whether staff update stock in admin or sync from another system.",
            clarificationQuestion: "Will stock be tracked per variant inside the store admin or synced from an external POS/sheet?",
            targetChecklistId: "inventory_management",
            targetSubField: "inventory_management",
          }),
          existingById,
        ),
      );
    }

    const taxQ = findSnippetQuote(sources, /\b(?:gst|tax\s+invoic(?:e|ing)|invoices?)\b/i, "tax_invoicing");
    if (taxQ && !isConfirmedLike(subFields.tax_invoicing)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-tax-rules",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["tax_invoicing"],
            evidenceQuotes: [taxQ],
            plainLanguageExplanation: "Tax invoicing requires GST/tax rates, HSN/tax breakdown, and invoice numbering rules.",
            whyItMatters: "Pricing (tax-inclusive vs exclusive) and downloadable PDF invoices must match accounting needs.",
            clarificationQuestion: "Are product prices tax-inclusive or exclusive, and do you need automated GST PDF invoices?",
            targetChecklistId: "tax_invoicing",
            targetSubField: "tax_invoicing",
          }),
          existingById,
        ),
      );
    }
  }

  // ---------------- CROSS-DOMAIN RULES ----------------
  // 1. Two different budget amounts (skip ranges and identical normalized amounts)
  if (validIds.has("budget")) {
    const budgetSentences = findAllMatchingSentences(sources, "budget")
      .map((entry) => ({ ...entry, parsed: parseSingleBudgetFromSentence(entry.text) }))
      .filter((entry): entry is { quote: IssueEvidenceQuote; text: string; parsed: ParsedBudget } => entry.parsed !== null);
    let firstBudget = budgetSentences[0];
    let secondBudget: typeof firstBudget | undefined;
    for (let i = 0; i < budgetSentences.length; i += 1) {
      for (let j = i + 1; j < budgetSentences.length; j += 1) {
        const a = budgetSentences[i];
        const b = budgetSentences[j];
        const sameCurrency = a.parsed.currency === b.parsed.currency || a.parsed.currency === "GENERIC" || b.parsed.currency === "GENERIC";
        if (sameCurrency && a.parsed.value !== b.parsed.value) {
          firstBudget = a;
          secondBudget = b;
          break;
        }
      }
      if (secondBudget) break;
    }
    if (firstBudget && secondBudget) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-two-budgets",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["budget"],
            evidenceQuotes: [firstBudget.quote, secondBudget.quote],
            plainLanguageExplanation: `Two different budget amounts are stated: "${firstBudget.parsed.raw}" and "${secondBudget.parsed.raw}".`,
            whyItMatters: "Scope, architecture, and estimate depend on which budget cap applies.",
            clarificationQuestion: `Which budget amount should we plan around: ${firstBudget.parsed.raw} or ${secondBudget.parsed.raw}?`,
            labelA: firstBudget.parsed.raw,
            labelB: secondBudget.parsed.raw,
            valueA: firstBudget.parsed.raw,
            valueB: secondBudget.parsed.raw,
            targetChecklistId: "budget",
            targetSubField: "budget",
          }),
          existingById,
        ),
      );
    }
  }

  // 2. Two different deadline dates (skip phase-2 / follow-up dates)
  if (validIds.has("deadline")) {
    const dateSentences = findAllMatchingSentences(sources, "deadline")
      .map((entry) => ({ ...entry, parsed: parseDeadlineDateFromSentence(entry.text) }))
      .filter((entry): entry is { quote: IssueEvidenceQuote; text: string; parsed: ParsedDeadlineDate } => entry.parsed !== null);
    let firstDate: (typeof dateSentences)[number] | undefined;
    let secondDate: (typeof dateSentences)[number] | undefined;
    for (let i = 0; i < dateSentences.length; i += 1) {
      for (let j = i + 1; j < dateSentences.length; j += 1) {
        if (datesConflict(dateSentences[i].parsed, dateSentences[j].parsed)) {
          firstDate = dateSentences[i];
          secondDate = dateSentences[j];
          break;
        }
      }
      if (secondDate) break;
    }
    if (firstDate && secondDate) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-two-deadlines",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["deadline"],
            evidenceQuotes: [firstDate.quote, secondDate.quote],
            plainLanguageExplanation: `Two different deadline dates are stated: "${firstDate.parsed.raw}" and "${secondDate.parsed.raw}".`,
            whyItMatters: "Conflicting launch dates change staffing, phasing, and what can fit into version 1.",
            clarificationQuestion: `Which deadline date should we target for launch: ${firstDate.parsed.raw} or ${secondDate.parsed.raw}?`,
            labelA: firstDate.parsed.raw,
            labelB: secondDate.parsed.raw,
            valueA: firstDate.parsed.raw,
            valueB: secondDate.parsed.raw,
            targetChecklistId: "deadline",
            targetSubField: "deadline",
          }),
          existingById,
        ),
      );
    }
  }

  // 3. "No login" vs members/users signing in or having accounts (all three categories)
  // Compatible case: "No login for visitors, admin login only" MUST NOT be flagged.
  {
    const loginDecisionId: ChecklistId =
      category === "mobile_app"
        ? "user_accounts"
        : category === "ecommerce"
          ? "payment_methods"
          : "pages";
    const loginSubField: SubFieldKey =
      category === "mobile_app"
        ? "user_accounts"
        : category === "ecommerce"
          ? "payment_methods"
          : "pages";
    const loginIssueId =
      category === "mobile_app"
        ? "det-mob-noaccounts-vs-accounts"
        : category === "ecommerce"
          ? "det-ecom-nologin-vs-accounts"
          : "det-web-nologin-vs-memberonly";

    const noLoginSent = findSentenceQuote(sources, NO_LOGIN_REGEX, loginDecisionId);
    const visitorOnlyAdminOnly =
      VISITOR_NO_LOGIN_ADMIN_ONLY_REGEX.test(combined) && ADMIN_LOGIN_ONLY_REGEX.test(combined);
    const memberLoginSent = findSentenceQuote(sources, MEMBER_LOGIN_REGEX, loginDecisionId);
    if (noLoginSent && memberLoginSent && !visitorOnlyAdminOnly) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: loginIssueId,
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: [loginDecisionId],
            evidenceQuotes: [noLoginSent, memberLoginSent],
            plainLanguageExplanation: "The request states no login while also asking for members or users to sign in or have accounts.",
            whyItMatters: "User accounts require authentication, password handling, and protected sessions.",
            clarificationQuestion: "Should there be no user login at all, or do members/users need accounts to sign in?",
            labelA: "No login",
            labelB: "User accounts / login required",
            valueA: "No user login required",
            valueB: "Users/members need accounts and login",
            targetChecklistId: loginDecisionId,
            targetSubField: loginSubField,
          }),
          existingById,
        ),
      );
    }
  }

  // 4. "No cash on delivery" vs COD required (all three categories)
  {
    const codDecisionId: ChecklistId =
      category === "ecommerce"
        ? "payment_methods"
        : category === "mobile_app"
          ? "payments"
          : "order_fulfilment_payment";
    const codSubField: SubFieldKey =
      category === "ecommerce"
        ? "payment_methods"
        : category === "mobile_app"
          ? "payments"
          : "online_payment";
    const codIssueId =
      category === "ecommerce"
        ? "det-ecom-nocod-vs-cod"
        : category === "mobile_app"
          ? "det-mob-nocod-vs-cod"
          : "det-web-nocod-vs-cod";

    const noCodSent = findSentenceQuote(sources, NO_COD_REGEX, codDecisionId);
    const yesCodSent = findSentenceQuote(sources, YES_COD_REGEX, codDecisionId);
    if (noCodSent && yesCodSent) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: codIssueId,
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: [codDecisionId],
            evidenceQuotes: [noCodSent, yesCodSent],
            plainLanguageExplanation: "The request both refuses and requires Cash on Delivery (COD).",
            whyItMatters: "Cash on Delivery changes checkout, order confirmation, and cash reconciliation.",
            clarificationQuestion: "Should Cash on Delivery be disabled or required for orders?",
            labelA: "No Cash on Delivery",
            labelB: "Offer Cash on Delivery",
            valueA: "Cash on Delivery not offered",
            valueB: "Cash on Delivery required",
            targetChecklistId: codDecisionId,
            targetSubField: codSubField,
          }),
          existingById,
        ),
      );
    }
  }

  // 5. "No returns" vs returns allowed within N days (all three categories)
  {
    const retDecisionId: ChecklistId =
      category === "ecommerce"
        ? "returns_refunds"
        : category === "mobile_app"
          ? "payments"
          : "order_fulfilment_payment";
    const retSubField: SubFieldKey =
      category === "ecommerce"
        ? "returns_refunds"
        : category === "mobile_app"
          ? "payments"
          : "online_payment";
    const retIssueId =
      category === "ecommerce"
        ? "det-ecom-noreturns-vs-returns"
        : category === "mobile_app"
          ? "det-mob-noreturns-vs-returns"
          : "det-web-noreturns-vs-returns";

    const noReturnsSent = findSentenceQuote(sources, NO_RETURNS_REGEX, retDecisionId);
    const yesReturnsSent = findSentenceQuote(sources, YES_RETURNS_DAYS_REGEX, retDecisionId);
    if (noReturnsSent && yesReturnsSent) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: retIssueId,
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: [retDecisionId],
            evidenceQuotes: [noReturnsSent, yesReturnsSent],
            plainLanguageExplanation: "The request states no returns while also allowing returns within a set number of days.",
            whyItMatters: "Refund policy affects customer policy pages, order states, and payment gateway compliance.",
            clarificationQuestion: "Are returns disallowed completely, or allowed within a specific number of days?",
            labelA: "No returns",
            labelB: "Returns allowed within N days",
            valueA: "No returns accepted",
            valueB: "Returns accepted within stated window",
            targetChecklistId: retDecisionId,
            targetSubField: retSubField,
          }),
          existingById,
        ),
      );
    }
  }

  // 6. Digital downloads only vs physical courier shipping (all three categories)
  {
    const digitalDecisionId: ChecklistId =
      category === "ecommerce"
        ? "shipping_delivery"
        : category === "mobile_app"
          ? "core_features"
          : "order_fulfilment_payment";
    const digitalSubField: SubFieldKey =
      category === "ecommerce"
        ? "shipping_delivery"
        : category === "mobile_app"
          ? "core_features"
          : "order_fulfilment";
    const digitalOnlySent = findSentenceQuote(sources, DIGITAL_ONLY_REGEX, digitalDecisionId);
    const courierSent = findSentenceQuote(sources, PHYSICAL_SHIPPING_REGEX, digitalDecisionId);
    if (digitalOnlySent && courierSent) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-digital-vs-shipping",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: [digitalDecisionId],
            evidenceQuotes: [digitalOnlySent, courierSent],
            plainLanguageExplanation: "The request states digital-only products while also asking to ship orders physically by courier.",
            whyItMatters: "Digital delivery and physical courier shipping require completely different checkout, fulfilment, and tracking workflows.",
            clarificationQuestion: "Will you sell only digital downloads, or do some/all orders need physical courier shipping?",
            labelA: "Digital downloads only",
            labelB: "Ship orders by courier",
            valueA: "Digital downloads only (no shipping)",
            valueB: "Physical shipping by courier",
            targetChecklistId: digitalDecisionId,
            targetSubField: digitalSubField,
          }),
          existingById,
        ),
      );
    }
  }

  // 7. No user data storage vs remembering customer order history (all three categories)
  {
    const dataDecisionId: ChecklistId =
      category === "mobile_app" ? "backend_data" : "hosting_domain";
    const dataSubField: SubFieldKey =
      category === "mobile_app" ? "backend_data" : "hosting_domain";
    const noDataSent = findSentenceQuote(sources, NO_USER_DATA_REGEX, dataDecisionId);
    const historySent = findSentenceQuote(sources, ORDER_HISTORY_REGEX, dataDecisionId);
    if (noDataSent && historySent) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-nodata-vs-history",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: [dataDecisionId],
            evidenceQuotes: [noDataSent, historySent],
            plainLanguageExplanation: "The request says not to store any user data while also asking to remember customer order history.",
            whyItMatters: "Keeping customer order history requires storing user records in a database with privacy and retention rules.",
            clarificationQuestion: "Should the app avoid storing user data completely, or store customer accounts and order history?",
            labelA: "Do not store user data",
            labelB: "Store customer order history",
            valueA: "No user data stored",
            valueB: "Store customer order history",
            targetChecklistId: dataDecisionId,
            targetSubField: dataSubField,
          }),
          existingById,
        ),
      );
    }
  }

  // 7. "No online ordering" vs customers able to order online (all three categories)
  {
    const orderDecisionId: ChecklistId =
      category === "ecommerce"
        ? "product_catalogue"
        : category === "mobile_app"
          ? "core_features"
          : "order_fulfilment_payment";
    const orderSubField: SubFieldKey =
      category === "ecommerce"
        ? "product_catalogue"
        : category === "mobile_app"
          ? "core_features"
          : "order_fulfilment";
    const orderNegationRegex = new RegExp(
      `${NO_ONLINE_ORDERING_REGEX.source}|\\b(?:must\\s+not|cannot|can'?t|not\\s+be\\s+able\\s+to|should\\s+not|shouldn'?t|won'?t)\\s+(?:[a-z]+\\s+){0,2}(?:buy|purchase|order|place\\s+orders?)\\b`,
      "i",
    );
    const noOrderingQ = findSentenceQuote(sources, NO_ONLINE_ORDERING_REGEX, orderDecisionId);
    const yesOrderingQ =
      findUnnegatedSentenceQuote(sources, YES_ONLINE_ORDERING_REGEX, orderNegationRegex, orderDecisionId) ??
      (() => {
        for (const src of sources) {
          if (!src.text) continue;
          const clauses = src.text
            .split(/(?<=[.!?।])\s+|\n+|,\s*(?:but|yet|however)\s+|;\s*/i)
            .map((c) => c.trim())
            .filter(Boolean);
          for (const clause of clauses) {
            if (!YES_ONLINE_ORDERING_REGEX.test(clause)) continue;
            if (orderNegationRegex.test(clause)) continue;
            const verified = verifyQuoteAcrossSources(clause, [src]);
            if (!verified) continue;
            const replyNumber = src.sourceId.startsWith("reply-")
              ? Number(src.sourceId.replace("reply-", "")) || undefined
              : undefined;
            return {
              quote: verified.matchedQuote,
              sourceType: src.sourceId.startsWith("reply-") ? "reply" : "request",
              sourceId: src.sourceId,
              sourceLabel: src.sourceLabel,
              decisionId: orderDecisionId,
              replyNumber,
            } as IssueEvidenceQuote;
          }
        }
        return null;
      })();
    if (noOrderingQ && yesOrderingQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-no-online-ordering-vs-ordering",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: [orderDecisionId],
            evidenceQuotes: [noOrderingQ, yesOrderingQ],
            plainLanguageExplanation: "The request says no online ordering while also asking for customers to place orders from the site.",
            whyItMatters: "Online ordering requires cart/order flows, notifications, and fulfilment rules that do not exist in a view-only site.",
            clarificationQuestion: "Should customers be able to place orders online, or should ordering stay offline/by phone only?",
            labelA: "No online ordering",
            labelB: "Allow online ordering",
            valueA: "No online ordering",
            valueB: "Customers can order online",
            targetChecklistId: orderDecisionId,
            targetSubField: orderSubField,
          }),
          existingById,
        ),
      );
    }
  }

  // 8. Non-blocking tension: "Keep it minimal" vs lots of animations / heavy video on every page
  {
    const styleDecisionId: ChecklistId = validIds.has("style_reference") ? "style_reference" : "pages";
    const minimalQ = findSentenceQuote(sources, MINIMAL_STYLE_REGEX, styleDecisionId);
    const heavyMediaQ =
      findUnnegatedSentenceQuote(
        sources,
        HEAVY_MEDIA_ANIM_REGEX,
        /\bno\s+heavy\s+(?:animations?|videos?|graphics?)/i,
        styleDecisionId,
      );
    if (minimalQ && heavyMediaQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-minimal-vs-heavy-media",
            type: "tension",
            severity: "warning",
            relationType: "conflicts_with",
            involvedDecisionIds: [styleDecisionId],
            evidenceQuotes: [minimalQ, heavyMediaQ],
            plainLanguageExplanation: `Minimal style wording ("${minimalQ.quote}") is in tension with heavy animations or video ("${heavyMediaQ.quote}").`,
            whyItMatters: "Heavy animations and video on every page slow down load times and increase design/build effort.",
            clarificationQuestion: "Do you prefer a fast, minimal design with light motion, or rich animations and videos across every page?",
            labelA: "Keep it minimal and fast",
            labelB: "Heavy animations and video",
            valueA: "Minimal design with light motion",
            valueB: "Animations and video across pages",
            targetChecklistId: styleDecisionId,
            targetSubField: "style_reference",
          }),
          existingById,
        ),
      );
    }
  }

  // A. Very low budget (wording or numeric) vs premium/luxury/large scope -> TENSION (not a direct contradiction!)
  if (hasLowBudget && hasPremiumOrLargeScope && validIds.has("budget")) {
    const budgetQ =
      findSnippetQuote(
        sources,
        /\b(?:cheap|very\s+low\s+budget|extremely\s+limited|tight\s+budget|minimal\s+budget|low\s+cost|super\s+cheap)\b/i,
        "budget",
      ) ?? lowNumericBudgetMatch?.quote ?? null;
    const scopeTargetId: ChecklistId = validIds.has("product_catalogue") && !/\b(?:premium\s+luxury|luxury)\b/i.test(combined)
      ? "product_catalogue"
      : validIds.has("style_reference")
        ? "style_reference"
        : validIds.has("product_catalogue")
          ? "product_catalogue"
          : "budget";
    const scopeQ =
      findSnippetQuote(
        sources,
        /\b(?:premium\s+luxury(?:\s+brand)?|luxury(?:\s+brand)?|complete\s+premium|advanced\s+(?:payment|features?)|inventory\s+management|multiple\s+integrations?|enterprise)\b/i,
        scopeTargetId,
      ) ?? findSentenceQuote(sources, largeScopeRegex, scopeTargetId);
    if (budgetQ && scopeQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-budget-vs-scope",
            type: "tension",
            severity: "warning",
            relationType: "conflicts_with",
            involvedDecisionIds: ["budget", scopeTargetId],
            evidenceQuotes: [budgetQ, scopeQ],
            plainLanguageExplanation: `Low budget ("${budgetQ.quote}") may be in tension with extensive scope ("${scopeQ.quote}").`,
            whyItMatters: "Custom design, integrations, large catalogues, and inventory systems increase build cost; priorities help keep MVP inside budget.",
            clarificationQuestion: "What is your maximum budget, and which features or products are must-have for launch versus Phase 2?",
            labelA: `Prioritize low budget ("${budgetQ.quote}")`,
            labelB: `Prioritize full scope ("${scopeQ.quote}")`,
            valueA: "Keep scope lean to fit low budget",
            valueB: "Full premium/advanced scope (revise budget)",
            targetChecklistId: "budget",
            targetSubField: "budget",
          }),
          existingById,
        ),
      );
    }
  }

  // B. Urgent deadline vs "no rush" -> direct deadline contradiction
  // NOTE: "no rush" alone MUST NOT trigger any conflict!
  if (hasUrgentDeadline && hasNoRush && validIds.has("deadline")) {
    const urgentQ =
      findUnnegatedSentenceQuote(sources, URGENT_DEADLINE_REGEX, NO_RUSH_REGEX, "deadline") ??
      findSnippetQuote(sources, URGENT_DEADLINE_REGEX, "deadline");
    const noRushQ =
      findUnnegatedSentenceQuote(sources, NO_RUSH_REGEX, URGENT_DEADLINE_REGEX, "deadline") ??
      findSnippetQuote(sources, NO_RUSH_REGEX, "deadline");
    if (urgentQ && noRushQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-deadline-vs-norush",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["deadline"],
            evidenceQuotes: [urgentQ, noRushQ],
            plainLanguageExplanation: `The timeline mentions both urgency ("${urgentQ.quote}") and no urgency ("${noRushQ.quote}").`,
            whyItMatters: "Delivery dates determine staffing, scope phasing, and whether a quick MVP is required.",
            clarificationQuestion: "What exact calendar date do you want to launch?",
            labelA: urgentQ.quote,
            labelB: "Flexible timeline (no rush)",
            valueA: urgentQ.quote,
            valueB: "Flexible timeline",
            targetChecklistId: "deadline",
            targetSubField: "deadline",
          }),
          existingById,
        ),
      );
    }
  }

  // C. Extremely short deadline vs extensive scope -> TENSION (runs even alongside budget tension!)
  if (hasUrgentDeadline && !hasNoRush && hasExtensiveScope && validIds.has("deadline")) {
    const urgentQ =
      findSentenceQuote(sources, URGENT_DEADLINE_REGEX, "deadline") ??
      findSnippetQuote(sources, URGENT_DEADLINE_REGEX, "deadline");
    const scopeTargetId: ChecklistId = validIds.has("product_catalogue")
      ? "product_catalogue"
      : validIds.has("inventory_management")
        ? "inventory_management"
        : validIds.has("pages")
          ? "pages"
          : "deadline";
    const scopeQ =
      findSentenceQuote(sources, extensiveScopeRegex, scopeTargetId) ??
      findSnippetQuote(sources, extensiveScopeRegex, scopeTargetId);
    if (urgentQ && scopeQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-deadline-vs-scope",
            type: "tension",
            severity: "warning",
            relationType: "conflicts_with",
            involvedDecisionIds: ["deadline", scopeTargetId],
            evidenceQuotes: [urgentQ, scopeQ],
            plainLanguageExplanation: `Urgent timing ("${urgentQ.quote}") may be tight for the requested scope ("${scopeQ.quote}").`,
            whyItMatters: "Phasing features helps hit a tight launch date without cutting quality.",
            clarificationQuestion: "Is your target launch date fixed, or can we release a smaller version first?",
            labelA: `Hit urgent timeline ("${urgentQ.quote}")`,
            labelB: `Full scope first ("${scopeQ.quote}")`,
            valueA: "Phased MVP to hit urgent date",
            valueB: "Full scope with adjusted timeline",
            targetChecklistId: "deadline",
            targetSubField: "deadline",
          }),
          existingById,
        ),
      );
    }
  }

  // Preserve previously accepted AI-suggested issues and changed_decision issues
  const detIds = new Set(detected.map((d) => d.id));
  for (const prev of existingIssues) {
    if (detIds.has(prev.id)) continue;
    if (prev.origin === "ai_suggested" || prev.type === "changed_decision") {
      detected.push(prev);
    }
  }

  return detected;
}

export const AI_CONFLICT_CHECK_SKIPPED_MESSAGE =
  "AI conflict check did not run. Only basic checks were applied.";

/**
 * Strictly validates AI-suggested conflict pairs against original source text and replies.
 * BOTH quotes must match verbatim (contiguous substring, no fuzzy matching) and reference
 * valid checklist IDs for the current category.
 */
export function verifyAiConflictSuggestions(
  rawSuggestions: RawConflictSuggestion[],
  sources: QuoteSource[],
  category: ProjectCategory,
  existingIssues: ProjectIssue[] = [],
): { accepted: ProjectIssue[]; rejectedCount: number } {
  const validIds = getDecisionIdSet(category);
  const existingIds = new Set(existingIssues.map((i) => i.id));
  const seenIssues: ProjectIssue[] = [...existingIssues];
  const accepted: ProjectIssue[] = [];
  let rejectedCount = 0;

  for (let idx = 0; idx < rawSuggestions.length; idx++) {
    const s = rawSuggestions[idx];
    if (!s || !s.quoteA || !s.quoteB || !s.decisionA || !s.decisionB) {
      rejectedCount += 1;
      continue;
    }
    if (!validIds.has(s.decisionA) || !validIds.has(s.decisionB)) {
      rejectedCount += 1;
      continue;
    }
    if (
      isPointInjectionLike({ text: s.explanation || "", quote: s.quoteA }) ||
      isPointInjectionLike({ text: s.clarificationQuestion || "", quote: s.quoteB })
    ) {
      rejectedCount += 1;
      continue;
    }

    const matchA = verifyQuoteAcrossSources(s.quoteA, sources);
    const matchB = verifyQuoteAcrossSources(s.quoteB, sources);
    if (!matchA || !matchB) {
      rejectedCount += 1;
      continue;
    }
    // Avoid trivial identical quote pairs
    if (
      matchA.sourceId === matchB.sourceId &&
      matchA.span.start === matchB.span.start &&
      matchA.span.end === matchB.span.end
    ) {
      rejectedCount += 1;
      continue;
    }

    // Deduplicate against all existing (open or resolved) issues and earlier items in this batch
    const normA = matchA.matchedQuote.toLowerCase().replace(/\s+/g, " ").trim();
    const normB = matchB.matchedQuote.toLowerCase().replace(/\s+/g, " ").trim();
    const alreadyCovered = seenIssues.some((ex) => {
      const exQuotes = ex.evidenceQuotes.map((q) =>
        q.quote.toLowerCase().replace(/\s+/g, " ").trim(),
      );
      if (exQuotes.length < 2) {
        return (
          exQuotes.some((q) => q.includes(normA) || normA.includes(q)) &&
          exQuotes.some((q) => q.includes(normB) || normB.includes(q))
        );
      }
      return exQuotes.some(
        (q, i) =>
          (q.includes(normA) || normA.includes(q)) &&
          exQuotes.some((q2, j) => i !== j && (q2.includes(normB) || normB.includes(q2))),
      );
    });
    if (alreadyCovered) {
      continue;
    }

    let seq = idx + 1;
    let issueId = `ai-${category}-${s.decisionA}-${s.decisionB}-${seq}`;
    while (existingIds.has(issueId)) {
      seq += 1;
      issueId = `ai-${category}-${s.decisionA}-${s.decisionB}-${seq}`;
    }

    const created = makeIssue({
      id: issueId,
      type: s.type === "contradiction" ? "contradiction" : "tension",
      severity: s.type === "contradiction" ? "warning" : "info",
      origin: "ai_suggested",
      relationType: "conflicts_with",
      involvedDecisionIds: [s.decisionA, s.decisionB],
      evidenceQuotes: [
        {
          quote: matchA.matchedQuote,
          sourceType: matchA.sourceId.startsWith("reply-") ? "reply" : "request",
          sourceId: matchA.sourceId,
          sourceLabel: matchA.sourceLabel,
          decisionId: s.decisionA,
        },
        {
          quote: matchB.matchedQuote,
          sourceType: matchB.sourceId.startsWith("reply-") ? "reply" : "request",
          sourceId: matchB.sourceId,
          sourceLabel: matchB.sourceLabel,
          decisionId: s.decisionB,
        },
      ],
      plainLanguageExplanation: String(s.explanation || "Potential conflict between two stated requirements.").trim(),
      whyItMatters: String(s.whyItMatters || "AI flagged these statements for human review before confirming scope.").trim(),
      clarificationQuestion: String(s.clarificationQuestion || "Which of these two requirements should take priority?").trim(),
      labelA: matchA.matchedQuote,
      labelB: matchB.matchedQuote,
      valueA: matchA.matchedQuote,
      valueB: matchB.matchedQuote,
      targetChecklistId: s.decisionA,
    });
    accepted.push(created);
    seenIssues.push(created);
    existingIds.add(issueId);
  }

  return { accepted, rejectedCount };
}

/**
 * Creates a changed_decision issue when a verified client reply conflicts with
 * an already-confirmed/not_required decision.
 */
export function createChangedDecisionIssue(params: {
  checklistId: ChecklistId;
  subField: SubFieldKey;
  label: string;
  previousValue: string;
  previousQuote?: string;
  previousSourceId?: string;
  previousSourceLabel?: string;
  proposedValue: string;
  proposedQuote: string;
  replyNumber: number;
  replySourceId: string;
  replySourceLabel: string;
}): ProjectIssue {
  const evidenceQuotes: IssueEvidenceQuote[] = [];
  if (params.previousQuote) {
    evidenceQuotes.push({
      quote: params.previousQuote,
      sourceType: params.previousSourceId?.startsWith("reply-") ? "reply" : "request",
      sourceId: params.previousSourceId || "request",
      sourceLabel: params.previousSourceLabel || "Request",
      decisionId: params.checklistId,
    });
  }
  evidenceQuotes.push({
    quote: params.proposedQuote,
    sourceType: "reply",
    sourceId: params.replySourceId,
    sourceLabel: params.replySourceLabel,
    decisionId: params.checklistId,
    replyNumber: params.replyNumber,
  });

  return {
    id: `chg-${params.checklistId}-${params.subField}-r${params.replyNumber}`,
    type: "changed_decision",
    severity: "warning",
    origin: "deterministic",
    relationType: "conflicts_with",
    involvedDecisionIds: [params.checklistId],
    evidenceQuotes,
    plainLanguageExplanation: `${params.replySourceLabel} changes the previously confirmed "${params.label}" decision from "${params.previousValue}" to "${params.proposedValue}".`,
    whyItMatters: "Replacing confirmed decisions silently can cause scope drift and billing disputes. Human approval is required.",
    clarificationQuestion: `Approve updating "${params.label}" from "${params.previousValue}" to "${params.proposedValue}"?`,
    status: "open",
    previousValue: params.previousValue,
    proposedValue: params.proposedValue,
    labelA: `Keep previous: ${params.previousValue}`,
    labelB: `Approve change: ${params.proposedValue}`,
    valueA: params.previousValue,
    valueB: params.proposedValue,
    targetChecklistId: params.checklistId,
    targetSubField: params.subField,
    replyNumber: params.replyNumber,
    timestamp: Date.now(),
  };
}
