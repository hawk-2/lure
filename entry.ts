/** What a team got from the player who went in first: the kills it led to, and whether it got them onto the site. */
import type { Death, Scene } from './scene';
import type { Place, PlayPhase } from '@roost/match/types';
import * as R from './rules';
import type { CoachInput } from './types';

const STEP_MS = 250;
const metres = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) / 100;
const middle = (points: readonly Place[]): Place | null => points.length ? { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length } : null;

/** The middle of a site: where the spike went down there this match, or else where the ways in end. The report uses the same. */
export function siteAt({ insights, clearing }: CoachInput, site: string | null): Place | null {
  if (!site) return null;
  const plants = (insights?.spikes ?? []).flatMap(s => (s.site === site && s.at ? [s.at] : []));
  return middle(plants) ?? middle((clearing?.ways ?? []).filter(w => w.site === site && w.path.length).map(w => { const [x, y] = w.path.at(-1)!; return { x, y }; }));
}

export interface EntryValue {
  /** Teammates' kills on the site's defenders right after the entry, in order. */
  kills: Death[];
  /** Teammates who got onto the site behind the entry. Empty when they were there already, came another way, or nobody was defending. */
  followed: string[];
  /** Why the site doesn't count for the entry, when teammates did get on it. */
  without: 'already_on' | 'other_way' | 'undefended' | null;
}

export function entryValue(input: CoachInput, scene: Scene, me: string, death: Death, hit: PlayPhase): EntryValue {
  const { round, t_ms: t } = death;
  const team = scene.team(me);
  const site = siteAt(input, hit.site);
  const from = (id: string, at: number) => { const p = scene.at(id, at); return site && p ? metres(p, site) : Infinity; };
  const defends = (id: string, at: number) => from(id, at) <= R.DEFENDS_M;

  const kills = scene.deaths.filter(d => d.round === round && d.t_ms > t && d.t_ms - t <= R.ENTRY_KILL_MS && scene.team(d.killer) === team && scene.team(d.victim) !== team
    && (d.victim === death.killer || !site || defends(d.victim, d.t_ms - 125)));
  if (!site) return { kills, followed: [], without: null };

  const mates = scene.mates(me).filter(id => scene.alive(id, round, t));
  // Whoever stepped onto the site after the player did, followed them, also when the player only died later.
  let start = t;
  for (let at = Math.max(hit.from_ms - R.HIT_SLACK_MS, scene.live(round)); at < t; at += STEP_MS) {
    if (from(me, at) <= R.ON_SITE_M) { start = at; break; }
  }
  const already = mates.filter(id => from(id, start) <= R.ON_SITE_M);
  const arrived = mates.filter(id => !already.includes(id) && gotOn(id));
  const way = hit.entrances.find(e => e.player_ids.includes(me));
  const behind = arrived.filter(id => (scene.apart(me, id, start) ?? Infinity) <= R.WITH_M || !!way?.player_ids.includes(id));
  const enough = Math.min(R.TAKES_SITE, mates.length);
  const taken = already.length + arrived.length >= enough && arrived.length + already.length > 0;
  const enemies = input.match.players.filter(p => p.team !== team).map(p => p.player_id);
  const defended = enemies.some(id => scene.alive(id, round, start) && defends(id, start - 125));

  const without = !taken ? null : already.length >= enough ? 'already_on' : !defended ? 'undefended' : behind.length < enough - already.length || !behind.length ? 'other_way' : null;
  return { kills, followed: taken && !without ? behind : [], without };

  /** On the site soon after the entry, and alive there for a moment. */
  function gotOn(id: string): boolean {
    for (let at = start; at <= t + R.SITE_WITHIN_MS; at += STEP_MS) {
      if (from(id, at) <= R.ON_SITE_M) return scene.alive(id, round, at + R.ON_SITE_FOR_MS);
    }
    return false;
  }
}
