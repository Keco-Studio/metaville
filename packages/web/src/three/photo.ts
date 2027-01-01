import * as T from 'three';
import { EffectsPanel } from './effectsPanel';
import { clamp, frameDistance } from './space';
import { wheelSpan } from './gestures';
import './photo.css';

type Frame = {
  center: T.Vector3;
  span: number;
  yaw: number;
  pitch: number;
  maxSpan: number;
  minPitch?: number;
  ground?: (x: number, z: number) => number;
  portraitLift?: number;
  bounds: [number, number, number, number];
};
/** World-space focal point, vertical coverage at the subject and lens
 * angles. A viewpoint changes framing only. Weather and time stay live. */
export type Viewpoint = readonly [
  name: string,
  x: number,
  y: number,
  z: number,
  span: number,
  yaw: number,
  pitch: number,
];
type Options = {
  guide: HTMLDialogElement;
  renderer: T.WebGLRenderer;
  view: () => Frame | undefined;
  views: (vertical: boolean) => readonly Viewpoint[];
  head?: () => T.Object3D | undefined;
  repaint: () => void;
  changed: (open: boolean) => void;
  name: string;
};

const paths = {
  camera:
    'M9 5 7 8H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-3l-2-3Z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  effects:
    'M3 6h3m5 0h10M3 12h11m5 0h2M3 18h5m5 0h8 M11 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M19 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M13 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  views: 'M3 4h18v16H3z M3 16l6-7 6 7 3-3 3 3 M16.5 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  perspective:
    'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM2.62 8.54H14 M10.31 2.14 16 12 M19.69 5.61 14 15.46 M21.38 15.46H10 M13.69 21.86 8 12 M4.31 18.39 10 8.54',
  portrait:
    'M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4 M12 6a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4M7 17.5c0-4.5 10-4.5 10 0',
  done: 'm5 12 5 5 9-10',
  closer: 'M4 12h16M12 4v16',
  farther: 'M4 12h16',
  left: 'M7 4 2 9l5 5M3 9h10a6 6 0 0 1 0 12H9',
  right: 'm17 4 5 5-5 5m4-5H11a6 6 0 0 0 0 12h4',
  up: 'm5 13 7-7 7 7M5 19h14',
  down: 'm5 11 7 7 7-7M5 5h14',
  reset: 'M3 3v6h6M3 9a9 9 0 1 1 .4 7M12 15a3 3 0 1 0 0-6 3 3 0 1 0 0 6',
};
type Action = keyof typeof paths;
const icon = (name: Action) =>
  `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.25"><path d="${paths[name]}"/></svg>`;
const button = (command: Action, label: string, text = '') =>
  `<button type="button" data-frame="${command}" aria-label="${label}" title="${label}">${icon(command)}${text}</button>`;
const shortcuts: Record<string, Action> = {
  KeyG: 'effects',
  KeyV: 'views',
  KeyP: 'portrait',
  KeyF: 'perspective',
  KeyQ: 'left',
  KeyE: 'right',
  Minus: 'farther',
  Equal: 'closer',
  NumpadAdd: 'closer',
  NumpadSubtract: 'farther',
  BracketLeft: 'down',
  BracketRight: 'up',
  Home: 'reset',
  Escape: 'done',
  KeyC: 'done',
};
type Pointer = { x: number; y: number; orbit: boolean };

/** An independent camera for both towns. All gestures land on the modal
 * glass. Entering and leaving never changes a place, a job or the save. */
export class PhotoMode {
  private dialog = document.createElement('dialog');
  private glass: HTMLElement;
  private message: HTMLElement;
  private fingers = new Map<number, Pointer>();
  private first!: Frame;
  private goal!: Frame;
  private saving = false;
  private effects: EffectsPanel;
  private viewsButton: HTMLButtonElement;
  private index = -1;
  scenic = false;
  private perspectiveButton: HTMLButtonElement;
  perspective = false;
  private portraitButton: HTMLButtonElement;
  private tracking = false;
  private boundAngle = false;
  private lastHead = new T.Vector3();
  private point = new T.Vector3();
  private timer = 0;
  readonly center = new T.Vector3();
  span = 1;
  pitch = 0.717;
  yaw = 0;
  get active() {
    return this.dialog.open;
  }

