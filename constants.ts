import {SpriteConfig} from './utils/helper';

export type VehicleId =
  | 'vehicle_hatchback'
  | 'vehicle_coupe'
  | 'vehicle_jeep'
  | 'vehicle_pickup'
  | 'vehicle_buggy';

export type OperationMode = 'add' | 'sub' | 'mixed';
export type DigitSize = 1 | 2 | 3;
export type TermCount = 2 | 3 | 4;
export type LaneCount = 2 | 3;
export type SpeedPreset = 'relaxed' | 'normal' | 'fast';

export interface GameSettings {
  operationMode: OperationMode;
  digitSize: DigitSize;
  termCount: TermCount;
  nonNegative: boolean;
  laneCount: LaneCount;
  speedPreset: SpeedPreset;
  vehicleId: VehicleId;
}

export const DEFAULT_SETTINGS: GameSettings = {
  operationMode: 'mixed',
  digitSize: 1,
  termCount: 2,
  nonNegative: true,
  laneCount: 3,
  speedPreset: 'normal',
  vehicleId: 'vehicle_coupe',
};

export interface VehicleMeta {
  id: VehicleId;
  name: string;
  tagline: string;
  accentColor: string;
  assetPath: string;
  aspectKey: ConfigKey;
  widthKey: ConfigKey;
  heightKey: ConfigKey;
}

/**
 * Configuration for Digit Drive.
 * All tunable numeric, visual, world, rules, audio, and asset values live here.
 */
