import type { ClientMessage, CharacterView, Detail, Direction, Disaster, Id, Scene, ServerMessage } from '@metaville/shared';
import { away } from './away';
import { Drive } from './drive';
import { wheelSpan } from './three/gestures';
import { showHud } from './hud';
import { ActionMenu } from './menu';
import { aloud, Dialogue, type Line } from './dialogue';
import { connect } from './net';
import { $, addNews, dropNews, markPerson, showCaption, showComing, showDeciding, showDetail, showLine, showPeople } from './panel';
import { tabs } from './tabs';
import { passings } from './exchange';
import { Wheel } from './frame';
import { TownScene } from './TownScene';
import { climateText } from './weather';
import { TownBar } from './townBar';
import { LocalPlay } from './localPlay';
import './town.css';

const takeButton = $<HTMLButtonElement>('take'), actionsButton = $<HTMLButtonElement>('actions');
// The news can fill a whole screen, so the people come before it.
$('news').parentElement!.before($('people').parentElement!);
const hud = $('control-bar'), pad = $('pad'), notice = $('control-status');
let controlled: Id | null = null, idleAt = 0, noticeTimer: ReturnType<typeof setTimeout>, tried = false, hasCharacter = false;
let wanted = new URLSearchParams(location.search).has('play');
// Loading the page again is not asking again.
if (wanted) { const url = new URL(location.href); url.searchParams.delete('play'); history.replaceState(null, '', url); }
async function direct(message: ClientMessage) {
  if (scene.visiting && (message.t === 'act' || (message.t === 'walk' && message.dir))) {
    const who = controlled;
    if (message.t === 'act' && (!(await local.ready()) || controlled !== who)) return;
    scene.recenter();
  }
  net?.send(message.t === 'walk' && message.dir ? {...message,dir:scene.direction(message.dir)} : message);
}
const drive = new Drive(direct);
const menu = new ActionMenu($<HTMLDialogElement>('control-menu'), actionsButton, action => direct({ t: 'act', action }), key => scene.product(key));
const storeLease = (lease: string | null) => {
  try { if (lease) sessionStorage.setItem('playing', lease); else sessionStorage.removeItem('playing'); } catch { /* Optional after a reload. */ }
};
const lease = (): string | null => {
  try { return sessionStorage.getItem('playing'); } catch { return null; }
};
takeButton.onclick = () => controlled ? net?.send({ t: 'release' }) : local.play();
actionsButton.onclick = () => { drive.stop(); menu.open(); };
$('open-bag').onclick = () => { drive.stop(); menu.open('bag'); };
$('open-market').onclick = () => { drive.stop(); menu.open('market'); };
for (const button of pad.querySelectorAll<HTMLButtonElement>('button')) {
  const dir = button.dataset.dir as Direction;
  button.onpointerdown = e => { button.setPointerCapture(e.pointerId); drive.pad(dir); };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = () => drive.pad(null);
  button.onclick = e => {
    // Enter and Space also activate the buttons without a pointer.
    if (e.detail === 0 && controlled) {
      drive.pad(dir); drive.pad(null);
    }
  };
}
addEventListener('blur', () => drive.stop());
document.addEventListener('visibilitychange', () => { if (document.hidden) drive.stop(); });
setInterval(() => {
  if (!controlled) return;
  if (!document.hidden) drive.heartbeat();
  const left = Math.max(0, Math.ceil((idleAt - performance.now()) / 1000));
  $('control-idle').textContent = left < 60 ? 'Move or act within ' + left + ' s to keep control' : '';
}, 1000);

function feedback(message: string): void {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = !message;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4000);
}

function control(id: Id | null): void {
  drive.stop();
  controlled = id;
  scene.controlled = !!id;
  scene.walkTo = id ? tile => drive.tap(tile) : undefined;
  if (scene.visiting) bar.traveller(id);
  else takeButton.textContent = id ? 'Return control' : 'Take control';
  takeButton.hidden = !id && !hasCharacter;
  $('view').hidden = !!id; $<HTMLButtonElement>('almanac').disabled = !!id && page.square !== 'riverside';
  hud.hidden = pad.hidden = !id;
  if (id) {
    $('stage').focus({ preventScroll: true });
    page.controlling = id;
    page.view = 'close';
    scene.setClose(true);
    pin(id);
  } else {
    delete page.controlling;
    menu.reset();
    layout();
  }
}

