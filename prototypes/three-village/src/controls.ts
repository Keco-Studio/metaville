import { at, clamp } from './landmarks.ts';
import type { Hud } from './hud.ts';
import type { View } from './view.ts';

type Touch = { x: number; y: number };
const distance = ([a, b]: Touch[]) => Math.hypot(a.x - b.x, a.y - b.y);
const center = ([a, b]: Touch[]) => ({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
export function controls(canvas: HTMLCanvasElement, view: View, hud: Hud) {
  const keys = new Set<string>();
  const hands = new Map<number, Touch>();
  let start: Touch = { x: 0, y: 0 },
    drag = false,
    orbit = false;
  let mouse: Touch | null = null,
    lastHover = 0;
  const off = () => {
    canvas.classList.remove('hot');
    hud.hideHover();
    mouse = null;
  };
  window.addEventListener(
    'wheel',
    (e) => {
      if (hud.modal || (e.target as Element).closest?.('.paper')) return;
      e.preventDefault();
      // Normalize wheel steps, precision trackpad deltas and browser pinch gestures.
      const units = e.deltaMode === 1 ? 26 : e.deltaMode === 2 ? innerHeight : 1;
      const amount = e.deltaY * units * (e.ctrlKey ? 0.008 : 0.00162);
      if (amount) view.zoom(Math.exp(clamp(amount, -0.416, 0.416)), e.clientX, e.clientY);
      off();
    },
    { passive: false }
  );
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    off();
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({ preventScroll: true });
    const pos = { x: e.clientX, y: e.clientY };
    if (hands.size === 0) {
      start = pos;
      drag = false;
      orbit = e.button === 2 || e.shiftKey;
    } else drag = true;
    hands.set(e.pointerId, pos);
  });
  canvas.addEventListener('pointerleave', off);
  canvas.addEventListener('pointermove', (e) => {
    const last = hands.get(e.pointerId),
      pos = { x: e.clientX, y: e.clientY };
    if (!last) {
      if (e.pointerType === 'mouse') mouse = pos;
      return;
    }
    const before = Array.from(hands.values());
    hands.set(e.pointerId, pos);
    if (hands.size >= 2) {
      const after = Array.from(hands.values());
      const a = center(before),
        b = center(after);
      if (!view.following) view.pan(b.x - a.x, b.y - a.y);
      if (distance(after) > 7 && distance(before) > 7) view.zoom(distance(before) / distance(after), b.x, b.y);
      return;
    }
    if (!drag && Math.hypot(start.x - pos.x, start.y - pos.y) < 5) return;
    drag = true;
    canvas.classList.add('drag');
    const dx = pos.x - last.x,
      dy = pos.y - last.y;
    if (orbit) view.turn(-dx * 0.0085);
    else view.pan(dx, dy);
  });
  function up(e: PointerEvent) {
    if (!hands.delete(e.pointerId)) return;
    if (!hands.size) {
      canvas.classList.remove('drag');
      if (e.type === 'pointerup' && !drag && !orbit && Math.hypot(start.x - e.clientX, start.y - e.clientY) < 9)
        hud.click(view.pick(e.clientX, e.clientY, e.pointerType !== 'mouse'));
    }
  }
  for (const key of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(key, up);
  const hotkeys: Record<string, string> = {
    Escape: 'close',
    KeyH: 'help',
    KeyP: 'pause',
    Space: 'actions',
    Equal: 'in',
    Minus: 'out',
    NumpadAdd: 'in',
    NumpadSubtract: 'out',
    Home: 'home',
    KeyM: 'market',
  };
  const held = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || hud.modal) return;
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return;
    if (held.includes(e.code)) {
      e.preventDefault();
      off();
      keys.add(e.code);
      return;
    }
    const cmd = /^Digit[1-5]$/.test(e.code) ? 'person-' + (Number(e.code.slice(-1)) - 1) : hotkeys[e.code];
    if (cmd) {
      e.preventDefault();
      if (!e.repeat) hud.command(cmd);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => {
    keys.clear();
    off();
    hands.clear();
    canvas.classList.remove('drag');
  });
  const down = (one: string, two?: string) => Number(keys.has(one) || (two && keys.has(two)) || false);
  return (dt: number) => {
    const sim = hud.sim;
    sim.direction = at(0, 0);
    if (hud.modal) {
      keys.clear();
      return;
    }
    const dx = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
    const dy = down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp');
    const turn = down('KeyE') - down('KeyQ');
    if (turn) view.turn(turn * dt * 1.42);
    if (dx || dy) {
      const n = Math.hypot(dx, dy);
      if (sim.control && !hud.stopped) {
        hud.walking();
        sim.direction = view.vector(dx / n, dy / n);
      } else view.pan(-dx * dt * 528, -dy * dt * 528);
    }
    const now = performance.now();
    if (mouse && !hands.size && now - lastHover > 110) {
      lastHover = now;
      if (view.moving) {
        hud.hideHover();
        return;
      }
      const hit = view.pick(mouse.x, mouse.y);
      canvas.classList.toggle('hot', !!(hit.place || hit.person));
      hud.point(hit, mouse.x, mouse.y);
    }
  };
}
