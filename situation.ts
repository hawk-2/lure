/**
 * What was going on when the player died: who was left, what each team was doing, and what came of it. What a team
 * was trying to do is read from what it did next, so it says what happened and never what anybody thought.
 */
import { nextHit } from '@roost/match/plays';
import type { Death, Scene } from './scene';
import type { DeathFacts, PhaseOutcome, Place, PlayPhase, RoundPlay } from '@roost/match/types';
import { siteAt } from './entry';
import * as R from './rules';
import type { CoachInput, Situation } from './types';

const STEP_MS = 500;
const metres = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) / 100;
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const seconds = (ms: number) => `${Math.max(1, Math.round(ms / 1000))} s`;

/** How a hit went, after "Hit B". */
const WENT: Record<PhaseOutcome, string> = {
  planted: 'planted', won: 'won the fight', wiped: 'got wiped', forced_off: 'got forced off', fake: 'left again', pulled_out: 'left again', time: 'ran out of time',
};

export function situationOf(input: CoachInput, scene: Scene, me: string, death: Death): Situation {
  const { round, t_ms: t } = death;
  const mine = scene.team(me);
  const left = (own: boolean) => input.match.players.filter(p => (p.team === mine) === own).map(p => ({ player_id: p.player_id, alive: p.player_id === me || scene.alive(p.player_id, round, t) }));
  const attack = attackers(scene, round, t);
  const defense = defenders(input, scene, me, death);
  const attacking = scene.side(me, round) === 'attack';
  const won = scene.round(round)?.winner ? !scene.lost(me, round) : null;
  const [team, enemies] = attacking ? [attack, defense] : [defense, attack];
  return {
    team: left(true), enemies: left(false), now: attack && upper(attack.now),
    lines: [
      ...(team ? [{ who: 'team' as const, text: words(team) }] : []),
      ...(enemies ? [{ who: 'enemies' as const, text: words(enemies) }] : []),
    ],
    won, weapon: death.weapon, distance_m: death.weapon === 'Melee' ? null : death.distance_m, killer: death.killer,
  };
}

/** The hits with a name of their own. A contact play is quiet on the way in, not another kind of hit. */
const KINDS: Partial<Record<RoundPlay['style'], string>> = { execute: 'execute', split: 'split', rush: 'rush' };

interface Doing { now: string; next: string | null }
const words = ({ now, next }: Doing) => `${upper(now)}.${next ? ` ${upper(next)}.` : ''}`;

/** The hit going on at a moment, or one that just ended. */
const hitAt = (phases: readonly PlayPhase[], t: number) => phases.filter(p => p.kind === 'hit' && t >= p.from_ms && t <= p.to_ms).at(-1);

function attackers(scene: Scene, round: number, t: number): Doing | null {
  const play = scene.play(round);
  if (!play) return null;
  const { phases } = play;
  const plant = plantAfter(scene, round, 0);
  if (plant !== null && plant <= t) return { now: `the spike was down${play.site ? ` on ${play.site}` : ''}`, next: null };

  const on = hitAt(phases, t);
  const went = (hit: PlayPhase) => (hit.outcome && hit.certainty !== 'unclear' ? WENT[hit.outcome] : null);
  // The round's style is that of its last hit.
  const last = phases.filter(p => p.kind === 'hit').at(-1);
  const name = (hit: PlayPhase) => `${hit.site ?? 'site'} ${(hit === last && KINDS[play.style]) || 'hit'}`;
  if (on) {
    const result = on.outcome === 'planted' && plant !== null ? `planted ${seconds(plant - t)} later` : went(on);
    return { now: `on ${/^A/.test(name(on)) ? 'an' : 'a'} ${name(on)}`, next: result };
  }
  const before = phases.filter(p => (p.kind === 'hit' || p.kind === 'show') && p.to_ms < t).at(-1);
  const showing = phases.some(p => p.kind === 'show' && t >= p.from_ms && t <= p.to_ms);
  const mid = phases.some(p => p.kind === 'mid' && t >= p.from_ms && t <= p.to_ms);
  const outside = showing && phases.find(p => p.kind === 'show' && t <= p.to_ms)?.site;
  const past = before?.kind === 'hit' ? `hit ${before.site ?? 'a site'}${went(before) ? ` and ${went(before)}` : ''}` : before ? `showed ${before.site ?? 'a site'}, no hit yet` : null;
  const now = outside ? `outside ${outside}, no hit yet` : mid ? 'taking mid, no hit yet' : past ?? 'no site hit yet';
  const next = nextHit(play, t);
  return { now, next: next ? `${name(next)} ${seconds(next.from_ms - t)} later${went(next) ? `, ${went(next)}` : ''}` : before ? 'no hit after that' : 'never got to a site' };
}

