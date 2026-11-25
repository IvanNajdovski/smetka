/** Adds `logoOnDark: true` to every object in `value` whose `logoUrl` is in
 *  `onDark` (in place; the landing caches keep the marked objects, which is
 *  fine: a flag only changes when the logo file does, and so does its URL).
 *  Walks plain objects and arrays only. */
export function markLogoTones<T>(value: T, onDark: ReadonlySet<string>): T {
  if (!onDark.size) return value;
  const seen = new Set<object>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (Object.getPrototypeOf(node) !== Object.prototype) return;
    const record = node as Record<string, unknown>;
    if (typeof record.logoUrl === 'string' && onDark.has(record.logoUrl)) record.logoOnDark = true;
    for (const child of Object.values(record)) walk(child);
  };
  walk(value);
  return value;
}
