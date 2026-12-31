/**
 * What a player can be asked to do depends on the gun they hold. The numbers and where they come from are in
 * docs/guns.md; whatever no guide says isn't judged.
 */
import type { FightFacts, Place } from '@roost/match/types';
import * as R from './rules';

/** One of the player's own shots at the enemy who killed them. */
export interface OwnShot { t_ms: number; weapon: string; distance_m: number }

/** What the questions about the gun have to know besides the facts of the death. */
export interface GunUse {
  /** The gun in the player's hands. Null when it isn't known, or isn't a gun. */
  gun: string | null;
  /** Their shots at the killer, first to last. */
  shots: readonly OwnShot[];
  /** How far they got between the last of those and dying, in metres. */
  moved_m: number | null;
}

/** Past this a gun for close fights does less damage, in metres. Every other gun reaches further than most fights. */
const REACH: Record<string, number> = { Shorty: 7, Judge: 10, Bucky: 12, Stinger: 15, Spectre: 15, Frenzy: 20 };
/** Closer than this a sniper gives its advantage away, in metres. */
const TOO_CLOSE: Record<string, number> = { Operator: 15, Marshal: 20 };
/** Snipers, by the shots they fire before a wait. */
const SHOTS: Record<string, number> = { Operator: 1, Marshal: 1, Outlaw: 2 };
/** Snipers that take long enough between two shots to be swung on after one, and that time in ms. */
export const FIRES_AGAIN_MS: Record<string, number> = { Operator: 1667, 'Tour de Force': 1111 };
/** Automatic rifles, which guides say to burst from far away. */
const BURST = new Set(['Vandal', 'Phantom', 'Warden']);
const SMGS = new Set(['Spectre', 'Stinger']);
/** One headshot kills full armor from any distance. */
const ONE_TAP = new Set(['Vandal', 'Guardian', 'Warden', 'Marshal', 'Outlaw', 'Operator']);

export const apart = ({ you_at: a, enemy_at: b }: Pick<FightFacts, 'you_at' | 'enemy_at'>): number => metres(a, b);
const metres = (a: Place & { z?: number }, b: Place & { z?: number }) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0)) / 100;

/** The last shot of a sniper, when the player never stepped away from it and died while they couldn't fire again. */
export function stayedOut({ shots, moved_m }: GunUse, died_ms: number): OwnShot | null {
  const last = shots.at(-1);
  const loaded = last && SHOTS[last.weapon];
  if (!loaded || shots.length % loaded !== 0) return null;
  const ago = (died_ms - last.t_ms) / 1000;
  return ago >= R.RESET_FROM_S && ago <= R.RESET_S && moved_m !== null && moved_m <= R.RESET_M ? last : null;
}

/** Whether the gun was made for a closer or a longer fight than this, against one that wasn't. */
export function wrongRange(gun: string | null, enemy: string | null, far_m: number): { kind: 'far' | 'close'; limit_m: number } | null {
  if (!gun || !enemy) return null;
  const reach = REACH[gun];
  if (reach !== undefined && far_m > reach && far_m <= (REACH[enemy] ?? Infinity) && enemy !== 'Melee') return { kind: 'far', limit_m: reach };
  const close = TOO_CLOSE[gun];
  return close !== undefined && far_m < close && TOO_CLOSE[enemy] === undefined && enemy !== 'Melee' ? { kind: 'close', limit_m: close } : null;
}

/** The longest burst from far away, when it was too long to stay accurate. */
export function sprayed({ shots }: GunUse): { gun: string; bullets: number; distance_m: number } | null {
  let longest: OwnShot[] = [];
  let burst: OwnShot[] = [];
  for (const shot of shots) {
    const last = burst.at(-1);
    burst = last && last.weapon === shot.weapon && shot.t_ms - last.t_ms <= R.BURST_GAP_MS ? [...burst, shot] : [shot];
    if (burst.length > longest.length) longest = burst;
  }
  const [first] = longest;
  return first && BURST.has(first.weapon) && first.distance_m > R.SPRAY_M && longest.length > R.BURST_SHOTS
    ? { gun: first.weapon, bullets: longest.length, distance_m: first.distance_m } : null;
}

/** Whether being on the move spoiled a shot: it does with every gun but an SMG up close. */
export const movingCosts = (gun: string | null, far_m: number): boolean => gun !== 'Melee' && !(gun !== null && SMGS.has(gun) && far_m <= REACH[gun]);

/** Losing an even duel to a gun that kills with one headshot from where a Phantom needs two. Nothing the player did wrong. */
export const outgunned = (gun: string | null, enemy: string | null, far_m: number): boolean =>
  gun === 'Phantom' && far_m > R.PHANTOM_M && enemy !== null && ONE_TAP.has(enemy);
