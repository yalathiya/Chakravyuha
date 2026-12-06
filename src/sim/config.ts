/**
 * Every tunable number of the simulation. Rules read from here; balance work happens here.
 * Units: distance = world units, time = ticks (10 ticks = 1 second).
 */
import type { CommanderId, UnitKind } from './types';

export const TICKS_PER_SECOND = 10;

export interface UnitStats {
  hp: number;
  atk: number;
  range: number;
  /** Ticks between attacks. */
  interval: number;
  /** Draw/collision size. */
  size: number;
}

export const UNIT_STATS: Record<UnitKind, UnitStats> = {
  foot: { hp: 40, atk: 3, range: 32, interval: 10, size: 5 },
  archer: { hp: 30, atk: 2.2, range: 105, interval: 14, size: 5 },
  elephant: { hp: 170, atk: 10, range: 34, interval: 16, size: 9 },
  ratha: { hp: 110, atk: 4, range: 90, interval: 12, size: 8 },
  maharathi: { hp: 600, atk: 11, range: 130, interval: 12, size: 12 },
};

export interface ChakraConfig {
  rings: number; // 3..7 (excluding core)
  outerRadius: number;
  /** Radius of the innermost ring; the rings are spread evenly between outerRadius and this. */
  innerRadius: number;
  coreRadius: number;
  /** Desired arc distance between slots, outer ring → inner ring (interpolated). */
  slotSpacingOuter: number;
  slotSpacingInner: number;
  /** Linear rotation speed (units/tick), outer → inner. */
  rotSpeedOuter: number;
  rotSpeedInner: number;
  /** Fraction of slot count kept as reserves per ring, outer → inner. */
  reserveFracOuter: number;
  reserveFracInner: number;
  gateWidth: number; // slots
  refillDelay: number; // ticks
  shiftInterval: number; // ticks between close-ranks moves per ring
  shiftDuration: number; // ticks a unit spends moving between slots
  /** Angular window (rad) around Arjuna where the formation pushes gaps away. */
  threatWindow: number;
  maxTicks: number; // sunset
  /** Difficulty levers. */
  arjunaHp: number;
  enemyAtkMult: number;
  /** Depth of a ring line: crossing takes (crossDepth + 2*edgeMargin) / radialSpeed ticks. */
  crossDepth: number;
  /** Arjuna starts this far (rad) from the gate. The tutorial uses it so the player practises moving. */
  startAngleOffset: number;
}

export const DEFAULT_CHAKRA: ChakraConfig = {
  rings: 7,
  outerRadius: 300,
  innerRadius: 72,
  coreRadius: 16,
  slotSpacingOuter: 44,
  slotSpacingInner: 30,
  rotSpeedOuter: 0.35,
  rotSpeedInner: 0.7,
  reserveFracOuter: 0.6,
  reserveFracInner: 0.35,
  gateWidth: 3,
  refillDelay: 45,
  shiftInterval: 6,
  shiftDuration: 6,
  threatWindow: 0.3,
  maxTicks: 6000, // 10 minutes
  arjunaHp: 1200,
  enemyAtkMult: 1,
  crossDepth: 12,
  startAngleOffset: 0,
};

export type Difficulty = 'learning' | 'easy' | 'normal' | 'hard';

/**
 * Difficulty presets (overrides on DEFAULT_CHAKRA, which equals 'hard').
 * learning = the tutorial wheel: 3 slow rings, few reserves, weak enemies.
 */
export const DIFFICULTY: Record<Difficulty, Partial<ChakraConfig>> = {
  learning: {
    rings: 3, arjunaHp: 2000, enemyAtkMult: 2.0, crossDepth: 4, refillDelay: 90, shiftInterval: 14,
    rotSpeedOuter: 0.2, rotSpeedInner: 0.3, reserveFracOuter: 0.3, reserveFracInner: 0.2,
    startAngleOffset: 0.35, innerRadius: 150,
  },
  easy: {
    arjunaHp: 1800, enemyAtkMult: 1.7, crossDepth: 6, refillDelay: 70, shiftInterval: 10,
    rotSpeedOuter: 0.28, rotSpeedInner: 0.5, reserveFracOuter: 0.45, reserveFracInner: 0.25,
  },
  normal: { arjunaHp: 1400, enemyAtkMult: 1.6, crossDepth: 9, refillDelay: 55, shiftInterval: 8 },
  hard: { enemyAtkMult: 1.65 },
};

