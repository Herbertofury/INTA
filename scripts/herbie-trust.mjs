// Trust bounds, clean-driving cadence and torque interpolation from
// vehicles/bug/lua/hrb/hrb.lua in the pinned Volkswagen v28 release.
const minimumTrust = -150;
const maximumTrust = 500;
const clampTrust = value => Math.min(maximumTrust, Math.max(minimumTrust, value));

export function readTorqueCurves(csv) {
  const curves = csv.trim().split(/\r?\n/u).map(line => line.replace(/,\s*$/u, '').split(',').map(Number));
  if (curves.length !== 3 || curves.some(curve => curve.length !== 14000 || !curve.every(Number.isFinite))) {
    throw new Error('The original Herbie torque table has an unexpected format');
  }
  return curves;
}

export function herbieTorque(curves, rpm, trust) {
  // The Lua controller indexes this table from 1 and corrects its lower two
  // curves by the same factor to account for the v28 engine friction.
  const index = Math.min(curves[0].length - 1, Math.max(0, Math.round(rpm) - 1));
  const normal = curves[1][index] * 3;
  const trustValue = clampTrust(trust);
  if (trustValue >= 0) return normal + (curves[0][index] - normal) * trustValue / maximumTrust;
  return normal + (curves[2][index] * 3 - normal) * trustValue / minimumTrust;
}

export function createHerbieTrust(initial) {
  let trust = clampTrust(Number.isFinite(initial) ? Math.round(initial) : 0);
  let steering = false;
  let steeringCooldown = 100;
  let cleanFrames = 0;

  return {
    get value() {
      return trust;
    },
    sample({wheelSpeed, steeringInput, obstructed}) {
      if (steeringInput !== 0) {
        steering = true;
        steeringCooldown = 100;
      } else if (steeringCooldown > 0) {
        steeringCooldown--;
      } else {
        steering = false;
      }
      // The web chassis has no breakable beams. A blocked drive clears this
      // clean run; it cannot be treated as a measured BeamNG damage event.
      if (obstructed) {
        cleanFrames = 0;
      } else if (steering && wheelSpeed > 2 && ++cleanFrames === 400) {
        cleanFrames = 0;
        trust = clampTrust(trust + (trust < 0 ? 4 : 2));
        return true;
      }
      return false;
    },
  };
}
