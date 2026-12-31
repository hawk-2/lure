/** Runs each of a player's deaths through the tree, and works out what the team got from it. */
import { PEEK_UTIL, type Opener } from './abilities';
import type { Death, Scene } from './scene';
import type { DeathFacts, Place, PlayPhase } from '@roost/match/types';
import { entryValue, siteAt } from './entry';
import * as R from './rules';
import type { GunUse } from './guns';
import { ask } from './tree';
import type { CoachInput, JudgedDeath } from './types';

const metres = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) / 100;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** Names such as "the enemy Jett" can start a sentence. */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function judge(input: CoachInput, scene: Scene, me: string): JudgedDeath[] {
  return input.deaths.filter(d => d.player_id === me).map(facts => {
    const { round } = facts;
    const opening = facts.fight?.seen_ms ?? facts.hit_ms;
    const use = gunUse(input, scene, me, facts);
    const ending = ask(facts, {
      use,
      attack: scene.side(me, round) === 'attack', planted: scene.planted(round, opening),
      utilReady: utilLeft(facts, scene.agent(me)).length > 0, utilUsed: usedUtil(input, scene, me, facts, opening),
    });
    const death = scene.deaths.find(d => d.victim === me && d.round === round && d.t_ms === facts.t_ms);
    return { facts, ending, use, ...(death ? worth(input, scene, me, death) : { good: null, entry: false, paid: false }) };
  });
}

const NOT_GUNS = new Set(['Melee', 'Spike', 'Ability']);
/** The gun in hand, and what the player did with it against whoever killed them. */
function gunUse(input: CoachInput, scene: Scene, me: string, d: DeathFacts): GunUse {
  const shots = (input.insights?.shots ?? []).filter(s => s.player_id === me && s.duel_id === d.duel_id && s.t_ms <= d.t_ms)
    .map(({ t_ms, weapon, distance_m }) => ({ t_ms, weapon, distance_m })).sort((a, b) => a.t_ms - b.t_ms);
  const last = shots.at(-1);
  return { gun: d.item && !NOT_GUNS.has(d.item) ? d.item : d.first_shot?.weapon ?? null, shots, moved_m: last ? scene.moved(me, last.t_ms, d.t_ms) : null };
}

/** The abilities that open an angle the player still had, the agent's usual one first. */
export function utilLeft({ charges }: DeathFacts, agent: string): Opener[] {
  if (!charges || charges.passive === 0) return []; // Astra without a star
  return (PEEK_UTIL[agent] ?? []).filter(({ slot }) => (charges[slot] ?? 0) > 0);
}

function usedUtil(input: CoachInput, scene: Scene, me: string, { round, t_ms }: DeathFacts, opening: number): boolean {
  const near = new Set(scene.matesNear(me, round, opening).filter(x => x.m <= R.WITH_M).map(x => x.id));
  return (input.insights?.casts ?? []).some(c => c.round === round && !c.buy_phase && c.t_ms <= t_ms
    && (c.player_id === me ? opening - c.t_ms <= R.OWN_UTIL_MS : near.has(c.player_id) && opening - c.t_ms <= R.MATE_UTIL_MS));
}

function worth(input: CoachInput, scene: Scene, me: string, death: Death): Pick<JudgedDeath, 'good' | 'entry' | 'paid'> {
  const { round, t_ms: t } = death;
  const others = scene.deaths.filter(d => d.round === round && d !== death);
  const hit = entered(input, scene, me, death, others);
  const back = others.find(d => d.victim === death.killer && d.t_ms > t && scene.team(d.killer) === scene.team(me));
  const trade = back && `${scene.name(back.killer)} traded you ${seconds(back.t_ms - t)} later`;
  const traded = death.traded ? trade ?? 'a teammate traded you' : null;
  if (!hit) return { good: traded && `${sentence(traded)}.`, entry: false, paid: false };

  const { kills, followed } = entryValue(input, scene, me, death, hit);
  const from = Math.max(t - R.ENTRY_OWN_KILL_MS, hit.from_ms - R.HIT_SLACK_MS);
  const own = others.some(d => d.killer === me && d.t_ms >= from && d.t_ms <= t);
  const theirs = kills.length > 1 ? `your team got ${kills.length} kills off your entry`
    : !kills.length ? traded
    : kills[0].victim === death.killer ? trade : `${scene.name(kills[0].killer)} killed ${scene.name(kills[0].victim)} ${seconds(kills[0].t_ms - t)} later`;
  const site = followed.length ? `${followed.length === 1 ? scene.name(followed[0]) : `${followed.length} teammates`} got on site behind you` : null;
  const got = [theirs, site].filter((x): x is string => !!x);
  return { good: got.length ? `${sentence(got.join(', and '))}.` : null, entry: true, paid: own || got.length > 0 };
}

/** The hit a death was an entry of: among the first into it, near the site, with the team. Null when it wasn't one. */
function entered(input: CoachInput, scene: Scene, me: string, { round, t_ms: t, alive }: Death, others: readonly Death[]): PlayPhase | null {
  const hit = scene.play(round)?.phases.filter(p => (p.kind === 'hit' || p.kind === 'show') && t >= p.from_ms - R.HIT_SLACK_MS && t <= p.to_ms + R.HIT_SLACK_MS).at(-1);
  if (!hit || scene.side(me, round) !== 'attack' || scene.planted(round, t) || alive[0] === 1) return null;
  const role = scene.role(me, round, t);
  if (role === 'lurk' || scene.lurkAt(me, round, t)) return null;
  const fallen = others.filter(d => scene.team(d.victim) === scene.team(me) && d.t_ms >= hit.from_ms - R.HIT_SLACK_MS && d.t_ms < t).length;
  const site = siteAt(input, hit.site);
  const here = scene.at(me, t - 125);
  // A teammate dying across the map while the others hit a site isn't their entry.
  if (fallen >= R.ENTRIES || (site && here && metres(site, here) > R.GOING_IN_M)) return null;
  return role === 'entry' || (scene.matesNear(me, round, t)[0]?.m ?? Infinity) <= R.WITH_M ? hit : null;
}
