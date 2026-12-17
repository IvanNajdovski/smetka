import type { ReactNode } from 'react';

export interface ILazySectionProps {
  // the id the section's own content carries (a link's #hash): the
  // placeholder holds it until then, and a page opened on that hash draws
  // the section at once and scrolls to it
  anchorId?: string;
  // the placeholder's size, roughly the section's, so the scrollbar and a
  // hash jump land near where the section will be
  placeholderClassName?: string;
  children: ReactNode;
}
