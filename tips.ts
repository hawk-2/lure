/** Turns one mistake in one death into its example and what to do instead, on the map of that round. */
import { PEEK_UTIL } from './abilities';
import { nextHit } from '@roost/match/plays';
import type { Death, Scene } from './scene';
import type { Cast, DeathFacts, Finding, FindingMark, Place, PlanMark } from '@roost/match/types';
import { apart, FIRES_AGAIN_MS, sprayed, stayedOut, wrongRange, type GunUse } from './guns';
import { utilLeft } from './judge';
import * as R from './rules';
import { callout, cornersAhead, otherWay, Stands, twoLevels, wayOf, wholeWay, type Corner } from './places';
import { foundOut, situationOf } from './situation';
import { avoidable } from './tree';
import { COMMON_ROUNDS, HELPER_M, SMOKE_FROM_M, STOOD_M, WORTH_WAITING_S } from './rules';
import type { CoachInput, Example, JudgedDeath, Mistake, Tip } from './types';

const LEAD_MS = 5000;
const AFTER_MS = 1500;
/** Fastest a player runs, with the knife out. */
const RUN_MPS = 6.75;
const NEAR_M = 15;
/** Further than this, falling back to a teammate takes too long to be a plan. */
const REACH_M = 40;
const SNIPERS = new Set(['Operator', 'Outlaw', 'Marshal', 'Tour de Force']);
const NOT_GUNS = new Set(['Melee', 'Spike', 'Ability']);

/** Smokes that can go where the caster points, how many a round, and their size in metres: the game's published ones. */
const SMOKERS: Record<string, { name: string; slot: Cast['slot']; radius_m: number; each: number }> = {
  Astra: { name: 'Nebula', slot: 'E', radius_m: 4.75, each: 2 }, Brimstone: { name: 'Sky Smoke', slot: 'E', radius_m: 4.15, each: 3 },
  Clove: { name: 'Ruse', slot: 'E', radius_m: 4, each: 2 }, Harbor: { name: 'Cove', slot: 'E', radius_m: 4.6, each: 1 },
  Jett: { name: 'Cloudburst', slot: 'C', radius_m: 3.35, each: 2 }, Miks: { name: 'Waveform', slot: 'E', radius_m: 4.72, each: 2 },
  Omen: { name: 'Dark Cover', slot: 'E', radius_m: 4.1, each: 2 }, Viper: { name: 'Poison Cloud', slot: 'Q', radius_m: 4.5, each: 1 },
};

const m = (metres: number) => `${Math.max(1, Math.round(metres))} m`;
const an = (word: string) => `${/^([AEIOU]|8|11 |18 )/.test(word) ? 'an' : 'a'} ${word}`;
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** The way a sentence is printed. */
const said = (text: string) => upper(text).replace(/'/g, '’');
const list = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const metres = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) / 100;
const flat = ({ x, y }: Place): Place => ({ x, y });

/** Everything the tips look at for one death. */
class Moment {
  readonly foe: string;
  readonly open: number;
  readonly from: Place | null;
  readonly to: Place | null;
  readonly attack: boolean;
  readonly near: { id: string; m: number } | undefined;
  readonly stands: Stands;
  /** Where the killer was, by name. Null when no named spot is close. */
  readonly spot: string | null;
  readonly order: { name: string; at: Place }[];
  readonly ahead: Corner[];
  readonly way: ReturnType<typeof wayOf>;

  constructor(readonly input: CoachInput, readonly scene: Scene, readonly me: string, readonly death: Death, readonly facts: DeathFacts, readonly use: GunUse) {
    this.foe = scene.name(death.killer);
    this.open = death.opening_ms;
    this.from = scene.at(me, this.open);
    this.to = scene.at(death.killer, this.open) ?? scene.at(death.killer, death.t_ms);
    this.attack = scene.side(me, death.round) === 'attack';
    this.near = scene.matesNear(me, death.round, this.open)[0];
    this.stands = new Stands(scene, me, death.round, input.clearing);
    const steps = (this.finding('clear_order')?.marks ?? []).flatMap(mark => mark.type === 'step' ? [mark] : []).sort((a, b) => a.order - b.order);
    this.order = steps.map(step => ({ name: callout(input.clearing, step.name), at: flat(step.at) }));
    this.spot = this.order.at(-1)?.name ?? this.closestSpot();
    // Only attackers before the plant walk the ways in.
    this.way = this.attack && !scene.planted(death.round, this.open) ? wayOf(input.clearing, this.from, scene.at(me, this.open - 3000)) : null;
    this.ahead = this.way && input.clearing ? cornersAhead(input.clearing, this.way, this.stands) : [];
  }

