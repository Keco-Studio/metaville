import type { Character, CharacterView, Id, ServerMessage, WorldEvent } from '@metaville/shared';
import Phaser from 'phaser';
import { connect } from './net';
import { $, addNews, markPerson, showCaption, showClock, showComing, showDetail, showPeople } from './panel';
import { TownScene } from './TownScene';
import { welcome } from './welcome';

/** The camera stays with someone at least this long before moving to newer news. */
const STAY_MS = 20_000;

const people = new Map<Id, CharacterView>();
const page = document.body.dataset;
/** Chosen by the viewer. While null, the camera goes where the news is. */
let pinned: Id | null = null;
let watching: Id | null = null;
let since = 0;
let detail: Character | null = null;
/** How long a line stays on screen. */
const SPEECH_MS = 8000;
let coming: Extract<ServerMessage, { t: 'laws' }> | null = null;
let speech: { event: WorldEvent; until: number } | null = null;

const name = (id: Id | undefined): string => (id && people.get(id)?.name) || 'Someone';
const scene = new TownScene(start, id => pin(id));
const game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'game', backgroundColor: '#2b1f33', pixelArt: true, scene, banner: false,
  scale: { mode: Phaser.Scale.NONE, width: $('stage').clientWidth, height: $('stage').clientHeight }, audio: { noAudio: true },
});
let net: ReturnType<typeof connect> | undefined;

function start(): void {
  net = connect(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`, receive, status => {
    page.status = status;
    $('lost').textContent = 'Reconnecting';
    $('lost').hidden = status === 'live';
  });
}

function receive(m: ServerMessage): void {
  switch (m.t) {
    case 'world':
      people.clear();
      m.characters.forEach(c => people.set(c.id, c));
      scene.setWorld(m);
      $('news').replaceChildren(); addNews(m.events, name);
      showPeople(m.characters, id => pin(id));
      if (pinned && !people.has(pinned)) pinned = null;
      watch(pinned ?? (watching && people.has(watching) ? watching : null) ?? welcome(m.characters, m.buildings, m.sizes));
      if (pinned) net?.send({ t: 'follow', id: pinned });
      return setTick(m.tick);
    case 'frame':
      m.characters.forEach(c => people.set(c.id, c));
      scene.move(m.characters, m.creatures);
      caption();
      return setTick(m.tick);
    case 'things': return scene.setThings(m);
    case 'events': {
      addNews(m.events, name);
      const talk = m.events.findLast(e => e.type === 'talked' && concerns(e)) ?? m.events.findLast(e => e.type === 'talked');
      if (talk && (concerns(talk) || !speech || !concerns(speech.event) || performance.now() > speech.until)) speech = { event: talk, until: performance.now() + SPEECH_MS };
      const id = newest(m.events);
      if (!pinned && id && id !== watching && performance.now() - since > STAY_MS) watch(id); else caption();
      return;
    }
    case 'paused': $('lost').textContent = 'Paused'; $('lost').hidden = !m.paused; return;
    case 'laws': coming = m; return showComing(m, Number(page.tick), name);
    case 'detail': if (m.character.id === pinned) { detail = m.character; drawDetail(); }
  }
}

/** Who the latest sale or conversation is about. */
const newest = (events: WorldEvent[]): Id | undefined =>
  events.findLast(e => (e.type === 'item_sold' || e.type === 'talked') && e.actorId && people.has(e.actorId))?.actorId;

const concerns = (e: WorldEvent): boolean => watching !== null && (e.actorId === watching || e.targetId === watching);
function caption(): void {
  const now = speech && performance.now() < speech.until && concerns(speech.event) ? speech.event : null;
  showCaption(people.get(watching ?? ''), now && `${name(now.actorId)}: "${now.data.text}"`);
}

function setTick(t: number): void { page.tick = String(t); showClock(t); if (coming) showComing(coming, t, name); scene.setTime(t); }
function drawDetail(): void { showDetail(detail, detail ? people.get(detail.id)?.doing ?? '' : '', () => pin(null)); }

function watch(id: Id | null): void {
  watching = id; since = performance.now(); page.following = id ?? '';
  scene.follow(id); markPerson(pinned); caption();
}

function pin(id: Id | null): void {
  pinned = id; detail = null; drawDetail();
  net?.send({ t: 'follow', id });
  watch(id ?? watching);
  layout();
}

function layout(): void {
  document.body.classList.toggle('with-panel', page.view === 'town' || pinned !== null);
  $('caption').hidden = page.view === 'town';
  $('view').textContent = page.view === 'town' ? 'Close up' : 'Whole town';
}
// The picture always fills its space, whatever changes that space: the panel, the window or the phone turning.
new ResizeObserver(([e]) => { if (e && e.contentRect.width > 0 && e.contentRect.height > 0) game.scale.resize(e.contentRect.width, e.contentRect.height); }).observe($('stage'));

$('view').onclick = () => {
  page.view = page.view === 'town' ? 'close' : 'town';
  layout(); scene.setClose(page.view === 'close');
};
addEventListener('keydown', e => { if (e.key === 'Escape' && pinned) pin(null); });