/** Ticks a ring crossing takes. A gap that refills sooner than this is a trap. */
export function crossTicks(config: ChakraConfig): number {
  return Math.ceil((config.crossDepth + 2 * ARJUNA.edgeMargin) / ARJUNA.radialSpeed);
}

/** Troop mix by depth (0 = outer, 1 = innermost). Interpolated between these. */
export const MIX_OUTER: Record<Exclude<UnitKind, 'maharathi'>, number> = {
  foot: 60,
  archer: 30,
  elephant: 10,
  ratha: 0,
};
export const MIX_INNER: Record<Exclude<UnitKind, 'maharathi'>, number> = {
  foot: 10,
  archer: 25,
  elephant: 20,
  ratha: 45,
};

export const MORALE = {
  start: 70,
  baseCap: 70,
  auraCap: 100,
  baseRegen: 0.04,
  auraRegen: 0.15,
  auraAngle: 0.7, // rad
  deathShock: 10,
  deathShockSlots: 3,
  commanderDeathRing: 25,
  commanderDeathAdjacent: 10,
  kingDeathAll: 30,
  waver: 30,
  flee: 12,
  fleeChancePerTick: 0.02,
  fleeShock: 6,
  rampageHpFrac: 0.3,
  rampageChancePerTick: 0.01,
  rampageDamage: 30,
  rampageShock: 15,
};

export const ARJUNA = {
  hp: 1200, // default; the world uses config.arjunaHp
  stamina: 100,
  arrows: 400,
  chariot: 100,
  armor: 0.6, // damage multiplier
  defendMult: 0.35,
  guardDownTicks: 4, // after releasing defend, attacks wait this long
  staminaRegen: 0.3,
  staminaRegenDefend: 0.7,
  angularSpeed: 2.0, // linear units/tick along a corridor
  radialSpeed: 1.6,
  damagedChariotSpeedMult: 0.5,
  damagedChariotThreshold: 30,
  chariotDamageShare: 0.1,
  range: 150,
  shoot: { dmg: 60, cd: 6, arrows: 1, stamina: 1 },
  volley: { dmg: 42, cd: 25, arrows: 8, stamina: 15, arc: 0.35 },
  charge: { dmg: 130, cd: 30, stamina: 25, chariotCost: 8, reach: 45, selfDamage: 15 },
  disable: { dmg: 40, cd: 20, arrows: 3, stamina: 4 },
  astras: {
    agneya: { dmg: 150, arc: 0.9, moraleShock: 40 },
    vayavya: { freeze: 80, stun: 30, arc: 0.6 },
    sammohana: { stun: 70, radius: 140 },
  },
  edgeMargin: 4, // how close to a ring line Arjuna can stand
  crushDamage: 20,
  crushChariot: 5,
  exitDistance: 30, // beyond outer ring = left the formation
};

export const COMMANDER_PARTS = {
  charioteer: { hp: 60, atkMult: 0.7 },
  bow: { hp: 80, atkMult: 0.4, duration: 150 },
  wheel: { hp: 100 },
};

export const COMMANDER_AI = {
  decisionInterval: 10,
  moveInterval: 6,
  transferDelay: 30,
  heatDecay: 0.996,
  sealRefillMult: 0.7,
  sealShiftMult: 0.5,
  tightenMult: 0.65,
  priorityRefillMult: 0.55,
  tightenDuration: 100,
  focusFireMult: 1.4,
  focusFireDuration: 80,
  shalyaBoostMult: 2.2,
  shalyaBoostDuration: 40,
  shalyaStallDuration: 30,
  kripaIntervalMult: 2,
  ashwatthamaGrowthPerTick: 1 / 2500,
  duryodhanaPanicLossFrac: 0.4,
  duryodhanaPanicDepth: 2, // corridors from core
  rotRamp: 0.05, // how fast ring speed approaches its target
};

/** Default commander placement by ring for 7 rings. Adapted for fewer rings in formation setup. */
export const COMMANDER_ORDER: CommanderId[] = [
  'jayadratha',
  'shalya',
  'kripa',
  'karna',
  'ashwatthama',
  'drona',
];

export const COMMANDER_NAMES: Record<CommanderId, string> = {
  jayadratha: 'Jayadratha',
  shalya: 'Shalya',
  kripa: 'Kripa',
  karna: 'Karna',
  ashwatthama: 'Ashwatthama',
  drona: 'Drona',
  duryodhana: 'Duryodhana',
};

export const FORMATION_COLLAPSE = {
  aliveFrac: 0.3,
  avgMorale: 18,
};