  finding(kind: string): Finding | undefined { return this.scene.findings(this.me, this.death.duelId, kind)[0]; }
  get range(): number { return this.death.distance_m ?? 0; }
  /** On the move as the two came into view, so it was the player's peek. */
  get peeked(): boolean { return this.facts.fight?.stepped ?? (this.scene.moved(this.me, this.open - 1000, this.open) ?? 0) >= 1.5; }
  /** "the angle" when it has no name. */
  get angle(): string { return this.spot ?? 'the angle'; }
  /** Cover the player had shortly before: where they were a moment before being seen, if that was somewhere else. */
  get cover(): PlanMark[] {
    const at = this.scene.at(this.me, this.open - 1000);
    return at && this.from && metres(at, this.from) >= 1 && metres(at, this.from) <= 8 ? [{ type: 'stand', at, name: 'Hold here' }] : [];
  }
  get line(): PlanMark[] { return this.from && this.to ? [{ type: 'line', from: this.from, to: this.to, state: 'unchecked', player_id: null }] : []; }
  get stood(): FindingMark[] { return [...this.scene.spotMark(this.me, this.open, 'stood'), ...this.scene.spotMark(this.death.killer, this.open, 'enemy')]; }

  private closestSpot(): string | null {
    const { clearing } = this.input;
    if (!clearing || !this.to || twoLevels(clearing, this.to)) return null;
    const close = clearing.spots.map(x => ({ x, m: metres({ x: x.at[0], y: x.at[1] }, this.to!) })).filter(x => x.m <= STOOD_M).sort((a, b) => a.m - b.m)[0];
    return close?.x.name ?? null;
  }
}

/** The gun the player had that round, whether or not it was in their hands. */
function gunOf({ facts, input, me }: Moment): string | null {
  const bought = input.insights?.economy?.find(e => e.round === facts.round)?.players.find(p => p.player_id === me);
  const held = facts.item && !NOT_GUNS.has(facts.item) ? facts.item : null;
  return held ?? facts.first_shot?.weapon ?? bought?.primary ?? bought?.sidearm ?? null;
}

/** What an ability's effect is worth, by the word for it. */
const LEFT: Record<string, string> = {
  blinded: "A blinded enemy can't shoot back.", concussed: 'A concussed enemy misses.', slowed: "A slowed enemy can't dodge.",
  stuck: "A stuck enemy can't dodge.", revealed: "You'll know where to aim.",
};

type Maker = (at: Moment) => Tip | null;
const tip = (at: Moment, kind: Tip['kind'], title: string, detail: string | null, marks: PlanMark[], t = at.open): Tip => ({ kind, title: said(title), detail: detail && said(detail), t_ms: Math.round(t), marks });
const often = ({ count, of }: { count: number; of: number }) => `${count} of ${of} rounds`;
/** A spot nobody used this match is still one to clear, so it's shown without a count. */
const corner = (c: Corner, order: number | null): PlanMark => ({ type: 'common', at: c.at, name: c.name, order, seen: c.seen?.count ? c.seen : null });

const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** Every spot on the way in, in the order to clear them: the one that held the enemy is only one of them. */
const clearWay: Maker = at => {
  const { clearing } = at.input;
  if (!at.way || !clearing || !at.to || !at.spot) return null;
  const { way } = at.way;
  const { corners, found } = wholeWay(clearing, at.way, at.stands, { name: at.spot, at: at.to });
  const { name, seen } = corners[found];
  const place = found ? `${name} comes ${NTH[found] ?? 'last'}, after ${corners[found - 1].name}.` : `${name} comes first.`;
  return tip(at, 'preaim', `Clear ${way.name} in this order`, `${place}${seen && seen.count >= COMMON_ROUNDS ? ` Enemies stood there in ${often(seen)}.` : ''}`,
    [{ type: 'path', points: way.path.map(([x, y]) => ({ x, y })), state: 'teammate' }, ...corners.map((c, i) => corner(c, i + 1))]);
};

