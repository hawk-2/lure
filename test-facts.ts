import type { DeathFacts, FightFacts } from '@roost/match/types';

/** A death where every question of the tree is answered no: seen in front, crosshair on, still, traded. */
export const fight = (more: Partial<FightFacts> = {}): FightFacts => ({
  seen_ms: 19_000, stepped: true, came: true, off_deg: 5, you_at: { x: 3800, y: 0, z: 0 }, enemy_at: { x: 5800, y: 0, z: 0 },
  own_saw_s: null, same_angle: null, team_saw_s: null, sniper_known: false, heard_s: 0, trade_s: 1, mate_walk_s: 1, mate_id: 'pal',
  others_watching: [], cover_s: 1, enemy_reloading: false, spot: null, again: null, ...more,
}) as FightFacts;
export const facts = (more: Partial<DeathFacts> = {}, of: Partial<FightFacts> | null = {}): DeathFacts => ({
  round: 1, t_ms: 20_000, player_id: 'me', killer_id: 'foe', duel_id: 'd1', weapon: 'Vandal', wallbang: false, hit_ms: 19_900, flashed: false,
  enemy_blinded: false, gun: 'ready', first_shot: { t_ms: 19_500, weapon: 'Vandal', speed_mps: 0 }, own_kill: null, mate_killed_ago_s: null,
  mates_alive: 3, charges: null, lurking: false, fight: of && fight(of), ...more,
}) as DeathFacts;
