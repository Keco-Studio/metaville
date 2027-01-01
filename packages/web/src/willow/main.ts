import { PhotoMode } from '../three/photo';
import { Hud } from './hud';
import { View } from './view';
import { controls } from './controls';
import { Stage } from './stage';
import { Actors } from './people';
import { Village } from '../../../shared/src/willow/village';
import { portraits } from './portraits';
import { smooth } from '../../../shared/src/willow/landmarks';

import { SaveQueue, openSquare } from './save';
import { FRAME } from '../../../shared/src/willow/orders';

async function start() {
  const canvas = document.querySelector('canvas')!;
  const initial = await openSquare();
  if (initial.visitor !== null) {
    location.replace('/');
    return;
  }
  const stage = new Stage(canvas);
  const sim = new Village(stage.set.paths, initial.village);
  const cast = new Actors(stage.set, sim);
  const images = portraits(stage, cast);
  const view = new View(stage, cast, sim.people);
  const hud = new Hud(sim, view, images);
  hud.speed = initial.speed;
  hud.paused = initial.paused;
  if (sim.control) hud.command('person-' + sim.control.id);
  hud.update();
  const save = new SaveQueue(sim, hud, initial);
  hud.travel = (person) => void save.travel(person);
  const input = controls(canvas, view, hud);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const step = FRAME;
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
  view.photo = new PhotoMode({
    guide: document.querySelector<HTMLDialogElement>('#hud dialog')!,
    name: 'Willowbrook',
    renderer: stage.renderer,
    view: () => view.photoFrame(),
    views: (vertical) => [
      vertical
        ? ['Mill lane', -10.59, 5.474, -4.585, 11.136, -0.917, -0.167]
        : ['Mill lane', -10.18, 4.974, -4.033, 9.714, -0.864, -0.136],
      ['The square', 3.179, 3.986, -1.096, 9.97, -1.103, -0.118],
      ['The river', 9, 1.22, -2, vertical ? 7.6 : 6.7, 0.05, 0.086],
      ['The bakehouse', -5.612, 1.497, 5.949, vertical ? 4.87 : 3.172, -0.728, 0.266],
      vertical
        ? ['The inn', 0.66, 4.623, -7.232, 9.946, 0.048, -0.104]
        : ['The inn', -0.62, 5.337, -7.479, 9.081, -0.304, -0.196],
      ['The market', 3.237, 1.586, 1.489, vertical ? 5.091 : 3.874, -0.222, 0.227],
      ['The mill sails', -10, 5.81, -3.08, 9.834, -1.609, -0.153],
    ],
    head: () => view.portraitHead(),
    repaint: () => stage.render(0, night, orange, sunX),
    changed: () => {
      hud.hideHover();
      invalidate();
    },
  });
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
    stage.finish.still = still;
    input(dt);
    const delta = hud.stopped || save.stopped ? 0 : dt * hud.speed;
    lag += delta;
    while (lag >= step) {
      sim.tick(step);
      lag -= step;
    }
    save.update();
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
  document.body.dataset.square = 'willowbrook';
}
start().catch((error) => {
  document.getElementById('loading')!.textContent = /webgl/i.test(String(error))
    ? 'Willowbrook needs WebGL 2. Try a browser with hardware acceleration enabled.'
    : 'Could not open Willowbrook. Check the local game server and reload.';
  console.error(error);
});