/** The corners to clear from here, in order, ending on the one that held the enemy. On a way in, all of them. */
const preAim: Maker = at => {
  const whole = clearWay(at);
  if (whole) return whole;
  if (!at.to || !at.from || !at.spot) return null;
  const steps = at.order.length ? at.order : [{ name: at.spot, at: at.to }];
  const corners = steps.map(step => ({ ...step, seen: at.stands.near(step.at) }));
  const last = corners.at(-1)!;
  const first = corners.slice(0, -1).map(c => c.name).filter((name, i, all) => name !== last.name && all.indexOf(name) === i);
  const seen = last.seen && last.seen.count >= COMMON_ROUNDS ? `Enemies stood there in ${often(last.seen)}.` : null;
  return tip(at, 'preaim', `${at.peeked || at.attack ? 'Pre-aim' : 'Hold your crosshair on'} ${last.name}${at.peeked ? ' before you swing' : ''}`,
    first.length ? `Clear ${list(first)} first, then put your crosshair on ${last.name}.` : seen ?? (at.use.gun === 'Operator' ? 'Aim at the chest: one body shot kills.' : 'Crosshair at head height, so you only have to click.'),
    [...at.line, ...corners.map((c, i) => corner(c, i + 1))]);
};

/** Other places enemies used on this way in. */
const common: Maker = at => {
  // The whole way in is on the map already.
  if (at.way && at.spot) return null;
  const named = new Set(at.order.map(o => o.name));
  const spots = at.ahead.filter(c => c.seen && c.seen.count >= COMMON_ROUNDS && !named.has(c.name) && c.name !== at.spot).sort((a, b) => b.seen!.count - a.seen!.count).slice(0, 2);
  if (!spots.length) return null;
  const [top, next] = spots;
  return tip(at, 'common', `Expect someone at ${top.name}`,
    `Enemies stood there in ${often(top.seen!)}${next ? `, and at ${next.name} in ${next.seen!.count}` : ''}.`, spots.map(c => corner(c, null)));
};

/** An angle nobody was ready for: where to aim, and everyone on the team who was alive. */
const expect: Maker = at => {
  if (!at.to) return null;
  const { scene, near } = at;
  const mates = scene.matesNear(at.me, at.facts.round, at.open).flatMap(({ id }) => scene.spotMark(id, at.open, 'seen'));
  const closest = near ? ` ${upper(scene.name(near.id))} was closest, ${m(near.m)} away.` : '';
  return tip(at, 'expect', near ? 'Expect the angle, play with your team' : 'Expect the angle', `Gun out, crosshair at head height on ${at.angle}.${closest}`, [...at.line, ...mates]);
};
/** That same angle, peeked well. Nobody peeks with a sniper this way, and into one only after it has fired. */
const showPeek: Maker = at => {
  const gun = gunOf(at);
  const { fight, weapon } = at.facts;
  if (!fight?.peek || !gun || SNIPERS.has(gun)) return null;
  const { from, to, edge } = fight.peek;
  const again_ms = weapon ? FIRES_AGAIN_MS[weapon] : undefined;
  if (again_ms && !edge) return null;
  const bait = weapon && again_ms && edge ? { weapon, again_ms, edge } : null;
  const made = tip(at, 'demo', 'Play it like this', bait ? `Show a shoulder so they fire, then swing before ${an(bait.weapon)} can fire again.` : 'Crosshair where their head will be. Swing out, stop, shoot.', [{ type: 'path', points: [flat(from), flat(to)], state: 'teammate' }, ...at.line]);
  return { ...made, demo: { from, to, seen_ms: fight.seen_ms, gun, ...(bait && { bait }) } };
};

/** Smokes of the player's own team that could still have gone up. Whether one was bought or recharged isn't in the replay. */
const smoke: Maker = at => {
  const { scene, me, death } = at;
  if (!at.to || !at.from || at.range < SMOKE_FROM_M) return null;
  const casters = [me, ...scene.mates(me).filter(id => scene.alive(id, death.round, at.open))].flatMap(id => {
    const has = SMOKERS[scene.agent(id)];
    if (!has || scene.casts(id, death.round, at.open).filter(c => c.slot === has.slot).length >= has.each) return [];
    // Jett and Viper throw theirs, so only from close by.
    if (id !== me && (has.name === 'Cloudburst' || has.name === 'Poison Cloud') && (scene.apart(id, me, at.open) ?? 99) > HELPER_M) return [];
    return [{ id, has }];
  });
  const caster = casters[0];
  if (!caster) return null;
  const own = caster.id === me;
  const mark: PlanMark = { type: 'smoke', at: at.to, radius: Math.round(caster.has.radius_m * 100) };
  return tip(at, 'smoke', own ? `Smoke ${at.angle} before you swing` : `Ask for a smoke on ${at.angle}`,
    own ? `${caster.has.name} there takes away this ${m(at.range)} line.` : `${upper(scene.name(caster.id))} plays ${caster.has.name}. There, it takes away this ${m(at.range)} line.`, [mark, ...at.line]);
};