  constructor(private options: Options) {
    const { guide } = options,
      launch = document.createElement('button');
    launch.type = 'button';
    launch.className = 'open-photo';
    launch.setAttribute('aria-keyshortcuts', 'c');
    launch.innerHTML = icon('camera') + 'Photo mode<kbd>C</kbd>';
    launch.onclick = () => {
      guide.close();
      this.start();
    };
    const before = guide.querySelector('.guide-road,#guide');
    guide.insertBefore(launch, before);
    const d = this.dialog;
    d.id = 'postcard';
    d.setAttribute('aria-label', 'Photo mode');
    d.innerHTML = `
      <div class="glass" tabindex="-1" aria-label="Drag to move, right-drag to turn and tilt. Scroll or pinch to zoom. Press Enter to take a photo."></div>
      <header>${button('reset', 'Reset framing', '<span>Reset</span>')}${button('views', 'Next viewpoint', '<span>Views</span>')}${button('perspective', 'Perspective lens', '<span>Perspective</span>')}${button('portrait', 'Frame portrait', '<span>Portrait</span>')}${button('effects', 'Effects', '<span>Effects</span>')}${button('done', 'Exit photo mode', 'Done')}</header>
      <span role="status"></span>
      <div class="shutter" role="group" aria-label="Camera controls">
        ${button('farther', 'Zoom out')}${button('left', 'Turn left')}${button('down', 'Lower camera')}
        ${button('camera', 'Save photo as PNG')}
        ${button('up', 'Raise camera')}${button('right', 'Turn right')}${button('closer', 'Zoom in')}
      </div>`;
    this.effects = new EffectsPanel(d.querySelector<HTMLButtonElement>('[data-frame="effects"]')!, () =>
      options.changed(true)
    );
    d.querySelector('header')!.after(this.effects.panel);
    this.glass = d.querySelector('.glass')!;
    this.viewsButton = d.querySelector('[data-frame="views"]')!;
    this.viewsButton.setAttribute('aria-keyshortcuts', 'V');
    this.viewsButton.title = 'Next viewpoint (V)';
    this.perspectiveButton = d.querySelector('[data-frame="perspective"]')!;
    this.perspectiveButton.setAttribute('aria-keyshortcuts', 'F');
    this.perspectiveButton.title = 'Perspective lens (F)';
    this.portraitButton = d.querySelector('[data-frame="portrait"]')!;
    this.portraitButton.setAttribute('aria-keyshortcuts', 'P');
    this.message = d.querySelector('[role=status]')!;
    d.onclick = (e) => {
      const action = (e.target as Element).closest<HTMLButtonElement>('[data-frame]')?.dataset.frame;
      if (action) this.action(action as Action);
    };
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (this.effects.open) this.effects.hide();
      else this.finish();
    });
    this.gestures();
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
        if (!this.active) {
          if (
            e.code !== 'KeyC' ||
            e.repeat ||
            document.querySelector('dialog[open]') ||
            (e.target as Element).closest?.('input,select,textarea,[contenteditable]')
          )
            return;
          this.start();
        } else {
          if (e.code === 'Tab') return;
          if (['Enter', 'Space'].includes(e.code) && e.target instanceof HTMLButtonElement) {
            e.stopImmediatePropagation();
            return;
          }
          if (e.code === 'Escape' && this.effects.open) {
            this.effects.hide();
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          const cmd = shortcuts[e.code];
          if (cmd) {
            if (!e.repeat || !['done', 'reset', 'perspective', 'views', 'effects'].includes(cmd)) this.action(cmd);
          } else if (e.code === 'Enter' || e.code === 'Space') {
            if (!e.repeat) this.capture();
          } else {
            const dx =
              Number(['KeyA', 'ArrowLeft'].includes(e.code)) - Number(['KeyD', 'ArrowRight'].includes(e.code));
            const dy = Number(['KeyW', 'ArrowUp'].includes(e.code)) - Number(['KeyS', 'ArrowDown'].includes(e.code));
            if (dx || dy) this.pan(dx * 54, dy * 54);
          }
        }
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true
    );
  }
  private start() {
    if (this.active) return;
    const view = this.options.view();
    if (!view) return;
    this.first = view;
    this.viewsButton.hidden = !this.vistas().length;
    this.reset();
    this.update(0, true);
    document.body.append(this.dialog);
    this.dialog.showModal();
    this.glass.focus({ preventScroll: true });
    document.body.dataset.photo = '';
    this.options.changed(true);
  }
  private finish() {
    this.effects.hide();
    this.fingers.clear();
    this.scenic = false;
    this.message.textContent = '';
    delete document.body.dataset.photo;
    this.dialog.close();
    this.dialog.remove();
    this.options.changed(false);
  }
  private vistas() {
    const canvas = this.options.renderer.domElement;
    return this.options.views(canvas.clientWidth < canvas.clientHeight);
  }
  private reset() {
    this.scenic = false;
    this.index = -1;
    this.message.textContent = '';
    this.perspective = false;
    this.perspectiveButton.setAttribute('aria-pressed', 'false');
    this.tracking = false;
    this.pitch = Math.max(this.pitch, 0.165);
    this.goal = { ...this.first, center: this.first.center.clone() };
  }

  private action(cmd: Action) {
    switch (cmd) {
      case 'effects':
        this.effects.toggle();
        break;
      case 'views': {
        const views = this.vistas();
        if (!views.length) return;
        this.index = (this.index + 1) % views.length;
        const [name, x, y, z, span, yaw, pitch] = views[this.index];
        this.perspective = this.scenic = true;
        this.perspectiveButton.setAttribute('aria-pressed', 'true');
        this.tracking = this.boundAngle = false;
        this.goal = { ...this.first, center: new T.Vector3(x, y, z), span, yaw, pitch, portraitLift: 0 };
        this.tilt(0);
        // Cut directly. A dolly across the village would pass through walls.
        this.update(0, true);
        this.options.changed(true);
        this.notice(name);
        break;
      }
      case 'perspective':
        this.perspective = !this.perspective;
        this.perspectiveButton.setAttribute('aria-pressed', String(this.perspective));
        this.tilt(0);
        // Only the perspective lens can look up from below the subject.
        // A parallel view must clear the land from the very first frame.
        if (!this.perspective) this.pitch = Math.max(this.pitch, Math.min(0.25, this.goal.pitch));
        this.options.changed(true);
        break;
      case 'portrait': {
        const head = this.options.head?.();
        if (!head || this.portraitButton.hidden) break;
        this.scenic = false;
        this.message.textContent = '';
        const facing = head.getWorldDirection(this.point);
        const f = this.goal;
        f.yaw = Math.atan2(facing.x, facing.z) - 0.379;
        f.pitch = clamp(0.059 + 0.71 * facing.y, 0.048, 1.264);
        f.span = this.options.renderer.domElement.clientWidth < 610 ? 0.948 : 0.739;
        f.center.copy(head.getWorldPosition(this.lastHead));
        f.center.y -= 0.059;
        this.tracking = this.boundAngle = true;
        break;
      }
      case 'camera':
        this.capture();
        break;
      case 'done':
        this.finish();
        break;
      case 'reset':
        this.reset();
        this.options.changed(true);
        break;
      case 'left':
      case 'right':
        this.boundAngle = false;
        this.goal.yaw += cmd === 'left' ? -0.28 : 0.28;
        break;
      case 'up':
      case 'down':
        this.boundAngle = false;
        this.tilt(cmd === 'up' ? 0.119 : -0.119);
        break;
      case 'closer':
      case 'farther':
        this.zoom(cmd === 'closer' ? 0.795 : 1 / 0.795);
        break;
    }
  }
  // Keep the lens out of the hillside even when looking upwards at a
  // roof. Repeat after a pitch adjustment because the eye moved too.
  private physicalPitch(origin: T.Vector3, span: number, yaw: number, pitch: number) {
    const distance = frameDistance(span);
    for (let pass = 0; pass < 3; pass++) {
      const d = distance * Math.cos(pitch);
      const floor = Math.max(0, this.first.ground?.(origin.x + d * Math.sin(yaw), origin.z + d * Math.cos(yaw)) ?? 0);
      const low = Math.asin(clamp((floor + 0.194 - origin.y) / distance, -0.663, 0.916));
      if (pitch >= low) break;
      pitch = low;
    }
    return pitch;
  }
  get angle() {
    return this.perspective ? this.physicalPitch(this.center, this.span, this.yaw, this.pitch) : this.pitch;
  }
  // At a wide angle the foot of an orthographic frame must stay
  // above the ground behind the camera, including hillside terrain.
  private tilt(by: number) {
    const low = this.perspective
      ? -0.699
      : this.tracking && this.goal.span <= 1.3
        ? 0.048
        : this.goal.minPitch === undefined
          ? 0.257
          : Math.max(this.goal.minPitch, 0.113 + 0.01072 * this.goal.span);
    const g = this.goal;
    const pitch = clamp(g.pitch + by, low, 1.303);
    g.pitch = this.perspective ? this.physicalPitch(g.center, g.span, g.yaw, pitch) : pitch;
  }
  private zoom(ratio: number, x?: number, y?: number) {
    const f = this.goal,
      old = f.span;
    f.span = clamp(old * ratio, 0.613, f.maxSpan);
    this.tilt(0);
    if (f.span > 1.3) this.boundAngle = false;
    if (x === undefined || y === undefined) {
      // On a followed resident the zoom buttons ease from a full
      // figure to the face. Wheel and pinch keep the touched point.
      if (f.portraitLift && !this.tracking) {
        const close = (s: number) => clamp((2.29 - s) / 1.472, 0, 1);
        f.center.y += f.portraitLift * (close(f.span) - close(old));
      }
      return;
    }
    const box = this.options.renderer.domElement.getBoundingClientRect();
    this.pan(box.left + box.width / 2 - x, box.top + box.height / 2 - y, old - f.span);
  }
  private pan(dx: number, dy: number, span = this.goal.span) {
    const p = this.goal.center,
      [left, right, back, front] = this.goal.bounds;
    const scale = span / Math.max(1, this.options.renderer.domElement.clientHeight);
    const x = dx * scale;
    // Wide drags travel on the ground. On a low or close camera the
    // same screen delta lifts the framing, keeping an eye or a hand in
    // focus instead of moving the focal plane far behind the subject.
    const pitch = this.goal.pitch;
    const lift = clamp(Math.max((4.75 - this.goal.span) * 0.447, (0.43 - pitch) * 4.82), 0, 1);
    const oldY = p.y;
    p.y = clamp(p.y + dy * scale * Math.cos(pitch) * lift, -0.18, 10);
    const z =
        lift === 1 ? dy * scale * Math.sin(pitch) : (dy * scale - (p.y - oldY) * Math.cos(pitch)) / Math.sin(pitch),
      s = Math.sin(this.goal.yaw),
      c = Math.cos(this.goal.yaw);
    p.x = clamp(p.x - x * c - z * s, left, right);
    p.z = clamp(p.z + x * s - z * c, back, front);
  }
  private gestures() {
    const { glass, fingers } = this;
    this.dialog.addEventListener(
      'wheel',
      (e) => {
        e.stopPropagation();
        if (this.effects.panel.contains(e.target as Node)) return;
        e.preventDefault();
        if (e.deltaY) this.zoom(wheelSpan(e), e.clientX, e.clientY);
      },
      { passive: false }
    );
    glass.oncontextmenu = (e) => e.preventDefault();
    glass.onpointerdown = (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      this.effects.hide();
      glass.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, orbit: e.shiftKey || e.button === 2 });
    };
    glass.onpointermove = (e) => {
      const p = fingers.get(e.pointerId);
      if (!p) return;
      const x = e.clientX,
        y = e.clientY,
        dx = x - p.x,
        dy = y - p.y;
      if (fingers.size === 2) {
        const q = [...fingers.values()].find((v) => v !== p)!;
        const before = Math.hypot(q.x - p.x, q.y - p.y),
          after = Math.hypot(q.x - x, q.y - y);
        if (before > 8 && after > 8) {
          const diff = Math.atan2(q.y - y, q.x - x) - Math.atan2(q.y - p.y, q.x - p.x);
          this.boundAngle = false;
          this.goal.yaw += Math.atan2(Math.sin(diff), Math.cos(diff));
          this.zoom(before / after, (x + q.x) * 0.5, (y + q.y) * 0.5);
          this.pan(dx * 0.5, dy * 0.5);
        }
      } else if (p.orbit) {
        this.boundAngle = false;
        this.goal.yaw -= dx * 0.0085;
        this.tilt(dy * 0.0031);
      } else this.pan(dx, dy);
      p.x = x;
      p.y = y;
    };
    glass.onpointerup =
      glass.onpointercancel =
      glass.onlostpointercapture =
        (e) => {
          fingers.delete(e.pointerId);
        };
  }
  near(distance: number, normal: number) {
    if (!this.active || !(this.tracking || this.goal.portraitLift) || this.span >= 2.4) return normal;
    // Clear foreground roofs without slicing the subject, its hands or
    // hat. Open the near plane back up as the viewer pulls away.
    const reach = 0.392 + 0.316 * this.span + Math.max(0, this.span - 0.86) ** 2 / (2.4 - this.span);
    return Math.max(normal, distance - reach);
  }
  update(dt: number, still: boolean) {
    const head = this.options.head?.();
    let visible = !!head?.visible;
    head?.traverseAncestors((o) => {
      if (!o.visible) visible = false;
    });
    if (this.portraitButton.hidden === visible) this.portraitButton.hidden = !visible;
    if (this.tracking) {
      if (visible && head) {
        head.getWorldPosition(this.point);
        // Follow the walk itself at any simulation speed. Smooth only
        // the photograph's framing relative to the moving person.
        this.point.sub(this.lastHead);
        this.goal.center.add(this.point);
        this.center.add(this.point);
        this.lastHead.add(this.point);
        if (this.boundAngle) {
          const direction = head.getWorldDirection(this.point);
          this.goal.pitch = clamp(0.059 + 0.71 * direction.y, 0.048, 1.264);
          this.goal.yaw = Math.atan2(direction.x, direction.z) - 0.379;
        }
      } else this.reset();
    }
    const f = this.goal,
      t = still ? 1 : 1 - Math.exp(-dt * 19);
    const angle = Math.atan2(Math.sin(f.yaw - this.yaw), Math.cos(f.yaw - this.yaw));
    // A paused town can stop drawing after the final pan, even if the
    // camera is left open. Always arrive exactly on the intended frame.
    const changed =
      Math.abs(angle) > 0.00001 ||
      Math.abs(f.pitch - this.pitch) > 0.00001 ||
      Math.abs(f.span - this.span) > 0.0001 ||
      this.center.distanceToSquared(f.center) > 1e-8;
    if (!changed || still) {
      this.center.copy(f.center);
      this.yaw = f.yaw;
      this.pitch = f.pitch;
      this.span = f.span;
      return changed;
    }
    this.yaw += angle * t;
    this.pitch += (f.pitch - this.pitch) * t;
    this.span += (f.span - this.span) * t;
    this.center.lerp(f.center, t);
    return true;
  }
  private notice(text: string) {
    if (!this.active) return;
    window.clearTimeout(this.timer);
    this.message.textContent = text;
    this.timer = window.setTimeout(() => {
      this.message.textContent = '';
    }, 2700);
  }

  private async capture() {
    if (this.saving) return;
    this.saving = true;
    const { renderer, repaint, name } = this.options,
      canvas = renderer.domElement;
    const size = renderer.getSize(new T.Vector2()),
      old = renderer.getPixelRatio();
    const dpr = Math.min(3, 4096 / Math.max(size.x, size.y), Math.sqrt(4096000 / (size.x * size.y)));
    const capture = this.dialog.querySelector<HTMLButtonElement>('[data-frame=camera]')!;
    capture.disabled = true;
    try {
      // Read the composited WebGL frame before the browser clears it.
      // Restore the old buffer immediately, even if encoding fails.
      let encoded: Promise<Blob | null>;
      let dimensions: string;
      try {
        renderer.setDrawingBufferSize(size.x, size.y, dpr);
        repaint();
        dimensions = canvas.width + ' × ' + canvas.height;
        encoded = new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      } finally {
        renderer.setDrawingBufferSize(size.x, size.y, old);
        repaint();
      }
      const blob = await encoded;
      if (!blob) throw new Error('No photo');
      const a = document.createElement('a');
      a.download = name + '-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.png';
      const url = (a.href = URL.createObjectURL(blob));
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      this.notice('Photo ready · ' + dimensions);
    } catch {
      this.notice('Couldn’t save the photo. Try again.');
    } finally {
      this.saving = capture.disabled = false;
    }
  }
}
