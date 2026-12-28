import type { ChecklistItem, ProjectCategory } from "../types.ts";

export const WEBSITE_CHECKLIST: ChecklistItem[] = [
  {
    id: "budget",
    label: "Budget",
    weight: 5,
    question: "What budget do you have in mind?",
    whyItMatters: "Decides the scope, tools and who can do the work.",
  },
  {
    id: "deadline",
    label: "Deadline",
    weight: 5,
    question: "By what date do you need it launched?",
    whyItMatters: "Sets the schedule and whether rush work is needed.",
  },
  {
    id: "pages",
    label: "Pages",
    weight: 4,
    question: "Which pages do you need (for example Home, Products, About, Contact)?",
    whyItMatters: "Page count is the biggest driver of effort.",
  },
  {
    id: "order_fulfilment_payment",
    label: "Payment / pickup / delivery",
    weight: 4,
    question: "How should customers pay and receive orders: online payment, pay at pickup, or delivery?",
    whyItMatters: "Payment and delivery add integrations and legal steps.",
  },
  {
    id: "content_provider",
    label: "Content (images, text)",
    weight: 3,
    question: "Who will provide the product images and the text?",
    whyItMatters: "Waiting for content is the most common cause of delay.",
  },
  {
    id: "style_reference",
    label: "Style reference",
    weight: 2,
    question: "Can you share two websites you like?",
    whyItMatters: 'Turns words like "modern" into something you can see.',
  },
  {
    id: "hosting_domain",
    label: "Hosting / domain",
    weight: 1,
    question: "Do you already have a domain and hosting?",
    whyItMatters: "Affects setup time and ongoing cost.",
  },
];

export const MOBILE_APP_CHECKLIST: ChecklistItem[] = [
  {
    id: "budget",
    label: "Budget",
    weight: 5,
    question: "What budget do you have in mind for building and launching the app?",
    whyItMatters: "Decides whether to build native, cross-platform, or a focused MVP.",
    subFields: [{ key: "budget", label: "Budget" }],
  },
  {
    id: "deadline",
    label: "Deadline",
    weight: 5,
    question: "By what date do you need the app ready for testing or launch?",
    whyItMatters: "App development and store review cycles require firm milestones.",
    subFields: [{ key: "deadline", label: "Deadline" }],
  },
  {
    id: "target_platforms",
    label: "Target platforms",
    weight: 5,
    question: "Should the app launch on Android, iOS, or both?",
    whyItMatters: "Platform choice determines codebase, testing devices, and cost.",
    subFields: [{ key: "target_platforms", label: "Target platforms" }],
  },
  {
    id: "core_features",
    label: "Core features",
    weight: 5,
    question: "Which core features must be included in the first version?",
    whyItMatters: "Feature scope drives engineering effort and release timelines.",
    subFields: [{ key: "core_features", label: "Core features" }],
  },
  {
    id: "user_accounts",
    label: "User accounts",
    weight: 4,
    question: "Do users need to sign up or log in, and with which method (email, phone, Google/Apple)?",
    whyItMatters: "Authentication impacts security, onboarding UX, and backend design.",
    subFields: [{ key: "user_accounts", label: "User accounts" }],
  },
  {
    id: "backend_data",
    label: "Backend / data sync",
    weight: 4,
    question: "Where should user data be stored, and does it need offline access or real-time sync?",
    whyItMatters: "Backend and sync rules dictate infrastructure and ongoing hosting cost.",
    subFields: [{ key: "backend_data", label: "Backend / data" }],
  },
  {
    id: "payments",
    label: "Payments / subscriptions",
    weight: 3,
    question: "Will the app take payments, in-app purchases, or subscriptions?",
    whyItMatters: "Payment gateways and app-store billing rules affect compliance and fees.",
    subFields: [{ key: "payments", label: "Payments" }],
  },
  {
    id: "content_provider",
    label: "Content (images, text)",
    weight: 2,
    question: "Who will provide the app copy, icons, images, and onboarding assets?",
    whyItMatters: "Waiting for content and brand assets frequently delays release.",
    subFields: [
      { key: "product_images", label: "Images & media" },
      { key: "product_text", label: "App copy & text" },
    ],
  },
  {
    id: "style_reference",
    label: "Style reference",
    weight: 2,
    question: "Can you share two mobile apps whose look and feel you like?",
    whyItMatters: "Turns subjective visual words into concrete UI references.",
    subFields: [{ key: "style_reference", label: "Style" }],
  },
  {
    id: "store_publishing",
    label: "Store publishing",
    weight: 2,
    question: "Do you already have Google Play and Apple Developer accounts for publishing?",
    whyItMatters: "Account verification and app review add lead time before launch.",
    subFields: [{ key: "store_publishing", label: "Store publishing" }],
  },
];