/** One side closed off, when the team had seen both enemies on different sides and still had a smoke. */
const splitSmoke: Maker = at => {
  const { scene, me, facts: { fight, charges }, from } = at;
  const other = fight?.others_watching.find(o => o.last_seen);
  if (!fight?.last_seen || !other?.last_seen || !from) return null;
  const way = (to: Place) => Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
  const sides = Math.abs(((way(fight.last_seen.at) - way(other.last_seen.at) + 540) % 360) - 180);
  if (sides < R.TWO_SIDES_DEG) return null;
  const caster = [{ player_id: me, charges }, ...(fight.mates ?? [])].flatMap(({ player_id: id, charges: left }) => {
    const has = SMOKERS[scene.agent(id)];
    return has && left && left.passive !== 0 && (left[has.slot] ?? left.passive ?? 0) > 0 ? [{ id, has }] : [];
  })[0];
  if (!caster) return null;
  const spots: PlanMark[] = [[at.death.killer, fight.last_seen.at] as const, [other.player_id, other.last_seen.at] as const].map(([id, place]) => ({ type: 'spot', at: flat(place), state: 'seen', player_id: id }));
  const own = caster.id === me;
  const [first, second] = [fight.last_seen.out, other.last_seen.out];
  const where = second ?? other.last_seen.at;
  const sidesSeen = `Your team had seen ${at.foe} and ${scene.name(other.player_id)} on different sides.`;
  // From two sides into the same doorway: one smoke there holds up both.
  const both = !!first && !!second && metres(first, second) <= caster.has.radius_m;
  return tip(at, 'smoke', both ? own ? 'Smoke their way in' : `Ask ${scene.name(caster.id)} to smoke their way in` : own ? 'Smoke one side, hold the other' : `Ask ${scene.name(caster.id)} to smoke one side`,
    `${sidesSeen} ${both ? 'Both came out here, so a smoke delays the push.' : 'A smoke delays one push and leaves you one angle to hold.'}`,
    [{ type: 'smoke', at: flat(where), radius: Math.round(caster.has.radius_m * 100) }, ...spots]);
};

/** Something to throw first: one of the abilities the player still had, or a teammate's flash close by. */
const util: Maker = at => {
  const { scene, me, facts } = at;
  const own = utilLeft(facts, scene.agent(me)).find(x => !x.use.startsWith('smoke'));
  if (own) return tip(at, 'flash', `Lead with ${own.name}, then swing`, `You still had it: ${own.use}. ${LEFT[own.does ?? ''] ?? 'Then swing.'}`, at.line);
  const flash = (id: string) => PEEK_UTIL[scene.agent(id)]?.find(x => x.does === 'blinded');
  const ready = (id: string) => {
    const has = flash(id);
    return !!has && !scene.casts(id, facts.round, at.open).some(c => c.slot === has.slot);
  };
  const helper = scene.matesNear(me, facts.round, at.open).find(x => x.m <= HELPER_M && ready(x.id));
  if (!helper) return null;
  return tip(at, 'flash', `Ask for a flash, then swing`, `${upper(scene.name(helper.id))} was ${m(helper.m)} away and plays ${flash(helper.id)!.name}.`, [...at.line, ...scene.spotMark(helper.id, at.open, 'better')]);
};

/** On their own before the plant, with too few left to give a kill away. */
const splitOff = ({ attack, scene, facts, death, open, near }: Moment): boolean => attack && !scene.planted(death.round, open)
  && facts.mates_alive > 0 && facts.mates_alive + 1 < R.LURK_ALIVE && !!near && near.m > NEAR_M;
