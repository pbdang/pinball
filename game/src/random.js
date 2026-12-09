// random.js — deterministic seeded RNG for NEBULA PINBALL.
// The simulation never uses Math.random or Date.now: every random draw comes
// from a mulberry32 stream created with a fixed seed, so a fixed input script
// always reproduces the exact same game. Visual-only effects (star twinkle)
// also draw from seeded streams created once at startup.

// mulberry32: small, fast, good-quality 32-bit PRNG.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A named stream wrapper: range helpers plus pick/shuffle, all deterministic.
export function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    range(min, max) {
      return min + (max - min) * next();
    },
    int(min, max) {
      // inclusive min, exclusive max
      return min + Math.floor(next() * (max - min));
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    // Fisher-Yates with this stream.
    shuffle(list) {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const tmp = out[i];
        out[i] = out[j];
        out[j] = tmp;
      }
      return out;
    },
  };
}
