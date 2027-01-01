import { Quaternion, Vector3, type Group } from 'three';
import type { Tool } from '../art/people';
import { clamp } from './space';
import { palmCentre } from './anatomy';

const edge = new Vector3(),
  direction = new Vector3(),
  limit = new Vector3(),
  top = new Vector3();
const turn = new Quaternion();
const upper = new Vector3();

// Constrain a grip to the circle where the tool's reach about its
// point of contact meets the arm's reach about the shoulder.
function atWork(hand: Vector3, target: Vector3, shoulder: Vector3, reach: number, radius: number) {
  direction.subVectors(hand, target).normalize();
  limit.subVectors(shoulder, target);
  const range = limit.length();
  if (range > 1e-5) {
    limit.divideScalar(range);
    const cos = clamp((reach * reach + range * range - radius * radius) / (2 * range * reach), -1, 1);
    const current = direction.dot(limit);
    if (current < cos) {
      direction.addScaledVector(limit, -current);
      if (direction.lengthSq() < 1e-10) direction.set(1, 0, 0).cross(limit);
      direction.setLength(Math.sqrt(1 - cos * cos)).addScaledVector(limit, cos);
    }
  }
  hand.copy(target).addScaledVector(direction, reach);
}

/** Match the working part of a rigid tool to the target, then rotate
 * it in the hand for the return stroke. All coordinates are relative
 * to the leaning torso. The lengths never depend on the swing phase. */
export function placeTool(
  obj: Group,
  tool: Tool,
  hand: Vector3,
  end: Vector3,
  shoulder: Vector3,
  lift: number,
  wave: number,
  smith: boolean,
  twoHanded: boolean
) {
  const side = Math.sign(shoulder.x);
  // Where on the actual head contact occurs, after the lateral
  // thickness correction on the tool's mesh.
  switch (tool) {
    case 'hammer':
      if (smith) edge.set(0, -0.187 * 0.57, 0.922);
      else edge.set(0, 0, 1.043);
      break;
    case 'pick':
      edge.set(0, -0.367 * 0.715, 1.089);
      break;
    case 'axe':
      edge.set(0, -0.169 * 0.715, 0.885);
      break;
    case 'spade':
    case 'trowel':
      edge.set(0, -0.018 * 0.715, 1.022);
      break;
    case 'sickle':
      edge.set(0.199, 0, 0.928);
      break;
    case 'spoon':
      edge.set(0, 0, 0.954);
      break;
    case 'hoe':
      edge.set(0, -0.193 * 0.715, 0.905);
      break;
    case 'peel':
      edge.set(0, -0.024, 0.94);
      break;
    case 'saw':
      // The log stays in one kerf as the teeth run through it.
      edge.set(0, -0.193 * 0.883, 0.744 - 0.151 * wave);
      hand.set(0, end.y + 0.169, 0.34 + 0.126 * wave);
      break;
    default:
      edge.set(0, 0, 1);
  }
  edge.multiply(obj.scale);
  // Both hands on a long handle need room behind the head.
  const radius = twoHanded ? 0.508 : palmCentre - 0.018;
  if (twoHanded) upper.set(0, shoulder.y, 0);
  else upper.copy(shoulder);
  atWork(hand, end, upper, edge.length(), radius);
  direction.negate();
  obj.quaternion.setFromUnitVectors(edge.normalize(), direction);
  if (lift > 0) {
    const smash = tool === 'hammer' || tool === 'axe' || tool === 'pick';
    top.set(side * (twoHanded ? 0.136 : 0.371), smash ? 1.725 : 1.239, 0.357);
    hand.lerp(top, lift);
    top.set(side * 0.204, smash ? 0.982 : 0.129, smash ? -0.12 : 0.954).normalize();
    turn.setFromUnitVectors(edge, top);
    obj.quaternion.slerp(turn, lift);
  }
  obj.position.copy(hand);
}
