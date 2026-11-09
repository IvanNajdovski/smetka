// times on the admin Runs page: Skopje wall time, like the pipeline's own logs
export const formatRunTime = (iso: string): string =>
  new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Europe/Skopje',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export const formatRunDuration = (startedAt: string, finishedAt: string | null): string => {
  const ms = (finishedAt ? new Date(finishedAt) : new Date()).getTime() - new Date(startedAt).getTime();
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const text = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return finishedAt ? text : `${text} so far`;
};
