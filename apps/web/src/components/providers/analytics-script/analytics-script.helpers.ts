import { UNTRACKED_PATHS } from '@/utils/constants/analytics.constants';

// Umami's before-send hook, as the inline script's source:
// - page views of account pages (UNTRACKED_PATHS) are dropped; events sent
//   from them (auth-page, login, signup) still go, since they carry no URL
//   detail worth hiding;
// - a shared list's token and a saved list's id are masked in the URL and
//   the referrer (a share token opens the list for whoever holds it);
// - query strings are already left out by data-exclude-search.
export const BEFORE_SEND = `window.smetkaBeforeSend=function(type,payload){if(!payload)return payload;var m=function(u){return typeof u==='string'?u.replace(/\\/list\\/shared\\/[^/?#]+/,'/list/shared').replace(/\\/list\\/[0-9a-f-]{36}/i,'/list/id'):u;};var u=m(payload.url||'');if(!payload.name&&${UNTRACKED_PATHS}.test(u.split('?')[0]))return false;if(payload.url)payload.url=u;if(payload.referrer)payload.referrer=m(payload.referrer);return payload;};`;
