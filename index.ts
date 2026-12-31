/** The coach: which bad habits a match shows, the round that shows each best, and how to play it better. */
import type { ExplainedStep, SparedStep } from '@roost/match/types';
import { tips } from '@roost/match/measures';
import { Scene } from './scene';
import { apart, outgunned } from './guns';
import { judge } from './judge';
import * as R from './rules';
import { tipsFor } from './tips';
import type { CoachInput, Habit, JudgedDeath, Mistake, Review, Situation, Standard, Topic } from './types';

export type * from './types';

/** The habits, in the order the tree asks about them. */
const HABITS: Record<Mistake, { topic: Topic; title: string; goal: string }> = {
  off_guard: { topic: 'clearing', title: 'You get caught off guard', goal: 'Expect every angle: gun out, crosshair there first, team close.' },
  no_gun: { topic: 'fights', title: 'You get caught mid-reload or mid-util', goal: 'Reload and use util in cover.' },
  reset: { topic: 'fights', title: 'You don’t reset after a kill', goal: 'After a kill, get back to cover, then take a new angle.' },
  repeek: { topic: 'fights', title: 'You re-peek angles they already hold', goal: 'Once they’ve seen you, only peek again with a flash or a trade.' },
  wait: { topic: 'trading', title: 'You retake before your teammate is there', goal: 'On a retake, wait for the teammate who is seconds away.' },
  alone: { topic: 'trading', title: 'You peek alone', goal: 'Before you peek, check that someone can trade you.' },
  positioning: { topic: 'fights', title: 'You take double peeks you could avoid', goal: 'Stay next to cover, and back off when two of them swing.' },
  stayed: { topic: 'fights', title: 'You stay out after your sniper shot', goal: 'With a sniper, shoot, then step back into cover.' },
  range: { topic: 'fights', title: 'You fight at the wrong range for your gun', goal: 'Pick fights at the range your gun wins.' },
  dry_peek: { topic: 'utility', title: 'You dry peek with util ready', goal: 'Use a piece of util before you swing.' },
  movement: { topic: 'aim', title: 'You shoot while moving', goal: 'Stop fully, then take the first shot.' },
  spray: { topic: 'aim', title: 'You spray from too far away', goal: 'From far away, fire 2 or 3 bullets, then again.' },
  sound: { topic: 'clearing', title: 'You don’t aim where the steps lead', goal: 'When you hear steps, put your crosshair where they’ll come out.' },
  minimap: { topic: 'clearing', title: 'You miss enemies on your minimap', goal: 'Glance at your minimap before every peek.' },
  common: { topic: 'clearing', title: 'You need to know the common angles better', goal: 'Learn the common angles, and have your crosshair there first.' },
};
const isMistake = (ending: JudgedDeath['ending']): ending is Mistake => Object.hasOwn(HABITS, ending);

/** What to say about a death that isn't a bad habit. */
const STANDARD: Record<Standard, string> = {
  ability: 'Util or the spike killed you.',
  flashed: 'You were flashed. Turn away when you can.',
  unseen: 'They shot you without a clear view.',
  doubled: 'You got double peeked. That was their choice, not your mistake.',
  entry: 'A standard entry death.',
  aim_diff: 'Aim diff. Your crosshair was in the right place.',
  unusual: 'They were in an unusual spot.',
};

/** Two notes that go with any ending: what the team got from it, and going back to a spot they had an answer for. */
function notes({ facts, good, ending, use }: JudgedDeath): string {
  const again = facts.fight?.again;
  const answer = again?.ability ? `with ${again.ability}` : 'with two players';
  const phantom = ending === 'aim_diff' && facts.fight && outgunned(use.gun, facts.weapon, apart(facts.fight));
  return [phantom ? ` From here a Phantom needs two headshots, ${facts.weapon === 'Operator' || facts.weapon === 'Outlaw' ? 'an' : 'a'} ${facts.weapon} one.` : '', good ? ` Good job: ${lower(good)}` : '', again ? ` You’d already fought here in round ${again.round}, and this time they came ${answer}.` : ''].join('');
}
/** "3v4, no site hit yet. " */
const before = ({ team, enemies, now }: Situation) => `${team.filter(p => p.alive).length}v${enemies.filter(p => p.alive).length}${now ? `, ${lowerFirst(now)}` : ''}. `;
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const lower = (text: string) => /^(Your|A|The) /.test(text) ? text[0].toLowerCase() + text.slice(1) : text;

