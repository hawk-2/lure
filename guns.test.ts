import { describe, expect, it } from 'vitest';
import { movingCosts, outgunned, sprayed, stayedOut, wrongRange, type GunUse } from './guns';

const shots = (weapon: string, times: number[], distance_m = 30) => times.map(t_ms => ({ t_ms, weapon, distance_m }));
const use = (weapon: string, times: number[], more: Partial<GunUse> = {}): GunUse => ({ gun: weapon, shots: shots(weapon, times), moved_m: 0, ...more });

describe('stayedOut', () => {
  it('is standing still after the last shot a sniper has', () => {
    expect(stayedOut(use('Operator', [1000]), 2000)).toMatchObject({ weapon: 'Operator' });
    expect(stayedOut(use('Outlaw', [1000]), 2000)).toBeNull();
    expect(stayedOut(use('Outlaw', [600, 1000]), 2000)).not.toBeNull();
    expect(stayedOut(use('Vandal', [1000]), 2000)).toBeNull();
  });
  it('leaves out no time to move, moving, and a shot long ago', () => {
    expect(stayedOut(use('Operator', [1000]), 1300)).toBeNull();
    expect(stayedOut(use('Operator', [1000], { moved_m: 3 }), 2000)).toBeNull();
    expect(stayedOut(use('Operator', [1000], { moved_m: null }), 2000)).toBeNull();
    expect(stayedOut(use('Operator', [1000]), 4000)).toBeNull();
  });
});

describe('wrongRange', () => {
  it('knows guns for close fights and guns for long ones', () => {
    expect(wrongRange('Judge', 'Vandal', 18)).toEqual({ kind: 'far', limit_m: 10 });
    expect(wrongRange('Judge', 'Vandal', 8)).toBeNull();
    expect(wrongRange('Marshal', 'Phantom', 9)).toEqual({ kind: 'close', limit_m: 20 });
    expect(wrongRange('Operator', 'Vandal', 26)).toBeNull();
    // Two snipers up close are even, and a knife is no reason to back off.
    expect(wrongRange('Operator', 'Marshal', 9)).toBeNull();
    expect(wrongRange('Operator', 'Melee', 2)).toBeNull();
    expect(wrongRange(null, 'Vandal', 40)).toBeNull();
  });
});

describe('sprayed', () => {
  const row = (n: number, gap = 100) => Array.from({ length: n }, (_, i) => 1000 + i * gap);
  it('is a long burst with a rifle from far away', () => {
    expect(sprayed(use('Vandal', row(8)))).toEqual({ gun: 'Vandal', bullets: 8, distance_m: 30 });
    expect(sprayed(use('Vandal', row(5)))).toBeNull();
    expect(sprayed(use('Vandal', row(8, 300)))).toBeNull();
    expect(sprayed(use('Odin', row(20)))).toBeNull();
    expect(sprayed({ gun: 'Vandal', shots: shots('Vandal', row(8), 15), moved_m: 0 })).toBeNull();
  });
});

it('lets an SMG run up close, and nothing else', () => {
  expect([movingCosts('Spectre', 10), movingCosts('Spectre', 25), movingCosts('Judge', 5), movingCosts('Vandal', 5), movingCosts('Melee', 1)]).toEqual([false, true, true, true, false]);
});

it('knows when one headshot met two', () => {
  expect([outgunned('Phantom', 'Vandal', 26), outgunned('Phantom', 'Vandal', 15), outgunned('Phantom', 'Phantom', 26), outgunned('Vandal', 'Vandal', 26)]).toEqual([true, false, false, false]);
});
