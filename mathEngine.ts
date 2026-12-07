import {
  DigitSize,
  GameSettings,
  LaneCount,
  OperationMode,
  TermCount,
} from './constants';
import {shuffle} from './utils/helper';

export interface MathWave {
  id: number;
  expression: string;
  correctAnswer: number;
  correctLane: number;
  options: number[];
}

function randInt(min: number, max: number): number {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function getOperandBounds(digitSize: DigitSize): [number, number] {
  if (digitSize === 1) return [1, 9];
  if (digitSize === 2) return [10, 99];
  return [100, 999];
}

function pickOperation(mode: OperationMode): '+' | '-' {
  if (mode === 'add') return '+';
  if (mode === 'sub') return '-';
  return Math.random() < 0.5 ? '+' : '-';
}

/**
 * Generates an arithmetic expression respecting operation mode, operand digit size,
 * term count, and the non-negative intermediate & final result rule.
 */
function buildExpression(
  operationMode: OperationMode,
  digitSize: DigitSize,
  termCount: TermCount,
  nonNegative: boolean,
): {expression: string; answer: number} {
  const [minVal, maxVal] = getOperandBounds(digitSize);

  // Best-effort retry loop so subtraction-only multi-term expressions stay clean
  for (let attempt = 0; attempt < 24; attempt++) {
    let firstMin = minVal;
    if (operationMode === 'sub' && nonNegative) {
      // Bias starting number higher so subsequent terms fit cleanly above 0
      const floorRatio = termCount === 2 ? 0.35 : termCount === 3 ? 0.55 : 0.7;
      firstMin = Math.min(
        maxVal,
        Math.max(minVal, Math.floor(minVal + (maxVal - minVal) * floorRatio)),
      );
    }

    const firstTerm = randInt(firstMin, maxVal);
    let running = firstTerm;
    const parts: string[] = [String(firstTerm)];
    let valid = true;

    for (let i = 1; i < termCount; i++) {
      let op = pickOperation(operationMode);

      if (op === '-' && nonNegative) {
        if (running < minVal) {
          if (operationMode === 'mixed') {
            op = '+';
          } else {
            // In pure subtraction mode, try to keep operand positive and <= running
            if (running <= 0) {
              valid = false;
              break;
            }
            const subMax = Math.max(1, Math.min(maxVal, running));
            const val = randInt(1, subMax);
            running -= val;
            parts.push('-', String(val));
            continue;
          }
        }
      }

      if (op === '-') {
        const subCap = nonNegative ? Math.min(maxVal, running) : maxVal;
        // For multi-term subtraction-only, leave headroom for remaining terms
        const remainingTerms = termCount - 1 - i;
        let smartCap = subCap;
        if (
          operationMode === 'sub' &&
          nonNegative &&
          remainingTerms > 0 &&
          subCap > minVal
        ) {
          const reserve = remainingTerms * minVal;
          if (running - reserve >= minVal) {
            smartCap = Math.min(subCap, running - reserve);
          } else {
            smartCap = Math.max(
              minVal,
              Math.floor(running / (remainingTerms + 1)),
            );
          }
        }
        const val = randInt(minVal, Math.max(minVal, smartCap));
        if (nonNegative && running - val < 0) {
          valid = false;
          break;
        }
        running -= val;
        parts.push('-', String(val));
      } else {
        // Keep sums clean and readable on 3-digit / 4-term runs
        const addCap =
          digitSize === 3 && termCount >= 3 ? Math.min(maxVal, 499) : maxVal;
        const val = randInt(minVal, addCap);
        running += val;
        parts.push('+', String(val));
      }
    }

    if (valid && (!nonNegative || running >= 0)) {
      return {expression: parts.join(' '), answer: running};
    }
  }

  // Guaranteed safe fallback
  const a = randInt(minVal + Math.floor((maxVal - minVal) * 0.5), maxVal);
  const b = randInt(minVal, nonNegative ? Math.min(maxVal, a) : maxVal);
  const op: '+' | '-' = operationMode === 'sub' ? '-' : '+';
  const ans = op === '+' ? a + b : a - b;
  return {expression: `${a} ${op} ${b}`, answer: ans};
}

/**
 * Generates plausible near-miss distractors tailored to digit size,
 * guaranteeing uniqueness and respecting nonNegative when enabled.
 */
function generateDistractors(
  correct: number,
  count: number,
  digitSize: DigitSize,
  nonNegative: boolean,
): number[] {
  const offsets: number[] = [];

  if (digitSize === 1) {
    // Tight near-misses +-1 to +-5
    offsets.push(-1, 1, -2, 2, -3, 3, -4, 4, -5, 5);
  } else if (digitSize === 2) {
    // Near-misses +-1 to +-12 plus common +-10 carry/borrow slip
    offsets.push(
      -1,
      1,
      -2,
      2,
      -3,
      3,
      -4,
      4,
      -10,
      10,
      -5,
      5,
      -6,
      6,
      -8,
      8,
      -9,
      9,
      -11,
      11,
      -12,
      12,
    );
  } else {
    // 3-digit near-misses +-1 to +-15 plus +-10, +-20, +-100 place-value slips
    offsets.push(
      -10,
      10,
      -20,
      20,
      -1,
      1,
      -2,
      2,
      -3,
      3,
      -100,
      100,
      -5,
      5,
      -8,
      8,
      -11,
      11,
      -12,
      12,
      -15,
      15,
    );
  }

  const chosen = new Set<number>([correct]);
  const distractors: number[] = [];

  for (const delta of shuffle(offsets)) {
    if (distractors.length >= count) break;
    const candidate = correct + delta;
    if (nonNegative && candidate < 0) continue;
    if (chosen.has(candidate)) continue;
    chosen.add(candidate);
    distractors.push(candidate);
  }

  // Deterministic safety fill if pool was tight (e.g., correct === 0 with nonNegative)
  let step = 1;
  while (distractors.length < count) {
    const up = correct + step;
    if (!chosen.has(up)) {
      chosen.add(up);
      distractors.push(up);
    }
    if (distractors.length < count) {
      const down = correct - step;
      if ((!nonNegative || down >= 0) && !chosen.has(down)) {
        chosen.add(down);
        distractors.push(down);
      }
    }
    step++;
  }

  return distractors;
}

/**
 * Generates a full Answer Gate wave with unique lane numbers and anti-repeat lane bias.
 */
export function generateMathWave(
  waveId: number,
  settings: GameSettings,
  recentCorrectLanes: number[],
): MathWave {
  const {operationMode, digitSize, termCount, nonNegative, laneCount} =
    settings;

  const {expression, answer} = buildExpression(
    operationMode,
    digitSize,
    termCount,
    nonNegative,
  );

  const distractors = generateDistractors(
    answer,
    laneCount - 1,
    digitSize,
    nonNegative,
  );

  // Pick a lane, avoiding putting the correct answer in the exact same lane 3 times in a row
  const allLanes: number[] = Array.from({length: laneCount}, (_, i) => i);
  let candidateLanes = allLanes;
  if (
    recentCorrectLanes.length >= 2 &&
    recentCorrectLanes[recentCorrectLanes.length - 1] ===
      recentCorrectLanes[recentCorrectLanes.length - 2]
  ) {
    const blocked = recentCorrectLanes[recentCorrectLanes.length - 1];
    const others = allLanes.filter((l) => l !== blocked);
    if (others.length > 0) candidateLanes = others;
  }

  const correctLane =
    candidateLanes[Math.floor(Math.random() * candidateLanes.length)];

  const options: number[] = new Array(laneCount as LaneCount).fill(0);
  let dIdx = 0;
  for (let lane = 0; lane < laneCount; lane++) {
    if (lane === correctLane) {
      options[lane] = answer;
    } else {
      options[lane] = distractors[dIdx++];
    }
  }

  return {
    id: waveId,
    expression,
    correctAnswer: answer,
    correctLane,
    options,
  };
}

/**
 * Returns a gentle complexity pacing factor so multi-digit / multi-term
 * mental calculations preserve fair reaction windows.
 */
export function getComplexitySpeedFactor(settings: GameSettings): number {
  let factor = 1.0;
  if (settings.digitSize === 2) factor *= 0.88;
  if (settings.digitSize === 3) factor *= 0.78;
  if (settings.termCount === 3) factor *= 0.9;
  if (settings.termCount === 4) factor *= 0.8;
  return Math.max(0.62, factor);
}
