/** Facts about one moment of a match: who was alive, where, how far apart, and what had been used. */
import { samplePlayer } from '@roost/match/tracks';
import { playerName, sideOf } from '@roost/match/players';
import { attackRoleAt, playLine } from '@roost/match/plays';
import type { Cast, Engagement, Finding, FindingMark, Insights, Match, Overview, Place, Report, ReportEvent, ReportRound, AttackRole, RoundPlay } from '@roost/match/types';

export interface SceneInput { match: Match; report: Report; insights: Insights | null; findings: readonly Finding[]; overview: Overview | null }

/** One player killed by another. */
export interface Death {
  round: number; t_ms: number; clock_s: number; live_ms: number; victim: string; killer: string; duelId: string | null;
  weapon: string | null; distance_m: number | null;
  /** Players alive just before: the victim's team, then the other. */
  alive: [number, number];
  first: boolean; traded: boolean;
  /** When the two could first see each other, or shortly before the kill. */
  opening_ms: number;
}

/** A stretch of time a player spent lurking, with the finding about it. */
export interface Lurk { finding: Finding; from: number; to: number; impact: boolean }

const metres = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) / 100;
/** A named spot this close is where somebody stood. */
const AT_SPOT_M = 5;
const LONGEST_FIGHT_MS = 5000;
/** No map is this wide. Iso's ultimate puts both players in an arena far outside it. */
const OFF_MAP_M = 200;
/** Faster than anyone runs without an ability. */
const FASTEST_MPS = 9;
/** The report counts this long after a lurk as part of it. */
const AFTER_LURK_MS = 3000;

export class Scene {
  readonly deaths: Death[];
  private readonly spots: { name: string; at: Place }[];

  constructor(readonly input: SceneInput, private readonly me: string) {
    this.deaths = input.report.rounds.flatMap(round => this.deathsIn(round));
    this.spots = input.findings.flatMap(f => f.marks.flatMap(m => m.type === 'step' && !m.name.startsWith('near ') ? [{ name: m.name, at: m.at }] : []));
  }

  agent(id: string): string { return playerName(this.input.match.players, id); }
  /** The agent, saying whose when both teams have one. */
  name(id: string): string {
    const { players } = this.input.match;
    const agent = this.agent(id);
    if (!players.some(p => p.player_id !== id && p.agent === agent && p.team !== this.team(id))) return agent;
    return `${this.team(id) === this.team(this.me) ? 'your' : 'the enemy'} ${agent}`;
  }
  /** The same for an enemy a finding names. */
  foe(agent: string): string {
    const found = this.input.match.players.find(p => p.agent === agent && p.team !== this.team(this.me));
    return found ? this.name(found.player_id) : agent;
  }
  team(id: string): string | undefined { return this.input.match.players.find(p => p.player_id === id)?.team; }
  mates(id: string): string[] {
    const team = this.team(id);
    return this.input.match.players.filter(p => p.team === team && p.player_id !== id).map(p => p.player_id);
  }
  round(number: number): ReportRound | undefined { return this.input.report.rounds.find(r => r.round === number); }
  play(round: number): RoundPlay | null { return this.round(round)?.play ?? null; }
  /** What the player's team ran, or what they were up against, and the player's part in it. */
  playLine(round: number, t: number): string | null { return playLine(this.play(round), this.me, this.team(this.me), t); }
  /** An attacker's part in the play at a moment. Null on defense, and in results without plays. */
  role(id: string, round: number, t: number): AttackRole | null { return attackRoleAt(this.play(round), id, t); }
  side(id: string, round: number): 'attack' | 'defense' | null { return sideOf(this.input.match, round, this.team(id)); }
  lost(id: string, round: number): boolean {
    const winner = this.round(round)?.winner;
    return !!winner && winner !== this.team(id);
  }
  clock(round: number, t: number): number { return Math.max(0, Math.round((t - this.live(round)) / 1000)); }
  live(round: number): number {
    return this.round(round)?.live_ms ?? this.input.match.rounds.find(r => r.number === round)?.start_ms ?? 0;
  }

  at(id: string, t: number): Place | null {
    const { overview } = this.input;
    const p = overview && samplePlayer(overview.tracks[id], overview, t);
    return p ? { x: p.x, y: p.y } : null;
  }
  yaw(id: string, t: number): number | null {
    const { overview } = this.input;
    return (overview && samplePlayer(overview.tracks[id], overview, t)?.yaw) ?? null;
  }
  apart(a: string, b: string, t: number): number | null {
    const [p, q] = [this.at(a, t), this.at(b, t)];
    const away = p && q ? metres(p, q) : null;
    return away !== null && away < OFF_MAP_M ? away : null;
  }
  /** How far a player got from where they were, in a straight line. */
  moved(id: string, from: number, to: number): number | null {
    const [p, q] = [this.at(id, from), this.at(id, to)];
    return p && q ? metres(p, q) : null;
  }
  /** How far a player's own steps took them towards a place. Null for a jump through a teleporter. */
  closed(id: string, to: Place | null, from: number, until: number): number | null {
    const [p, q] = [this.at(id, from), this.at(id, until)];
    if (!p || !q || !to || metres(p, q) > (until - from) / 1000 * FASTEST_MPS) return null;
    return metres(p, to) - metres(q, to);
  }
  /** Speed around a moment, in m/s. */
  speed(id: string, t: number): number | null {
    const m = this.moved(id, t - 125, t + 125);
    return m === null || m > 3 ? null : m * 4;
  }
  walk(id: string, from: number, to: number): Place[] {
    const points: Place[] = [];
    for (let t = from; t <= to; t += 250) {
      const p = this.at(id, t);
      if (p) points.push(p);
    }
    return points;
  }