/** How many defenders were on the site the attackers were hitting or hit next, and how many came to it. */
function defenders(input: CoachInput, scene: Scene, me: string, { round, t_ms: t }: Death): Doing | null {
  const play = scene.play(round);
  if (!play) return null;
  const plant = plantAfter(scene, round, 0);
  const down = plant !== null && plant <= t;
  const hit = hitAt(play.phases, t) ?? (down ? null : nextHit(play, t));
  const name = down ? play.site : hit?.site ?? null;
  const site = siteAt(input, name);
  if (!site) return null;
  const team = input.match.players.filter(p => p.team !== play.attackers && (p.player_id === me || scene.alive(p.player_id, round, t))).map(p => p.player_id);
  const near = (id: string, at: number) => { const p = scene.at(id, at); return !!p && metres(p, site) <= R.AT_SITE_M; };
  const there = team.filter(id => near(id, t - 125));
  // Whoever died can't come any more.
  const end = scene.round(round)?.events.at(-1)?.t_ms ?? t;
  const until = hit && hit.outcome !== 'planted' ? hit.to_ms : end;
  const came = team.filter(id => !there.includes(id) && id !== me).flatMap(id => arrival(id) ?? []);
  const all = team.length;
  const every = all === 2 ? 'both' : `all ${all}`;
  const now = !there.length ? `nobody on ${name}` : there.length === all ? all === 1 ? `on ${name}` : `${every} on ${name}` : `${there.length} of ${all} on ${name}`;
  const later = plant !== null && came.every(at => at >= plant) ? 'came to retake' : 'rotated there';
  return { now, next: came.length ? `${came.length === all && all > 1 ? every : came.length} ${later}` : null };

  function arrival(id: string): number | null {
    for (let at = t; at <= until; at += STEP_MS) if (scene.alive(id, round, at) && near(id, at)) return at;
    return null;
  }
}

function plantAfter(scene: Scene, round: number, t: number): number | null {
  return scene.round(round)?.events.find(e => e.kind === 'plant' && e.t_ms >= t)?.t_ms ?? null;
}

/**
 * What a death gave away about the enemy. Whoever the player had on screen is on the team's minimap, and the kill
 * itself gives away the killer. Null when it was less than two players, or less than half of those left.
 */
export function foundOut(input: CoachInput, scene: Scene, me: string, facts: DeathFacts, death: Death): string | null {
  const { round, t_ms: t, killer } = death;
  const seen = (facts.found ?? []).filter(f => f.new && f.player_id !== killer).map(f => f.player_id);
  const left = death.alive[1];
  if (!seen.length || !facts.mates_alive || (seen.length + 1) * 2 < left) return null;
  const ids = [killer, ...seen];
  const found = `Your death showed your team ${ids.length === left ? left === 2 ? 'both enemies left' : `all ${left} enemies left` : `${ids.length} of the ${left} enemies left`}`;
  const hit = scene.side(me, round) === 'attack' && !scene.planted(round, t) && !hitAt(scene.play(round)?.phases ?? [], t) ? nextHit(scene.play(round), t) : null;
  const site = siteAt(input, hit?.site ?? null);
  const plant = plantAfter(scene, round, t);
  const away = site && ids.every(id => { const p = scene.at(id, t - 125); return !!p && metres(p, site) > R.AT_SITE_M; });
  if (!hit || !away || hit.outcome !== 'planted' || plant === null || plant - t > R.USED_MS) return `${found}.`;
  return `${found}, none of them on ${hit.site}. They planted there ${seconds(plant - t)} later.`;
}
