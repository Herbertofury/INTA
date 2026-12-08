/*
MIT License

Copyright (c) 2025 Dustin Brett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Source https://github.com/DustinBrett/daedalOS/blob/ed9c7a54cc50a6e9125333743164830ad56779a5/components/system/Desktop/Wallpapers/Galaxy/config.ts
Source SHA-256 841c8e9a584f643027a9586fdbea0f0fa2bcd5497aa6058cf291e21d24b2bd21
Built by scripts/build-galaxy-wallpaper.mjs. TypeScript syntax removed and module imports relocated.
*/





export const defaultConfig               = {
  faceOn: false,
  speed: 1,
};

/**
 * Density wave model settings (all distances are in galaxy radii, where the
 * visible stellar disk ends near 1.0).
 *
 * Spiral arms emerge from nested elliptical orbits whose major axes are
 * rotated progressively with radius (a log spiral of `armPitch` beyond
 * `spiralStart`). Aligned inner ellipses produce the central bar, and the
 * crowding of neighboring orbits produces the two stellar arms.
 */
export const GALAXY = {
  // Milky Way arm pitch angle in degrees (Vallée 2017: 12-13)
  armPitch: 12.5,
  barAxisRatio: 0.62,
  barRadius: 0.24,
  bulgeRadius: 0.13,
  diskAxisRatio: 0.96,
  diskScaleLength: 0.38,
  // Absolute sampling bound; the visible edge is set by the break, not here
  maxRadius: 1.25,
  // Negative: the disk rotates clockwise on screen, so the arms (whose
  // azimuth increases with radius) trail the rotation like real spirals.
  // The ratio places corotation at ~0.71 R, inside the disk: stars overtake
  // the spiral pattern inside that radius and fall behind it outside,
  // the hallmark of density wave dynamics.
  orbitalSpeed: -0.02,
  // Type II down-bending profile (van der Kruit truncation): beyond the
  // break radius the stellar density falls along a much steeper exponential
  // instead of ending at a hard edge - discs dissolve, they don't stop
  outerBreak: 0.92,
  outerScale: 0.09,
  patternSpeed: -0.028,
  // Arms start winding at the end of the bar
  spiralStart: 0.22,
  // The outer disk is warped into a gentle integral-sign shape (mapped in
  // HI gas for decades and traced in stellar kinematics by Gaia DR2): one
  // side of the rim lifts above the plane while the opposite side dips,
  // growing from warpStart out to the disk edge
  warpAmplitude: 0.055,
  warpStart: 0.6,
};

export const CAMERA = {
  azimuthDriftSpeed: 0.006,
  distance: 2.28,
  elevation: 0.48,
  elevationFaceOn: 1.35,
  elevationJitter: 0.05,
  farPlane: 30,
  fieldOfView: 50,
  mobileDistanceMul: 1.2,
  // Portrait screens show more of the disc from a higher vantage
  mobileElevationAdd: 0.22,
  nearPlane: 0.05,
  parallaxAzimuth: 0.14,
  parallaxElevation: 0.09,
  // Screen-space pan paired with the parallax orbit: the whole frame glides
  // the way the camera swings, so a tilt reads as one coherent motion
  // instead of a rotation about a pinned center
  parallaxPan: 0.055,
  screenShiftY: 0.1,
  // Tilt tracking speed (per second): fast enough to feel attached to the
  // hand, slow enough that the glide stays calm rather than twitchy
  smoothing: 4.5,
};

export const BASE_COUNTS = {
  bulgeGlow: 2600,
  diskGlow: 18000,
  dust: 13000,
  farStars: 2800,
  globularClusters: 110,
  h2Regions: 150,
  haloStars: 1500,
  nearStars: 90,
  oldStars: 64000,
  openClusters: 26,
  youngStars: 7000,
};
