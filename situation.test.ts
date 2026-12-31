import { describe, expect, it } from 'vitest';
import { Scene } from './scene';
import type { DeathFacts, PlayPhase, ReportEvent } from '@roost/match/types';
import { foundOut, situationOf } from './situation';
import { facts } from './test-facts';
import type { CoachInput } from './types';

const phase = (kind: PlayPhase['kind'], from_ms: number, to_ms: number, more: Partial<PlayPhase> = {}): PlayPhase => ({
  kind, site: kind === 'default' || kind === 'mid' ? null : 'B', from_ms, to_ms, entrances: [], util: 0, lost: 0, killed: 0, damage_taken: 0, on_site: 0, outcome: null, certainty: 'clear', reasons: [], ...more,
});
/** The player dies at 20 s, far from B, which is at 100 m. Enemies walk there from `leave_ms` on, when it's set. */
function scene({ phases = [] as PlayPhase[], plant = null as number | null, attack = true, leave_ms = null as number | null, on = 0, play = true, style = 'default' } = {}) {
  const enemies = ['foe', 'e2', 'e3', 'e4'];
  const base = { clock_ms: null, assist_ids: [], headshot: null, first: false, trades_event: null, alive: { Blue: 2, Red: 4 } };
  const kill = (t_ms: number, player_id: string, victim_id: string) => ({ ...base, t_ms, kind: 'kill', player_id, victim_id, weapon: 'Operator', duel_id: null });
  const events = [kill(5000, 'foe', 'gone'), kill(20_000, 'foe', 'me'), ...(plant === null ? [] : [{ ...base, t_ms: plant, kind: 'plant', player_id: null, victim_id: null, weapon: null, duel_id: null }]), { ...base, t_ms: 60_000, kind: 'defuse', player_id: null, victim_id: null, weapon: null, duel_id: null }]
    .sort((a, b) => a.t_ms - b.t_ms) as unknown as ReportEvent[];
  const walk = (at: (t: number) => number) => ({ x: Array.from({ length: 700 }, (_, i) => at(i * 100) * 100), y: Array(700).fill(0), yaw: Array(700).fill(0) });
  const tracks = Object.fromEntries([['me', walk(() => 0)], ['pal', walk(() => 0)], ['gone', walk(() => 0)],
    ...enemies.map((id, i) => [id, walk(t => i < on ? 100 : leave_ms !== null && t > leave_ms ? 100 : 20)])]);
  const input = {
    match: {
      players: [...['me', 'pal', 'gone'].map(player_id => ({ player_id, agent: player_id, team: 'Blue' })), ...enemies.map(player_id => ({ player_id, agent: player_id, team: 'Red' }))],
      duels: [], rounds: [{ number: 1, start_ms: 0, end_ms: 60_000, winner_team: 'Red', sides: attack ? { Blue: 'attack', Red: 'defense' } : { Blue: 'defense', Red: 'attack' } }],
    },
    report: { insights: [], rounds: [{ round: 1, live_ms: 0, end_ms: 60_000, winner: 'Red', events, play: play ? { attackers: attack ? 'Blue' : 'Red', site: 'B', style, phases, positions: [], roles: [], defense: null } : null }] },
    insights: { kills: [{ t_ms: 20_000, victim_id: 'me', distance_m: 18 }], casts: [], shots: [], engagements: [], spikes: [{ site: 'B', at: { x: 10_000, y: 0, z: 0 } }] },
    findings: [], overview: { sample_ms: 100, start_ms: 0, tracks }, utility: null, clearing: null,
  } as unknown as CoachInput;
  const s = new Scene(input, 'me');
  const death = s.deathIn('me', null, 1, 20_000)!;
  return { situation: situationOf(input, s, 'me', death), found: (more: Partial<DeathFacts>) => foundOut(input, s, 'me', facts({ mates_alive: 1, ...more }), death) };
}
const saw = (...ids: string[]) => ids.map(player_id => ({ player_id, at: { x: 0, y: 0, z: 0 }, new: true }));

describe('situationOf', () => {
  it('says who was left, what each team was doing and what came of it', () => {
    const { situation } = scene({ phases: [phase('default', 0, 24_000), phase('hit', 24_000, 33_000, { outcome: 'planted' })], plant: 33_000, leave_ms: 40_000 });
    expect(situation.team).toEqual([{ player_id: 'me', alive: true }, { player_id: 'pal', alive: true }, { player_id: 'gone', alive: false }]);
    expect(situation.enemies.filter(e => e.alive)).toHaveLength(4);
    expect(situation).toMatchObject({ now: 'No site hit yet', won: false, killer: 'foe', weapon: 'Operator', distance_m: 18 });
    expect(situation.lines).toEqual([
      { who: 'team', text: 'No site hit yet. B hit 4 s later, planted.' },
      { who: 'enemies', text: 'Nobody on B. All 4 came to retake.' },
    ]);
  });

  it('swaps the sides on defense, and names the kind of hit', () => {
    const { situation } = scene({ attack: false, style: 'execute', phases: [phase('hit', 15_000, 26_000, { outcome: 'planted' })], plant: 26_000 });
    expect(situation.lines).toEqual([{ who: 'team', text: 'Nobody on B.' }, { who: 'enemies', text: 'On a B execute. Planted 6 s later.' }]);
  });

  it('doesn’t say how a hit went when that is too close to call', () => {
    const { situation } = scene({ phases: [phase('hit', 5000, 15_000, { outcome: 'fake', certainty: 'unclear' })] });
    expect(situation.lines).toEqual([{ who: 'team', text: 'Hit B. No hit after that.' }]);
  });

  it('counts whoever was on the site already', () => {
    const { situation } = scene({ on: 2, phases: [phase('hit', 15_000, 30_000, { outcome: 'wiped' })], leave_ms: 25_000 });
    expect(situation.lines[1].text).toBe('2 of 4 on B. 2 rotated there.');
  });

  it('has only the players in results without plays', () => {
    expect(scene({ play: false }).situation).toMatchObject({ now: null, lines: [] });
  });
});

describe('foundOut', () => {
  const hit = { phases: [phase('default', 0, 24_000), phase('hit', 24_000, 33_000, { outcome: 'planted' })], plant: 33_000 };
  it('credits a death that showed where they were, and what the team did with it', () => {
    expect(scene(hit).found({ found: saw('foe', 'e2', 'e3') })).toBe('Your death showed your team 3 of the 4 enemies left, none of them on B. They planted there 13 s later.');
  });
  it('leaves the site out when one of them was on it', () => {
    expect(scene({ ...hit, on: 1 }).found({ found: saw('e2') })).toBe('Your death showed your team 2 of the 4 enemies left.');
  });
  it('says nothing for the killer alone, for what the team knew, or with nobody left to use it', () => {
    const { found } = scene(hit);
    expect(found({ found: saw('foe') })).toBeNull();
    expect(found({ found: saw('e2').map(f => ({ ...f, new: false })) })).toBeNull();
    expect(found({ found: saw('e2', 'e3'), mates_alive: 0 })).toBeNull();
    expect(found({})).toBeNull();
  });
});
