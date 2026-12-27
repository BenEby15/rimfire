// map: one character per slot. r red, o orange, s silver, . gap. Upper case takes two hits.
// Optional per level: speed (start speed, default 3.0), par (clear-bonus seconds, default 60).
export const LEVELS = [
  {
    name: 'First Ring',
    rings: [
      { z0: 1.30, z1: 1.64, spin: 0.22, slots: 12, map: 'rr.rrr.rrr.r' },
      { z0: 1.94, z1: 2.28, spin: 0.30, slots: 12, map: 'oooooooooooo' },
      { z0: 2.74, z1: 3.08, spin: 0.38, slots: 12, map: 'rsrrrsrrrsrr' },
    ],
  },
  // Four thin rings. Their gaps drift in and out of line, opening lanes to the core.
  {
    name: 'Slipstream',
    speed: 3.15,
    par: 70,
    rings: [
      { z0: 1.45, z1: 1.67, spin: 0.18, slots: 12, map: '.rrr.rrr.rrr' },
      { z0: 1.95, z1: 2.17, spin: 0.28, slots: 12, map: '.ooo.ooo.ooo' },
      { z0: 2.45, z1: 2.67, spin: 0.38, slots: 12, map: '.rrr.rrr.rrr' },
      { z0: 2.95, z1: 3.17, spin: 0.48, slots: 12, map: 's.sssss.ssss' },
    ],
  },
  // A sealed front ring with a deep pocket behind it: break in and the ball runs wild.
  {
    name: 'The Vault',
    speed: 3.3,
    par: 70,
    rings: [
      { z0: 1.40, z1: 1.64, spin: 0.25, slots: 16, map: 'rrrrrrrrrrrrrrrr' },
      { z0: 2.29, z1: 2.53, spin: 0.35, slots: 16, map: 'oooooooooooooooo' },
      { z0: 2.87, z1: 3.11, spin: 0.45, slots: 16, map: '.s.s.s.s.s.s.s.s' },
    ],
  },
];