const people = new Map<Id, CharacterView>();
const page = document.body.dataset;
/** Chosen by the viewer. While null, everyone watches the same scene. */
let pinned: Id | null = null;
let watching: Id | null = null, barReady = false;
/** From a link to someone. */
let asked = new URLSearchParams(location.search).get('watch');
let onStage: Scene | null = null;
let detail: Detail | null = null;
let coming: Extract<ServerMessage, { t: 'laws' }> | null = null;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), dialogue = new Dialogue(calm.matches);
calm.onchange = () => { dialogue.whole = calm.matches; };

const name = (id: Id | undefined): string => (id && people.get(id)?.name) || 'Someone';
const scene = new TownScene(start, id => pin(id));
scene.mount($('game'), () => drive.stop());
scene.visit = site => {
  if (page.square !== 'riverside' || !controlled) return false;
  if (site.kind === 'person' && site.id === controlled) {
    $('traveller').click();
    return true;
  }
  if (!menu.visit(site)) return false;
  drive.stop();
  return true;
};
tabs(name);
const bar = new TownBar(scene, people, id => {
  page.view = 'close'; scene.setClose(true); pin(id);
}, () => {
  page.view = 'town'; layout(); scene.setClose(false); $('tab-prices').click(); $('panel').scrollTop = 0;
});
let firstLook = !wanted && !asked && !lease();
function arrive(){
  if (firstLook && document.body.hasAttribute('data-local') && people.size) {
    firstLook = false;
    if (!pinned && !controlled && page.view === 'close') scene.square();
  }
}
$('almanac').onclick = () => {
  if (controlled) return;
  if (pinned) pin(null);
  page.view = 'close'; layout();
  if (!scene.square()) { page.view = 'town'; layout(); scene.setClose(false); }
};
const local = new LocalPlay(scene, j => {
  if ('solo' in j) queueMicrotask(arrive);
  if ('square' in j) bar.traveller(controlled);
  if ('returning' in j && j.returning && !controlled) {
    wanted = true;
    if (page.status === 'live' && !lease()) takeAsAsked();
  }
  const a = $<HTMLAnchorElement>('join');
  a.hidden = !j.open && !j.signedIn;
  hasCharacter = !!j.characterId;
  takeButton.hidden = !hasCharacter;
  if (j.characterId) { takeButton.disabled = page.status !== 'live'; a.href = '/me.html'; a.textContent = 'Yours'; }
}, () => net?.send({ t: 'take' }), feedback);
const visits = away(() => Number(page.tick));
let net: ReturnType<typeof connect> | undefined;

/** Whoever came here by "Take control" takes it, once. */
function takeAsAsked(): boolean {
  if (!wanted || tried) return false;
  tried = true;
  net?.send({ t: 'take' });
  return true;
}

