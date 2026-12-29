export type Resident = { name: string; personality: string; goals: string[]; /** What they want instead where nothing has been built yet. */ begins?: [string, string]; /** The building that settles the second of these: from then on they want the second of `goals`, or `owner` if it is theirs. */ until?: { kind: string; owner?: string } };

/** The townspeople, in the order they move in. What one wants is often what another would hate. */
export const RESIDENTS: readonly Resident[] = [
  { name: 'Mira', personality: 'Warm, stubborn, and keeps count of every favour', goals: ['Get a fair price for grain and stop Tobin from setting it', 'Save 300 coins for a second house'], begins: ['Get a fair price for grain and stop Tobin from setting it', 'Have a house that keeps the rain out'], until: { kind: 'house' } },
  { name: 'Tobin', personality: 'Smooth, thrifty, and always bargaining', goals: ['Buy grain cheap and be the only source of flour', 'Be richer than Oren'] },
  { name: 'Oren', personality: 'Generous, proud, and hopeless with money', goals: ['See that nobody goes hungry, even at a loss', "Break Tobin's hold on flour"] },
  { name: 'Sela', personality: 'Quiet, blunt, and dislikes crowds', goals: ['Keep the lake from being overfished', 'Earn enough to owe nobody anything'] },
  { name: 'Bram', personality: 'Loud, loyal, and quick to anger', goals: ["Win Isolde's respect", 'Get higher prices for wood out of Fenn'] },
  { name: 'Isolde', personality: 'Ambitious, impatient, and admires skill', goals: ['Become the richest person in town', 'Own the workshop one day'], begins: ['Become the richest person in town', 'Own a workshop one day'], until: { kind: 'workshop', owner: 'Make the workshop earn more than anything else in town' } },
  { name: 'Fenn', personality: 'Careful, a perfectionist, and bears grudges', goals: ['Keep every building in town standing', 'Never let Isolde have the workshop'], begins: ['See that every building in town is well made', 'Have a workshop before Isolde does'], until: { kind: 'workshop' } },
  { name: 'Petra', personality: 'Curious, a gossip, and kind underneath', goals: ["Know everyone's business", 'Make the inn the heart of the town'], begins: ["Know everyone's business", 'Open an inn that becomes the heart of the town'], until: { kind: 'inn' } },
  { name: 'Halden', personality: 'Gentle, principled, and tired', goals: ['Keep medicine cheap for those who need it', 'Persuade the wealthy to give'] },
  { name: 'Wren', personality: 'Playful, secretive, and lives for the wild', goals: ['Befriend a creature of every kind', "Protect the forest from Bram's axe"] },
  { name: 'Corin', personality: 'Cheerful, lazy, and lucky more often than is fair', goals: ['Do as little farming as possible', 'Sell more grain than Mira all the same'] },
  { name: 'Lise', personality: 'Patient, sly, and competitive', goals: ['Land more fish than Sela, whatever the lake can bear', 'Have a regular buyer at the inn'], begins: ['Land more fish than Sela, whatever the lake can bear', 'Have a regular buyer for every catch'] },
  { name: 'Dov', personality: 'Shy, strong, and too trusting', goals: ['Be paid as much for wood as Bram', 'Make one true friend'] },
  { name: 'Anwen', personality: 'Fearless, reckless, and generous when flush', goals: ['Find more ore than Isolde', 'Spend it on a feast for everyone'] },
  { name: 'Rook', personality: 'Suspicious, sharp, and never forgets a price', goals: ['Never sell at the first offer', 'Find out what Tobin really earns'] },
  { name: 'Tamsin', personality: 'Motherly, bossy, and always prepared', goals: ['Put food by for hard times', 'Teach Wren to be sensible'] },
  { name: 'Yarrow', personality: 'Dreamy, honest, and slow to answer', goals: ['Give away part of every catch', 'Hear a good story each day'] },
  { name: 'Emeric', personality: 'Grand, vain, and in love with land', goals: ['Own more fields than anyone', 'Have others work them for a wage'] },
  { name: 'Juno', personality: 'Quick, funny, and allergic to rules', goals: ['See every law bent at least once', 'Earn a living without taking orders'] },
  { name: 'Silas', personality: 'Grim, fair, and sparing with words', goals: ['See debts paid in full', 'Keep the town treasury full'] },
  { name: 'Odette', personality: 'Elegant, calculating, and polite to a fault', goals: ['Buy low before others notice', 'Be asked for advice by everyone'] },
  { name: 'Kell', personality: 'Restless, brave, and bored by routine', goals: ['Keep the woods and hills safe for those who work there', 'Never come home without meat'] },
  { name: 'Maren', personality: 'Wise, prickly, and close to the healer', goals: ['Keep Halden supplied with herbs', 'Stop anyone from getting rich on the sick'] },
  { name: 'Pike', personality: 'Boastful, hard-working, and easily hurt', goals: ['Be known as the best worker in town', 'Outsell Bram and Dov'] },
  { name: 'Vesna', personality: 'Calm, stubborn, and thinks years ahead', goals: ['Build something that outlasts everyone', 'Talk Isolde out of her greed'] },
];

