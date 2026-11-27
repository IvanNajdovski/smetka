export interface ILegalPageProps {
  /** the messages namespace holding title, intro and sections */
  namespace: 'Privacy' | 'Terms';
}

/** one section in the messages: a heading and its paragraphs ("- " starts a list item) */
export interface ILegalSection {
  h: string;
  p: string[];
}
