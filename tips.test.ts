import { describe, expect, it } from 'vitest';
import { Scene } from './scene';
import type { ClearingSpot, ClearingWay } from '@roost/match/clearing';
import type { DeathFacts, FightFacts, Finding, Overview, ReportEvent } from '@roost/match/types';
import type { GunUse } from './guns';
import { facts } from './test-facts';
import { tipsFor } from './tips';
import type { CoachInput, JudgedDeath, Mistake } from './types';

const MISTAKES: Mistake[] = ['off_guard', 'no_gun', 'reset', 'repeek', 'wait', 'alone', 'positioning', 'stayed', 'range', 'dry_peek', 'movement', 'spray', 'sound', 'minimap', 'common'];
type Walk = number | ((t: number) => number);
const track = (x: Walk) => ({ x: Array.from({ length: 800 }, (_, i) => (typeof x === 'number' ? x : x(i * 100)) * 100), y: Array(800).fill(0), yaw: Array(800).fill(0) });
interface Options { agents?: Record<string, string>; at?: Record<string, Walk>; attack?: boolean; plant?: number; findings?: Finding[]; casts?: { player_id: string; slot: string; t_ms: number; round: number }[]; range?: number; weapon?: string; ways?: ClearingWay[]; spots?: ClearingSpot[]; clearing?: boolean; facts?: Partial<DeathFacts>; fight?: Partial<FightFacts>; use?: GunUse }

const finding = (kind: string, numbers: Record<string, number>, extra: Partial<Finding> = {}) => ({
  id: kind, kind, topic: 'choice', tone: 'fix', player_id: 'me', opponent_id: 'foe', round: 1, duel_id: 'd1', t_ms: 19_400, until_ms: null, severity: 0.5, title: '', detail: '', better: null, numbers, marks: [], ...extra,
}) as Finding;

/** The player walks in and is seen at 19 s, 20 m from Chamber, who kills them at 20 s. */
function run(mistake: Mistake, o: Options = {}) {
  const [mine, theirs] = o.attack ?? true ? ['attack', 'defense'] : ['defense', 'attack'];
  const base = { clock_ms: null, assist_ids: [], headshot: null, first: false, trades_event: null, alive: { Blue: 2, Red: 3 } };
  const events = [
    ...(o.plant ? [{ ...base, t_ms: o.plant, kind: 'plant', player_id: null, victim_id: null, weapon: null, duel_id: null }] : []),
    { ...base, t_ms: 20_000, kind: 'kill', player_id: 'foe', victim_id: 'me', weapon: o.weapon ?? 'Vandal', duel_id: 'd1' },
  ] as unknown as ReportEvent[];
  const agents = { me: 'Fade', pal: 'Sage', foe: 'Chamber', foe2: 'Raze', ...o.agents };
  const input = {
    match: {
      players: Object.entries(agents).map(([player_id, agent]) => ({ player_id, agent, team: player_id.startsWith('foe') ? 'Red' : 'Blue', character_guids: [] })),
      duels: [{ duel_id: 'd1', first_sight_ms: 19_000 }],
      rounds: [{ number: 1, start_ms: 0, end_ms: 40_000, winner_team: 'unknown', sides: { Blue: mine, Red: theirs } }],
    },
    report: { insights: [], rounds: [{ round: 1, live_ms: 0, end_ms: 40_000, winner: 'Red', events }] },
    insights: { kills: [{ t_ms: 20_000, victim_id: 'me', attacker_id: 'foe', distance_m: o.range ?? 20 }], casts: o.casts ?? [], shots: [], engagements: [], spikes: [] },
    findings: o.findings ?? [],
    overview: { sample_ms: 100, start_ms: 0, tracks: Object.fromEntries(Object.entries({ me: (t: number) => Math.min(t, 19_000) / 500, pal: 10, foe: 58, foe2: 90, ...o.at } as Record<string, Walk>).map(([id, x]) => [id, track(x)])) } as unknown as Overview,
    utility: { schema: 'vra.utility', version: 1, items: [], blinds: [], concusses: [], damages: [] },
    clearing: o.clearing === false ? null : { spots: [{ site: 'A', name: 'Boxes', at: [5800, 0, 0], common: true }, ...(o.spots ?? [])], ways: o.ways ?? [] },
  } as unknown as CoachInput;
  const death = { facts: facts(o.facts, o.fight), ending: mistake, good: null, entry: false, paid: false, use: o.use ?? { gun: 'Vandal', shots: [], moved_m: null } } as JudgedDeath;
  return tipsFor(input, new Scene(input, 'me'), 'me', death, mistake);
}
const kinds = (r: ReturnType<typeof run>) => r?.better.map(t => t.kind);

