/**
 * The basic abilities each agent can put into a fight before peeking, the usual one first. What each does is from
 * the game's official wiki. Traps, heals, dashes and teleports aren't here: they don't open an angle.
 */
import type { AbilitySlot } from '@roost/match/types';

export interface Opener {
  slot: AbilitySlot; name: string;
  /** What to do with it, after "First," or on its own. */
  use: string;
  /** What it leaves an enemy, where that's one word. */
  does?: string;
}
const on = (slot: AbilitySlot, name: string, use: string, does?: string): Opener => ({ slot, name, use, does });

export const PEEK_UTIL: Record<string, Opener[]> = {
  Astra: [on('Q', 'Nova Pulse', 'set it off on the angle', 'concussed'), on('E', 'Nebula', 'smoke the angle'), on('C', 'Gravity Well', 'set it off on the angle')],
  Breach: [on('Q', 'Flashpoint', 'fire it through the wall', 'blinded'), on('E', 'Fault Line', 'send it through the angle', 'concussed'), on('C', 'Aftershock', 'fire it through the wall at the angle')],
  Brimstone: [on('E', 'Sky Smoke', 'smoke the angle'), on('Q', 'Incendiary', 'fire it at the angle')],
  Clove: [on('Q', 'Meddle', 'throw it at the angle'), on('E', 'Ruse', 'smoke the angle')],
  Cypher: [on('Q', 'Cyber Cage', 'cage the angle')],
  Deadlock: [on('E', 'GravNet', 'throw it at the angle', 'stuck')],
  Fade: [on('E', 'Haunt', 'throw it to reveal the angle', 'revealed'), on('C', 'Prowler', 'send it into the angle'), on('Q', 'Seize', 'throw it at the angle', 'stuck')],
  Gekko: [on('E', 'Dizzy', 'throw it over the angle', 'blinded'), on('Q', 'Wingman', 'send him into the angle', 'concussed'), on('C', 'Mosh Pit', 'throw it at the angle')],
  Harbor: [on('E', 'Cove', 'block the angle with it'), on('C', 'Storm Surge', 'throw it at the angle', 'slowed'), on('Q', 'High Tide', 'block the angle with it')],
  Hush: [on('Q', 'Flashbulb', 'throw it at the angle', 'blinded'), on('E', 'Displacement', 'throw it at the angle')],
  Iso: [on('Q', 'Undercut', 'throw it at the angle'), on('C', 'Contingency', 'push it out ahead of you')],
  Jett: [on('C', 'Cloudburst', 'smoke the angle')],
  'KAY/O': [on('Q', 'FLASH/drive', 'throw it round the corner', 'blinded'), on('E', 'ZERO/point', 'throw it at the angle'), on('C', 'FRAG/ment', 'throw it at the angle')],
  Miks: [on('C', 'M-pulse', 'throw it at the angle', 'concussed'), on('E', 'Waveform', 'smoke the angle')],
  Neon: [on('Q', 'Relay Bolt', 'bounce it onto the angle', 'concussed'), on('C', 'Fast Lane', 'wall off the angle')],
  Omen: [on('Q', 'Paranoia', 'send it through the angle', 'blinded'), on('E', 'Dark Cover', 'smoke the angle')],
  Phoenix: [on('E', 'Curveball', 'curve it round the corner', 'blinded'), on('Q', 'Hot Hands', 'throw it at the angle'), on('C', 'Blaze', 'wall off the angle')],
  Raze: [on('E', 'Paint Shells', 'throw it at the angle'), on('C', 'Boom Bot', 'send it into the angle')],
  Reyna: [on('C', 'Leer', 'put it over the angle', 'blinded')],
  Sage: [on('Q', 'Slow Orb', 'throw it at the angle', 'slowed')],
  Skye: [on('E', 'Guiding Light', 'send it round the corner', 'blinded'), on('Q', 'Trailblazer', 'send it into the angle', 'concussed')],
  Sova: [on('E', 'Recon Bolt', 'shoot it at the angle', 'revealed'), on('C', 'Owl Drone', 'fly it into the angle', 'revealed'), on('Q', 'Shock Bolt', 'shoot it at the angle')],
  Tejo: [on('Q', 'Special Delivery', 'fire it at the angle', 'concussed'), on('C', 'Stealth Drone', 'send it into the angle', 'revealed'), on('E', 'Guided Salvo', 'aim it at the angle')],
  Viper: [on('Q', 'Poison Cloud', 'smoke the angle with it'), on('E', 'Toxic Screen', 'wall off the angle'), on('C', 'Snake Bite', 'throw it at the angle')],
  Vyse: [on('E', 'Arc Rose', 'set it off as they look at it', 'blinded')],
  Waylay: [on('C', 'Saturate', 'throw it at the angle', 'slowed')],
  Yoru: [on('Q', 'Blindside', 'bounce it round the corner', 'blinded')],
};
