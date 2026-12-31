import { describe, expect, it } from 'vitest';
import { Scene } from './scene';
import type { AttackRole, DeathFacts, FightFacts, Overview, ReportEvent } from '@roost/match/types';
import { judge, utilLeft } from './judge';
import { facts } from './test-facts';
import type { CoachInput } from './types';

const PLAYERS = [['me', 'Fade', 'Blue'], ['pal', 'Skye', 'Blue'], ['pal2', 'Clove', 'Blue'], ['foe', 'Chamber', 'Red'], ['foe2', 'Sage', 'Red'], ['foe3', 'Raze', 'Red']] as const;
type Walk = number | ((t: number) => number);
/** Metres along x, once every 100 ms for 80 s. */
const track = (x: Walk) => ({ x: Array.from({ length: 800 }, (_, i) => (typeof x === 'number' ? x : x(i * 100)) * 100), y: Array(800).fill(0), yaw: Array(800).fill(0) });

interface Options {
  /** Side of the player's team. */
  attack?: boolean; at?: Record<string, Walk>; plant?: number; winner?: string; round2?: ReportEvent[];
  /** Where the spike went down on the site before, in metres along x. */
  site?: number; ways?: string[][];
  hit?: [number, number] | null; role?: AttackRole; casts?: { player_id: string; t_ms: number }[];
  facts?: Partial<DeathFacts>; fight?: Partial<FightFacts>;
}
const kill = (t_ms: number, player_id: string, victim_id: string, extra: Partial<ReportEvent> = {}) => ({
  t_ms, clock_ms: null, kind: 'kill', player_id, victim_id, assist_ids: [], weapon: 'Vandal', headshot: null, first: false, trades_event: null, alive: { Blue: 2, Red: 3 }, duel_id: `d${t_ms}`, ...extra,
}) as ReportEvent;

/** The player walks up to 20 s and dies there. */
function run(events: ReportEvent[], o: Options = {}) {
  const attack = o.attack ?? true;
  const plant = o.plant === undefined ? [] : [{ ...kill(o.plant, '', ''), kind: 'plant', player_id: null, victim_id: null } as ReportEvent];
  const rounds = [[...events, ...plant].sort((a, b) => a.t_ms - b.t_ms), ...(o.round2 ? [o.round2] : [])];
  const all = rounds.flat().filter(e => e.kind === 'kill');
  const hit = o.hit === undefined ? [15_000, 25_000] : o.hit;
  const input = {
    match: {
      players: PLAYERS.map(([player_id, agent, team]) => ({ player_id, agent, team, character_guids: [] })),
      duels: all.map(e => ({ duel_id: e.duel_id, first_sight_ms: e.t_ms - 1000 })),
      rounds: rounds.map((_, i) => ({ number: i + 1, start_ms: i * 40_000, end_ms: (i + 1) * 40_000, winner_team: 'unknown', sides: attack ? { Blue: 'attack', Red: 'defense' } : { Blue: 'defense', Red: 'attack' } })),
    },
    report: {
      insights: [], rounds: rounds.map((list, i) => ({
        round: i + 1, live_ms: i * 40_000, end_ms: (i + 1) * 40_000, winner: o.winner ?? 'Red', events: list, buys: [{ team: 'Blue', loadout_avg: 4000, buy: 'full' }],
        play: { title: '', summary: '', attackers: attack ? 'Blue' : 'Red', style: 'execute', site: 'A', positions: [], defense: null, phases: hit && i === 0 ? [{ kind: 'hit', site: 'A', from_ms: hit[0], to_ms: hit[1], entrances: (o.ways ?? []).map((player_ids, n) => ({ name: `Way ${n}`, player_ids })) }] : [], roles: o.role ? [{ player_id: 'me', role: o.role, area: null, with: [], until_ms: null }] : [] },
      })),
    },
    insights: {
      kills: all.map(e => ({ t_ms: e.t_ms, victim_id: e.victim_id, attacker_id: e.player_id, distance_m: 20 })), casts: (o.casts ?? []).map(c => ({ round: 1, slot: 'E', buy_phase: false, ...c })), engagements: [], spikes: o.site === undefined ? [] : [{ round: 9, planted_ms: 0, planter_id: null, site: 'A', at: { x: o.site * 100, y: 0 }, defused_ms: null, exploded_ms: null }],
      shots: [],
    },
    findings: [],
    deaths: all.filter(e => e.victim_id === 'me').map(e => facts({ round: 1 + Math.floor(e.t_ms / 40_000), t_ms: e.t_ms, hit_ms: e.t_ms, killer_id: e.player_id!, duel_id: e.duel_id, ...o.facts }, { seen_ms: e.t_ms - 1000, ...o.fight })),
    overview: { sample_ms: 100, start_ms: 0, tracks: Object.fromEntries(Object.entries({ me: (t: number) => Math.min(t, 20_000) / 500, pal: 35, pal2: 34, foe: 60, foe2: 90, foe3: 95, ...o.at }).map(([id, x]) => [id, track(x)])) } as unknown as Overview,
    utility: { schema: 'vra.utility', version: 1, items: [], blinds: [], concusses: [], damages: [] }, clearing: null,
  } as unknown as CoachInput;
  return judge(input, new Scene(input, 'me'), 'me');
}
const died = (extra: Partial<ReportEvent> = {}) => kill(20_000, 'foe', 'me', extra);