function start(): void {
  net = connect(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`, receive, status => {
    page.status = status;
    $('lost').textContent = 'Reconnecting';
    $('lost').hidden = status === 'live';
    takeButton.disabled = status !== 'live';
    if (status === 'reconnecting' && controlled) control(null);
    const mine = lease();
    if (status === 'live' && mine && !controlled) net?.send({ t: 'take', resume: mine });
    else if (status === 'live') takeAsAsked();
  });
}

function receive(m: ServerMessage): void {
  switch (m.t) {
    case 'control':
      if (m.state === 'yours' && m.id) { idleAt = performance.now() + (m.idleIn ?? 0); storeLease(m.lease ?? null); control(m.id); feedback(''); tried = true; }
      // An old turn that has run out is no answer to someone who asks for a new one.
      else { storeLease(null); control(null); if (m.state !== 'ended' || !takeAsAsked()) feedback(m.message ?? ''); }
      return;
    case 'options':
      if (controlled) { idleAt = performance.now() + m.idleIn; showHud(m, hud); menu.update(m); }
      return;
    case 'feedback': return feedback(m.message);
    case 'world':
      dialogue.clear(); visits.arrive(m);
      people.clear();
      m.characters.forEach(c => people.set(c.id, c));
      scene.setWorld(m);
      bar.roster(); bar.building(); arrive();
      $('loading').hidden = true;
      $('news').replaceChildren(); addNews(m.events, name);
      showPeople(m.characters, id => pin(id));
      if (asked && people.has(asked)) { pinned = asked; asked = null; layout(); }
      if (pinned && !people.has(pinned)) pinned = null;
      watch(pinned ?? (watching && people.has(watching) ? watching : null));
      if (pinned) net?.send({ t: 'follow', id: pinned });
      return setTick(m.tick);
    case 'frame': {
      const fresh = m.characters.some(c => !people.has(c.id));
      for (const c of m.characters) {
        const before = people.get(c.id)?.thought;
        people.set(c.id, c);
        if (c.id === watching && c.thought !== before) think(c, m.tick);
      }
      if (fresh) { showPeople([...people.values()], id => pin(id)); markPerson(pinned); }
      scene.move(m.characters, m.creatures);
      if (fresh) bar.roster(); else bar.refresh(m.characters);
      if (scene.selected) bar.building();
      caption();
      return setTick(m.tick);
    }
    case 'gone':
      if (!people.has(m.id)) return scene.remove(m.id);
      people.delete(m.id); scene.remove(m.id); bar.roster(); bar.building();
      showPeople([...people.values()], id => pin(id)); markPerson(pinned);
      if (onStage?.id === m.id) onStage = null;
      if (pinned === m.id) pin(null);
      if (watching === m.id) watch(onStage?.id ?? null);
      return;
    case 'hidden': dialogue.hide(m.id, m.tick, m.what === 'thought' ? 'thought' : 'speech'); return dropNews(m.what, m.id, m.tick);
    case 'things': scene.setThings(m); return bar.building();
    case 'events': {
      addNews(m.events, name);
      for (const e of m.events) if (e.type === 'disaster_struck') scene.strike(e.data.disaster as Disaster['kind'], e.tick);
      for (const e of m.events) if ((e.type === 'hunted' || e.type === 'hunt_failed') && e.actorId && e.data.beast !== undefined) scene.loose(e.actorId, String(e.data.beast), e.type === 'hunted');
      for (const e of m.events) if (e.type === 'wounded' && e.actorId) scene.pounce(e.actorId, String(e.data.by), e.data.beast === undefined ? undefined : String(e.data.beast));
      for (const e of m.events) { const all = passings(e); if (all.length > 0) scene.pass(all); if (['item_sold', 'traded', 'gave', 'place_sold', 'hired'].includes(e.type)) scene.deal(e.actorId, e.targetId, String(e.data.shop ?? ''), e.data.keeper === undefined ? undefined : String(e.data.keeper)); }
      for (const e of m.events) if (e.type === 'talked' && e.actorId && e.targetId) scene.talk(e.actorId, e.targetId);
      for (const e of m.events) if (e.type === 'talked' && e.actorId) dialogue.say({ who: e.actorId, ...(e.targetId ? { to: e.targetId } : {}), text: String(e.data.text), kind: 'speech', tick: e.tick });
      return caption();
    }
    case 'scene': onStage = m.scene; if (!pinned && watching !== m.scene.id) watch(m.scene.id); else caption(); return;
    case 'paused': local.paused(m.paused); $('lost').textContent = 'Paused'; $('lost').hidden = !m.paused; return;
    case 'laws': coming = m; scene.setWeather(m.weather.kind); scene.setSeason(m.season); scene.setAreas(m.areas ?? []); $('climate').textContent = climateText(m.weather.kind, m.season); showDeciding(m, Number(page.tick), name); return showComing(m, Number(page.tick), name);
    case 'detail': if (m.character.id === pinned) { detail = m; drawDetail(); }
  }
}

function caption(): void { showCaption(people.get(watching ?? ''), !pinned && onStage?.id === watching ? onStage.caption : null); }
function think(c: CharacterView, tick: number): void { if (aloud(c)) dialogue.say({ who: c.id, text: c.thought, kind: 'thought', tick }); }
/** Whether someone is close enough to the person on screen to be seen with them. */
const nearby = (id: string): boolean => { const a = people.get(id)?.pos, b = people.get(watching ?? '')?.pos; return !!a && !!b && Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 3; };
let spoken: Line | null = null;
/** The line being reported. It stays that one, even if the next is being said by now. */
const report: { asking: { line: Line; until: number } | null } = { asking: null };
const ASK_MS = 6000, THANKS_MS = 2500;
let thanks = 0;
(function draw(): void {
  const now = performance.now(), line = dialogue.now(now, Number(page.tick), nearby);
  showLine(line, name); spoken = line?.line ?? null;
  if (report.asking && now > report.asking.until) report.asking = null;
  const b = $('report'), text = now < thanks ? b.textContent! : report.asking ? `Report ${name(report.asking.line.who)}?` : 'Report';
  if (b.textContent !== text) b.textContent = text;
  const back = $('back'), away = scene.started && scene.adrift && !controlled && (pinned !== null || page.view === 'close') ? `Follow ${name(watching ?? undefined)}` : '';
  if (back.title !== away) {
    back.title = away;
    back.setAttribute('aria-label', away);
    back.lastElementChild!.textContent = away;
  }
  back.hidden = !away;
  b.classList.toggle('sure', report.asking !== null); b.hidden = !spoken && !report.asking && now >= thanks;
  requestAnimationFrame(draw);
})();
$('report').onclick = async e => {
  e.stopPropagation();
  if (!report.asking) { if (spoken) report.asking = { line: spoken, until: performance.now() + ASK_MS }; return; }
  const { who, tick, text } = report.asking.line;
  report.asking = null;
  const ok = await fetch('/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ characterId: who, tick, text }) }).then(r => r.ok, () => false);
  thanks = performance.now() + THANKS_MS; $('report').textContent = ok ? 'Reported. Thank you.' : 'That did not work.';
};
$('caption').onclick = () => dialogue.tap(performance.now());

function setTick(t: number): void { page.tick = String(t); bar.time(t); if (coming) { showDeciding(coming, t, name); showComing(coming, t, name); } scene.setTime(t); }
function drawDetail(): void { showDetail(detail, detail ? people.get(detail.character.id)?.doing ?? '' : '', name, () => pin(null)); }

function watch(id: Id | null, wanted = false): void {
  if (id !== watching) { dialogue.follow(id); const c = people.get(id ?? ''); if (c) think(c, Number(page.tick)); }
  watching = id; page.following = id ?? '';
  scene.follow(id, wanted); bar.activePerson(id, wanted || !barReady); barReady = true; markPerson(pinned); caption();
}

function pin(id: Id | null): void {
  pinned = controlled ?? id;
  id = pinned; detail = null; drawDetail();
  net?.send({ t: 'follow', id });
  watch(id ?? onStage?.id ?? watching, true);
  layout();
}

function layout(): void {
  document.body.classList.toggle('with-panel', !controlled && (page.view === 'town' || pinned !== null));
  $('caption').hidden = page.view === 'town';
  const view = page.view === 'town' ? 'Hide panel' : 'Whole town';
  $('view').lastElementChild!.textContent = view; $('view').setAttribute('aria-label', view); $('view').title = view;
  bar.time(Number(page.tick));
}
// The picture always fills its space, whatever changes that space: the panel, the window or the phone turning.
// The first word of it may come before the scene has started.
new ResizeObserver(([e]) => { if (e && e.contentRect.width > 0 && e.contentRect.height > 0) { const { width, height } = e.contentRect; if (scene.started) scene.fit(width, height);  } }).observe($('stage'));

layout();
$('view').onclick = () => {
  page.view = page.view === 'town' ? 'close' : 'town';
  layout(); if (page.view === 'town') scene.setClose(false);
};
$('back').onclick = () => { page.view = 'close'; layout(); scene.setClose(true); };
// Scrolling, or two fingers, brings the picture nearer or farther, wherever it is.
// The caption lets it through, unless there is more of it to scroll to.
const wheel = new Wheel(), onPicture = (e: Event): boolean => { const on = e.target as HTMLElement, said = on.closest('#caption'); return !on.closest('dialog, #away, #inspector, #control-bar') && !(said && [said, ...said.querySelectorAll('*')].some(x => x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY))); };
$('stage').addEventListener('wheel', e => {
  if (!onPicture(e)) return;
  e.preventDefault();
  if (scene.visiting) return scene.magnify(1 / wheelSpan(e), e);
  const step = wheel.turn(e, performance.now());
  for (let n = Math.abs(step); n > 0; n--) scene.zoom(step > 0, e);
}, { passive: false });
scene.zoomed = (size, nearer, farther) => { $('size').textContent = `${Math.round(size * 100)}%`; ($('nearer') as HTMLButtonElement).disabled = !nearer; ($('farther') as HTMLButtonElement).disabled = !farther; };
$('nearer').onclick = () => scene.zoom(true); $('farther').onclick = () => scene.zoom(false);
// Keep small changes in angle from turning the town while the fingers
// are just pinching. Once the turn begins, follow it continuously.
let fingers: { far: number; angle: number; turning: boolean } | undefined;
function gesture(e: TouchEvent) {
  const [a, b] = e.touches;
  const dx = b!.clientX - a!.clientX, dy = b!.clientY - a!.clientY;
  return { far: Math.hypot(dx, dy), angle: Math.atan2(dy, dx), x: a!.clientX + dx / 2, y: a!.clientY + dy / 2 };
}
$('game').addEventListener('touchstart', e => {
  if (e.touches.length === 2) { fingers = { ...gesture(e), turning: false }; scene.pinching = true; }
  else if (e.touches.length === 1) scene.pinching = false;
}, { passive: true });
$('game').addEventListener('touchmove', e => {
  if (e.touches.length !== 2 || !fingers?.far) return;
  const now = gesture(e), by = now.far / fingers.far;
  if (scene.visiting && now.far > 7) { fingers.far = now.far; scene.magnify(by, now); }
  else if (by > 1.35 || by < 0.74) { fingers.far = now.far; scene.zoom(by > 1, now); }
  const turn = now.angle - fingers.angle, delta = Math.atan2(Math.sin(turn), Math.cos(turn));
  if (now.far > 48 && (fingers.turning || Math.abs(delta) > .132)) {
    fingers.turning = true;
    fingers.angle = now.angle;
    scene.rotate(delta);
  }
}, { passive: true });
for (const end of ['touchend', 'touchcancel'] as const) $('game').addEventListener(end, e => {
  if (e.touches.length < 2) fingers = undefined;
}, { passive: true });
const turns = new Set<string>();
function turnKeys() { scene.turning = Number(turns.has('KeyE')) - Number(turns.has('KeyQ')); }
addEventListener('blur', () => { turns.clear(); turnKeys(); });
addEventListener('keyup', e => {
  if (turns.delete(e.code)) turnKeys();
  if (controlled && drive.key(e.code, false)) e.preventDefault();
});
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input, select, textarea, [contenteditable]')) return;
  if (scene.visiting && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (['KeyQ','KeyE'].includes(e.code)) {
      if (!e.repeat) { turns.add(e.code); turnKeys(); scene.rotate(scene.turning * .035); }
      return;
    }
    if (controlled && e.code === 'Escape') {
      e.preventDefault();
      if (!e.repeat) bar.fold(!hud.hasAttribute('data-folded'));
      return;
    }
    const command = {KeyP:'pause',KeyH:'tips',KeyR:'almanac',Home:'north'}[e.code];
    if (command) { e.preventDefault(); if (!e.repeat) $(command).click(); return; }
  }
  if (!e.ctrlKey && !e.metaKey && !e.altKey && ['KeyQ', 'KeyE'].includes(e.code) && !e.repeat) {
    scene.rotate(e.code === 'KeyQ' ? -Math.PI / 4 : Math.PI / 4); return;
  }
  if (e.key === 'Escape' && scene.selected) return scene.leave();
  if (['+', '=', '-'].includes(e.key) && !e.ctrlKey && !e.metaKey && !(e.target as HTMLElement).closest('input, select, textarea') && !$('control-menu').matches(':modal')) return scene.zoom(e.key !== '-');
  if (controlled) {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.code === 'KeyM' || e.code === 'KeyB')) {
      e.preventDefault(); drive.stop(); menu.open(e.code === 'KeyB' ? 'bag' : 'market'); return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea, [contenteditable]') || $('control-menu').matches(':modal')) return;
    if (drive.key(e.code, true)) { e.preventDefault(); return; }
    if ((e.key === ' ' || e.key === 'Enter') && !target.closest('button, a')) { e.preventDefault(); drive.stop(); menu.open(); return; }
  }
  if (e.key === 'Escape' && !visits.close() && pinned) pin(null);
  // On a button, Space presses the button.
  if (e.key === ' ' && !(e.target as HTMLElement).closest('button, input, a')) { e.preventDefault(); dialogue.tap(performance.now()); }
});
