/**
 * What the coach hands to the guide: the clear bad habits of one player in one match, each with its prime
 * example round and how to play that better. Every sentence is ready to show.
 */
import type { ClearingGuide } from '@roost/match/clearing';
import type { SceneInput } from './scene';
import type { GunUse } from './guns';
import type { DeathFacts, FindingMark, Place, Utility, Vec3, PlanMark, PeekDemo } from '@roost/match/types';

/** `utility` and `clearing` make the advice better. Without them it leaves out smokes and named corners. */
export interface CoachInput extends SceneInput { utility: Utility | null; clearing: ClearingGuide | null; deaths: readonly DeathFacts[] }

/** What a death comes down to: the first question of the tree with a clear answer. These count as a bad habit when they repeat. */
export type Mistake =
  | 'off_guard' | 'no_gun' | 'reset' | 'repeek' | 'wait' | 'alone' | 'positioning' | 'dry_peek' | 'stayed' | 'range' | 'movement' | 'spray' | 'sound' | 'minimap' | 'common';
/** These never do. */
export type Standard = 'ability' | 'flashed' | 'unseen' | 'doubled' | 'entry' | 'aim_diff' | 'unusual';

export interface JudgedDeath {
  facts: DeathFacts;
  ending: Mistake | Standard;
  /** How they used their gun, which some endings are about. */
  use: GunUse;
  /** What the team got from it, such as "Astra traded you 0.9 s later." Null when nothing. */
  good: string | null;
  /** Whether it was an entry, and whether that paid off. */
  entry: boolean; paid: boolean;
}

export type TipKind = 'preaim' | 'common' | 'smoke' | 'flash' | 'position' | 'timing' | 'trade' | 'spacing' | 'aim' | 'fight' | 'hold' | 'expect' | 'demo';

export interface Tip {
  kind: TipKind;
  /** The instruction, eight words at most. */
  title: string;
  /** One sentence more, or null. */
  detail: string | null;
  /** The moment whose positions to show. */
  t_ms: number;
  marks: PlanMark[];
  /** The same moment played out well, to watch instead of the map. */
  demo?: PeekDemo;
}

/** What was going on as the player died, for the guide to show with pictures. */
export interface Situation {
  /** Everyone on each side, and who was still alive, the player included. */
  team: { player_id: string; alive: boolean }[]; enemies: { player_id: string; alive: boolean }[];
  /** What the attackers were doing, such as "Hitting B". Null in results without plays. */
  now: string | null;
  /** What each team was doing, and what it did next. */
  lines: { who: 'team' | 'enemies'; text: string }[];
  /** Null when the round's winner isn't known. */
  won: boolean | null;
  killer: string; weapon: string | null; distance_m: number | null;
}

export interface Example {
  round: number;
  /** Start playing at `from_ms`, stop on the mistake at `t_ms`, and play on to `until_ms`. */
  from_ms: number; t_ms: number; until_ms: number;
  duelId: string | null; otherId: string | null;
  /** Players to keep in view. */
  ids: string[];
  /** What the team ran and the player's job, in one line. Null when unknown. */
  play: string | null;
  /** The kill in one sentence, for where its pictures can't be seen. */
  what: string;
  situation: Situation;
  wrong: string;
  /** What the death still gave the team. Null when nothing. */
  good: string | null;
  marks: FindingMark[];
}

export interface Habit {
  id: string; topic: Topic;
  /** One line, such as "You dry peek with util ready". */
  title: string;
  /** How often, or null for a single costly round. */
  count: { n: number; of: number; unit: 'deaths' } | null;
  /** Every round it showed in, the example's first. */
  rounds: number[];
  example: Example;
  /** One to three, in the order to show them. */
  better: Tip[];
  /** One goal for the next match. */
  goal: string;
}
export type Topic = 'clearing' | 'aim' | 'trading' | 'fights' | 'utility';

export interface Review {
  playerId: string;
  /** False when nothing repeated. `habits` then holds the costliest rounds that could have gone differently, three at most. */
  clear: boolean;
  /** Most frequent first. */
  habits: Habit[];
  good: { title: string; detail: string; round: number | null } | null;
}
