import type { WorldState } from '@metaville/shared';
import { leaveBare } from './bare';
import { useGardens } from './garden';
import { useOwnParts } from './furnish';
import { useHomesGrow } from './homes';
import { useRoomier } from './roomier';
import { useHomeFires } from './hearth';

/** Brings a saved town to the customs of now. Only after its past has been replayed: what happened then happened by the customs of then. Doing it twice changes nothing more. */
export function bringUpToDate(s: WorldState, /** Kinds of buildings whose size a law has changed, as far as its history tells. */ sized?: ReadonlySet<string>): void { s.travel = true; s.wits = true; s.selves = true; s.sharper = true; s.surer = true; useRoomier(s, sized); useHomesGrow(s); useOwnParts(s); useHomeFires(s); s.sureTrips = true; s.byDaylight = true; s.roomFirst = true; s.leaveBare = true; for (const n of Object.values(s.nodes)) leaveBare(s, n); s.bedsClear = true; s.clearDoors = true; s.elbowRoom = true; s.trueTerms = true; s.posies = true; s.trueLots = true; s.outings = true; s.clearOut = true; s.snowmen = true; s.fullCost = true; s.findFriends = true; useGardens(s); s.dryWait = true; s.dryHomes = true; s.music = true; s.lingers = true; s.minds = true; s.games = true; s.attends = true; s.quarries = true; s.lanes = true; s.smallLots = true; s.forLater = true; s.trueCounts = true; s.logByLog = true; s.offBeds = true; s.soundPlans = true; s.fairGames = true; s.eitherSide = true; }
