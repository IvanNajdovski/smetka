export interface ILegalPageProps {
  /** the messages namespace holding title, intro and sections */
  namespace: 'Privacy' | 'Terms';
}

/** one section in the messages: a heading and its paragraphs ("- " starts a list item) */
/** a site feature a section depends on */
export type TLegalFeature = 'accounts';

export interface ILegalSection {
  /** shown only while this feature is on */
  with?: TLegalFeature;
  /** shown only while this feature is off */
  without?: TLegalFeature;
  /** a fixed anchor, for links from outside (Google Play's listing opens #delete-account) */
  id?: string;
  h: string;
  p: string[];
}