  alive(id: string, round: number, t: number): boolean {
    let alive = true;
    for (const e of this.round(round)?.events ?? []) {
      if (e.t_ms >= t) break;
      if (e.victim_id !== id) continue;
      if (e.kind === 'kill' || e.kind === 'death') alive = false;
      else if (e.kind === 'revive') alive = true;
    }
    return alive;
  }
  /** Living teammates, closest first. */
  matesNear(id: string, round: number, t: number): { id: string; m: number }[] {
    return this.mates(id).filter(mate => this.alive(mate, round, t))
      .flatMap(mate => { const m = this.apart(id, mate, t); return m === null ? [] : [{ id: mate, m }]; })
      .sort((a, b) => a.m - b.m);
  }
  /** The player's lurks in a round. Results from before `impact` only know whether one got a kill. */
  lurks(id: string, round: number): Lurk[] {
    return this.input.findings.filter(f => f.player_id === id && f.round === round && Object.hasOwn(f.numbers, 'lurk_ms')).map(finding => {
      const { lurk_from_ms: start, lurk_ms: length, impact } = finding.numbers;
      const from = start ?? (finding.kind === 'lurked' ? finding.t_ms : (finding.until_ms ?? finding.t_ms) - length);
      return { finding, from, to: Math.max(from + length, finding.until_ms ?? 0), impact: impact === undefined ? finding.kind === 'lurk_worked' || finding.kind === 'lurk_pulled' : impact > 0 };
    });
  }
  /** The lurk a player was on, or had just finished. */
  lurkAt(id: string, round: number, t: number): Lurk | null {
    return this.lurks(id, round).find(l => t >= l.from && t <= l.to + AFTER_LURK_MS) ?? null;
  }
  /** What a player's team did without them between two times: kills, teammates lost, and when the first of either was. */
  contact(id: string, round: number, from: number, to: number): { kills: number; lost: number; first: Death | null } {
    const team = this.team(id);
    const fights = this.deaths.filter(d => d.round === round && d.t_ms >= from && d.t_ms <= to && d.killer !== id && d.victim !== id);
    return { kills: fights.filter(d => this.team(d.killer) === team).length, lost: fights.filter(d => this.team(d.victim) === team).length, first: fights[0] ?? null };
  }
  /** Living enemies, closest first. */
  foesNear(id: string, round: number, t: number): { id: string; m: number }[] {
    const team = this.team(id);
    return this.input.match.players.filter(p => p.team !== team && this.alive(p.player_id, round, t))
      .flatMap(p => { const m = this.apart(id, p.player_id, t); return m === null ? [] : [{ id: p.player_id, m }]; })
      .sort((a, b) => a.m - b.m);
  }
  planted(round: number, t: number): boolean {
    return !!this.round(round)?.events.some(e => e.kind === 'plant' && e.t_ms <= t);
  }

  /** The named spot a place is at, from the corners named in this match's findings. */
  spot(at: Place | null): string | null {
    if (!at) return null;
    let best: string | null = null;
    let close = AT_SPOT_M;
    for (const s of this.spots) {
      const m = metres(s.at, at);
      if (m < close) [best, close] = [s.name, m];
    }
    return best;
  }

  findings(id: string, duelId: string | null, kind?: string): Finding[] {
    return duelId === null ? [] : this.input.findings.filter(f => f.player_id === id && f.duel_id === duelId && (!kind || f.kind === kind));
  }
  engagement(id: string, duelId: string | null): Engagement | null {
    return this.input.insights?.engagements?.find(e => e.duel_id === duelId && e.player_id === id) ?? null;
  }
  casts(id: string, round: number, t: number): Cast[] {
    return (this.input.insights?.casts ?? []).filter(c => c.player_id === id && c.round === round && c.t_ms <= t);
  }
  deathIn(id: string, duelId: string | null, round: number, t: number): Death | null {
    const mine = this.deaths.filter(d => d.victim === id && d.round === round);
    return mine.find(d => duelId !== null && d.duelId === duelId) ?? mine.find(d => Math.abs(d.t_ms - t) < 1500) ?? null;
  }

  spotMark(id: string, t: number, state: 'stood' | 'enemy' | 'better' | 'seen'): FindingMark[] {
    const at = this.at(id, t);
    return at ? [{ type: 'spot', at, state, player_id: id }] : [];
  }

  private deathsIn(round: ReportRound): Death[] {
    const { match, insights } = this.input;
    const live = this.live(round.round);
    return round.events.flatMap((e: ReportEvent) => {
      const { player_id: killer, victim_id: victim } = e;
      if (e.kind !== 'kill' || !killer || !victim || this.team(killer) === this.team(victim)) return [];
      const kill = insights?.kills.find(k => k.victim_id === victim && Math.abs(k.t_ms - e.t_ms) < 50);
      const duel = match.duels.find(d => d.duel_id === e.duel_id);
      const seen = duel?.first_sight_ms ?? null;
      const opening = seen !== null && seen < e.t_ms && e.t_ms - seen < LONGEST_FIGHT_MS ? seen : e.t_ms - 1000;
      const mine = this.team(victim)!;
      const theirs = this.team(killer)!;
      return [{
        round: round.round, t_ms: e.t_ms, clock_s: this.clock(round.round, e.t_ms), live_ms: live, victim, killer, duelId: e.duel_id,
        weapon: e.weapon, distance_m: kill?.distance_m ?? null, alive: [(e.alive[mine] ?? 0) + 1, e.alive[theirs] ?? 0] as [number, number],
        first: e.first, traded: e.death?.traded ?? false, opening_ms: Math.max(live, opening),
      }];
    });
  }
}
