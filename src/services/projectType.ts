// BriefReady project-type detection (website projects only).
// Deterministic rules + contextual intent scoring; zero AI calls, zero API quota.
// checkInput() runs first; detectProjectType() returns 'website' | 'ambiguous' | 'unsupported'.
// Detection output is NEVER passed to the extraction prompt and NEVER alters the original text used for quote validation.

export type ProjectTypeDecision = "website" | "ambiguous" | "unsupported";

export interface ProjectTypeResult {
  decision: ProjectTypeDecision;
  confidence: "high" | "medium" | "low";
  score: number;
  signals: string[];
  unsupportedKind?: string;
  mixed?: boolean;
  reason: string;
}

interface Signal {
  id: string;
  label: string;
  weight: 1 | 2 | 3;
  explicit: boolean;
  re: RegExp;
}

const NON_WEBSITE_SITE =
  /\b(?:construction|building|job|work|camp|crash|disaster|excavation|on|off)[\s-]?sites?\b|\b(?:investment|stock|financial|loan|project|product|client|insurance|mutual\s+fund|property)\s+portfolios?\b|\b(?:facebook|instagram|linkedin|youtube|twitter|x|tiktok|pinterest|snapchat)\s+(?:pages?|profiles?|channels?|accounts?)\b/g;

// ---- Hardening helpers ----
const TYPO_TARGETS = ["website", "websites"];

function osaDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

// Fix one-letter typos of "website" (websit, wesite, webiste, webstie...). Only for tokens of 6-9 letters.
function fixTypos(text: string): string {
  return text.replace(/[a-z]{6,9}/g, (w) =>
    w !== "website" &&
    w !== "websites" &&
    TYPO_TARGETS.some((t) => osaDistance(w, t) === 1)
      ? "website"
      : w,
  );
}

// Remove negated phrases: "I don't need a website", "not an Android app", "instead of a mobile app".
const NEGATOR =
  /\b(?:not|no\s+need\s+for|no|never|don't|do not|doesn't|does not|won't|will not|without|instead of|rather than|isn't|aren't)\b(?!\s+only)/g;

function stripNegated(text: string): string {
  let out = text;
  for (const m of [...text.matchAll(NEGATOR)]) {
    const start = m.index! + m[0].length;
    const rest = text.slice(start).split(/[.!?,;]/)[0].slice(0, 36);
    const hit =
      WEBSITE_SIGNALS.some((s) => s.explicit && s.re.test(rest)) ||
      UNSUPPORTED.some((u) => u.re.test(rest));
    if (hit) {
      out = out.replace(text.slice(m.index!, start + rest.length), " ");
    }
  }
  return out;
}

const NATIVE_WEBSITE = [
  "இணையதளம்",
  "இணையதள",
  "வலைத்தளம்",
  "வலைதளம்",
  "வெப்சைட்",
  "वेबसाइट",
  "वेब साइट",
  "वेबसाईट",
  "ವೆಬ್‌ಸೈಟ್",
  "వెబ్‌సైట్",
  "വെബ്സൈറ്റ്",
];

// Explicit non-web tasks/deliverables that should suppress indirect contextual website inference
// (unless an explicit website signal is also present).
const NON_WEB_TASK_CONTEXT =
  /\b(?:excel|spreadsheets?|csv|google\s+sheets?|macro|powerpoint|slides?|presentation\s+deck|thesis|dissertation|essay|word\s+doc(?:ument)?|pdf\s+report|python\s+script|bash\s+script|scrap(?:e|es|ing|er)|write\s+(?:a|an|me|some)\s+blog\s+posts?|summarise\s+this|summarize\s+this|translate\s+this|proofread|page\s+numbers?|likes?\s+and\s+followers?|followers?\s+and\s+likes?|(?:instagram|facebook|linkedin|youtube|tiktok)\s+(?:followers?|likes?|engagement|ads?|growth|reels?)|social\s+media\s+(?:posts?|ads?|management|marketing|engagement|promotion|followers?|growth)|digital\s+marketing|paid\s+ads?|google\s+ads?|facebook\s+ads?|brand\s+awareness|install(?:ed)?\s+(?:directly\s+)?on\s+(?:office\s+)?pcs?|barcode\s+print(?:er|ing))\b|\btake\s+orders\s+(?:by|over|via|on)\s+(?:the\s+)?(?:phone|call|calls|whatsapp|email|person|hand|paper)\b/;

export type InputCheck =
  | { ok: true }
  | { ok: false; kind: "empty" | "too_short"; message: string };

// Run BEFORE detection and before any API call.
export function checkInput(raw: string): InputCheck {
  const letters = (raw.match(/\p{L}/gu) || []).length;
  if (letters < 3) {
    return {
      ok: false,
      kind: "empty",
      message: "Paste a client request to analyse (a message with some text in it).",
    };
  }
  const words = raw
    .trim()
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w)).length;
  if (words < 3) {
    return {
      ok: false,
      kind: "too_short",
      message:
        "That is very short. Add a little more detail (what the business is and what the site should do), then analyse.",
    };
  }
  return { ok: true };
}