/** A building is finished: whoever had been hoping for it wants the next thing now. For a house, only whoever it belongs to. Wishes in other words are left alone. */
export function moveOn(people: Iterable<{ id: string; goals: string[]; joined?: boolean }>, kind: string, owner: string | null): void {
  for (const c of people) {
    // What somebody wrote for the one they sent stays as they wrote it.
    if (c.joined) continue;
    const hoped = c.id === owner ? Object.values(CALLINGS).find(x => x.kind === kind && c.goals.includes(x.open!)) : undefined; if (hoped) c.goals = c.goals.map(g => (g === hoped.open ? hoped.well! : g));
    const r = RESIDENTS.find(x => x.until?.kind === kind && (x.begins?.[1] === c.goals[1] || (c.id === owner && x.until.owner !== undefined && x.goals[1] === c.goals[1])));
    if (r && (kind !== 'house' || c.id === owner)) c.goals[1] = (c.id === owner ? r.until!.owner : undefined) ?? r.goals[1]!;
  }
}

/** What tells a wish that comes from a trade; and for the trades that people take up, the building they need for it and what they want before and after they have it. */
const CALLINGS: Record<string, { words: RegExp; kind?: string; open?: string; well?: string }> = {
  farmer: { words: /\b(grain|fields?)\b/i }, fisher: { words: /\b(fish|catch)\b/i, well: 'Land the biggest fish in the lake' }, woodcutter: { words: /\b(wood|outsell)\b/i, well: 'Keep every hearth in town warm' }, miner: { words: /\bore\b/i, well: 'Find a vein that nobody else knows' }, forager: { words: /\b(herbs|berries)\b/i, well: 'Learn where every berry and herb grows' }, hunter: { words: /\bmeat\b/i, well: 'Never come home without meat' },
  miller: { words: /\b(flour|mill)\b/i, kind: 'mill', open: 'Open a mill', well: 'Be known for the finest flour in town' },
  baker: { words: /\b(flour|bread|bakery)\b/i, kind: 'bakery', open: 'Open a bakery', well: 'Be known for the best bread in town' },
  carpenter: { words: /\b(workshop|tools)\b/i, kind: 'workshop', open: 'Open a workshop', well: 'Be known for tools that last' },
  cook: { words: /\b(inn|meals)\b/i, kind: 'inn', open: 'Open an inn', well: 'Be known for the best meals in town' },
  healer: { words: /\bmedicine\b|healer's house/i, kind: 'healer', open: "Open a healer's house", well: 'Be known for medicine that works' },
};
const LIVING = 'Never go short again';
/** They live by something else now: a wish that came from the old trade makes way for one that comes from the new. Whatever else they want, they still want. */
export function newWishes(c: { goals: string[]; joined?: boolean }, from: string, to: string, placed: boolean, /** Also those that were taken up with a trade before. */ known = false): void {
  if (c.joined) return; const old = Object.hasOwn(CALLINGS, from) ? CALLINGS[from]! : undefined, next = Object.hasOwn(CALLINGS, to) ? CALLINGS[to]! : undefined; let gone = false, given = false;
  c.goals = c.goals.map(g => {
    // "Have others work them": without the wish before it, nobody could say what is meant.
    const goes = !!old?.words.test(g) || (known && !!old && (g === old.well || g === old.open)) || (gone && /\b(it|them)\b/i.test(g)); gone = goes; if (!goes) return g;
    const wish = given ? undefined : placed ? next?.well : next?.open; given = true; return wish ?? (Object.hasOwn(CALLINGS, to) && !next?.kind ? next?.well : undefined) ?? LIVING;
  });
}
