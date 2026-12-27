import { TICKS_PER_DAY as DAY, type RuleChange, type WorldEvent, type WorldState } from '@metaville/shared';
import { applyTick, createWorld, lawful, measure } from '@metaville/sim';
import { expect, test } from 'vitest';
import { digestText, EXAMPLES, lawsText, townNews, readProposal, readReply, retell, reviewPrompt, thoughtPrompt } from '../src/index';

const RULE: RuleChange = { in: 'offices', key: 'planner', to: { name: 'Planner', chosenBy: 'vote', seats: 1, days: 7, powers: ['build'], about: 'Decides what is built for everyone.' } };
function town() { const s = createWorld(1, 11, 'wild'), r = lawful(s, [RULE]); if (!r.ok) throw new Error(r.reason); for (const c of Object.values(s.characters)) c.driver = 'human'; return { s, all: Object.values(s.characters), found: () => { s.rules = r.rules; for (let i = 0; i < 3000; i++) applyTick(s, []); } }; }
const told = (s: WorldState, id: string): string => thoughtPrompt(s, id, { days: [], notes: [], recent: [] }, 'x').at(-1)!.content;
const MEASURES = measure(town().s);
const DIGEST = { now: MEASURES, dayAgo: null, threeDaysAgo: null, past: [], pending: [], events: [], lastReviews: [], rhythm: '' };
const json = (x: unknown): string => JSON.stringify(x);

test('who may vote is told how, for whom others are, and that a reason is needed', () => {
  const { s, all, found } = town(); expect(told(s, all[0]!.id)).not.toContain('Who decides'); expect(thoughtPrompt(s, all[0]!.id, { days: [], notes: [], recent: [] }, 'x')[0]!.content).not.toContain('petition');
  found(); let t = told(s, all[0]!.id); expect(t).toMatch(/## Who decides for the town\nPlanner.*Nobody holds it.*counted in 1 day/); expect(lawsText(s.rules)).toContain('Planner');
  const vote = { type: 'petition', officeId: 'planner', choiceId: all[3]!.id, text: 'They know the land.' }; expect(t).toContain('"officeId":"planner"');
  expect(readReply(s, all[0]!.id, json({ thought: 'x', actions: [vote] }))).toMatchObject({ ok: true, actions: [vote] });
  s.offices!.planner!.votes = { [all[1]!.id]: all[3]!.id, [all[0]!.id]: all[2]!.id }; t = told(s, all[0]!.id); expect(t).toContain(`1 for ${all[3]!.name}`); expect(t).toContain(`You are for ${all[2]!.name}`);
});
test('who holds it is told what the town lacks, and exactly how to have it built for everyone', () => {
  const { s, all, found } = town(); found(); Object.assign(s.offices!.planner!, { holders: [all[3]!.id], until: s.tick + 5 * DAY }); for (const c of all) c.troubles = { cold_meal: 5 };
  const t = told(s, all[3]!.id), act = JSON.parse(t.match(/\{"type":"build".*?"town":true\}/)![0]) as object; expect(t).toContain('You are the Planner'); expect(act).toMatchObject({ kind: 'inn', town: true, why: '55 meals were eaten raw and cold' });
  expect(readReply(s, all[3]!.id, json({ thought: 'x', actions: [act] }))).toMatchObject({ ok: true, actions: [act] }); expect(told(s, all[4]!.id)).not.toContain('"town":true'); expect(told(s, all[4]!.id)).toContain(`${all[3]!.name} holds it`);
});
test('the world mind can make an office, is told that there is none, and is shown no ready-made one', () => {
  const { s, all, found } = town(); const said = digestText(s, DIGEST as never); expect(said).toContain('Nobody decides for the town'); all[0]!.troubles = { cold_meal: 4 }; expect(digestText(s, DIGEST as never)).toContain('raw and cold');
  const law = { do: 'law', title: 'Someone to plan the town', reason: 'Nothing for everyone gets built.', prediction: 'An inn within a week.', changes: [RULE] }; expect(readProposal(s, json(law))).toMatchObject({ ok: true });
  expect(reviewPrompt(s, DIGEST as never)[0]!.content).toMatch(/- offices: /); expect(EXAMPLES.some(e => json(e).includes('offices'))).toBe(false);
  found(); s.offices!.planner!.holders = [all[3]!.id]; expect(digestText(s, DIGEST as never)).toContain(`Planner: ${all[3]!.name}`);
});
test('choices and votes are remembered and told', () => {
  const { s, all } = town(), e = (type: string, data: WorldEvent['data'], actorId?: string, targetId?: string): WorldEvent => ({ tick: 1, type, data, ...(actorId ? { actorId } : {}), ...(targetId ? { targetId } : {}) }), [a, b] = [all[0]!, all[1]!];
  expect(retell(s, e('elected', { office: 'Planner', votes: 4, days: 7 }, a.id), a.id)).toBe('You were chosen as Planner, for 7 days.');
  const vote = e('petitioned', { office: 'planner', title: `${b.name} as Planner`, stance: 'for', text: 'Fair.' }, a.id, b.id); expect(retell(s, vote, a.id)).toBe(`You spoke for ${b.name} as Planner: "Fair."`); expect(retell(s, vote, b.id)).toBe(`${a.name} wants ${b.name} as Planner: "Fair."`);
  const news = townNews(s, [e('elected', { office: 'Planner', votes: 4, days: 7 }, a.id), vote]).join(' '); expect(news).toContain(`${a.name} was chosen as Planner with 4 votes.`); expect(news).toContain('Fair.');
});