function prepare(raw: string): string {
  let t = raw
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u2018\u2019`]/g, "'")
    .replace(NON_WEBSITE_SITE, " ");
  t = fixTypos(t);
  t = stripNegated(t);
  return t.replace(/\s+/g, " ").trim();
}

const WEBSITE_SIGNALS: Signal[] = [
  { id: "website", label: "mentions a website", weight: 3, explicit: true, re: /\bweb\s?-?sites?\b/ },
  { id: "webpage", label: "mentions web pages", weight: 3, explicit: true, re: /\bweb\s?-?pages?\b/ },
  { id: "landing", label: "mentions a landing page", weight: 3, explicit: true, re: /\blanding\s?pages?\b/ },
  { id: "homepage", label: "mentions a home page", weight: 3, explicit: true, re: /\bhome\s?-?pages?\b/ },
  { id: "presence", label: "asks for a web or online presence", weight: 3, explicit: true, re: /\b(?:web|online|digital) presence\b/ },
  { id: "domain", label: "mentions a domain name or web hosting", weight: 3, explicit: true, re: /\b(?:domain name|web hosting|website hosting)\b/ },
  { id: "builder", label: "mentions a website platform (WordPress, Shopify, Wix...)", weight: 3, explicit: true, re: /\b(?:wordpress|shopify|wix|squarespace|webflow|woocommerce)\b/ },
  { id: "site", label: "mentions a site", weight: 2, explicit: true, re: /\b(?:a|an|our|my|the|new|business|company|shop|store)\s+sites?\b(?!\s+(?:visit|survey|plan|manager|engineer|inspection|supervisor))/ },
  { id: "webapp", label: "mentions a web app", weight: 2, explicit: true, re: /\bweb\s?-?(?:app|application)s?\b/ },
  {
    id: "browse",
    label: "customers browsing products, menu or services online",
    weight: 2,
    explicit: false,
    re: /\b(?:customers?|clients?|visitors?|users?|people|buyers?|shoppers?|patients?|members?|students?|parents?|guests?|readers?|donors?|attendees?|learners?|fans|couples)\b[^.!?]{0,40}\b(?:view|browse|see|look (?:at|through)|check out|explore|find)\b[^.!?]{0,40}\b(?:products?|menu|catalog(?:ue)?|services?|items?|gallery|portfolio|prices?|collection|designs?|dishes|classes|courses|properties|listings|events?|packages|plans|rooms|location|opening hours|doctors?|treatments?|albums?)\b/,
  },
  {
    id: "show",
    label: "showing products, menu or services publicly",
    weight: 2,
    explicit: false,
    re: /\b(?:show(?:case)?|display|list|listing|present|feature)\b[^.!?]{0,30}\b(?:products?|menu|catalog(?:ue)?|services?|portfolio|gallery|collection|properties|listings|courses|jobs|vehicles|cars|rooms|packages|cakes|dishes|items|albums?|pieces?)\b/,
  },
  {
    id: "booking",
    label: "online booking or reservations",
    weight: 2,
    explicit: false,
    re: /\b(?:book(?:ing)?s?|reserv(?:e|es|ing|ations?)|appointments?|schedul(?:e|ing))\b[^.!?]{0,30}\bonline\b|\bonline\s+(?:booking|bookings|reservations?|appointments?|scheduling|table booking)\b/,
  },
  {
    id: "ordering",
    label: "online ordering or an online shop",
    weight: 2,
    explicit: false,
    re: /\b(?:orders?|ordering|buy|purchase|shop|shopping|sell)\b[^.!?]{0,20}\bonline\b|\bonline\s+(?:orders?|ordering|store|shop|shopping|menu|catalog(?:ue)?)\b/,
  },
  {
    id: "pages",
    label: "named pages (home, about, contact...)",
    weight: 2,
    explicit: false,
    re: /\b(?:home|about|about us|contact|contact us|menu|pricing|services|gallery|faq|blog|portfolio|testimonials?)\s+pages?\b|\bpages?\s+(?:like|such as|for|:)\s*(?:home|about|contact|menu|services|gallery)\b/,
  },
  { id: "contactform", label: "a contact form", weight: 2, explicit: false, re: /\bcontact\s+forms?\b/ },
  { id: "seo", label: "search engine visibility (SEO)", weight: 2, explicit: false, re: /\bseo\b|\bsearch engines?\b/ },
  { id: "ecom", label: "mentions e-commerce", weight: 3, explicit: true, re: /\be-?\s?commerce\b/ },
  {
    id: "purposepage",
    label: "a site or page for a business, event or purpose",
    weight: 1,
    explicit: false,
    re: /\b(?:portfolio|resume|cv|brochure|blog|business|company|personal|shop|store|news|wedding|invitation|event|school|college|restaurant|hotel|cafe|ngo|charity|donation|fundraising|product|pricing|booking|registration|profile|rsvp)\s+(?:site|sites|page|pages)\b/,
  },
  {
    id: "buildpage",
    label: "asks to create a site or page",
    weight: 2,
    explicit: true,
    re: /\b(?:create|build|make|need|want|develop|design|set up|looking for)\b[^.!?]{0,25}\b(?:portfolio|resume|cv|brochure|blog|business|company|personal|shop|store|news|wedding|invitation|event|school|college|restaurant|hotel|cafe|ngo|charity|donation|fundraising|product|pricing|booking|registration|profile|rsvp)\s+(?:site|sites|page|pages)\b/,
  },
  {
    id: "blog",
    label: "a blog",
    weight: 2,
    explicit: false,
    re: /\bblogs?\b(?!\s+(?:posts?|articles?|entry|entries|content|writing))|\bblogging\b/,
  },
  { id: "portfolio", label: "an online portfolio", weight: 2, explicit: false, re: /\bportfolios?\b/ },
  { id: "digimenu", label: "a digital or online menu", weight: 2, explicit: false, re: /\b(?:digital|online|qr(?: code)?)\s+menu\b/ },
  {
    id: "takeorders",
    label: "taking orders for a business",
    weight: 2,
    explicit: false,
    re: /\b(?:take|accept|receive)\s+(?:customer )?orders\b(?!\s+(?:by|over|on|via|through|in)\s+(?:the\s+)?(?:phone|call|calls|whatsapp|email|mail|text|hand|paper|person|store|shop))/,
  },
  {
    id: "signupdonate",
    label: "online sign-up, enrolment or donations",
    weight: 2,
    explicit: false,
    re: /\b(?:sign ?up|register|enrol(?:l)?|subscribe|donate|rsvp|apply)\b[^.!?]{0,25}\bonline\b|\bonline\s+(?:registration|enrolment|enrollment|donations?|rsvp|applications?|giving)\b/,
  },
  {
    id: "internet",
    label: "being found on the internet or web",
    weight: 2,
    explicit: false,
    re: /\bon the (?:internet|web)\b|\bon google\b|\bgoogle search\b|\b(?:found|find (?:us|it|them|me)) online\b/,
  },
  {
    id: "getonline",
    label: "getting a business online",
    weight: 2,
    explicit: false,
    re: /\b(?:get|take|put|launch|bring|move|set up|start)\b[^.!?]{0,40}\b(?:business|shop|store|centre|center|company|restaurant|clinic|salon|bakery|brand|academy|institute)\b[^.!?]{0,25}\bonline\b/,
  },
  {
    id: "pagefor",
    label: "a page for a business or event",
    weight: 1,
    explicit: false,
    re: /\b(?:a|an|the|my|our)\s+(?:\w+\s+){0,2}page\s+(?:for|with|where|to)\b/,
  },
  {
    id: "ticketing",
    label: "ticket booking or schedule",
    weight: 1,
    explicit: false,
    re: /\brsvps?\b|\bticket(?:s|ing)?\b|\bschedule\b[^.!?]{0,25}\bspeakers?\b|\bspeakers?\b[^.!?]{0,25}\bschedule\b/,
  },
  {
    id: "bizinfo",
    label: "business information to publish",
    weight: 1,
    explicit: false,
    re: /\b(?:opening|working|business) hours\b|\b(?:our|my) (?:location|address|story)\b|\bsocial media links?\b|\btestimonials?\b|\bprice ?list\b/,
  },
  {
    id: "platform",
    label: "a customer-facing online platform",
    weight: 1,
    explicit: false,
    re: /\b(?:online|digital)\s+(?:platform|portal|storefront|showroom|catalog(?:ue)?)\b|\bplatform for (?:my|our) (?:business|shop|restaurant|clinic|salon|store|bakery|company)\b/,
  },
];

// ---- Contextual intent analyzer (indirect natural-language website descriptions) ----
// Composes semantic intent dimensions rather than relying on exact website keywords.
interface IntentDimensionResult {
  audience: boolean;
  business: boolean;
  showcase: boolean;
  visitorAction: boolean;
  deliveryCue: boolean;
  digitalTransition: boolean;
  genericSystemOnly: boolean;
  details: string[];
}

const INTENT_AUDIENCE =
  /\b(?:customers?|clients?|visitors?|people|buyers?|shoppers?|patients?|members?|students?|parents?|guests?|couples?|donors?|readers?|attendees?|learners?|fans|drivers?|travell?ers?|families|volunteers?|applicants?|tenants?|prospects?|public|anyone|locals?|subscribers?|homeowners?)\b/;

const INTENT_BUSINESS =
  /\b(?:bakery|baker|bakes|cafe|coffee shop|restaurant|eatery|shop|store|clinic|dental|dentist|hospital|salon|spa|gym|fitness|studio|agency|firm|academy|school|college|institute|tuition|coaching|ngo|charity|non-?profit|church|temple|club|company|brand|startup|garage|mechanic|catering|caterer|boutique|hotel|resort|homestay|pharmacy|tailor|florist|nursery|real estate|business|furniture|jewell?ery|handicrafts?|photography|photographer|architect|interior|lawyer|consultant|freelancer|rental|rentals|logistics|conference|festival|trekking|tours?|travel|tutor(?:ing)?|daycare|pet care|cleaning|plumbing|electrician|repair)\b/;

const INTENT_SHOWCASE =
  /\b(?:products?|menu|dishes|cakes?|items?|catalog(?:ue)?|services?|treatments?|packages?|plans?|pricing|prices?|rates?|fees?|rooms?|properties|listings?|courses?|classes?|timetable|schedules?|batches|faculty|doctors?|team|staff|portfolio|gallery|albums?|photos?|pictures?|past (?:work|pieces?|projects?|cakes?|events?)|case studies|designs?|collections?|availability|slots?|opening hours|timings?|directions?|location|address|map|faqs?|impact stories|stories|updates?|news|events?|calendar|circulars?|resources?|testimonials?|feedback|gear|vehicles?|cars?|flats?|apartments?|flavou?rs?|sermons?|impact)\b/;

const INTENT_VISITOR_ACTION =
  /\b(?:browse|explore|read about|compare|discover|look through|preview|download|check (?:out |our )?(?:availability|rates?|prices?|timings?|schedules?|dates?|slots?|directions?|circulars?|menu|doctors?)|filter|request (?:a |an )?(?:quote|appointment|callback|booking|slot|demo|estimate)|get (?:a )?quote|submit (?:an? |their |a )?(?:inquiry|enquiry|details|form|request|application)|send (?:an? |their |us )?(?:inquiry|enquiry|message|order details)|drop (?:us )?a message|inquire|enquire|reach (?:the |us|out)|contact us|book (?:a |an |their )?(?:call|discovery call|slot|table|visit|session|appointment|spot)|reserve (?:dates?|a table|a spot|a room|slots?)|pick (?:flavou?rs?|dates?|slots?|items?|packages?)|register (?:their |your |a )?(?:spot|seat|interest)?|enrol(?:l)?|volunteer|contribute|donate|apply|rsvp|subscribe|share feedback)\b/;

const INTENT_DELIVERY_CUE =
  /\b(?:shareable link|one link|single link|link in bio|send (?:them|people|clients?|customers?) a link|in one place|all of it in one place|without calling|instead of calling|stop answering the same|public (?:place|hub|link)|somewhere (?:people|clients?|customers?|couples?|visitors?|parents?|members?|patients?|students?) can|a place where|a hub where|when (?:people|customers?|clients?) search|discover our|qr(?: code)?|no download|browser|submit a form|fill (?:out )?a form|online hub|digital storefront|digital showcase)\b/;

// Composable business-to-digital presence shift (action + business + public digital frame)
const DIGITAL_TRANSITION_ACTION =
  /\b(?:take|bring|move|shift|transition|transform|establish|build|give|create|expand|grow|level up|moderni[sz]e|upgrade|position|launch|put|make|help|turn)\b/;

const DIGITAL_PRESENCE_FRAME =
  /\b(?:next level digitally|into the digital (?:world|space|age|era)|into the online (?:world|space)|(?:digital|online) (?:world|space|presence|identity|footprint|storefront|front)|presence on the internet|accessible(?: to [^.!?]{0,25})? (?:online|digitally)|discoverable (?:online|digitally)|reach more (?:customers?|clients?|people|audience) (?:online|digitally)|connect with (?:my|our|the) [^.!?]{0,25} (?:online|digitally)|go(?:ing)? digital)\b/;

const GENERIC_NON_WEB_SYSTEM =
  /^\s*(?:need|want|build|create|make|looking for)\s+(?:a|an)\s+(?:\w+\s+){0,3}(?:system|platform|software|tool|solution|app|application)\b/;

function analyzeContextualIntent(text: string): IntentDimensionResult {
  const audience = INTENT_AUDIENCE.test(text);
  const business = INTENT_BUSINESS.test(text);
  const showcase = INTENT_SHOWCASE.test(text);
  const visitorAction = INTENT_VISITOR_ACTION.test(text);
  const deliveryCue = INTENT_DELIVERY_CUE.test(text);
  const digitalTransition =
    business && DIGITAL_TRANSITION_ACTION.test(text) && DIGITAL_PRESENCE_FRAME.test(text);

  // Bare generic requests like "Need a hotel booking system" or "Build an online learning platform"
  // must stay ambiguous unless paired with showcase + concrete visitor actions or a web delivery cue.
  const genericSystemOnly =
    GENERIC_NON_WEB_SYSTEM.test(text) && !deliveryCue && !(showcase && visitorAction);

  const details: string[] = [];
  if (digitalTransition) {
    details.push("intends to establish or expand a public-facing digital presence for a business");
  }
  if (deliveryCue) details.push("describes a shareable public web destination");
  if (audience && visitorAction && showcase) {
    details.push("visitors browsing offerings and taking self-service actions");
  } else {
    if (showcase && visitorAction) details.push("publishes information with visitor actions");
    if (audience && (showcase || visitorAction)) details.push("designed for a public audience");
  }
  if (business && (showcase || visitorAction) && !details.includes("business details with customer actions")) {
    details.push("presents business offerings for inquiries or bookings");
  }

  return {
    audience,
    business,
    showcase,
    visitorAction,
    deliveryCue,
    digitalTransition,
    genericSystemOnly,
    details,
  };
}

const UNSUPPORTED: { kind: string; re: RegExp }[] = [
  {
    kind: "mobile app",
    re: /\b(?:mobile|android|ios|iphone|ipad|smartphone|cross-platform) (?:app|apps|application|applications)\b|\b(?:app|application) for (?:android|ios|iphone)\b|\b(?:play ?store|app ?store)\b|\b(?:flutter|react native|swiftui|kotlin)\b|\bpublish (?:to|on) (?:the )?(?:google )?(?:play|app) ?store\b/,
  },
  {
    kind: "desktop software",
    re: /\b(?:desktop|windows|macos|mac|linux) (?:app|application|software|program)\b|\binstall(?:ed)? (?:directly )?on (?:office |company )?(?:pcs?|computers?|laptops?|desktops?)\b|\bruns? (?:only )?on (?:windows|macos|linux)\b/,
  },
  {
    kind: "game",
    re: /\b(?:video|mobile|2d|3d|board|card) games?\b|\bgame (?:development|design|app)\b/,
  },
  {
    kind: "chatbot or AI assistant",
    re: /\b(?:chat ?bot|voice assistant|ai assistant|whatsapp bot|telegram bot|discord bot)\b|\bbot that (?:replies|answers|responds) automatically\b|\bauto-?reply (?:bot|assistant)\b/,
  },
  {
    kind: "browser extension",
    re: /\b(?:chrome|browser|firefox) extension\b/,
  },
  {
    kind: "graphic or brand design",
    re: /\b(?:design|create|make) (?:a |an |my |our |the )?(?:logo|poster|flyer|brochure|business card)s?\b|\b(?:logo|poster|flyer|packaging|business card) design\b|\bbrand identity\b/,
  },
  {
    kind: "video or animation",
    re: /\b(?:video editing|edit (?:a|my|our) video|edit our promo video|animation video|explainer video|motion graphics)\b/,
  },
  {
    kind: "data or machine-learning project",
    re: /\b(?:machine learning model|train (?:a|an) model|data analysis|data pipeline)\b/,
  },
  {
    kind: "UI/UX design only",
    re: /\b(?:ui ?\/ ?ux|ui-ux|ux\/ui) design\b|\bfigma (?:design|mockups?|prototype)\b|\bwireframes? only\b/,
  },
];

const GENERIC_WORDS =
  /\b(?:app|apps|application|platform|system|software|tool|portal|solution|something|thing)\b/;

export function detectProjectType(rawText: string): ProjectTypeResult {
  const text = prepare(rawText);
  const matched = WEBSITE_SIGNALS.filter((s) => s.re.test(text));

  if (NATIVE_WEBSITE.some((k) => text.includes(k))) {
    matched.push({
      id: "native",
      label: "mentions a website (non-English word)",
      weight: 3,
      explicit: true,
      re: /$^/,
    });
  }

  let score = matched.reduce((sum, s) => sum + s.weight, 0);
  let maxWeight = matched.reduce((m, s) => Math.max(m, s.weight), 0);
  const hasExplicit = matched.some((s) => s.explicit);
  const signals = matched.map((s) => s.label);

  const unsupported = UNSUPPORTED.find((u) => u.re.test(text));
  const learning =
    /\b(?:learn|learning|tutorial|teach me|how to|course on)\b[^.!?]{0,25}\b(?:build|make|create|design|develop)\b/.test(
      text,
    );
  const hasNonWebTask = NON_WEB_TASK_CONTEXT.test(text);

  if (unsupported) {
    if (hasExplicit) {
      return {
        decision: "ambiguous",
        confidence: "low",
        score,
        signals,
        unsupportedKind: unsupported.kind,
        mixed: true,
        reason: `This request mentions both a website and a ${unsupported.kind}. BriefReady analyses website requirements only.`,
      };
    }
    return {
      decision: "unsupported",
      confidence: "high",
      score,
      signals,
      unsupportedKind: unsupported.kind,
      reason: `This looks like a ${unsupported.kind} project. BriefReady currently analyses website requests only.`,
    };
  }

  if (learning && (score >= 2 || hasExplicit)) {
    return {
      decision: "ambiguous",
      confidence: "low",
      score,
      signals,
      reason:
        "This sounds like a question about learning to build something rather than a client request. Is this a website project you want analysed?",
    };
  }

  // Contextual intent layer (only runs when not explicitly a non-web task like Excel/script/summary)
  let contextualStrong = false;
  if (!hasNonWebTask && !learning) {
    const intent = analyzeContextualIntent(text);
    const coreCount =
      (intent.audience ? 1 : 0) +
      (intent.business ? 1 : 0) +
      (intent.showcase ? 1 : 0) +
      (intent.visitorAction ? 1 : 0);

    // Promote natural-language indirect website descriptions when multiple intent dimensions co-occur:
    // - deliveryCue ("shareable link", "somewhere people can", "without calling") + showcase or visitorAction
    // - audience + showcase + visitorAction ("patients read treatments, check timings, request appointment")
    // - business + showcase + visitorAction (when not a bare generic "booking system" / "learning platform")
    const hasDeliveryIntent = intent.deliveryCue && (intent.showcase || intent.visitorAction);
    const hasPublicWorkflowIntent = intent.audience && intent.showcase && intent.visitorAction;
    const hasBusinessWorkflowIntent =
      intent.business && intent.showcase && intent.visitorAction && coreCount >= 3;

    if (
      !intent.genericSystemOnly &&
      (hasDeliveryIntent ||
        hasPublicWorkflowIntent ||
        hasBusinessWorkflowIntent ||
        intent.digitalTransition)
    ) {
      contextualStrong = true;
      const contextWeight =
        hasDeliveryIntent || hasPublicWorkflowIntent ? 3 : 2;
      score += contextWeight;
      maxWeight = Math.max(maxWeight, contextWeight);
      for (const detail of intent.details) {
        if (!signals.includes(detail)) signals.push(detail);
      }
    }
  }

  // Suppress false positives from purely non-web tasks unless an explicit website signal is present
  if (hasNonWebTask && !hasExplicit) {
    return {
      decision: "ambiguous",
      confidence: "low",
      score: Math.min(score, 1),
      signals,
      reason:
        "This sounds like digital marketing, social media promotion, a document/script, or an offline task rather than a website build. What kind of digital presence or website do you need?",
    };
  }

  if (
    contextualStrong ||
    (score >= 2 && maxWeight >= 2) ||
    (matched.length >= 2 && score >= 2)
  ) {
    return {
      decision: "website",
      confidence: maxWeight === 3 || score >= 4 ? "high" : "medium",
      score,
      signals,
      reason: `Treated as a website request. Signals: ${signals.slice(0, 2).join("; ")}.`,
    };
  }

  const generic = GENERIC_WORDS.exec(text)?.[0];
  return {
    decision: "ambiguous",
    confidence: "low",
    score,
    signals,
    reason: generic
      ? `The request mentions "${generic}" but does not say what kind of digital presence you need. Is this a website project?`
      : "The request does not clearly say what kind of digital presence you need. Is this a website project?",
  };
}

// ---- Test cases (shown in Test Lab > Run self-checks) ----
export type Expected = ProjectTypeDecision | "input:empty" | "input:too_short";

export const PROJECT_TYPE_CASES: {
  name: string;
  text: string;
  expected: Expected;
}[] = [
  // explicit website
  { name: "explicit: website", text: "Build a modern website quickly", expected: "website" },
  { name: "explicit: landing page", text: "Need a landing page for my yoga classes", expected: "website" },
  { name: "explicit: WordPress site", text: "I want a WordPress site for my law firm", expected: "website" },
  { name: "explicit: home page", text: "Please make our home page more attractive", expected: "website" },
  { name: "explicit: online presence", text: "Need an online presence for my salon", expected: "website" },
  // indirect website (original)
  { name: "indirect: browse menu + book table", text: "Customers should be able to browse our menu and book a table online.", expected: "website" },
  { name: "indirect: see products + order online", text: "I run a bakery. I want people to see our products and place orders online.", expected: "website" },
  { name: "indirect: online store", text: "We need an online store to sell handmade candles.", expected: "website" },
  { name: "indirect: book appointments", text: "Clients should be able to book appointments online and see our services.", expected: "website" },
  { name: "indirect: named pages", text: "Need an About page, a Contact page and a gallery for my photography business.", expected: "website" },
  { name: "indirect: view products and contact", text: "I need a place where customers can view our products and contact us.", expected: "website" },
  // indirect contextual intent (NEW — zero "website"/"online"/"page" keywords!)
  { name: "context: dental clinic appointment flow", text: "I run a dental clinic and want new patients to read about our treatments, check doctor timings, and request an appointment slot.", expected: "website" },
  { name: "context: custom furniture showcase + inquiry", text: "We make custom furniture and want somewhere people can explore past pieces, read customer feedback, and send an inquiry.", expected: "website" },
  { name: "context: photography studio albums + inquiry", text: "Launching a photography studio — I need somewhere couples can browse wedding albums and drop us a message to check availability.", expected: "website" },
  { name: "context: trekking club schedule + register", text: "Starting a local trekking club where members can read trip updates, check upcoming dates, and register their spot.", expected: "website" },
  { name: "context: school parent hub + circulars", text: "Need a public hub where parents can check exam schedules, download circulars, and reach the school office.", expected: "website" },
  { name: "context: home baker custom orders", text: "Home baker taking custom cake requests — people should pick flavors, view photos of past cakes, and send their order details.", expected: "website" },
  { name: "context: camping gear rental reservation", text: "We rent out camping gear and want customers to check availability, compare rates, and reserve dates without calling us.", expected: "website" },
  { name: "context: shareable link menu + directions", text: "Just need a simple shareable link with our menu, prices, and map directions.", expected: "website" },
  { name: "context: auto garage quote + directions", text: "Auto repair garage in Madurai; drivers keep asking our service list, rates, and directions on WhatsApp — want all of it in one shareable link.", expected: "website" },
  // business-to-digital presence intent (regression set)
  { name: "digital intent: next level digitally", text: "I want to take my business to the next level digitally.", expected: "website" },
  { name: "digital intent: bakery digital world", text: "Bring my bakery into the digital world so customers can discover us.", expected: "website" },
  { name: "digital intent: professional online presence", text: "Help my company establish a professional online presence.", expected: "website" },
  { name: "digital intent: accessible digitally", text: "Make my business accessible to customers digitally.", expected: "website" },
  { name: "digital intent: expand presence on internet", text: "Expand my business presence on the internet.", expected: "website" },
  { name: "digital intent: reach more customers online", text: "Help my business reach more customers online.", expected: "website" },
  { name: "digital intent: professional digital presence", text: "Give my company a professional digital presence.", expected: "website" },
  { name: "digital intent: discoverable online", text: "Make my business discoverable online.", expected: "website" },
  { name: "digital intent: traditional to online space", text: "Move my traditional business into the online space.", expected: "website" },
  { name: "digital intent: connect digitally", text: "Help customers connect with my business digitally.", expected: "website" },
  { name: "digital trap: digital marketing only", text: "I want more customers through digital marketing.", expected: "ambiguous" },
  { name: "digital trap: Instagram followers & engagement", text: "Improve my Instagram followers and social media engagement.", expected: "ambiguous" },
  { name: "digital unsupported: mobile app for growth", text: "Develop a mobile application to grow my business.", expected: "unsupported" },
  // ambiguous
  { name: "ambiguous: generic app", text: "I need an app for my restaurant.", expected: "ambiguous" },
  { name: "ambiguous: online alone", text: "I want something online for my shop.", expected: "ambiguous" },
  { name: "ambiguous: online platform only", text: "Need an online platform for my business.", expected: "ambiguous" },
  { name: "ambiguous: business info only", text: "Our opening hours and address should be easy to find.", expected: "ambiguous" },
  { name: "ambiguous: no signals", text: "Build me a modern thing quickly.", expected: "ambiguous" },
  { name: "ambiguous: gibberish", text: "asdkj qwe zxcvb", expected: "ambiguous" },
  { name: "ambiguous: web app + android app (mixed)", text: "I need a web app and an Android app for my clinic.", expected: "ambiguous" },
  { name: "ambiguous: website + iOS app (mixed)", text: "Build a modern website and an iOS app.", expected: "ambiguous" },
  // false positives that must NOT become website
  { name: "no false positive: hosting an event", text: "We are hosting an online event next week.", expected: "ambiguous" },
  { name: "no false positive: construction site", text: "The construction site needs a safety report.", expected: "ambiguous" },
  { name: "no false positive: online reviews", text: "Customers love our online reviews.", expected: "ambiguous" },
  { name: "no false positive: online payment for app", text: "I need online payment for my app.", expected: "ambiguous" },
  { name: "no false positive: barcode desktop printer", text: "Need a tool installed directly on office PCs to print barcodes.", expected: "unsupported" },
  { name: "no false positive: WhatsApp auto-reply bot", text: "Want a bot that replies automatically to customers inside WhatsApp.", expected: "unsupported" },
  { name: "no false positive: Excel pricing sheet", text: "Need an Excel spreadsheet where staff can compare vendor prices and update rates.", expected: "ambiguous" },
  { name: "no false positive: Instagram growth", text: "Our Instagram page needs more likes and followers from local shoppers.", expected: "ambiguous" },
  { name: "no false positive: phone-only booking note", text: "Customers will still call us and we should take orders by phone this week.", expected: "ambiguous" },
  // unsupported
  { name: "unsupported: android app", text: "I want to build an Android app for food delivery.", expected: "unsupported" },
  { name: "unsupported: mobile app with browsing", text: "Build a mobile app where customers can view our products and order online.", expected: "unsupported" },
  { name: "unsupported: chatbot", text: "Create a chatbot for customer support.", expected: "unsupported" },
  { name: "unsupported: logo design", text: "Design a logo for my startup.", expected: "unsupported" },
  { name: "unsupported: desktop app", text: "Need a desktop application for inventory.", expected: "unsupported" },
  { name: "unsupported: promo video edit", text: "Can you edit our promo video for the product launch?", expected: "unsupported" },
  // incomplete or unusual input
  { name: "input: empty", text: "", expected: "input:empty" },
  { name: "input: whitespace only", text: "   \n  ", expected: "input:empty" },
  { name: "input: emoji only", text: "🍰🍰🍰", expected: "input:empty" },
  { name: "input: one word", text: "website", expected: "input:too_short" },
  { name: "input: URL only", text: "https://example.com", expected: "input:too_short" },
  { name: "typo: websit", text: "need a websit for my bakery", expected: "website" },
  { name: "typo: wesite", text: "i want a wesite fast", expected: "website" },
  { name: "typo: webiste", text: "Please build a webiste for my shop", expected: "website" },
  { name: "typo: wbesite", text: "Need a wbesite for our clinic", expected: "website" },
  { name: "format: web-site", text: "need a web-site for us", expected: "website" },
  { name: "format: ALL CAPS", text: "I NEED A WEBSITE FOR MY SHOP", expected: "website" },
  { name: "negation: no website, wants app", text: "I don't need a website, I need an app for my shop", expected: "ambiguous" },
  { name: "negation: not Android, wants website", text: "Not an Android app, I need a website for my bakery", expected: "website" },
  { name: "negation: \"no rush\" keeps website", text: "I need a website for my cafe, no rush", expected: "website" },
  { name: "language: Tanglish with website", text: "Hi anna, en bakery ku oru website venum. Pickup mattum podhum.", expected: "website" },
  { name: "language: Tamil word for website", text: "எனக்கு என் கடைக்கு ஒரு இணையதளம் வேண்டும்", expected: "website" },
  { name: "language: Hindi word for website", text: "मुझे अपनी दुकान के लिए एक वेबसाइट चाहिए", expected: "website" },
  { name: "language: Tamil without keyword", text: "எனக்கு என் கடைக்கு ஏதாவது வேண்டும்", expected: "ambiguous" },
  { name: "format: chat log prefix", text: "[10:42, 20/12/2026] Ravi: need a website for my bakery", expected: "website" },
  // judge-style requests (regression set)
  { name: "judge: gym membership site", text: "Build a website for my gym with membership signup and class timetable", expected: "website" },
  { name: "judge: portfolio", text: "I need a portfolio for my photography work", expected: "website" },
  { name: "judge: e-commerce store", text: "I want an e-commerce store to sell shoes", expected: "website" },
  { name: "judge: blog", text: "Create a blog where I post travel stories", expected: "website" },
  { name: "judge: wedding invitation page", text: "Wedding invitation page with RSVP and photos", expected: "website" },
  { name: "judge: NGO donation page", text: "NGO donation page where people can donate online", expected: "website" },
  { name: "judge: resume page", text: "Create a personal resume page", expected: "website" },
  { name: "judge: tuition centre online", text: "Help me get my tuition centre online so students can find our courses and enrol", expected: "website" },
  { name: "judge: event schedule + tickets", text: "A page for my event with schedule, speakers and ticket booking", expected: "website" },
  { name: "judge: real estate listings", text: "Real estate company wants to list properties with search filters", expected: "website" },
  { name: "judge: digital menu", text: "Create a digital menu for my cafe", expected: "website" },
  { name: "judge: found on the internet", text: "I have a shop in Chennai and customers keep asking for our prices and location. I want them to find it all in one place on the internet.", expected: "website" },
  { name: "judge: dental clinic site", text: "Need a site for my dental clinic where patients can see our doctors and book visits online", expected: "website" },
  { name: "judge: church site", text: "Church needs a site with sermon videos, event calendar and online giving", expected: "website" },
  { name: "judge: hotel booking system (ask)", text: "Need a hotel booking system", expected: "ambiguous" },
  { name: "judge: learning platform (ask)", text: "Build an online learning platform for my students", expected: "ambiguous" },
  { name: "judge: website + mobile app (ask)", text: "Build a website and a mobile app for my shop", expected: "ambiguous" },
  { name: "judge: iOS app", text: "Create an iOS app for fitness tracking", expected: "unsupported" },
  { name: "judge: brand identity", text: "Design a logo and brand identity for my bakery", expected: "unsupported" },
  { name: "trap: blog post writing", text: "Help me write a blog post about travel tips", expected: "ambiguous" },
  { name: "trap: summarise event page", text: "Summarise this event page for me", expected: "ambiguous" },
  { name: "trap: investment portfolio", text: "I need to track my investment portfolio in Excel", expected: "ambiguous" },
  { name: "trap: Facebook page", text: "Our Facebook page needs more likes and followers", expected: "ambiguous" },
  { name: "trap: take orders by phone", text: "We should take orders by phone this week", expected: "ambiguous" },
  { name: "trap: learn to build a website", text: "I want to learn how to build a website", expected: "ambiguous" },
  { name: "trap: page numbers", text: "Fix the page numbers in my thesis", expected: "ambiguous" },
  { name: "trap: scraper script", text: "Write a Python script that scrapes product prices", expected: "ambiguous" },
];

export function runProjectTypeChecks() {
  return PROJECT_TYPE_CASES.map((c) => {
    const check = checkInput(c.text);
    const got: Expected = check.ok
      ? detectProjectType(c.text).decision
      : (`input:${check.kind}` as Expected);
    return { name: c.name, expected: c.expected, got, pass: got === c.expected };
  });
}
