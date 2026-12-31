/** Where enemies stood this match, and which corners come next on the way a player was walking. */
import { spotName, type ClearingGuide, type ClearingSpot, type ClearingWay } from '@roost/match/clearing';
import type { Scene } from './scene';
import type { Place } from '@roost/match/types';
import { AHEAD_M, LEVEL_M, ON_WAY_M, STILL_M, STILL_MS, STOOD_M, TWO_LEVELS_M } from './rules';

const STEP_MS = 500;
const metres = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) / 100;

export interface Seen { count: number; of: number }
export interface Corner { name: string; at: Place; seen: Seen | null }

/** Where each enemy of one player stood still, by round, on the side they had in a given round. */
export class Stands {
  private readonly rounds: { round: number; places: Place[] }[];

  constructor(private readonly scene: Scene, me: string, round: number, private readonly guide: ClearingGuide | null) {
    const side = scene.side(me, round);
    this.rounds = side === null ? [] : scene.input.report.rounds.filter(r => scene.side(me, r.round) === side)
      .map(r => ({ round: r.round, places: this.stood(me, r.round, r.live_ms ?? 0, r.end_ms ?? 0) }));
  }

  /** In how many rounds an enemy stood close to a place. Null where the map has a floor above or below: tracks have no height. */
  near(at: Place): Seen | null {
    if (!this.rounds.length || twoLevels(this.guide, at)) return null;
    return { count: this.rounds.filter(r => r.places.some(p => metres(p, at) <= STOOD_M)).length, of: this.rounds.length };
  }

  /** Each enemy up to their first kill or death of the round: after that they move for other reasons. */
  private stood(me: string, round: number, live: number, end: number): Place[] {
    const { scene } = this;
    const team = scene.team(me);
    return scene.input.match.players.filter(p => p.team !== team).flatMap(({ player_id: id }) => {
      const contact = scene.deaths.find(d => d.round === round && (d.victim === id || d.killer === id))?.t_ms ?? end;
      const places: Place[] = [];
      for (let t = live; t + STILL_MS <= contact; t += STEP_MS) {
        const at = scene.at(id, t);
        if (at && (scene.moved(id, t, t + STILL_MS) ?? Infinity) <= STILL_M) places.push(at);
      }
      return places;
    });
  }
}

/** Whether named spots at two heights are this close, so a place seen from above could be on either. */
export function twoLevels(guide: ClearingGuide | null, at: Place): boolean {
  const heights = (guide?.spots ?? []).filter(s => s.at[2] !== null && metres({ x: s.at[0], y: s.at[1] }, at) <= LEVEL_M).map(s => s.at[2]!);
  return heights.length > 1 && Math.max(...heights) - Math.min(...heights) >= TWO_LEVELS_M * 100;
}

/** How far along a path the closest point to a place is, and how far off it, in metres. */
export function along(path: readonly [number, number][], at: Place): { done: number; off: number } {
  let best = { done: 0, off: Infinity };
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const [[ax, ay], [bx, by]] = [path[i - 1], path[i]];
    const length = Math.hypot(bx - ax, by - ay);
    const u = length ? Math.min(1, Math.max(0, ((at.x - ax) * (bx - ax) + (at.y - ay) * (by - ay)) / length ** 2)) : 0;
    const off = Math.hypot(at.x - ax - u * (bx - ax), at.y - ay - u * (by - ay)) / 100;
    if (off < best.off) best = { done: (walked + u * length) / 100, off };
    walked += length;
  }
  return best;
}

/** The way in a player was on, going by where they were and where they had come from. Null off every way, or walking back out. */
export function wayOf(guide: ClearingGuide | null, now: Place | null, before: Place | null): { way: ClearingWay; done: number } | null {
  if (!guide || !now) return null;
  const found = guide.ways.map(way => ({ way, ...along(way.path, now), was: before ? along(way.path, before) : null }))
    .filter(w => w.off <= ON_WAY_M && (!w.was || w.was.done <= w.done + 1))
    .sort((a, b) => a.off + (a.was?.off ?? 0) - b.off - (b.was?.off ?? 0))[0];
  return found ? { way: found.way, done: found.done } : null;
}

const placeOf = (spot: ClearingSpot): Place => ({ x: spot.at[0], y: spot.at[1] });

/** The corners a player sees from here on a way in, or will within a few steps, in the order to clear them. */
export function cornersAhead(guide: ClearingGuide, { way, done }: { way: ClearingWay; done: number }, stands: Stands): Corner[] {
  const end = along(way.path, { x: way.path.at(-1)![0], y: way.path.at(-1)![1] }).done;
  return way.steps.flatMap(step => {
    const from = step.from ? along(way.path, { x: step.from[0], y: step.from[1] }).done : end;
    if (Math.abs(from - done) > AHEAD_M) return [];
    const spot = guide.spots[step.spot];
    const at = placeOf(spot);
    return [{ name: spotName(spot, way), at, seen: stands.near(at) }];
  });
}

/**
 * Every spot to clear on a way in, in order, with the one that held the enemy at `found`. When the guide leaves that
 * one out, it goes before the first corner that only opens further along.
 */
export function wholeWay(guide: ClearingGuide, { way, done }: { way: ClearingWay; done: number }, stands: Stands, enemy: { name: string; at: Place }): { corners: Corner[]; found: number } {
  const steps = way.steps.map(step => {
    const spot = guide.spots[step.spot];
    const at = placeOf(spot);
    return { name: spotName(spot, way), at, seen: stands.near(at), opens: step.from ? along(way.path, { x: step.from[0], y: step.from[1] }).done : Infinity };
  });
  const corners = steps.map(({ name, at, seen }): Corner => ({ name, at, seen }));
  const named = corners.findIndex(c => c.name === enemy.name);
  if (named >= 0) return { corners, found: named };
  const later = steps.findIndex(s => s.opens > done);
  const found = later < 0 ? corners.length : later;
  corners.splice(found, 0, { ...enemy, seen: stands.near(enemy.at) });
  return { corners, found };
}

/** Another way into the same site, or null. */
export function otherWay(guide: ClearingGuide | null, used: ClearingWay): ClearingWay | null {
  return guide?.ways.find(way => way.site === used.site && way.name !== used.name) ?? null;
}

/** A corner's name the way players say it: findings put the site in front, "A CT door". */
export function callout(guide: ClearingGuide | null, name: string): string {
  const bare = name.replace(/^near /, '');
  const [, site, rest] = /^([A-C]) (.+)$/.exec(bare) ?? [];
  return rest && guide?.spots.some(s => s.site === site && s.name === rest) ? rest : bare;
}
