import { headwear } from './millinery';
import { hair as sculptHair } from './hair';
import { Sculpt } from './sculpt';
import { visage } from './visage';
import * as T from 'three';
import { tailoring } from './wardrobe';
import { willowId, type CharacterView } from '@metaville/shared';
import { cast, type Resident } from '../../../shared/src/willow/village';
import { outfit } from '../art/people';
import { contact, group } from './art';
import { leg, sleeve, type Arm } from './limbs';
import { shoulder } from './anatomy';

export type Model = Pick<CharacterView, 'id' | 'name' | 'look' | 'job' | 'hurt'>;
export type Outfit = {
  skin: string;
  bone: number;
  weathered: number;
  hair: string;
  cloth: string;
  accent: string;
  job: string;
  beard: boolean;
  braids: boolean;
  curl: boolean;
  eye?: string;
  cut?: ReturnType<typeof outfit>['style'];
  part?: number;
  hurt: boolean;
};
const styles: Record<string, [string, string]> = {
  farmer: ['field', '#176552'],
  woodcutter: ['logs', '#932e25'],
  hunter: ['hunt', '#6d953e'],
  cook: ['cook', '#ffb346'],
  carpenter: ['craft', '#905328'],
  miller: ['mill', '#da952e'],
  healer: ['herbalist', '#f7e3d4'],
  fisher: ['river', '#235c77'],
  forager: ['orchard', '#e66e51'],
  miner: ['mine', '#eb9426'],
  baker: ['bakery', '#b43826'],
};
// The town's five heraldic colours, dyed into flax and weathered wool.
const villageDye: Record<Resident['look']['job'], [string, string, string, string, number, number, Outfit['cut']]> = {
  field: ['#e2ac87', '#753b22', '#37675f', '#c08d4c', -0.51, 0.18, 'braid'],
  mill: ['#b3795a', '#332623', '#495974', '#9e703c', 0.61, 0.94, 'short'],
  bakery: ['#cca083', '#482720', '#913e2f', '#eadabe', -0.21, 0.48, 'bun'],
  orchard: ['#90563e', '#281e1c', '#6b4258', '#bb8047', 0.72, 0.21, 'long'],
  jetty: ['#dcaa87', '#8c4529', '#495f4b', '#bd823c', -0.11, 0.56, 'short'],
};
function dye(channel: string, fade: number, value: number) {
  const c = new T.Color(channel);
  const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 }, T.SRGBColorSpace);
  return '#' + c.setHSL(h, s * fade, l * value, T.SRGBColorSpace).getHexString();
}
type Neighbour = Pick<Resident, 'look' | 'id'>;
function fromWillowbrook(look: Neighbour['look'], hurt = false): Outfit {
  const [skin, hair, cloth, accent, bone, weathered, cut] = villageDye[look.job];
  const job = look.job === 'jetty' ? 'river' : look.job;
  return {
    skin,
    hair,
    cloth,
    job,
    accent,
    bone,
    weathered,
    cut,
    beard: job === 'mill',
    braids: job === 'field',
    curl: job === 'orchard',
    hurt,
  };
}
export function willowPortrait(c: Model) {
  // Other towns may reuse a local id, so check the name and colours too.
  return cast.findIndex(
    (p, i) => c.id === willowId(i) && c.name === p.name && c.look.hair === p.hair && c.look.shirt === p.cloth
  );
}
function style(c: Model | Neighbour): Outfit {
  if (!('job' in c)) return fromWillowbrook(c.look);
  const clean = { ...c, look: { hair: c.look.hair || '#572d27', shirt: c.look.shirt || '#298669' } };
  const o = outfit(clean);
  const [job, accent] = Object.hasOwn(styles, c.job) ? styles[c.job] : ['guest', '#efac43'];
  const visitor = cast[willowPortrait(c)];
  if (visitor) return fromWillowbrook(visitor, o.hurt);
  return {
    skin: '#' + o.skin[2].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''),
    hair: dye(clean.look.hair, 0.74, 0.94),
    cloth: dye(clean.look.shirt, 0.633, 0.803),
    job,
    accent: dye(accent, 0.66, 0.756),
    bone: ((o.seed >>> 4) % 277) / 144 - 1,
    weathered: ((o.seed >>> 14) % 173) / 173,
    beard: o.beard,
    braids: o.style === 'braid' || c.job === 'farmer',
    curl: o.curl,
    eye: '#' + o.eye.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''),
    cut: o.style,
    part: o.part,
    hurt: o.hurt,
  };
}

function head(root: T.Group, look: Outfit, a: Sculpt) {
  const { job } = look;
  const { model, eyes } = visage(root, look, a);
  const plaits = sculptHair(a, look)?.mesh(model);
  a.mesh(model);
  const hat = group(model);
  headwear(a, job);
  if (job !== 'guest') a.mesh(hat);
  // Fold long hair back onto the pillow as the resident reclines.
  const rest = (amount: number) => {
    if (eyes.glasses) eyes.glasses.visible = amount < 0.38;
    if (plaits) {
      plaits.rotation.x = 0.571 * amount;
      plaits.scale.set(1 - 0.14 * amount, 1 - 0.246 * amount, 1);
    }
  };
  return { model: Object.assign(model, { rest }), eyes, hat };
}
export function figure(parent: T.Group, c: Model | Neighbour, fine = true) {
  const g = group(parent),
    body = group(g),
    look = style(c);
  g.userData.resident = c.id;
  const sh = contact(g, 0, 0.026, 0, 1.093, 0.786, 0.747);
  const a = new Sculpt(fine);
  tailoring(a, look);
  const tunic = a.mesh(body);
  const face = head(body, look, a);
  const legs: ReturnType<typeof leg>[] = [],
    arms: Arm[] = [];
  for (const sign of [-1, 1]) {
    legs.push(leg(a, body, sign, look));
    const arm = group(body, sign * (look.beard || look.job === 'logs' ? 0.211 : 0.188), shoulder, 0);
    arms.push(sleeve(a, look, sign, arm));
  }
  // Capture the body before the pose adds any tools. Both resolutions
  // produce the same joints, with identical pivots and materials.
  const parts: T.Mesh[] = [];
  body.traverse((o) => {
    if (o instanceof T.Mesh) parts.push(o);
  });
  return {
    fine,
    parts,
    root: g,
    body,
    tunic,
    head: face.model,
    eyes: face.eyes,
    hat: face.hat,
    legs,
    arms,
    shadow: sh,
  };
}
export type Figure = ReturnType<typeof figure>;
// Swap just the geometry. No reparenting, new gait phase or dropped
// equipment when a walking or working resident comes into close view.
export function detail(rig: Figure, c: Model, fine: boolean) {
  if (rig.fine === fine) return;
  const model = figure(new T.Group(), c, fine);
  for (let i = 0; i < rig.parts.length; i++) {
    const part = rig.parts[i];
    part.geometry.dispose();
    part.geometry = model.parts[i].geometry;
  }
  rig.fine = fine;
}
export const appearance = (c: Model) => [c.id, c.look.hair, c.look.shirt, c.hurt, c.job, c.name].join('/');