const SHOT = { t_ms: 19_000, weapon: 'Operator', distance_m: 20 };
/** How a gun was used in the mistakes that are about it. The enemy is 20 m away with a Vandal. */
const USED: Partial<Record<Mistake, GunUse>> = {
  stayed: { gun: 'Operator', shots: [SHOT], moved_m: 0 }, range: { gun: 'Spectre', shots: [], moved_m: null },
  spray: { gun: 'Vandal', shots: Array.from({ length: 8 }, (_, i) => ({ t_ms: 19_000 + i * 103, weapon: 'Vandal', distance_m: 30 })), moved_m: 0 },
};

describe('tipsFor', () => {
  it('keeps every tip short, of its own kind, and true against any enemy', () => {
    const findings = [finding('clear_order', { off_deg: 40 })];
    for (const mistake of MISTAKES) {
      const r = run(mistake, { findings, use: USED[mistake], agents: { pal: 'Omen' }, facts: { gun: 'reloading', charges: { C: 1, Q: 0, E: 1 }, own_kill: { ago_s: 1.7, moved_m: 0, victim_id: 'foe2' }, first_shot: { t_ms: 19_500, weapon: 'Vandal', speed_mps: 3 } }, fight: { team_saw_s: 1, heard_s: 1, mate_walk_s: 4 } })!;
      expect(r, mistake).not.toBeNull();
      expect(r.example.wrong).not.toMatch(/undefined|null|NaN/);
      expect(r.better.length).toBeLessThanOrEqual(3);
      expect(new Set(kinds(r)).size).toBe(r.better.length);
      for (const t of r.better) {
        expect(t.title.split(' ').length).toBeLessThanOrEqual(8);
        expect(t.title).not.toMatch(/Chamber|Raze/);
      }
    }
  });

  it('stops as the enemy comes into view and runs to just after the death', () => {
    const { example } = run('dry_peek')!;
    expect(example).toMatchObject({ round: 1, from_ms: 14_000, t_ms: 19_000, until_ms: 21_500, duelId: 'd1', otherId: 'foe' });
    expect(example.what).toBe('Chamber killed you with a Vandal from 20 m, at Boxes.');
  });

  it('tells attackers with few left to stay with the team, and nobody else', () => {
    const alone = { at: { pal: 60 }, fight: { trade_s: null } };
    const few = run('alone', { ...alone, facts: { mates_alive: 2 } })!;
    expect(few.better[0]).toMatchObject({ kind: 'spacing', title: 'With 3 left, stay with your team' });
    expect(few.example.wrong).toMatch(/^You were on your own, \d+ m from Sage\./);
    expect(run('alone', { ...alone, facts: { mates_alive: 3 } })?.better[0].title).not.toMatch(/left/);
    expect(run('alone', { ...alone, attack: false, facts: { mates_alive: 2 } })?.better[0].title).not.toMatch(/3 left/);
  });

  it('smokes only with a smoke the team has left, on the enemy’s spot', () => {
    const at = { pal: 10 };
    expect(kinds(run('dry_peek', { at }))).not.toContain('smoke');
    const asked = run('dry_peek', { at, agents: { pal: 'Omen' } })!.better.find(t => t.kind === 'smoke')!;
    expect(asked.title).toBe('Ask for a smoke on Boxes');
    expect(asked.marks[0]).toMatchObject({ type: 'smoke', at: { x: 5800, y: 0 }, radius: 410 });
    expect(run('dry_peek', { agents: { me: 'Omen' } })!.better.find(t => t.kind === 'smoke')!.title).toBe('Smoke Boxes before you swing');
    const casts = [5000, 9000].map(t_ms => ({ player_id: 'pal', slot: 'E', t_ms, round: 1 }));
    expect(kinds(run('dry_peek', { agents: { pal: 'Omen' }, casts }))).not.toContain('smoke');
    expect(kinds(run('dry_peek', { agents: { pal: 'Omen' }, range: 8 }))).not.toContain('smoke');
  });

  it('names the util the player still had', () => {
    const r = run('dry_peek', { facts: { charges: { C: 1, Q: 0, E: 1 } } })!;
    expect(r.example.wrong).toBe('You dry peeked with Haunt and Prowler ready.');
    expect(r.better[0]).toMatchObject({ kind: 'flash', title: 'Lead with Haunt, then swing' });
    expect(r.better[0].detail).toMatch(/^You still had it/);
  });

  it('says what was wrong with the gun', () => {
    const said = (gun: string) => run('no_gun', { facts: { gun: gun as DeathFacts['gun'] } })!;
    expect(said('reloading').example.wrong).toBe('You were reloading when they hit you.');
    expect(said('reloading').better[0].title).toBe('Reload in cover');
    expect(said('none').better[0].title).toBe('Use util from cover');
  });

  it('shows where to aim, who was alive, and a peek of that angle when caught off guard', () => {
    const peek = { from: { x: 3800, y: -120, z: 0 }, to: { x: 3800, y: 50, z: 0 } };
    const r = run('off_guard', { facts: { gun: 'none', item: 'Melee', first_shot: null }, fight: { peek } })!;
    expect(r.example.wrong).toBe('Your knife was out when Chamber hit you.');
    expect(r.better[0]).toMatchObject({ title: 'Expect the angle, play with your team', detail: 'Gun out, crosshair at head height on Boxes. Sage was closest, 28 m away.' });
    expect(r.better[0].marks).toContainEqual({ type: 'spot', at: { x: 1000, y: 0 }, state: 'seen', player_id: 'pal' });
    // Their gun that round isn't known.
    expect(r.better).toHaveLength(1);
    const armed = (item: string) => run('off_guard', { facts: { item }, fight: { peek, off_deg: 21.5, heard_s: 5 } })!;
    expect(armed('Vandal').example.wrong).toBe('Chamber walked out at you, and your crosshair was 22° off. You could hear their steps.');
    expect(armed('Vandal').better[1].demo).toEqual({ ...peek, seen_ms: 19_000, gun: 'Vandal' });
    expect(armed('Operator').better).toHaveLength(1);
    // Into an Operator only after it has fired, which takes knowing how far a shoulder can go.
    const sniped = (edge?: typeof peek.from) => run('off_guard', { weapon: 'Operator', facts: { item: 'Vandal', weapon: 'Operator' }, fight: { peek: { ...peek, ...(edge && { edge }) } } })!;
    const edge = { x: 3800, y: -20, z: 0 };
    expect(sniped(edge).better[1]).toMatchObject({ detail: 'Show a shoulder so they fire, then swing before an Operator can fire again.', demo: { bait: { weapon: 'Operator', again_ms: 1667, edge } } });
    expect(sniped().better).toHaveLength(1);
  });

  it('says to back off from a double peek when there was time to', () => {
    const { example, better } = run('positioning', { fight: { others_watching: [{ player_id: 'foe2', ms: 500 }], double: { before_hit_s: 1.2, cover_s: 0.3, cover_at: { x: 3600, y: 0, z: 0 } } } })!;
    expect(example.wrong).toBe('Chamber and Raze double peeked you. You had 1.2 s to get out of sight, but stayed.');
    expect(better[0]).toMatchObject({ title: 'Back off when two of them swing', marks: [{ type: 'stand', at: { x: 3600, y: 0 } }, {}, {}] });
  });

  it('asks for a smoke on a double peek only when both had been seen on different sides', () => {
    const seen = (x: number, y: number, out = { x, y, z: 0 }) => ({ ago_s: 3, at: { x, y, z: 0 }, out });
    const mates = [{ player_id: 'pal', charges: { E: 1 } }];
    const double = (a: ReturnType<typeof seen>, b: ReturnType<typeof seen> | null, more: Partial<FightFacts> = {}) =>
      run('positioning', { agents: { pal: 'Omen' }, facts: { item: 'Operator' }, fight: { cover_s: null, mates, last_seen: a, others_watching: [{ player_id: 'foe2', ms: 500, last_seen: b }], double: { before_hit_s: 0.3, cover_s: null, cover_at: null }, ...more } })!;
    const split = double(seen(5800, 0), seen(3800, 2000));
    expect(split.example.wrong).toBe('Chamber and Raze double peeked you, with an Operator, which fires one shot at a time. Nowhere close by hid you from both.');
    expect(split.better.find(t => t.kind === 'smoke')).toMatchObject({ title: 'Ask Omen to smoke one side', marks: [{ type: 'smoke', at: { x: 3800, y: 2000 } }, {}, {}] });
    const door = { x: 5000, y: 500, z: 0 };
    expect(double(seen(5800, 0, door), seen(3800, 2000, door)).better.find(t => t.kind === 'smoke')!.title).toBe('Ask Omen to smoke their way in');
    for (const r of [double(seen(5800, 0), null), double(seen(5800, 0), seen(5800, 300)), double(seen(5800, 0), seen(3800, 2000), { mates: [{ player_id: 'pal', charges: { E: 0 } }] })]) expect(kinds(r)).not.toContain('smoke');
  });

  it('says how long the teammate needed on a retake', () => {
    const r = run('wait', { attack: false, plant: 10_000, fight: { mate_walk_s: 3.2 } })!;
    expect(r.example.wrong).toBe('You retook alone, with Sage 4 s away.');
    expect(r.better[0].title).toBe('Wait 4 s for Sage');
  });

  it('waits for a teammate only when they were close, and gives up space on defense', () => {
    expect(run('alone', { at: { pal: 10 } })!.better[0]).toMatchObject({ kind: 'spacing', title: 'Wait 4 s for Sage' });
    expect(run('alone', { at: { pal: -30 } })!.better[0].title).toBe('Move with a teammate, not ahead');
    expect(run('alone', { at: { pal: 10 }, attack: false })!.better[0].title).toBe('Fall back toward your team');
    expect(run('alone', { at: { pal: 10 }, plant: 10_000 })!.better[0].title).toBe('Fall back toward your team');
    expect(run('alone', { at: { pal: 30 } })).toBeNull();
    // Near on the map, but a long way round.
    expect(run('alone', { at: { pal: 30 }, fight: { mate_walk_s: 5.2 } })!.better[0].detail).toBe('Sage was 8 m away, but 6 s on foot.');
  });

  it('says nothing without a named corner to pre-aim or a measured miss', () => {
    expect(kinds(run('common'))?.[0]).toBe('preaim');
    expect(run('common', { clearing: false })).toBeNull();
    expect(run('movement')).toBeNull();
  });

  it('shows every spot on the way in, in clearing order, not only the one that held the enemy', () => {
    const spots: ClearingSpot[] = [{ site: 'A', name: 'Close corner', at: [4000, 500, 0], common: true }, { site: 'A', name: 'Back site', at: [7000, 0, 0], common: true }];
    const way = (steps: ClearingWay['steps']): ClearingWay => ({ site: 'A', name: 'A Main', path: [[0, 0], [6000, 0]], steps });
    const all = run('common', { spots, ways: [way([{ spot: 1, from: [3000, 0], turn: 20 }, { spot: 0, from: [3700, 0], turn: 0 }, { spot: 2, inside: true }])] })!;
    expect(all.better[0]).toMatchObject({ kind: 'preaim', title: 'Clear A Main in this order', detail: 'Boxes comes second, after Close corner.' });
    const names = (r: typeof all) => r.better[0].marks.flatMap(m => m.type === 'common' ? [`${m.order} ${m.name}`] : []);
    expect(names(all)).toEqual(['1 Close corner', '2 Boxes', '3 Back site']);
    expect(all.better[0].marks[0]).toMatchObject({ type: 'path' });
    expect(all.better.map(t => t.kind)).not.toContain('common');
    expect(all.example).toMatchObject({ what: 'You came in from A Main, and Chamber was at Boxes.', wrong: 'Your crosshair wasn’t on Boxes, a common spot on the way in from A Main.' });
    // The guide leaves the enemy's spot out: it goes before what only opens further in.
    expect(names(run('common', { spots, ways: [way([{ spot: 1, from: [3000, 0], turn: 20 }, { spot: 2, inside: true }])] })!)).toEqual(['1 Close corner', '2 Boxes', '3 Back site']);
    // Defenders don't walk the ways in.
    expect(run('common', { attack: false, spots, ways: [way([{ spot: 0, inside: true }])] })!.better[0].title).toBe('Pre-aim Boxes before you swing');
  });

  it('answers a sniper who already knows with a jiggle peek', () => {
    expect(run('repeek', { weapon: 'Operator', range: 30 })!.better.map(t => t.title)).toContain('Jiggle peek to bait the shot');
  });
});
