import type { ChecklistItem } from "../types.ts";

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

export const VAGUE_TERMS_LIST = [
  "modern",
  "quickly",
  "asap",
  "soon",
  "simple",
  "attractive",
  "nice",
  "professional",
  "clean",
  "good",
  "user-friendly",
  "cheap",
  "premium",
  "luxury",
  "no rush",
];