const regroup: Maker = at => {
  if (!splitOff(at)) return null;
  const { scene, facts, death } = at;
  const next = nextHit(scene.play(death.round), death.t_ms);
  const later = next?.site ? ` They hit ${next.site} ${Math.max(1, Math.round((next.from_ms - death.t_ms) / 1000))} s after you died.` : '';
  return tip(at, 'spacing', `With ${facts.mates_alive + 1} left, stay with your team`, `Only lurk while they’re hitting a site.${later}`,
    scene.matesNear(at.me, death.round, at.open).flatMap(({ id }) => scene.spotMark(id, at.open, 'better')));
};
/** Holding back until a teammate is close enough to trade. */
const spacing: Maker = at => {
  const { near, scene } = at;
  if (!near) return null;
  const name = scene.name(near.id);
  // Close as the crow flies, but a long way round.
  const walk = at.facts.fight?.mate_walk_s ?? null;
  if (near.m <= NEAR_M) {
    return walk !== null && walk > R.TRADE_S && at.facts.fight?.mate_id === near.id
      ? tip(at, 'spacing', 'Peek where a teammate can reach you', `${upper(name)} was ${m(near.m)} away, but ${Math.ceil(walk)} s on foot.`, [...at.cover, ...scene.spotMark(near.id, at.open, 'better')]) : null;
  }
  const wait = Math.ceil((near.m - NEAR_M / 2) / RUN_MPS);
  const marks = [...at.cover, ...scene.spotMark(near.id, at.open, 'better')];
  // Before the plant attackers have to go somewhere, and after it defenders do.
  if (at.attack !== scene.planted(at.death.round, at.open)) {
    return wait <= WORTH_WAITING_S ? tip(at, 'spacing', `Wait ${wait} s for ${name}`, `They were ${m(Math.ceil(near.m))} away. Close enough to trade is under ${NEAR_M} m.`, marks)
      : tip(at, 'spacing', 'Move with a teammate, not ahead', `${upper(name)} was closest, ${m(near.m)} away. Stay under ${NEAR_M} m, so they can trade you.`, marks);
  }
  if (near.m > REACH_M) return tip(at, 'spacing', 'Stay hidden while nobody can trade', `${upper(name)} was closest, ${m(near.m)} away.`, at.cover);
  return tip(at, 'spacing', 'Fall back toward your team', `${upper(name)} was closest, ${m(Math.ceil(near.m))} away. Give up space and fight where they can trade.`, marks);
};

/** Swinging with a teammate who was close already. */
const together: Maker = at => {
  const { near, scene } = at;
  if (!near || near.m > NEAR_M) return null;
  return tip(at, 'trade', `Swing together with ${scene.name(near.id)}`, `They were ${m(near.m)} away. Two of you at once splits the enemy's aim.`, scene.spotMark(near.id, at.open, 'better'));
};

const othersAt = ({ scene, facts, open }: Moment) => facts.fight?.others_watching.flatMap(o => scene.spotMark(o.player_id, open, 'enemy')) ?? [];
/** A place close by that only one enemy could see, or leaving when there was time to. */
const oneAngle: Maker = at => {
  const { fight } = at.facts;
  const cover: PlanMark[] = fight?.double?.cover_at ? [{ type: 'stand', at: flat(fight.double.cover_at), name: 'Cover' }] : [];
  if (fight && avoidable(fight) === 'stayed') return tip(at, 'position', 'Back off when two of them swing', 'Get out of sight, then fight them one at a time.', [...cover, ...at.stood.slice(1), ...othersAt(at)]);
  const gun = at.facts.item;
  const single = gun && SINGLE_SHOT.has(gun) ? ` Shoot, then step back into cover before the next one.` : '';
  const f = at.finding('crossfire');
  const better = f?.marks.find(mark => mark.type === 'spot' && mark.state === 'better');
  if (!f || better?.type !== 'spot') {
    return tip(at, 'position', single ? `Hold next to cover with ${an(gun!)}` : 'Hold next to cover', `Stand where one step hides you.${single}`, [...cover, ...at.stood, ...othersAt(at)]);
  }
  return tip(at, 'position', 'Fight from here instead', `${m(f.numbers.better_m)} away, only one of them sees you.${single}`,
    [{ type: 'stand', at: flat(better.at), name: 'Stand here' }, ...f.marks.filter(mark => mark.type === 'spot' && mark.state === 'enemy')]);
};