describe('judge', () => {
  it('credits an entry for a kill of their own or a teammate’s', () => {
    expect(run([died()])[0]).toMatchObject({ entry: true, paid: false, good: null });
    expect(run([kill(18_200, 'me', 'foe2'), died()])[0]).toMatchObject({ entry: true, paid: true, good: null });
    expect(run([died(), kill(20_900, 'pal', 'foe')])[0]).toMatchObject({ paid: true, good: 'Skye traded you 0.9 s later.' });
    expect(run([died(), kill(20_900, 'pal', 'foe'), kill(22_000, 'pal2', 'foe2')])[0].good).toBe('Your team got 2 kills off your entry.');
    expect(run([died(), kill(24_000, 'pal', 'foe')])[0].paid).toBe(false);
    // Across the map from the site.
    expect(run([died(), kill(20_900, 'pal', 'foe3')], { site: 50 })[0].paid).toBe(false);
  });

  it('credits an entry that got the team onto the site, unless they took it without it', () => {
    // The player dies 40 m along; the site is at 60 m, and the others walk there after 21 s.
    const later = (from: number) => (t: number) => t < 21_000 ? from : Math.min(60, from + (t - 21_000) / 200);
    const at = { pal: later(35), pal2: later(34) };
    const o: Options = { site: 60, at };
    expect(run([died()], o)[0]).toMatchObject({ entry: true, paid: true, good: '2 teammates got on site behind you.' });
    expect(run([died()], { site: 60 })[0].good).toBeNull();
    // Stepped onto it and died there.
    expect(run([died(), kill(23_600, 'foe', 'pal'), kill(23_700, 'foe', 'pal2')], o)[0].paid).toBe(false);
    expect(run([died()], { site: 60, role: 'entry', at: { pal: 55, pal2: 58 } })[0]).toMatchObject({ paid: false, good: null });
    const around = { pal: (t: number) => t < 21_000 ? 85 : 60, pal2: (t: number) => t < 21_000 ? 85 : 60 };
    expect(run([died()], { site: 60, role: 'entry', at: around, ways: [['me'], ['pal', 'pal2']] })[0]).toMatchObject({ paid: false, good: null });
    expect(run([died()], { site: 60, at: { ...at, foe: 160, foe2: 160, foe3: 160 } })[0]).toMatchObject({ paid: false, good: null });
  });

  it('doesn’t call a death far from the site an entry', () => {
    expect(run([died()], { site: 90 })[0].entry).toBe(false);
  });

  it('only counts the first two into a hit as its entries', () => {
    const list = [kill(16_000, 'foe2', 'pal'), kill(17_000, 'foe3', 'pal2'), died()];
    expect(run(list, { at: { pal: 39, pal2: 39 } })[0].entry).toBe(false);
  });

  it('says who traded a death that was no entry', () => {
    expect(run([died({ death: { traded: true } } as Partial<ReportEvent>), kill(20_900, 'pal', 'foe')], { attack: false })[0]).toMatchObject({ entry: false, good: 'Skye traded you 0.9 s later.' });
  });

  it('knows whether util was ready, and whether any had just been used', () => {
    const o: Options = { attack: false, facts: { charges: { C: 1, Q: 0, E: 0 } } };
    const end = (casts: Options['casts'], more: Options = {}) => run([died()], { ...o, casts, ...more })[0].ending;
    expect(end([])).toBe('dry_peek');
    expect(end([], { facts: { charges: { C: 0, Q: 0, E: 0 } } })).toBe('aim_diff');
    expect(end([{ player_id: 'me', t_ms: 14_000 }])).toBe('aim_diff');
    expect(end([{ player_id: 'me', t_ms: 9000 }])).toBe('dry_peek');
    // A teammate's counts when they are close.
    expect(end([{ player_id: 'pal', t_ms: 17_000 }], { at: { pal: 45 } })).toBe('aim_diff');
    expect(end([{ player_id: 'pal', t_ms: 17_000 }], { at: { pal: 90 } })).toBe('dry_peek');
  });
});

describe('utilLeft', () => {
  it('names nothing for agents without anything to peek with, or an Astra without a star', () => {
    const all = { C: 2, Q: 2, E: 2 };
    expect(utilLeft(facts({ charges: all }), 'Chamber')).toEqual([]);
    expect(utilLeft(facts({ charges: { ...all, passive: 0 } }), 'Astra')).toEqual([]);
    expect(utilLeft(facts({ charges: { ...all, passive: 1 } }), 'Astra').length).toBeGreaterThan(0);
    expect(utilLeft(facts(), 'Fade')).toEqual([]);
  });
});
