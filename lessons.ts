/** What went wrong at a death or a missed trade, and what to do instead. */
import { Scene, type SceneInput } from './scene';
import type { FindingMark, ExplainedStep } from '@roost/match/types';

const sentence = (text: string) => (text[0].toUpperCase() + text.slice(1)).replace(/'/g, '’');

/** The trades a player had a shot at and didn't take, by the time of the teammate's death, in different words each time. */
export function missedTrades(input: SceneInput, playerId: string): Map<number, ExplainedStep> {
  const scene = new Scene(input, playerId);
  const out = new Map<number, ExplainedStep>();
  const missed = input.findings.filter(f => f.kind === 'missed_trade' && f.player_id === playerId && f.round !== null && f.opponent_id).sort((a, b) => b.severity - a.severity);
  for (const f of missed) {
    const fallen = scene.deaths.filter(d => d.round === f.round && d.killer === f.opponent_id && scene.team(d.victim) === scene.team(playerId) && Math.abs(d.t_ms - f.t_ms) < 3500).sort((a, b) => Math.abs(a.t_ms - f.t_ms) - Math.abs(b.t_ms - f.t_ms))[0];
    if (!fallen || out.has(fallen.t_ms)) continue;
    const mate = scene.name(fallen.victim);
    const ways = [
      `Swing the killer as soon as ${mate} goes down. They've just shot, and they're looking at ${mate}, not you.`,
      `Peek together with ${mate} here, so the enemy is already on your screen.`,
      `This close to ${mate}, watch the same angle as they do.`,
    ];
    out.set(fallen.t_ms, {
      cause: 'trade', marks: f.marks, instead: sentence(ways[out.size % ways.length]),
      wrong: sentence(`The trade was there${f.numbers.off_deg >= 45 ? ', but you were looking another way' : ''}. You had ${(f.numbers.in_view_ms / 1000).toFixed(1)} s and didn't take it.`),
    });
  }
  return out;
}