export const ECOMMERCE_CHECKLIST: ChecklistItem[] = [
  {
    id: "budget",
    label: "Budget",
    weight: 5,
    question: "What budget do you have in mind for the store build and integrations?",
    whyItMatters: "Determines platform choice (Shopify, WooCommerce, custom) and integrations.",
    subFields: [{ key: "budget", label: "Budget" }],
  },
  {
    id: "deadline",
    label: "Deadline",
    weight: 5,
    question: "By what date do you want the online store live?",
    whyItMatters: "Sets the schedule for catalogue setup, payment verification, and launch.",
    subFields: [{ key: "deadline", label: "Deadline" }],
  },
  {
    id: "payment_methods",
    label: "Payment methods",
    weight: 5,
    question: "Which payment methods do you need (UPI, cards, net banking, cash on delivery, gateway)?",
    whyItMatters: "Payment gateways require KYC approval, integration, and refund workflows.",
    subFields: [{ key: "payment_methods", label: "Payment methods" }],
  },
  {
    id: "product_catalogue",
    label: "Product catalogue",
    weight: 4,
    question: "How many products and categories will you sell, and do items have variants (size, color)?",
    whyItMatters: "Catalogue size and variants drive database structure and data-entry effort.",
    subFields: [{ key: "product_catalogue", label: "Product catalogue" }],
  },
  {
    id: "shipping_delivery",
    label: "Shipping / delivery",
    weight: 4,
    question: "How will orders be fulfilled: shipping zones/couriers, local delivery, or store pickup?",
    whyItMatters: "Shipping rules, rates, and tracking integrations affect checkout complexity.",
    subFields: [{ key: "shipping_delivery", label: "Shipping / delivery" }],
  },
  {
    id: "returns_refunds",
    label: "Returns / refunds",
    weight: 3,
    question: "What is your return, cancellation, and refund policy?",
    whyItMatters: "Defines customer policy pages, order states, and payment refund handling.",
    subFields: [{ key: "returns_refunds", label: "Returns / refunds" }],
  },
  {
    id: "inventory_management",
    label: "Inventory management",
    weight: 3,
    question: "Do you need automatic stock tracking, low-stock alerts, or warehouse syncing?",
    whyItMatters: "Inventory automation avoids overselling and changes the admin workflow.",
    subFields: [{ key: "inventory_management", label: "Inventory management" }],
  },
  {
    id: "content_provider",
    label: "Content (images, text)",
    weight: 3,
    question: "Who will provide product photos, descriptions, and policy text?",
    whyItMatters: "Missing product media and descriptions are the top store-launch delay.",
    subFields: [
      { key: "product_images", label: "Product images" },
      { key: "product_text", label: "Product descriptions and text" },
    ],
  },
  {
    id: "tax_invoicing",
    label: "Tax / invoicing",
    weight: 2,
    question: "Do you need GST/tax calculation and downloadable customer invoices?",
    whyItMatters: "Tax rules and invoice numbering require legal and checkout configuration.",
    subFields: [{ key: "tax_invoicing", label: "Tax / invoicing" }],
  },
  {
    id: "style_reference",
    label: "Style reference",
    weight: 2,
    question: "Can you share two online stores whose design you like?",
    whyItMatters: 'Turns words like "modern" into concrete store layout references.',
    subFields: [{ key: "style_reference", label: "Style" }],
  },
  {
    id: "hosting_domain",
    label: "Hosting / domain",
    weight: 1,
    question: "Do you already have a domain, hosting, or store platform account?",
    whyItMatters: "Affects setup steps and ongoing operating costs.",
    subFields: [{ key: "hosting_domain", label: "Hosting / domain" }],
  },
];

export const CHECKLIST_REGISTRY: Record<ProjectCategory, ChecklistItem[]> = {
  website: WEBSITE_CHECKLIST,
  mobile_app: MOBILE_APP_CHECKLIST,
  ecommerce: ECOMMERCE_CHECKLIST,
};

export const CATEGORY_LABELS: Record<ProjectCategory, string> = {
  website: "Website",
  mobile_app: "Mobile App",
  ecommerce: "E-commerce",
};

export function getChecklistForCategory(category: ProjectCategory = "website"): ChecklistItem[] {
  return CHECKLIST_REGISTRY[category] ?? WEBSITE_CHECKLIST;
}

export function getCategoryTotalWeight(category: ProjectCategory = "website"): number {
  return getChecklistForCategory(category).reduce((sum, item) => sum + item.weight, 0);
}

export function getChecklistLabel(id: string, category: ProjectCategory = "website"): string {
  const fromCategory = getChecklistForCategory(category).find((item) => item.id === id);
  if (fromCategory) return fromCategory.label;
  for (const list of Object.values(CHECKLIST_REGISTRY)) {
    const found = list.find((item) => item.id === id);
    if (found) return found.label;
  }
  const cleaned = id.replace(/_/g, " ").trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : id;
}

export const VAGUE_TERMS_LIST = [
  "modern",
  "quickly",
  "quick",
  "fast",
  "asap",
  "soon",
  "simple",
  "attractive",
  "nice",
  "professional",
  "clean",
  "good",
  "user-friendly",
  "easy",
  "beautiful",
  "high quality",
  "affordable",
  "cheap",
  "premium",
  "luxury",
  "no rush",
];
