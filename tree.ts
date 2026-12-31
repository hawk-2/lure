/**
 * The decision tree for one death: questions in order, and the first with a clear answer is what the death comes
 * down to. docs/coach.md has the drawing in words and where each question comes from. The limits are in rules.ts.
 *
 * What isn't known answers no, so a question the replay can't settle never blames anybody.
 */
import type { DeathFacts, FightFacts } from '@roost/match/types';
import { apart, movingCosts, sprayed, stayedOut, wrongRange, type GunUse } from './guns';
import * as R from './rules';
import type { JudgedDeath } from './types';

/** What the tree has to know besides the facts of the death. */
export interface Around {
  attack: boolean;
  planted: boolean;
  /** Whether the player had an ability left that opens an angle. */
  utilReady: boolean;
  /** Whether they or a teammate close by had just used one. */
  utilUsed: boolean;
  use: GunUse;
}

export function ask(d: DeathFacts, around: Around): JudgedDeath['ending'] {
  const { fight } = d;
  if (d.weapon === null) return 'ability';
  if (d.flashed) return 'flashed';
  if (d.gun !== null && d.gun !== 'ready' && !firedFirst(d)) return d.gun === 'drawing' || (d.gun === 'none' && d.item === 'Melee') ? 'off_guard' : 'no_gun';
  if (d.own_kill && d.own_kill.ago_s <= R.RESET_S && d.own_kill.ago_s >= R.RESET_FROM_S && d.own_kill.moved_m <= R.RESET_M) return 'reset';
  if (stayedOut(around.use, d.t_ms)) return 'stayed';
  // Shot through a wall or a smoke, or where the map has no mesh.
  if (!fight || d.wallbang) return 'unseen';

  const far = apart(fight);
  const on = fight.off_deg <= R.ON_TARGET_DEG;
  const trading = d.mate_killed_ago_s !== null && d.mate_killed_ago_s <= R.TRADING_S;
  // Going back in to trade a teammate is right, unless the crosshair wasn't there.
  if (fight.stepped && (fight.same_angle || fight.sniper_known) && !d.enemy_blinded && !(trading && on)) return 'repeek';

  // A lurk is alone on purpose, but attackers with few left can't afford the free kill.
  const lurk = d.lurking && (!around.attack || around.planted || d.mates_alive + 1 >= R.LURK_ALIVE);
  const alone = fight.stepped && !lurk && d.mates_alive > 0 && (fight.trade_s === null || fight.trade_s > R.TRADE_S);
  if (alone) return !around.attack && around.planted && fight.mate_walk_s !== null && fight.mate_walk_s <= R.WAIT_S ? 'wait' : 'alone';
  if (fight.others_watching.length) return avoidable(fight) ? 'positioning' : 'doubled';
  // Walking into each other, with the crosshair elsewhere and nobody having seen them.
  if (fight.stepped && fight.came && !on && fight.team_saw_s === null) return 'off_guard';
  if (fight.stepped && !trading && !d.enemy_blinded && wrongRange(around.use.gun, d.weapon, far)) return 'range';

  const reason = fight.enemy_reloading || trading || (fight.cover_s !== null && fight.cover_s <= R.COVER_S);
  if (fight.stepped && around.utilReady && !around.utilUsed && !d.enemy_blinded && !reason) return 'dry_peek';
  if (around.attack && !around.planted && d.mates_alive > 0 && fight.stepped && !fight.came) return 'entry';

  if (on) {
    if ((d.first_shot?.speed_mps ?? 0) > R.MOVING_MPS && movingCosts(d.first_shot!.weapon, far)) return 'movement';
    return sprayed(around.use) ? 'spray' : 'aim_diff';
  }
  if (fight.heard_s > 0) return 'sound';
  if (fight.team_saw_s !== null) return 'minimap';
  return fight.spot?.common ? 'common' : 'unusual';
}

/**
 * Peeking together is the enemies' choice. The player's is where they stood, with no cover near by, and whether they
 * stayed in it with time to leave.
 */
export function avoidable({ double }: FightFacts): 'stayed' | 'open' | null {
  if (!double) return null;
  if (double.cover_s !== null && double.before_hit_s >= R.BACK_OFF_S + double.cover_s) return 'stayed';
  return double.cover_s === null || double.cover_s > R.NEAR_COVER_S ? 'open' : null;
}

/** Running dry in the middle of a duel isn't being caught without a gun. */
function firedFirst({ first_shot, hit_ms }: DeathFacts): boolean {
  return !!first_shot && first_shot.t_ms < hit_ms;
}
