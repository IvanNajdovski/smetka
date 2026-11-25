/** the site an image came from, for the link under it */
export const sourceHost = (url: string): string => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** the optional "source page" box: empty, or an http(s) link */
export const isValidSourceInput = (value: string): boolean => {
  const v = value.trim();
  return v === '' || /^https?:\/\/[^\s]+\.[^\s]+/i.test(v);
};

/** what an upload sends: the trimmed link, or nothing */
export const toSourceUrl = (value: string): string | undefined => value.trim() || undefined;
