// Thumbnails draw one at a time: a strip of 60 pages asking pdf.js at once
// decodes 60 full-size images together and freezes the browser. The open
// spread doesn't wait in this line.
let thumbQueue: Promise<unknown> = Promise.resolve();

export const inThumbQueue = <T>(work: () => Promise<T>): Promise<T> => {
  const run = thumbQueue.then(work, work);
  thumbQueue = run.catch(() => undefined);
  return run;
};
