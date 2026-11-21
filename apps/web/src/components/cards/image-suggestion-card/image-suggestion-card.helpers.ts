/** the site an image came from, for the link under it */
export const sourceHost = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};