/** Another way into the same site, or another spot to hold. */
const elsewhere: Maker = at => {
  const { clearing } = at.input;
  if (!clearing || !at.from) return null;
  const other = at.way && otherWay(clearing, at.way.way);
  if (other) return tip(at, 'position', `Come in through ${other.name} next time`, 'A new angle every round keeps them from pre-aiming you.', [{ type: 'path', points: other.path.map(([x, y]) => ({ x, y })), state: 'teammate' }]);
  if (at.attack && !at.scene.planted(at.death.round, at.open)) return null;
  const spot = clearing.spots.filter(x => x.common && !twoLevels(clearing, { x: x.at[0], y: x.at[1] })).map(x => ({ x, m: metres({ x: x.at[0], y: x.at[1] }, at.from!) })).filter(x => x.m >= 5 && x.m <= 15).sort((a, b) => a.m - b.m)[0];
  return spot ? tip(at, 'position', `Hold ${spot.x.name} next time`, `It's ${m(spot.m)} away. Change your spot every round, so they can't pre-aim it.`, [{ type: 'stand', at: { x: spot.x.at[0], y: spot.x.at[1] }, name: spot.x.name }]) : null;
};

/** Not taking the duel at all. */
const hold: Maker = at => {
  const planted = at.scene.planted(at.death.round, at.open);
  if (planted && !at.attack) return at.near ? tip(at, 'hold', 'Retake together, not one by one', `${upper(at.scene.name(at.near.id))} was ${m(at.near.m)} away.`, [...at.cover, ...at.scene.spotMark(at.near.id, at.open, 'better')]) : null;
  if (!at.attack || planted) return tip(at, 'hold', 'Hold from cover, let them come', planted ? 'The spike is down, so they have to peek you.' : 'The clock is on your side, so they have to peek you.', at.cover);
  return tip(at, 'hold', 'Stay behind cover, keep the numbers', 'A player up, make them take the risky peek.', at.cover);
};

/** Getting a sniper to shoot first. */
const sniper: Maker = at => {
  const { weapon } = at.death;
  if (!weapon || !SNIPERS.has(weapon)) return null;
  return tip(at, 'fight', 'Jiggle peek to bait the shot', weapon === 'Outlaw' ? 'It holds two shells. Swing while they reload.' : `Swing right after ${an(weapon)} fires, before the next shot.`, [...at.cover, ...at.line]);
};

const stop: Maker = at => {
  const shot = at.facts.first_shot;
  return shot?.speed_mps ? tip(at, 'aim', 'Counter-strafe, then shoot', `You were moving at ${shot.speed_mps.toFixed(1)} m/s on your first shot.`, at.line, shot.t_ms) : null;
};

/** Swapping, reloading and using abilities out of sight. */
const readyFirst: Maker = at => {
  return tip(at, 'hold', at.facts.gun === 'none' ? 'Use util from cover' : 'Reload in cover', 'Peek again once your gun is up and loaded.', at.cover);
};
const reset: Maker = at => {
  const kill = at.facts.own_kill;
  return kill && tip(at, 'hold', 'Get back to cover after a kill', 'They know where you just shot from. Then swing from a new angle.', at.cover);
};
/** Peeking somebody who already knows. */
const answered: Maker = at => tip(at, 'trade', 'Only go back with a flash or trade', 'Without one, let them come to you.', at.cover);
/** On a retake with a teammate seconds away. */
const waitFor: Maker = at => {
  const { fight } = at.facts;
  if (!fight?.mate_id || fight.mate_walk_s === null) return null;
  return tip(at, 'spacing', `Wait ${Math.max(1, Math.ceil(fight.mate_walk_s))} s for ${at.scene.name(fight.mate_id)}`, 'Then swing together, so they can trade you.', [...at.cover, ...at.scene.spotMark(fight.mate_id, at.open, 'better')]);
};
const steps: Maker = at => at.facts.fight ? tip(at, 'aim', 'Aim where the steps lead', `You could hear them for ${at.facts.fight.heard_s.toFixed(1)} s. Your crosshair was ${Math.round(at.facts.fight.off_deg)}° off.`, at.line) : null;
const glance: Maker = at => {
  const ago = at.facts.fight?.team_saw_s;
  return ago != null ? tip(at, 'timing', 'Glance at your minimap before you peek', `They were on it ${ago.toFixed(1)} s before you met.`, at.line) : null;
};

