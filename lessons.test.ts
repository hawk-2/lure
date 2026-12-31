import { describe, expect, it } from 'vitest';
import type { Finding, Match, Report } from '@roost/match/types';
import { missedTrades } from './lessons';
import type { SceneInput } from './scene';

const kill = (t_ms: number, victim_id: string) => ({ t_ms, kind: 'kill', player_id: 'foe', victim_id, assist_ids: [], alive: { Blue: 1, Red: 2 }, duel_id: `d${t_ms}` });
const missed = (t_ms: number, off_deg: number) => ({ kind: 'missed_trade', player_id: 'me', opponent_id: 'foe', round: 1, duel_id: null, t_ms, severity: 0.5, numbers: { off_deg, in_view_ms: 1200 }, marks: [] }) as unknown as Finding;
const input = (findings: Finding[]) => ({
  match: { players: [['me', 'Fade', 'Blue'], ['pal', 'Skye', 'Blue'], ['pal2', 'Omen', 'Blue'], ['foe', 'Chamber', 'Red']].map(([player_id, agent, team]) => ({ player_id, agent, team })), duels: [], rounds: [{ number: 1, start_ms: 0, end_ms: 40_000 }] } as unknown as Match,
  report: { rounds: [{ round: 1, live_ms: 0, end_ms: 40_000, events: [kill(10_000, 'pal2'), kill(20_000, 'pal')] }] } as unknown as Report,
  insights: null, overview: null, findings,
}) as unknown as SceneInput;

describe('missedTrades', () => {
  it('explains a missed trade at the time the teammate died', () => {
    expect(missedTrades(input([missed(20_500, 60)]), 'me').get(20_000)).toMatchObject({ cause: 'trade', wrong: 'The trade was there, but you were looking another way. You had 1.2 s and didn’t take it.' });
  });

  it('uses other words the second time, and leaves out other players', () => {
    const steps = [...missedTrades(input([missed(10_500, 0), missed(20_500, 0)]), 'me').values()];
    expect(steps).toHaveLength(2);
    expect(steps[0].instead).not.toBe(steps[1].instead);
    expect(missedTrades(input([missed(20_500, 0)]), 'pal2').size).toBe(0);
  });
});
