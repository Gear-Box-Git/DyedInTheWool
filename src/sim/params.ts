/** Every number that shapes how the flock moves and fights. Units: world units (one sheep is about 1 wide), seconds. */
export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;

export const PARAMS = {
  /** Resting distance between two packed sheep. */
  spacing: 1.0,
  sheepRadius: 0.45,
  ramRadius: 0.8,
  /** Sheep are nudged out of this circle so a ram is never buried. */
  ramClear: 1.7,
  sheepSpeed: 7.3,
  ramSpeed: 9.5,
  /** How fast a sheep changes its velocity (1/s). */
  sheepAccel: 9,
  ramAccel: 14,
  /** How much of its speed a stuck sheep gives up. */
  lean: 0.6,
  /** How much faster a sheep with nobody round it goes than one in the thick of the flock. */
  pour: 0.4,
  /** Constraint passes per tick. More is stiffer. */
  iterations: 4,
  stiffness: 0.8,
  /** Rivals resist each other more firmly than friends do, so a front holds. */
  rivalStiffness: 0.9,

  /** Path cost of walking where rivals stand; this is what makes a flock pour round a rival. */
  rivalCost: 1.3,
  friendCost: 0.16,
  /** Extra cost right beside walls, so streams do not scrape along them. */
  wallCost: 0.5,
  /** Ticks between path refreshes for each colour. */
  flowEvery: 5,

  /** Dye drained per second by one rival shoving straight on at full strength. */
  shoveRate: 0.8,
  /** Share of a full shove given by a sheep that is touching but not pushing that way. */
  shoveSide: 0.06,
  /** How much of a shove is held off by shoving back. At 1 an even front turns nobody. */
  resist: 0.9,
  /** An even shove wears a sheep down to this much dye and no further. */
  worn: 0.3,
  /** How far apart two sheep can be and still shove. */
  shoveRange: 1.25,
  /** Dye regained per second per friend packed around a sheep, once nobody has shoved it for a moment. */
  healPerFriend: 0.09,
  healBase: 0.03,
  healDelay: 0.5,
  /** Dye a sheep starts with when it is first touched, and when it is turned. */
  joinDye: 0.35,
  turnDye: 0.3,
  /** How much the flock that is deeper right here out-shoves the thinner one. A straight front is even; a pocket melts. */
  depth: 0.8,
  /** Rounds of spreading when depth is measured: 8 looks about 12 units round. Walls block it, gates let a little by. */
  depthReach: 8,
  /** Extra sideways shove for the deeper flock, so the last of a pocket does not linger. */
  pocket: 0.8,
  /** Small flocks shove harder. 0 turns it off. */
  underdog: 1.3,
  /** A flock below its fair share is quicker on its feet, heals faster and fades slower: at most by these shares, with next to nothing left. */
  swift: 0.2,
  mend: 1.5,
  grit: 0.2,

  bellSeconds: 3,
  bellCooldown: 12,
  bellSpeed: 2,
  /** The ram hurries too, or its flock would only bunch up behind it. */
  bellRam: 1.45,
  bellShove: 0.5,
  /** Share of a shove that lands on a sheep that is running. */
  bellGuard: 0.65,

  touchRange: 1.35,
  ramTouchRange: 2.4,

  matchSeconds: 300,
  gatherSeconds: 60,
  sundownSeconds: 60,
  /** Shoving in the first minute, so that nobody is knocked out before they have a flock. */
  gatherShove: 0.5,
  sundownShove: 2,
} as const;

export type Params = { -readonly [K in keyof typeof PARAMS]: number };
