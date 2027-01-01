/** Places for goods of these kinds, one for each piece. */
export type Store = { items: readonly string[]; at: [number, number][] };

/** Which goods lie where: one in each place for each piece there is, as long as there is room. Where several kinds share a shelf each has its part, and what one leaves free the others fill. */
export function laidOut(
  stock: readonly { item: string; qty: number }[],
  stores: readonly Store[]
): { item: string; at: [number, number] }[] {
  const left = new Map(stock.map((g) => [g.item, g.qty])),
    out: { item: string; at: [number, number] }[] = [];
  const free: [number, number][] = [];
  for (const store of stores) {
    // One of each kind first, then in turn as long as there is room and there are any.
    const here = store.items.filter((i) => (left.get(i) ?? 0) > 0),
      n = here.map(() => 0);
    let used = 0;
    for (let more = true; more; ) {
      more = false;
      for (const [k, i] of here.entries())
        if (used < store.at.length && n[k]! < left.get(i)!) {
          n[k]!++;
          used++;
          more = true;
        }
    }
    let at = 0;
    for (const [k, i] of here.entries()) {
      left.set(i, left.get(i)! - n[k]!);
      for (let c = 0; c < n[k]!; c++) out.push({ item: i, at: store.at[at++]! });
    }
    free.push(...store.at.slice(at));
  }
  // What has no place of its own here lies where there is room, or takes one place from whatever there is most of: nothing that is there is out of sight.
  for (const { item, qty } of stock) {
    if (qty <= 0 || out.some((o) => o.item === item)) continue;
    if (free.length > 0) {
      for (let c = 0; c < qty && free.length > 0 && c < 3; c++) out.push({ item, at: free.pop()! });
      continue;
    }
    const many = (i: string): number => out.filter((o) => o.item === i).length,
      most = [...out].reverse().sort((a, b) => many(b.item) - many(a.item))[0];
    if (most && many(most.item) > 1) most.item = item;
  }
  return out;
}
