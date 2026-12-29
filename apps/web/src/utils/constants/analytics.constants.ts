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
  /** the app's Google Play page opened: { from: home | footer } */
  AppStore = 'app-store',
  /** the footer's contact email */
  ContactEmail = 'contact-email',
  /** a footer social link: { network: facebook | instagram } */
  Social = 'social',
  /** a product put on the shopping list: { from: card | product | search } */
  AddToList = 'add-to-list',
  /** the list's "where to buy" answered: { area: nearby | town, items } (a count) */
  ListPlan = 'list-plan',
  /** a store tab picked in "where to buy": { tab: mix | cheapest | other } */
  PlanTab = 'plan-tab',
  /** the Log in or Sign up page shown: { page: login | signup } (the page views themselves are dropped) */
  AuthPage = 'auth-page',
  /** a successful log in (never who) */
  Login = 'login',
  /** an account created (never who) */
  Signup = 'signup',
  /** an email address confirmed from its link */
  EmailConfirmed = 'email-confirmed',
  /** the browser's list moved into the account at first log in: { items } (a count) */
  ListImport = 'list-import',
  /** a saved list created: { from: empty | favourites | copy } (copy: duplicated or copied from a shared link) */
  ListCreate = 'list-create',
  /** a list's share link turned on or off: { on } */
  ListShare = 'list-share',
  /** a saved list deleted */
  ListDelete = 'list-delete',
  /** a shared list opened from its link */
  SharedListOpen = 'shared-list-open',
}

// page views Umami drops (account pages carry nothing worth counting; the
// Log in and Sign up pages are counted by the auth-page event instead)
export const UNTRACKED_PATHS = /^\/(?:(?:en|sq)\/)?(?:login|signup|my-products|notifications|receipts)(?:\/|$)/;
