// Derived from the original VW Type 1 odometer.lua by MrX13415, bCDDL 1.1.
// Only the five drums wired to odometerdigit4 through odometerdigit8 are visible.
export function odometerAngles(meters, imperial) {
  const mileage = Math.round(Math.max(0, meters) * 10) / 10;
  const distance = imperial ? Math.round(mileage * 0.621371) : mileage;
  const angles = [];
  let previousAngle = 0;
  let previousOverflow = false;
  for (let index = 0; index < 8; index++) {
    const raw = Math.floor((distance * (36 / 10 ** index)) % 360);
    const angle = index < 4 ? raw : raw - raw % 36 + (previousOverflow ? previousAngle - 324 : 0);
    if (index >= 3) angles.push(angle);
    previousAngle = angle;
    previousOverflow = raw > 324;
  }
  return angles;
}

// JBeam speedometer props supply the maximum wheel speed, zero offset and
// degrees per meter per second for each original gauge face.
const speedometers = {
  bug_speedo_mph_90: [40.23353,-20.11677,6.71082],
  bug_speedo_mph_150: [67.05589,-33.52794,4.026492],
  bug_speedo_mph_200: [89.40785,-44.70393,3.019869],
  bug_speedo_km_140: [38.88887,-19.44444,6.94286],
  bug_speedo_km_240: [66.66666,-33.33333,4.05],
  bug_speedo_km_320: [88.88888,-44.44444,3.0375],
};

export function speedometerAngle(part, speed) {
  const [maximum,offset,multiplier] = speedometers[part] ?? speedometers.bug_speedo_mph_90;
  return (Math.min(Math.abs(speed),maximum) + offset) * multiplier;
}