export function reviewMatch(input: CoachInput, playerId: string): Review {
  const scene = new Scene(input, playerId);
  const deaths = judge(input, scene, playerId);
  // Every death, also those without a killer, or the count wouldn't match the scoreboard's.
  const died = Math.max(deaths.length, input.report.players.find(p => p.player_id === playerId)?.deaths ?? 0);

  const shown = new Set<number>();
  /** The clearest of these deaths, from a round not shown yet when there is one. */
  const teach = (candidates: readonly JudgedDeath[]) => candidates.flatMap(death => {
    const { round, t_ms } = death.facts;
    const lesson = isMistake(death.ending) ? tipsFor(input, scene, playerId, death, death.ending) : null;
    if (!lesson) return [];
    const worth = (scene.lost(playerId, round) ? R.LOST_ROUND : 0) + (scene.deaths.some(d => d.t_ms === t_ms && d.victim === playerId && d.first) ? R.DIED_FIRST : 0)
      + 0.05 * lesson.better.length - (death.good ? R.HELPED : 0) - (shown.has(round) ? 1 : 0);
    return [{ ending: death.ending as Mistake, worth, better: lesson.better, example: { ...lesson.example, wrong: lesson.example.wrong + notes(death) } }];
  }).sort((a, b) => b.worth - a.worth || a.example.round - b.example.round);

  const found = (Object.keys(HABITS) as Mistake[])
    .map(kind => ({ kind, all: deaths.filter(d => d.ending === kind) }))
    .filter(({ all }) => all.length >= R.HABIT)
    .sort((a, b) => b.all.length - a.all.length || lost(b.all) - lost(a.all));
  function lost(all: readonly JudgedDeath[]): number { return all.filter(d => scene.lost(playerId, d.facts.round)).length; }

  const habits: Habit[] = [];
  for (const { kind, all } of found) {
    const lesson = habits.length < R.MOST_HABITS ? teach(all)[0] : undefined;
    if (!lesson) continue;
    const { round } = lesson.example;
    shown.add(round);
    const { topic, title, goal } = HABITS[kind];
    habits.push({
      id: kind, topic, title, count: { n: all.length, of: died, unit: 'deaths' },
      rounds: [round, ...all.map(d => d.facts.round).filter(r => r !== round)], example: lesson.example, better: lesson.better, goal,
    });
  }
  const clear = habits.length > 0;
  if (!clear) {
    for (const { ending, example, better } of teach(deaths).slice(0, R.MOST_COSTLIEST)) {
      const { topic, title, goal } = HABITS[ending];
      habits.push({ id: `round-${example.round}`, topic, title, count: null, rounds: [example.round], example, better, goal });
    }
  }
  return { playerId, clear, habits, good: praise(input, playerId, deaths) };
}

/** What there is to learn from each of a player's deaths, by its time, for the page that shows every round. */
export function explainDeaths(input: CoachInput, playerId: string): Map<number, ExplainedStep | SparedStep> {
  const scene = new Scene(input, playerId);
  return new Map(judge(input, scene, playerId).map((death): [number, ExplainedStep | SparedStep] => {
    const { ending, facts: { t_ms } } = death;
    const also = notes(death);
    if (!isMistake(ending)) return [t_ms, { cause: null, good: STANDARD[ending] + also }];
    const lesson = tipsFor(input, scene, playerId, death, ending);
    if (!lesson) return [t_ms, { cause: null, good: `${HABITS[ending].title}.${also}` }];
    const { example: { wrong, marks, situation, good }, better: [{ title, detail }] } = lesson;
    return [t_ms, { cause: ending, wrong: `${before(situation)}${wrong}${also}${good ? ` ${good}` : ''}`, instead: detail ? `${title}. ${detail}` : `${title}.`, marks }];
  }));
}

function praise(input: CoachInput, playerId: string, deaths: readonly JudgedDeath[]): Review['good'] {
  const entries = deaths.filter(d => d.entry);
  const paid = entries.filter(d => d.paid);
  if (paid.length >= R.GOOD_ENTRIES && paid.length / entries.length >= R.GOOD_ENTRY_SHARE) {
    return { title: 'Your entries pay off', detail: `${paid.length === entries.length ? `All ${paid.length}` : `${paid.length} of the ${entries.length}`} times you died going in, it got a kill or your team onto the site.`, round: paid[0].facts.round };
  }
  const best = tips(input.report, playerId).strengths[0];
  return best ? { title: best.title, detail: `${best.detail}.`, round: best.refs[0]?.round ?? null } : null;
}
