import { Hud } from './hud.ts';
import { View } from './view.ts';
import { controls } from './controls.ts';
import { Stage } from './stage.ts';
import { Actors } from './people.ts';
import { Village } from './village.ts';
import { portraits } from './portraits.ts';
import { smooth } from './landmarks.ts';

function start() {
  const canvas = document.querySelector('canvas')!;
  const stage = new Stage(canvas);
  const sim = new Village(stage.set.paths);
  const cast = new Actors(stage.set, sim);
  const images = portraits(stage, cast);
  const view = new View(stage, cast, sim.people);
  const hud = new Hud(sim, view, images);
  const input = controls(canvas, view, hud);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const step = 1 / 30;
  let last = 0,
    lag = 0,
    night = 0,
    orange = 0,
    sunX = -12,
    lastHud = 0;
  let dirty = true;
  function invalidate() {
    dirty = true;
  }
  window.addEventListener('resize', () => {
    view.resize();
    hud.resized();
    invalidate();
  });
  for (const e of ['keydown', 'pointerup', 'click', 'wheel', 'focus']) window.addEventListener(e, invalidate);
  canvas.addEventListener('webglcontextrestored', invalidate);
  document.addEventListener('visibilitychange', () => {
    last = 0;
  });
  function frame(ms: number) {
    const dt = last ? Math.max(0, Math.min(0.25, (ms - last) / 1000)) : 0;
    last = ms;
    const still = motion.matches;
    input(dt);
    const delta = hud.stopped ? 0 : dt * hud.speed;
    lag += delta;
    while (lag >= step) {
      sim.tick(step);
      lag -= step;
    }
    const hour = sim.minute / 60;
    const light = smooth(5, 7, hour) * smooth(20.7, 18.07, hour);
    const gold = 4 * light * (1 - light);
    const t = still ? 1 : 1 - Math.exp(-dt * 3.6);
    const targetX = -18 * Math.cos(((hour - 5.72) * Math.PI) / 13.12);
    const changing = Math.abs(1 - light - night) > 0.001 || Math.abs(sunX - targetX) > 0.003;
    night += (1 - light - night) * t;
    orange += (gold - orange) * t;
    sunX += (targetX - sunX) * t;
    cast.update(delta, sim.seconds, still);
    if (ms - lastHud > 80 || sim.notices.length) {
      hud.update();
      lastHud = ms;
    }
    const moving = view.moving;
    view.update(dt, still);
    // A paused village needs a new frame only while the camera, selection or lighting changes.
    if (!hud.stopped || moving || view.moving || dirty || changing) {
      dirty = false;
      hud.marker();
      stage.render(still ? 0 : delta, night, orange, sunX);
    }
    requestAnimationFrame(frame);
  }
  frame(performance.now());
  document.getElementById('loading')!.remove();
}
try {
  start();
} catch (error) {
  document.getElementById('loading')!.textContent =
    'Willowbrook needs WebGL 2. Try a browser with hardware acceleration enabled.';
  console.error(error);
}
