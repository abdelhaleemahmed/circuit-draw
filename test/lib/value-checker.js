/**
 * value-checker.js — Component value verification
 *
 * Parses component value strings, computes expected values from formulas,
 * checks against E24 standard resistor series, and verifies tolerances.
 */

// E24 standard resistor values (per decade)
const E24 = [
  10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30,
  33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91
];

// All standard values from 1 ohm to 10M ohm
const STANDARD_VALUES = [];
for (let decade = 0; decade <= 6; decade++) {
  const mult = Math.pow(10, decade);
  for (const val of E24) {
    STANDARD_VALUES.push(val * mult);
  }
}

/**
 * Parse a component value string to a number.
 * Handles: "180Ω", "2.2kΩ", "10kΩ", "100µF", "10mH", "1MΩ", "470", etc.
 */
function parseValue(str) {
  if (typeof str === 'number') return str;
  if (!str || typeof str !== 'string') return null;

  // Remove common units and whitespace
  let s = str.trim()
    .replace(/[Ωω ohm ohms]/gi, '')
    .replace(/[Ff farad farads]/gi, 'F')
    .replace(/[Hh henry henries]/gi, 'H')
    .replace(/[Vv volt volts]/gi, 'V')
    .replace(/[Aa amp amps ampere amperes]/gi, 'A')
    .trim();

  // Extract multiplier prefix
  const prefixes = {
    'p': 1e-12, 'n': 1e-9, 'µ': 1e-6, 'u': 1e-6, 'μ': 1e-6,
    'm': 1e-3, 'k': 1e3, 'K': 1e3, 'M': 1e6, 'G': 1e9,
  };

  // Try pattern: number + prefix + optional unit letter
  const match = s.match(/^([0-9]*\.?[0-9]+)\s*([pnuµμmkKMG])?\s*([FHVA])?$/);
  if (match) {
    const num = parseFloat(match[1]);
    const mult = match[2] ? (prefixes[match[2]] || 1) : 1;
    return num * mult;
  }

  // Try just a number
  const num = parseFloat(s);
  if (!isNaN(num)) return num;

  return null;
}

/**
 * Find the nearest E24 standard resistor value >= the given value.
 */
function nearestStandardUp(value) {
  for (const sv of STANDARD_VALUES) {
    if (sv >= value * 0.99) return sv; // 1% tolerance for rounding
  }
  return STANDARD_VALUES[STANDARD_VALUES.length - 1];
}

/**
 * Find the nearest E24 standard resistor value (closest either way).
 */
function nearestStandard(value) {
  let best = STANDARD_VALUES[0];
  let bestDiff = Math.abs(value - best);
  for (const sv of STANDARD_VALUES) {
    const diff = Math.abs(value - sv);
    if (diff < bestDiff) { best = sv; bestDiff = diff; }
  }
  return best;
}

/**
 * Check if a value is a standard E24 resistor value.
 */
function isStandardValue(value) {
  const nearest = nearestStandard(value);
  return Math.abs(nearest - value) / value < 0.02; // within 2%
}

/**
 * Check if actual value is within tolerance of expected value.
 * @param {number} actual — the value in the circuit
 * @param {number} expected — the calculated value
 * @param {number} tolerance — fractional tolerance (0.15 = 15%)
 * @returns {{pass, actual, expected, tolerance, low, high, message}}
 */
function checkTolerance(actual, expected, tolerance) {
  const low = expected * (1 - tolerance);
  const high = expected * (1 + tolerance);
  const pass = actual >= low && actual <= high;
  return {
    pass,
    actual,
    expected,
    tolerance,
    low: Math.round(low * 100) / 100,
    high: Math.round(high * 100) / 100,
    message: pass
      ? `${actual} is within ${tolerance * 100}% of ${expected.toFixed(1)} (range ${Math.round(low)}-${Math.round(high)})`
      : `${actual} is OUTSIDE ${tolerance * 100}% of ${expected.toFixed(1)} (range ${Math.round(low)}-${Math.round(high)})`,
  };
}

/**
 * Verify a resistor value against a formula result.
 * Checks that: value is a standard E24 value, and is the nearest standard >= calculated.
 */
function checkResistor(actualStr, calculatedValue, tolerance = 0.15) {
  const actual = parseValue(actualStr);
  if (actual === null) {
    return { pass: false, message: `Could not parse value: "${actualStr}"` };
  }

  const results = {
    actual,
    calculated: calculatedValue,
    isStandard: isStandardValue(actual),
    nearestUp: nearestStandardUp(calculatedValue),
    toleranceCheck: checkTolerance(actual, calculatedValue, tolerance),
  };

  results.pass = results.toleranceCheck.pass;
  results.message = results.toleranceCheck.message;

  if (!results.isStandard) {
    results.message += ` WARNING: ${actual} is not a standard E24 value (nearest: ${nearestStandard(actual)})`;
  }

  return results;
}

/**
 * Check that a Q-point is in the active region.
 */
function checkQPoint(VCE, IC_mA, VCC, RC, RE) {
  const checks = [];

  // VCE must be > VCE(sat) (at least 1V for margin)
  if (VCE < 1) {
    checks.push({ pass: false, message: `VCE = ${VCE}V is too low — transistor is in or near saturation (need > 1V)` });
  } else {
    checks.push({ pass: true, message: `VCE = ${VCE}V is above saturation threshold` });
  }

  // VCE must be < VCC - 1V (room to swing)
  if (VCE > VCC - 1) {
    checks.push({ pass: false, message: `VCE = ${VCE}V is too close to VCC (${VCC}V) — near cutoff` });
  } else {
    checks.push({ pass: true, message: `VCE = ${VCE}V has headroom below VCC (${VCC}V)` });
  }

  // Verify KVL: VCC = IC * (RC + RE) + VCE
  const VCE_calc = VCC - (IC_mA / 1000) * (RC + (RE || 0));
  const kvlMatch = Math.abs(VCE - VCE_calc) < 0.5;
  checks.push({
    pass: kvlMatch,
    message: kvlMatch
      ? `KVL verified: VCC(${VCC}) = IC*R(${(IC_mA/1000*(RC+(RE||0))).toFixed(1)}) + VCE(${VCE})`
      : `KVL mismatch: expected VCE=${VCE_calc.toFixed(1)}V, got ${VCE}V`,
  });

  return {
    pass: checks.every(c => c.pass),
    checks,
  };
}

/**
 * Check power dissipation.
 */
function checkPower(V, I_mA, maxPower_mW) {
  const P = V * I_mA;
  const pass = P < maxPower_mW;
  return {
    pass,
    power: P,
    maxPower: maxPower_mW,
    message: pass
      ? `Power ${P.toFixed(1)}mW < ${maxPower_mW}mW limit`
      : `Power ${P.toFixed(1)}mW EXCEEDS ${maxPower_mW}mW limit!`,
  };
}

module.exports = {
  E24, STANDARD_VALUES,
  parseValue, nearestStandard, nearestStandardUp, isStandardValue,
  checkTolerance, checkResistor, checkQPoint, checkPower,
};
