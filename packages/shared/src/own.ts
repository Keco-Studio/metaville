/** Looks up a key without reaching the prototype, so an outside id like "constructor" finds nothing. */
export const own = <T>(rec: Record<string, T> | undefined, key: string | null | undefined): T | undefined =>
  rec && key != null && Object.hasOwn(rec, key) ? rec[key] : undefined;
