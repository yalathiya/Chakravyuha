import type { ChakraConfig } from './config';
import type { Rng } from './rng';

export type UnitKind = 'foot' | 'archer' | 'elephant' | 'ratha' | 'maharathi';

export type CommanderId =
  | 'jayadratha'
  | 'shalya'
  | 'kripa'
  | 'karna'
  | 'ashwatthama'
  | 'drona'
  | 'duryodhana';

export type UnitState = 'holding' | 'shifting' | 'fled' | 'dead';

export interface Unit {
  id: number;
  kind: UnitKind;
  ring: number;
  /** Slot the unit occupies (or is moving into when shifting). */
  slot: number;
  /** When shifting: the slot it left, and ticks of travel remaining. */
  fromSlot: number;
  shiftLeft: number;
  hp: number;
  maxHp: number;
  atk: number;
  range: number;
  interval: number;
  cooldown: number;
  morale: number;
  state: UnitState;
  stunned: number;
  rampaging: boolean;
  commander: CommanderId | null;
}

export interface Ring {
  index: number;
  isCore: boolean;
  radius: number;
  slotCount: number;
  /** unit id per slot, or -1 when empty. A shifting unit already owns its target slot. */
  slots: number[];
  /** Ticks until an empty slot is refilled from reserves; -1 = no refill pending. */
  refill: number[];
  offset: number;
  /** Signed base angular velocity (rad/tick). */
  baseAngVel: number;
  /** Current angular velocity (eases toward target). */
  angVel: number;
  /** Multiplier set by orders (Shalya boost, reverse, stall...). */
  angVelMult: number;
  angVelMultTicks: number;
  frozen: number;
  reserves: number;
  /** Troop kind refilled from reserves (weights). */
  mix: Record<Exclude<UnitKind, 'maharathi'>, number>;
  sealed: boolean;
  gateSlots: number[];
  gateOpen: boolean;
  tightened: number;
  focusFire: number;
  shiftTimer: number;
  /** Duryodhana's panic: this ring stops getting refills. */
  starved: boolean;
  /** Drona's predicted crossing point (world angle): refills near it are faster. */
  priorityAngle: number;
  priorityTicks: number;
}

export type CommanderPart = 'charioteer' | 'bow' | 'wheel';

export type CommanderMode = 'post' | 'duel' | 'rampage';

export interface Commander {
  id: CommanderId;
  name: string;
  unitId: number;
  ring: number;
  postSlot: number;
  mode: CommanderMode;
  parts: Record<CommanderPart, number>; // remaining part hp; 0 = disabled
  bowDisabledTicks: number;
  moveTimer: number;
  decisionTimer: number;
  /** Personality state (cooldowns/flags), kept generic for serialisation. */
  memo: Record<string, number>;
}

export type Astra = 'agneya' | 'vayavya' | 'sammohana';

export interface Player {
  r: number;
  theta: number;
  hp: number;
  stamina: number;
  arrows: number;
  chariot: number;
  astras: Record<Astra, number>;
  intentRadial: -1 | 0 | 1; // +1 = inward
  intentAngular: -1 | 0 | 1; // +1 = counter-clockwise (increasing angle)
  defending: boolean;
  cd: { shoot: number; volley: number; charge: number; disable: number };
  entered: boolean;
  exited: boolean;
  deepest: number;
  kills: number;
  lastTheta: number;
  /** Mid-crossing through a ring gap (takes several ticks). */
  crossing: { ring: number; inward: boolean; progress: number; startR: number } | null;
}

export interface Intel {
  /** Attack heat per world-angle bin (where Arjuna has been fighting). */
  heat: number[];
  astrasUsed: number;
  kills: number;
  commandersKilled: number;
  corridorEnteredAt: number;
  crossings: { tick: number; ring: number; inward: boolean; bin: number }[];
}

export interface Transfer {
  from: number;
  to: number;
  count: number;
  arriveTick: number;
}

export type Outcome = 'victory' | 'broken' | 'escaped' | 'fallen' | 'sunset';

export interface WorldState {
  tick: number;
  seed: number;
  rng: Rng;
  config: ChakraConfig;
  rings: Ring[]; // last one is the core
  units: Unit[]; // index = id
  commanders: Commander[];
  player: Player;
  intel: Intel;
  transfers: Transfer[];
  initialUnits: number;
  coreDefeated: boolean;
  outcome: Outcome | null;
}

export type Action =
  | { type: 'move'; radial: -1 | 0 | 1; angular: -1 | 0 | 1 }
  | { type: 'shoot'; targetId: number }
  | { type: 'volley' }
  | { type: 'charge' }
  | { type: 'defend'; on: boolean }
  | { type: 'astra'; astra: Astra; ring?: number }
  | { type: 'disable'; targetId: number; part: CommanderPart };

export type SimEventType =
  | 'info'
  | 'kill'
  | 'playerHit'
  | 'playerAttack'
  | 'cross'
  | 'blocked'
  | 'seal'
  | 'order'
  | 'morale'
  | 'commander'
  | 'astra'
  | 'outcome'
  | 'invalid';

export interface SimEvent {
  tick: number;
  type: SimEventType;
  text?: string;
  /** Optional ids for rendering effects. */
  from?: number; // unit id, or -1 = Arjuna
  to?: number; // unit id, or -1 = Arjuna
  amount?: number;
}
