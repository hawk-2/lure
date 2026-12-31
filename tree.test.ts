import { describe, expect, it } from 'vitest';
import type { DeathFacts, FightFacts } from '@roost/match/types';
import type { GunUse } from './guns';
import { facts } from './test-facts';
import { ask, type Around } from './tree';

const use = (gun: string, more: Partial<GunUse> = {}): GunUse => ({ gun, shots: [], moved_m: 0, ...more });
const DEFENDING: Around = { attack: false, planted: false, utilReady: false, utilUsed: false, use: use('Vandal') };
const end = (of: Partial<FightFacts> | null = {}, more: Partial<DeathFacts> = {}, around: Partial<Around> = {}) => ask(facts(more, of), { ...DEFENDING, ...around });
const peeked = (before_hit_s: number, cover_s: number | null) => ({ others_watching: [{ player_id: 'foe2', ms: 500 }], double: { before_hit_s, cover_s, cover_at: null } });
/** With no cover near by. */
const two = peeked(0.3, null);

describe('ask', () => {
  it('asks about util, a flash and the gun before the fight', () => {
    expect(end({}, { weapon: null, flashed: true })).toBe('ability');
    expect(end({}, { flashed: true, gun: 'reloading' })).toBe('flashed');
    expect(end({}, { gun: 'reloading', first_shot: null })).toBe('no_gun');
    expect(end({}, { gun: 'none', item: 'Ability', first_shot: null })).toBe('no_gun');
    expect(end({}, { gun: 'none', item: 'Melee', first_shot: null })).toBe('off_guard');
    expect(end({}, { gun: 'drawing', first_shot: null })).toBe('off_guard');
    // Ran dry in the duel itself.
    expect(end({}, { gun: 'empty' })).toBe('aim_diff');
    expect(end(null)).toBe('unseen');
    expect(end({}, { wallbang: true })).toBe('unseen');
  });

  it('calls staying put after a kill a missed reset, but not a double kill in one spray', () => {
    const kill = (ago_s: number, moved_m = 0) => end({}, { own_kill: { ago_s, moved_m, victim_id: 'foe2' } });
    expect(kill(1.7)).toBe('reset');
    expect([kill(0.2), kill(2.5), kill(1.7, 4)]).toEqual(['aim_diff', 'aim_diff', 'aim_diff']);
  });

  it('allows going back in behind a flash or to trade with the crosshair on', () => {
    expect(end({ same_angle: true })).toBe('repeek');
    expect(end({ sniper_known: true })).toBe('repeek');
    expect(end({ same_angle: true }, { enemy_blinded: true })).toBe('aim_diff');
    expect(end({ same_angle: true }, { mate_killed_ago_s: 1 })).toBe('aim_diff');
    expect(end({ same_angle: true, off_deg: 40 }, { mate_killed_ago_s: 1 })).toBe('repeek');
    expect(end({ same_angle: true, stepped: false })).toBe('aim_diff');
  });

  it('asks who could trade, except for a lurker, a holder or the last one alive', () => {
    const far = { trade_s: 6, mate_walk_s: 4 };
    expect(end(far)).toBe('alone');
    expect(end({ ...far, trade_s: null })).toBe('alone');
    expect(end(far, {}, { planted: true })).toBe('wait');
    expect(end({ ...far, mate_walk_s: 9 }, {}, { planted: true })).toBe('alone');
    expect(end(far, { lurking: true })).toBe('aim_diff');
    // Attackers with few left can't afford a lurk that dies. Defenders, or after the plant, still can.
    expect(end(far, { lurking: true, mates_alive: 2 }, { attack: true })).toBe('alone');
    expect(end(far, { lurking: true, mates_alive: 2 }, { attack: true, planted: true })).toBe('aim_diff');
    expect(end(far, { lurking: true, mates_alive: 2 }, { attack: false })).toBe('aim_diff');
    expect(end(far, { mates_alive: 0 })).toBe('aim_diff');
    expect(end({ ...far, stepped: false })).toBe('aim_diff');
  });

  it('blames a double peek only on standing far from cover, or on staying with time to leave', () => {
    expect(end(peeked(0.3, null))).toBe('positioning');
    expect(end(peeked(0.3, 0.8))).toBe('positioning');
    expect(end(peeked(1, 0.2))).toBe('positioning');
    expect(end(peeked(0.4, 0.2))).toBe('doubled');
    // Results from before it was measured.
    expect(end({ others_watching: two.others_watching })).toBe('doubled');
  });

  it('asks about a second enemy, then util, then an entry', () => {
    const attack = { attack: true, utilReady: true };
    expect(end({ ...two, came: false }, {}, attack)).toBe('positioning');
    expect(end({ came: false }, {}, attack)).toBe('dry_peek');
    expect(end({ came: false }, {}, { ...attack, utilUsed: true })).toBe('entry');
    expect(end({ came: false, enemy_reloading: true }, {}, attack)).toBe('entry');
    expect(end({ came: false, cover_s: 0.1 }, {}, attack)).toBe('entry');
    expect(end({ came: false }, { mate_killed_ago_s: 1 }, attack)).toBe('entry');
  });

  it('calls walking into an enemy nobody had seen, crosshair elsewhere, caught off guard', () => {
    const met = { off_deg: 22, heard_s: 5 };
    expect(end(met, {}, { utilReady: true })).toBe('off_guard');
    expect(end({ ...met, ...two })).toBe('positioning');
    // Somebody holding still can aim where the steps lead.
    expect(end({ ...met, stepped: false })).toBe('sound');
    expect(end({ ...met, team_saw_s: 1 })).not.toBe('off_guard');
    expect(end({ ...met, off_deg: 5 })).toBe('aim_diff');
  });

  it('comes to the crosshair last', () => {
    const off = { off_deg: 40, came: false };
    expect(end({}, { first_shot: { t_ms: 19_500, weapon: 'Vandal', speed_mps: 4 } })).toBe('movement');
    expect(end({}, { first_shot: { t_ms: 19_500, weapon: 'Judge', speed_mps: 4 } })).toBe('movement');
    expect(end({ ...off, heard_s: 1, team_saw_s: 1 })).toBe('sound');
    expect(end({ ...off, team_saw_s: 1 })).toBe('minimap');
    expect(end({ ...off, spot: { name: 'Boxes', common: true, m: 1 } })).toBe('common');
    expect(end(off)).toBe('unusual');
  });

  it('asks what the gun in hand is for', () => {
    const at = (metres: number) => ({ you_at: { x: 0, y: 0, z: 0 }, enemy_at: { x: metres * 100, y: 0, z: 0 } });
    expect(end(at(30), {}, { use: use('Spectre') })).toBe('range');
    expect(end(at(12), {}, { use: use('Operator') })).toBe('range');
    expect(end(at(30), {}, { use: use('Vandal') })).toBe('aim_diff');
    // Not their choice, a trade, or an enemy as badly off.
    expect(end({ ...at(30), stepped: false }, {}, { use: use('Spectre') })).toBe('aim_diff');
    expect(end(at(30), { mate_killed_ago_s: 1 }, { use: use('Spectre') })).toBe('aim_diff');
    expect(end(at(13), { weapon: 'Spectre' }, { use: use('Judge') })).toBe('range');
    expect(end(at(18), { weapon: 'Frenzy' }, { use: use('Spectre') })).toBe('range');
    expect(end(at(30), { weapon: 'Stinger' }, { use: use('Spectre') })).toBe('aim_diff');
    // Running with an SMG is fine up close only.
    const running = (weapon: string) => ({ first_shot: { t_ms: 19_500, weapon, speed_mps: 4 } });
    expect(end(at(10), running('Spectre'), { use: use('Spectre') })).toBe('aim_diff');
    expect(end(at(10), running('Vandal'))).toBe('movement');
  });
});
