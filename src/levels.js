// map: one character per slot. r red, o orange, s silver, . gap. Upper case takes two hits.
export const LEVELS = [
  {
    name: 'First Ring',
    rings: [
      { z0: 1.30, z1: 1.64, spin: 0.22, slots: 12, map: 'rr.rrr.rrr.r' },
      { z0: 1.94, z1: 2.28, spin: 0.30, slots: 12, map: 'oooooooooooo' },
      { z0: 2.74, z1: 3.08, spin: 0.38, slots: 12, map: 'rsrrrsrrrsrr' },
    ],
  },
];
