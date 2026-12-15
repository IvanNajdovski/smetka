// Umami (self-hosted on the NAS; docs/analytics.md). Both unset = no script
// and no events, so local dev sends nothing.
export const UMAMI_URL = process.env.NEXT_PUBLIC_UMAMI_URL?.replace(/\/$/, '') ?? '';
export const UMAMI_WEBSITE_ID = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID ?? '';
// comma list of hostnames Umami counts on (e.g. "smetka.mk"); empty counts everywhere
export const UMAMI_DOMAINS = process.env.NEXT_PUBLIC_UMAMI_DOMAINS ?? '';

// Every event the site sends. Add new ones here, never free text, and never
// send typed text, emails, contacts or anything that identifies a person.
export enum AnalyticsEventEnum {
  /** a product search settled: { where, results } (never the text) */
  Search = 'search',
  /** home products tabs: { tab: promotions | all } */
  ProductsTab = 'products-tab',
  /** a product card opened: { from: home | chain | brand | product | other } */
  OpenProduct = 'open-product',
  /** the chain's own website: { chain } */
  ChainWebsite = 'chain-website',
  /** a flyer opened: { chain } */
  ChainFlyer = 'chain-flyer',
  /** "Report a problem" sent: { target: product | brand } */
  ReportProblem = 'report-problem',
  /** "Store missing?" sent: { requester: shopper | owner } */
  RequestChain = 'request-chain',
  /** language switched: { to } */
  Language = 'language',
  /** theme switched: { mode: light | dark } */
  Theme = 'theme',
  /** the app teaser's "notify me" mail link */
  AppNotify = 'app-notify',
  /** the footer's contact email */
  ContactEmail = 'contact-email',
  /** a footer social link: { network: facebook | instagram } */
  Social = 'social',
  /** a product put on the shopping list: { from: card | product | search } */
  AddToList = 'add-to-list',
  /** the list's "where to buy" answered: { area: nearby | town, items } (a count) */
  ListPlan = 'list-plan',
}

// page views Umami drops (account pages carry nothing worth counting)
export const UNTRACKED_PATHS = /^\/(?:(?:en|sq)\/)?(?:login|signup|my-products|receipts)(?:\/|$)/;