export const CONFIG = {
  // Template preserved key
  playerSprite: {
    value: undefined as SpriteConfig | undefined,
    type: 'sprite',
    label: 'Player Sprite',
    group: 'Visuals',
  },

  // Core game initialization values
  title: {
    value: 'Digit Drive',
    type: 'string',
    label: 'Game Title',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 540,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 960,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },

  // System Constants for the physics loop
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'SYSTEM',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'SYSTEM',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'SYSTEM',
  },

  // Thematic elements enforcing the sunlit flat-cartoon highway aesthetic
  backgroundColor: {
    value: '#5DAE53',
    type: 'color',
    label: 'Background Color',
    group: 'THEME',
  },
  primaryColor: {
    value: '#F59E0B',
    type: 'color',
    label: 'Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value: "'Fredoka', 'Space Grotesk', system-ui, sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },

  // Rules & Progression
  startingLives: {
    value: 3,
    type: 'number',
    label: 'Starting Lives',
    group: 'Rules',
  },
  basePointsPerGate: {
    value: 100,
    type: 'number',
    label: 'Base Points Per Gate',
    group: 'Rules',
  },
  streakBonusStep: {
    value: 0.5,
    type: 'number',
    label: 'Streak Bonus Step',
    group: 'Rules',
  },
  maxStreakMultiplier: {
    value: 5,
    type: 'number',
    label: 'Max Streak Multiplier',
    group: 'Rules',
  },
  stageSolvedInterval: {
    value: 5,
    type: 'number',
    label: 'Solved Per Speed Tier',
    group: 'Rules',
  },
  assistSpeedMultiplier: {
    value: 0.82,
    type: 'number',
    label: 'Assist Speed Scale',
    group: 'Rules',
  },
  launchCountdownSec: {
    value: 1.5,
    type: 'number',
    label: 'Launch Countdown Seconds',
    group: 'Rules',
  },

  // World & Racing Pacing
  relaxedBaseSpeed: {
    value: 125,
    type: 'number',
    label: 'Relaxed Road Speed',
    group: 'World',
  },
  normalBaseSpeed: {
    value: 170,
    type: 'number',
    label: 'Normal Road Speed',
    group: 'World',
  },
  fastBaseSpeed: {
    value: 225,
    type: 'number',
    label: 'Fast Road Speed',
    group: 'World',
  },
  speedStepPerSolved: {
    value: 5,
    type: 'number',
    label: 'Speed Gain Per Solved',
    group: 'World',
  },
  maxSpeedCap: {
    value: 350,
    type: 'number',
    label: 'Maximum Speed Cap',
    group: 'World',
  },
  laneWidthTwoLanes: {
    value: 196,
    type: 'number',
    label: 'Lane Width (2 Lanes)',
    group: 'World',
  },
  laneWidthThreeLanes: {
    value: 136,
    type: 'number',
    label: 'Lane Width (3 Lanes)',
    group: 'World',
  },
  vehicleAnchorRatio: {
    value: 0.8,
    type: 'number',
    label: 'Vehicle Vertical Position Ratio',
    group: 'World',
  },
  gateHeightPx: {
    value: 76,
    type: 'number',
    label: 'Answer Gate Height',
    group: 'World',
  },
  gateSpawnY: {
    value: 22,
    type: 'number',
    label: 'Gate Spawn Y',
    group: 'World',
  },
  laneSwitchRate: {
    value: 22,
    type: 'number',
    label: 'Lane Switch Easing Rate',
    group: 'World',
  },
  maxYawDegrees: {
    value: 13,
    type: 'number',
    label: 'Max Steering Yaw Degrees',
    group: 'World',
  },
  shakeDurationSec: {
    value: 0.18,
    type: 'number',
    label: 'Wrong Gate Shake Duration',
    group: 'World',
  },
  shakeMagnitudePx: {
    value: 10,
    type: 'number',
    label: 'Wrong Gate Shake Magnitude',
    group: 'World',
  },

  // Controls (Touch & Ergonomics)
  swipeThresholdPx: {
    value: 22,
    type: 'number',
    label: 'Swipe Threshold Pixels',
    group: 'CONTROLS',
  },
  swipeBufferMs: {
    value: 150,
    type: 'number',
    label: 'Swipe Buffer Milliseconds',
    group: 'CONTROLS',
  },
  touchLaneRateBonus: {
    value: 1.18,
    type: 'number',
    label: 'Touch Lane Response Bonus',
    group: 'CONTROLS',
  },

  // Standard audio levels
  defaultMusicVolume: {
    value: 0.25,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
  },
  defaultSfxVolume: {
    value: 0.6,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
  },

  // Asset Dimensions & Aspect Ratios derived strictly from read_assets_metadata
  // vehicle_coupe: 316 x 667 (aspect = 0.4738)
  assetVehicleCoupeAspectRatio: {
    value: 316 / 667,
    type: 'number',
    label: 'Sports Coupe Aspect Ratio',
    group: 'ASSETS',
  },
  assetVehicleCoupeWidth: {
    value: 54,
    type: 'number',
    label: 'Sports Coupe Draw Width',
    group: 'ASSETS',
  },
  assetVehicleCoupeHeight: {
    value: 114,
    type: 'number',
    label: 'Sports Coupe Draw Height',
    group: 'ASSETS',
  },

  // vehicle_buggy: 418 x 668 (aspect = 0.6257)
  assetVehicleBuggyAspectRatio: {
    value: 418 / 668,
    type: 'number',
    label: 'Retro Buggy Aspect Ratio',
    group: 'ASSETS',
  },
  assetVehicleBuggyWidth: {
    value: 69,
    type: 'number',
    label: 'Retro Buggy Draw Width',
    group: 'ASSETS',
  },
  assetVehicleBuggyHeight: {
    value: 110,
    type: 'number',
    label: 'Retro Buggy Draw Height',
    group: 'ASSETS',
  },

  // vehicle_jeep: 383 x 722 (aspect = 0.5305)
  assetVehicleJeepAspectRatio: {
    value: 383 / 722,
    type: 'number',
    label: 'Off-Road SUV Aspect Ratio',
    group: 'ASSETS',
  },
  assetVehicleJeepWidth: {
    value: 63,
    type: 'number',
    label: 'Off-Road SUV Draw Width',
    group: 'ASSETS',
  },
  assetVehicleJeepHeight: {
    value: 119,
    type: 'number',
    label: 'Off-Road SUV Draw Height',
    group: 'ASSETS',
  },

  // vehicle_hatchback: 460 x 708 (aspect = 0.6497)
  assetVehicleHatchbackAspectRatio: {
    value: 460 / 708,
    type: 'number',
    label: 'City Hatchback Aspect Ratio',
    group: 'ASSETS',
  },
  assetVehicleHatchbackWidth: {
    value: 69,
    type: 'number',
    label: 'City Hatchback Draw Width',
    group: 'ASSETS',
  },
  assetVehicleHatchbackHeight: {
    value: 106,
    type: 'number',
    label: 'City Hatchback Draw Height',
    group: 'ASSETS',
  },

  // vehicle_pickup: 300 x 652 (aspect = 0.4601)
  assetVehiclePickupAspectRatio: {
    value: 300 / 652,
    type: 'number',
    label: 'Pickup Truck Aspect Ratio',
    group: 'ASSETS',
  },
  assetVehiclePickupWidth: {
    value: 54,
    type: 'number',
    label: 'Pickup Truck Draw Width',
    group: 'ASSETS',
  },
  assetVehiclePickupHeight: {
    value: 117,
    type: 'number',
    label: 'Pickup Truck Draw Height',
    group: 'ASSETS',
  },

  // prop_tree_round: 748 x 745 (aspect = 1.0040)
  assetTreeRoundAspectRatio: {
    value: 748 / 745,
    type: 'number',
    label: 'Leafy Tree Aspect Ratio',
    group: 'ASSETS',
  },
  assetTreeRoundWidth: {
    value: 96,
    type: 'number',
    label: 'Leafy Tree Draw Width',
    group: 'ASSETS',
  },
  assetTreeRoundHeight: {
    value: 96,
    type: 'number',
    label: 'Leafy Tree Draw Height',
    group: 'ASSETS',
  },

  // prop_pine_tree: 692 x 697 (aspect = 0.9928)
  assetTreePineAspectRatio: {
    value: 692 / 697,
    type: 'number',
    label: 'Pine Tree Aspect Ratio',
    group: 'ASSETS',
  },
  assetTreePineWidth: {
    value: 92,
    type: 'number',
    label: 'Pine Tree Draw Width',
    group: 'ASSETS',
  },
  assetTreePineHeight: {
    value: 93,
    type: 'number',
    label: 'Pine Tree Draw Height',
    group: 'ASSETS',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

export const PRESETS = {};

export const THEME = {
  grassPrimary: '#65B95B',
  grassStripe: '#5DAE53',
  grassDetail: '#4E9A46',
  shoulderSlate: '#3E4859',
  curbRed: '#E11D48',
  curbWhite: '#F8FAFC',
  tarmac: '#2B3340',
  tarmacTrackSheen: '#323C4B',
  edgeStripe: '#FBBF24',
  laneDash: '#F1F5F9',
  activeLaneGlow: 'rgba(251, 191, 36, 0.14)',
  activeLaneBorder: 'rgba(251, 191, 36, 0.45)',
  gantryBar: '#475569',
  gantryDark: '#1E293B',
  signCream: '#FFFDF7',
  signNavy: '#0F172A',
  signHeader: '#0284C7',
  emerald: '#10B981',
  emeraldDark: '#047857',
  crimson: '#EF4444',
  crimsonDark: '#B91C1C',
  amber: '#F59E0B',
  gold: '#FDE047',
  fontFamily: "'Fredoka', 'Space Grotesk', system-ui, sans-serif",
  numeralFont: "'Space Grotesk', 'Fredoka', system-ui, sans-serif",
};

export const VEHICLES: VehicleMeta[] = [
  {
    id: 'vehicle_hatchback',
    name: 'City Hatch',
    tagline: 'Agile sky-blue compact',
    accentColor: '#38BDF8',
    assetPath: 'assets/images/vehicle_hatchback.png',
    aspectKey: 'assetVehicleHatchbackAspectRatio',
    widthKey: 'assetVehicleHatchbackWidth',
    heightKey: 'assetVehicleHatchbackHeight',
  },
  {
    id: 'vehicle_coupe',
    name: 'Sports Coupe',
    tagline: 'Crimson twin-stripe',
    accentColor: '#EF4444',
    assetPath: 'assets/images/vehicle_coupe.png',
    aspectKey: 'assetVehicleCoupeAspectRatio',
    widthKey: 'assetVehicleCoupeWidth',
    heightKey: 'assetVehicleCoupeHeight',
  },
  {
    id: 'vehicle_jeep',
    name: 'Off-Road SUV',
    tagline: 'Rugged trail blazer',
    accentColor: '#22C55E',
    assetPath: 'assets/images/vehicle_jeep.png',
    aspectKey: 'assetVehicleJeepAspectRatio',
    widthKey: 'assetVehicleJeepWidth',
    heightKey: 'assetVehicleJeepHeight',
  },
  {
    id: 'vehicle_pickup',
    name: 'Pickup Truck',
    tagline: 'Golden utility hauler',
    accentColor: '#F59E0B',
    assetPath: 'assets/images/vehicle_pickup.png',
    aspectKey: 'assetVehiclePickupAspectRatio',
    widthKey: 'assetVehiclePickupWidth',
    heightKey: 'assetVehiclePickupHeight',
  },
  {
    id: 'vehicle_buggy',
    name: 'Retro Buggy',
    tagline: 'Violet open-wheel',
    accentColor: '#A855F7',
    assetPath: 'assets/images/vehicle_buggy.png',
    aspectKey: 'assetVehicleBuggyAspectRatio',
    widthKey: 'assetVehicleBuggyWidth',
    heightKey: 'assetVehicleBuggyHeight',
  },
];

export const BACKGROUND_MUSIC_URL = 'assets/audio/bgm_highway.mp3';

export const ASSETS_MANIFEST: Record<string, string> = {
  vehicle_hatchback: 'assets/images/vehicle_hatchback.png',
  vehicle_coupe: 'assets/images/vehicle_coupe.png',
  vehicle_jeep: 'assets/images/vehicle_jeep.png',
  vehicle_pickup: 'assets/images/vehicle_pickup.png',
  vehicle_buggy: 'assets/images/vehicle_buggy.png',
  prop_tree_round: 'assets/images/prop_tree_round.png',
  prop_pine_tree: 'assets/images/prop_pine_tree.png',
};

export const STORAGE_KEYS = {
  settings: 'digit_drive_settings_v1',
  bestScore: 'digit_drive_best_score_v1',
};
