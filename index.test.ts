import { beforeEach, describe, expect, it, vi } from 'vitest';
import { judge } from './judge';
import { tipsFor } from './tips';
import { explainDeaths, reviewMatch } from './index';
import { facts } from './test-facts';
import type { FightFacts } from '@roost/match/types';
import type { CoachInput, JudgedDeath } from './types';

vi.mock('./judge', () => ({ judge: vi.fn() }));
vi.mock('./tips', () => ({ tipsFor: vi.fn() }));

const death = (round: number, ending: JudgedDeath['ending'], more: Partial<JudgedDeath> = {}, of: Partial<FightFacts> = {}): JudgedDeath => ({
  facts: facts({ round, t_ms: round * 1000, duel_id: `d${round}` }, of), ending, good: null, entry: false, paid: false, use: { gun: 'Vandal', shots: [], moved_m: null }, ...more,
});
const input = {
  match: { players: [{ player_id: 'me', agent: 'Fade', team: 'Blue' }, { player_id: 'foe', agent: 'Chamber', team: 'Red' }], rounds: [], duels: [] },
  report: { players: [], rounds: [], insights: [], measures: [] }, insights: null, findings: [], deaths: [], overview: null, utility: null, clearing: null,
} as unknown as CoachInput;
const review = (mine: JudgedDeath[]) => {
  vi.mocked(judge).mockImplementation((_, __, id) => id === 'me' ? mine : []);
  return reviewMatch(input, 'me');
};

beforeEach(() => {
  vi.mocked(tipsFor).mockImplementation((_, __, ___, d, mistake) => ({
    example: { round: d.facts.round, from_ms: 0, t_ms: 1, until_ms: 2, duelId: d.facts.duel_id, otherId: 'foe', ids: [], play: null, what: 'You died.', situation: { team: [{ player_id: 'me', alive: true }], enemies: [{ player_id: 'foe', alive: true }], now: 'On a B hit', lines: [], won: false, killer: 'foe', weapon: null, distance_m: null }, wrong: `${mistake} wrong.`, good: null, marks: [] },
    better: [{ kind: 'aim', title: 'Do this', detail: null, t_ms: 1, marks: [] }],
  }));
});

describe('reviewMatch', () => {
  it('shows up to three habits that repeated, the most common first', () => {
    const { clear, habits } = review([
      death(1, 'alone'), death(2, 'no_gun'), death(3, 'no_gun'), death(4, 'alone'), death(5, 'no_gun'), death(6, 'dry_peek'), death(7, 'dry_peek'),
      death(8, 'reset'), death(9, 'sound'), death(10, 'sound'), death(11, 'aim_diff'), death(12, 'aim_diff'), death(13, 'aim_diff'), death(14, 'aim_diff'),
    ]);
    expect(clear).toBe(true);
    expect(habits).toHaveLength(3);
    expect(habits[0]).toMatchObject({ id: 'no_gun', count: { n: 3, of: 14, unit: 'deaths' } });
    expect(habits.map(h => h.id)).not.toContain('aim_diff');
    expect(habits.map(h => h.id)).not.toContain('reset');
  });

  it('doesn’t pad a match where only one repeated', () => {
    expect(review([death(1, 'alone'), death(2, 'alone'), death(3, 'reset'), death(4, 'entry')]).habits.map(h => h.id)).toEqual(['alone']);
  });

  it('shows the costliest rounds when nothing repeated', () => {
    const { clear, habits } = review([death(2, 'reset', { good: 'Sova traded you.' }), death(4, 'alone'), death(7, 'entry')]);
    expect(clear).toBe(false);
    expect(habits.map(h => [h.id, h.count])).toEqual([['round-4', null], ['round-2', null]]);
    expect(habits[1].example.wrong).toBe('reset wrong. Good job: Sova traded you.');
  });

  it('is empty when nothing could have gone differently', () => {
    expect(review([death(1, 'aim_diff'), death(2, 'aim_diff')])).toEqual({ playerId: 'me', clear: false, habits: [], good: null });
  });

  it('praises entries that mostly paid off', () => {
    const entry = (round: number, paid: boolean) => death(round, 'entry', { entry: true, paid });
    expect(review([entry(1, true), entry(2, true), entry(3, true), entry(4, false)]).good).toMatchObject({ title: 'Your entries pay off', round: 1 });
    expect(review([entry(1, true), entry(2, false)]).good).toBeNull();
  });
});

describe('explainDeaths', () => {
  it('says what the review says, and why every other death happened', () => {
    const again = { round: 1, ability: null, second_id: 'foe2' };
    const { habits } = review([death(1, 'alone'), death(2, 'alone'), death(5, 'aim_diff'), death(6, 'entry', { good: 'Your team got 2 kills off your entry.' }), death(7, 'reset', {}, { again })]);
    const said = explainDeaths(input, 'me');
    for (const { example } of habits) expect(said.get(example.round * 1000)).toMatchObject({ cause: 'alone', wrong: `1v1, on a B hit. ${example.wrong}`, instead: 'Do this.' });
    expect(said.get(5000)).toEqual({ cause: null, good: 'Aim diff. Your crosshair was in the right place.' });
    expect(said.get(6000)).toEqual({ cause: null, good: 'A standard entry death. Good job: your team got 2 kills off your entry.' });
    // A note after the cause, never the cause.
    expect(said.get(7000)).toMatchObject({ cause: 'reset', wrong: '1v1, on a B hit. reset wrong. You’d already fought here in round 1, and this time they came with two players.' });
  });

  it('says when a Phantom needed two headshots where they needed one', () => {
    const far = { you_at: { x: 0, y: 0, z: 0 }, enemy_at: { x: 2600, y: 0, z: 0 } };
    const good = (gun: string, of: Partial<FightFacts>) => {
      review([death(5, 'aim_diff', { use: { gun, shots: [], moved_m: null } }, of)]);
      return explainDeaths(input, 'me').get(5000);
    };
    const plain = { cause: null, good: 'Aim diff. Your crosshair was in the right place.' };
    expect(good('Phantom', far)).toEqual({ cause: null, good: `${plain.good} From here a Phantom needs two headshots, a Vandal one.` });
    expect(good('Vandal', far)).toEqual(plain);
    expect(good('Phantom', {})).toEqual(plain);
  });
});
