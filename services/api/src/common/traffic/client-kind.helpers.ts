import { TrafficClientEnum } from '@smetka/shared-types';

/** also run in SQL (traffic-admin.constants.ts), so plain alternatives only */
export const APP_PATTERN = /^SmetkaApp\//;
export const CRAWLER_PATTERN = /bot\b|crawl|spider|slurp|facebookexternalhit/i;
export const SCRIPT_PATTERN =
  /curl|wget|python|httpx|aiohttp|scrapy|go-http|java\/|okhttp|dalvik|cfnetwork|axios|node|undici|got \(|postman|insomnia|libwww|ruby|php|guzzle|headless|phantomjs|puppeteer|playwright|selenium/i;

// tools before phones: a headless browser also says "Chrome", okhttp and
// CFNetwork are what an app that doesn't name itself sends
const RULES: [RegExp, TrafficClientEnum][] = [
  [APP_PATTERN, TrafficClientEnum.App],
  [CRAWLER_PATTERN, TrafficClientEnum.Crawler],
  [SCRIPT_PATTERN, TrafficClientEnum.Script],
  [/android/i, TrafficClientEnum.Android],
  [/iphone|ipad|ipod/i, TrafficClientEnum.Iphone],
  [/windows|macintosh|x11|cros/i, TrafficClientEnum.Computer],
];

/** what a user agent says it is. The visitor's own words: a hint for the
 *  admin, never a reason to let anyone past a limit */
export const clientOf = (userAgent: string): TrafficClientEnum =>
  RULES.find(([re]) => re.test(userAgent))?.[1] ?? TrafficClientEnum.Unknown;