/** A sniper is slow to fire again, so the shot is over once it's fired. */
const stepBack: Maker = at => {
  const shot = stayedOut(at.use, at.facts.t_ms);
  if (!shot) return null;
  return tip(at, 'hold', 'Shoot, then step back into cover', shot.weapon === 'Operator' ? 'An Operator needs 1.7 s before it can fire again.' : 'Peek again once you can fire.', at.cover, shot.t_ms);
};
/** Taking the fight where the gun is at its best. */
const rightRange: Maker = at => {
  const { fight, weapon } = at.facts;
  const { gun } = at.use;
  const wrong = fight && wrongRange(gun, weapon, apart(fight));
  if (!wrong || !gun || !weapon) return null;
  return wrong.kind === 'far'
    ? tip(at, 'position', at.attack && !at.scene.planted(at.facts.round, at.open) ? `Get closer first with ${an(gun)}` : `Make them come close to your ${gun}`, `Past ${m(wrong.limit_m)} it does less damage.`, [...at.cover, ...at.line])
    : tip(at, 'position', `Fight from further back with ${an(gun)}`, `Under ${m(wrong.limit_m)}, ${an(weapon)} fires again before you can.`, [...at.cover, ...at.line]);
};
const burst: Maker = at => {
  const long = sprayed(at.use);
  return long && tip(at, 'aim', 'Fire 2 or 3 bullets, strafe, repeat', `Past ${m(R.SPRAY_M)}, short bursts with ${an(long.gun)} hit more than a long spray.`, at.line);
};

const RECIPES: Record<Mistake, Maker[]> = {
  off_guard: [expect, showPeek],
  no_gun: [readyFirst, spacing],
  reset: [reset, elsewhere, together],
  repeek: [answered, sniper, util, elsewhere],
  wait: [waitFor, hold],
  alone: [at => regroup(at) ?? spacing(at), preAim, common],
  positioning: [oneAngle, splitSmoke, together],
  stayed: [stepBack, elsewhere],
  range: [rightRange, smoke, together],
  dry_peek: [util, smoke, preAim, together],
  movement: [stop, preAim],
  spray: [burst],
  sound: [steps, preAim],
  minimap: [glance, preAim],
  common: [preAim, common, util],
};
/** What the first tip has to be for the mistake to be worth showing. */
const NEEDS: Partial<Record<Mistake, Tip['kind']>> = { wait: 'spacing', alone: 'spacing', movement: 'aim', spray: 'aim', stayed: 'hold', range: 'position', common: 'preaim' };

const NO_GUN: Record<string, string> = {
  reloading: 'You were reloading when they hit you.',
  empty: 'Your magazine was empty when they hit you.', none: 'You didn’t have your gun out when they hit you.',
};

/** Fires one bullet, then takes over a second for the next. */
const SINGLE_SHOT = new Set(['Operator', 'Marshal', 'Tour de Force']);

function wrong(at: Moment, mistake: Mistake): string {
  const { foe, scene, facts, death } = at;
  const { fight, own_kill: kill } = facts;
  switch (mistake) {
    case 'off_guard': {
      if (facts.gun === 'none') return `Your knife was out when ${foe} hit you.`;
      if (facts.gun === 'drawing') return `Your gun wasn’t up yet when ${foe} hit you.`;
      const heard = (fight?.heard_s ?? 0) >= R.HEARD_S ? ' You could hear their steps.' : '';
      return `${upper(foe)} walked out at you, and your crosshair was ${Math.round(fight?.off_deg ?? 0)}° off.${heard}`;
    }
    case 'no_gun': return facts.item === 'Spike' ? 'You had the spike in your hands when they hit you.' : NO_GUN[facts.gun ?? 'none'];
    case 'reset': return `You got a kill, stayed there, and died ${(kill?.ago_s ?? 0).toFixed(1)} s later.`;
    case 'repeek': return fight?.same_angle ? `You re-peeked an angle where ${foe} had already seen you.` : `You peeked ${an(death.weapon ?? 'sniper')} your team already knew about.`;
    case 'wait': return `You retook alone, with ${fight?.mate_id ? scene.name(fight.mate_id) : 'a teammate'} ${Math.max(1, Math.ceil(fight?.mate_walk_s ?? 0))} s away.`;
    case 'alone': return splitOff(at) ? `You were on your own, ${m(at.near!.m)} from ${scene.name(at.near!.id)}. Nobody could trade you.` : 'You peeked alone. Nobody was close enough to trade you.';
    case 'positioning': {
      const names = [foe, ...(fight?.others_watching ?? []).map(o => scene.name(o.player_id))];
      const single = facts.item && SINGLE_SHOT.has(facts.item) ? `, with ${an(facts.item)}, which fires one shot at a time` : '';
      const left = fight && avoidable(fight) === 'stayed' ? `You had ${(fight.double?.before_hit_s ?? 0).toFixed(1)} s to get out of sight, but stayed` : `Nowhere close by hid you from ${names.length > 2 ? 'all of them' : 'both'}`;
      return `${upper(list(names))} ${names.length > 2 ? 'could all shoot you' : 'double peeked you'}${single}. ${left}.`;
    }
    case 'stayed': {
      const shot = stayedOut(at.use, facts.t_ms);
      return `You fired your ${shot?.weapon ?? 'sniper'}, stayed there, and died ${((facts.t_ms - (shot?.t_ms ?? facts.t_ms)) / 1000).toFixed(1)} s later.`;
    }
    case 'range': return `You peeked ${an(death.weapon ?? 'rifle')} from ${m(fight ? apart(fight) : at.range)} with ${an(at.use.gun ?? 'gun')}.`;
    case 'spray': {
      const long = sprayed(at.use);
      return `You fired ${long?.bullets ?? 'too many'} bullets in a row from ${m(long?.distance_m ?? at.range)}.`;
    }
    case 'dry_peek': return `You dry peeked with ${list(utilLeft(facts, scene.agent(at.me)).map(x => x.name))} ready.`;
    case 'movement': return 'You were still moving on your first shot.';
    case 'sound': return `You could hear ${foe} coming, but your crosshair was somewhere else.`;
    case 'minimap': return `${upper(foe)} was on your minimap, but your crosshair was somewhere else.`;
    case 'common': return at.way && at.spot ? `Your crosshair wasn’t on ${at.spot}, a common spot on the way in from ${at.way.way.name}.` : `Your crosshair wasn’t on ${at.spot ?? 'the spot'}, a common spot.`;
  }
}

