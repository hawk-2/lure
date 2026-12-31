/** Every choice the coach makes, in one place. All of them are proposals to try out and change. */

// ---------- Entries, and what the team got from one ----------

/** A death this long before or after a hit still belongs to it. */
export const HIT_SLACK_MS = 3000;
/** Only the first this many attackers to die in a hit can count as its entries. */
export const ENTRIES = 2;
/** This far from the middle of the site, in metres, isn't going in yet. */
export const GOING_IN_M = 42;
/** Somebody this close is with the player, in metres. */
export const WITH_M = 20;
/** An entry pays off if a teammate kills a defender of the site this soon after it. */
export const ENTRY_KILL_MS = 3000;
/** An entry pays off if the player got a kill in the same hit this long before dying. */
export const ENTRY_OWN_KILL_MS = 10_000;
/** Kills made far from the site aren't the entry's: this close to the middle of it, in metres, is defending it. */
export const DEFENDS_M = 40;
/** An entry pays off if it gets the team onto the site: this many of them, or everyone left... */
export const TAKES_SITE = 2;
/** ...this soon after it... */
export const SITE_WITHIN_MS = 8000;
/** ...this close to the middle of the site, in metres... */
export const ON_SITE_M = 14;
/** ...and still alive this long after stepping onto it. */
export const ON_SITE_FOR_MS = 1500;

// ---------- The questions of the tree, in order ----------

/** Dying this soon after an own kill, in seconds, this close to where the player shot from, is not resetting. */
export const RESET_S = 2;
export const RESET_M = 2;
/** Sooner than this there was no time to. */
export const RESET_FROM_S = 0.5;
/** A teammate can trade when they'd have a line to the killer within this, in seconds. */
export const TRADE_S = 3;
/** Lurking before the plant is a fair risk with this many of the team alive. With fewer, a free kill costs too much. */
export const LURK_ALIVE = 4;
/** On a retake, a teammate this many seconds away is worth waiting for. */
export const WAIT_S = 5;
/** Going for whoever killed a teammate this recently is trading, in seconds. */
export const TRADING_S = 3;
/** Cover this close, in seconds of running, is a way back. */
export const COVER_S = 0.25;
/** Seeing that there are two of them and deciding to leave takes this long, before the run to cover. */
export const BACK_OFF_S = 0.5;
/** Cover this close, in seconds of running, is near by: 3 m with a rifle. */
export const NEAR_COVER_S = 0.55;
/** An ability this long before the fight was for it: the player's own, and a teammate's near by. */
export const OWN_UTIL_MS = 6000;
export const MATE_UTIL_MS = 4000;
/** The crosshair was in the right place within this many degrees. */
export const ON_TARGET_DEG = 10;
/** Faster than this at the first shot is moving, in metres a second. The analysis uses the same. */
export const MOVING_MPS = 1.35;

// ---------- The gun: docs/guns.md says which guide each comes from ----------

/** Past this many metres an automatic rifle should be fired in bursts... */
export const SPRAY_M = 25;
/** ...of no more bullets than this... */
export const BURST_SHOTS = 5;
/** ...and shots this close together are one burst. The analysis uses the same. */
export const BURST_GAP_MS = 200;
/** Past this a headshot with a Phantom leaves full armor alive. */
export const PHANTOM_M = 20;

// ---------- The situation around a death ----------

/** This close to the middle of a site, in metres, is on it or right next to it. */
export const AT_SITE_M = 25;
/** A plant this soon after a death can have used what it gave away. */
export const USED_MS = 20_000;

// ---------- Tips: what to do instead ----------

/** Two enemies last seen this far apart, in degrees from the player, came from two sides. */
export const TWO_SIDES_DEG = 30;
/** Steps heard for this long are worth mentioning. */
export const HEARD_S = 1;
/** Standing still: this little movement over this long. */
export const STILL_MS = 1000;
export const STILL_M = 1;
/** An enemy this close to a place counts as having stood there. */
export const STOOD_M = 4;
/** Named spots within `LEVEL_M` of a place and `TWO_LEVELS_M` apart in height mean two floors. */
export const LEVEL_M = 5;
export const TWO_LEVELS_M = 2;
/** This close to a way in is walking it, and corners this much further or back along it are the ones to clear now. */
export const ON_WAY_M = 6;
export const AHEAD_M = 8;
/** Enemies stood at a spot in this many rounds: worth expecting. */
export const COMMON_ROUNDS = 2;
/** Closer than this a smoke covers both players. */
export const SMOKE_FROM_M = 12;
/** A teammate's flash or smoke is part of the fight within this distance. */
export const HELPER_M = 25;
/** Waiting longer than this for a teammate isn't a tip for this round. */
export const WORTH_WAITING_S = 6;

// ---------- Habits: what counts as one ----------

/** The same ending in this many deaths is a habit: it repeats. */
export const HABIT = 2;
/** The guide goes through at most this many, the most frequent first. */
export const MOST_HABITS = 3;
/** Without a habit, this many costly rounds are shown instead. */
export const MOST_COSTLIEST = 3;
/** For picking the example: a lost round and dying first weigh this much, and a death that helped the team this much less. */
export const LOST_ROUND = 0.2;
export const DIED_FIRST = 0.1;
export const HELPED = 0.5;
/** Entries that paid off are worth praise from this many, when they are at least this share. */
export const GOOD_ENTRIES = 3;
export const GOOD_ENTRY_SHARE = 0.6;
