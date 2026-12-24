import { TrafficClientEnum } from '@smetka/shared-types';

// tools before phones: a headless browser also says "Chrome", okhttp and
// CFNetwork are what an app that doesn't name itself sends
const RULES: [RegExp, TrafficClientEnum][] = [
  [/^SmetkaApp\//, TrafficClientEnum.App],
  [/bot\b|crawl|spider|slurp|facebookexternalhit/i, TrafficClientEnum.Crawler],
  [
    /curl|wget|python|httpx|aiohttp|scrapy|go-http|java\/|okhttp|dalvik|cfnetwork|axios|node|undici|got \(|postman|insomnia|libwww|ruby|php|guzzle|headless|phantomjs|puppeteer|playwright|selenium/i,
    TrafficClientEnum.Script,
  ],
  [/android/i, TrafficClientEnum.Android],
  [/iphone|ipad|ipod/i, TrafficClientEnum.Iphone],
  [/windows|macintosh|x11|cros/i, TrafficClientEnum.Computer],
];

/** what a user agent says it is. The visitor's own words: a hint for the
 *  admin, never a reason to let anyone past a limit */
export const clientOf = (userAgent: string): TrafficClientEnum =>
  RULES.find(([re]) => re.test(userAgent))?.[1] ?? TrafficClientEnum.Unknown;
