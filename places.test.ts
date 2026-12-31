import { describe, expect, it } from 'vitest';
import type { ClearingGuide } from '@roost/match/clearing';
import { along, callout, cornersAhead, otherWay, twoLevels, wayOf, type Stands } from './places';

const spot = (name: string, x: number, y: number, z: number | null = 0) => ({ site: 'A', name, at: [x * 100, y * 100, z], common: true });
const guide = {
  spots: [spot('Box', 20, 5), spot('Heaven', 40, 0, 600), spot('Hell', 41, 0, 0), spot('Default', 60, 5)],
  ways: [
    { site: 'A', name: 'A Main', path: [[0, 0], [5000, 0]], steps: [{ spot: 0, from: [1500, 0] }, { spot: 3, from: [4500, 0] }] },
    { site: 'A', name: 'A Short', path: [[0, 5000], [5000, 5000]], steps: [] },
  ],
} as unknown as ClearingGuide;
const stands = { near: () => ({ count: 3, of: 12 }) } as unknown as Stands;
const at = (x: number, y = 0) => ({ x: x * 100, y: y * 100 });

describe('places', () => {
  it('measures how far along a path a place is', () => {
    expect(along([[0, 0], [1000, 0], [1000, 1000]], at(12, 5))).toEqual({ done: 15, off: 2 });
  });

  it('finds the way a player was walking in on, but not when they walk back out', () => {
    expect(wayOf(guide, at(14), at(8))).toMatchObject({ way: { name: 'A Main' }, done: expect.closeTo(14) });
    expect(wayOf(guide, at(14, 50), at(8, 50))?.way.name).toBe('A Short');
    expect(wayOf(guide, at(8), at(20))).toBeNull();
    expect(wayOf(guide, at(14, 20), null)).toBeNull();
    expect(wayOf(null, at(14), null)).toBeNull();
  });

  it('only lists corners a few steps from here', () => {
    const corners = cornersAhead(guide, wayOf(guide, at(14), at(8))!, stands);
    expect(corners.map(c => c.at)).toEqual([at(20, 5)]);
    expect(corners[0].seen).toEqual({ count: 3, of: 12 });
  });

  it('knows where one floor is above another', () => {
    expect(twoLevels(guide, at(40))).toBe(true);
    expect(twoLevels(guide, at(20, 5))).toBe(false);
  });

  it('names another way into the same site, and drops the site from a corner', () => {
    expect(otherWay(guide, guide.ways[0])?.name).toBe('A Short');
    expect(callout(guide, 'near A Box')).toBe('Box');
    expect(callout(guide, 'A Main')).toBe('A Main');
  });
});