/** The example and what to do instead, or null when there's nothing concrete to teach here. */
export function tipsFor(input: CoachInput, scene: Scene, me: string, judged: JudgedDeath, mistake: Mistake): { example: Example; better: Tip[] } | null {
  const { facts } = judged;
  const death = scene.deathIn(me, facts.duel_id, facts.round, facts.t_ms);
  if (!death) return null;
  const at = new Moment(input, scene, me, death, facts, judged.use);
  if (!at.from || !at.to) return null;
  const better: Tip[] = [];
  for (const make of RECIPES[mistake]) {
    const made = make(at);
    // A smoke blocks the very angle, so aiming at it is for when there's none.
    if (made?.kind === 'preaim' && made.detail && better.some(b => b.kind === 'smoke')) made.detail = `No smoke? ${made.detail}`;
    if (made && !better.some(b => b.kind === made.kind)) better.push(made);
    if (!better.length && NEEDS[mistake]) return null;
  }
  if (!better.length) return null;
  const t = better[0].kind === 'aim' ? Math.min(better[0].t_ms, death.t_ms) : at.open;
  const weapon = death.weapon ? ` with ${death.weapon === 'Melee' ? 'a knife' : an(death.weapon)}` : '';
  const range = death.distance_m !== null && death.weapon !== 'Melee' ? ` from ${m(death.distance_m)}` : '';
  const helper = mistake === 'off_guard' ? undefined : better.flatMap(b => b.marks).find(mark => mark.type === 'spot' && mark.state === 'better' && mark.player_id && mark.player_id !== me);
  const third = helper?.type === 'spot' ? helper.player_id : null;
  return {
    example: {
      round: death.round, from_ms: Math.round(Math.max(Math.min(death.live_ms, t), t - LEAD_MS)), t_ms: Math.round(t), until_ms: Math.round(death.t_ms + AFTER_MS),
      duelId: death.duelId, otherId: death.killer, ids: [me, death.killer, ...(third ? [third] : [])], play: scene.playLine(death.round, at.open),
      what: mistake === 'common' && at.way && at.spot ? `You came in from ${at.way.way.name}, and ${at.foe} was at ${at.spot}.` : `${upper(at.foe)} killed you${weapon}${range}${at.spot ? `, from ${at.spot}` : ''}.`.replace(`${range}, from`, range ? `${range}, at` : ', from'),
      situation: situationOf(input, scene, me, death), good: foundOut(input, scene, me, facts, death),
      wrong: said(wrong(at, mistake)), marks: at.finding('crossfire') && mistake === 'positioning' ? at.finding('crossfire')!.marks : at.stood,
    },
    better: better.slice(0, 3),
  };
}
