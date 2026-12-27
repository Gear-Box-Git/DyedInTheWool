import { FLOCKS, INK } from '../contracts.ts';

// STUB: a flat drawing until the 3D portraits land.
export function createPortraits(size: number): { get(colour: number): string; dispose(): void } {
  const made: (string | undefined)[] = [];
  return {
    get(c) {
      if (made[c]) return made[c]!;
      const v = document.createElement('canvas');
      v.width = v.height = size;
      const g = v.getContext('2d')!;
      g.scale(size / 100, size / 100);
      g.fillStyle = '#b9c77a'; g.fillRect(0, 0, 100, 100);
      g.fillStyle = '#8aa84a'; g.fillRect(0, 62, 100, 40);
      g.fillStyle = FLOCKS[c].css; g.beginPath(); g.ellipse(58, 56, 32, 26, 0, 0, 7); g.fill();
      g.fillStyle = INK; g.fillRect(40, 76, 7, 18); g.fillRect(66, 76, 7, 18);
      g.beginPath(); g.ellipse(30, 42, 13, 17, 0.2, 0, 7); g.fill();
      g.strokeStyle = '#e4d3ae'; g.lineWidth = 6; g.beginPath(); g.arc(44, 40, c === 1 ? 15 : 9, 3.6, 8.4); g.stroke();
      g.fillStyle = '#f0c040'; g.beginPath(); g.arc(25, 38, 2.5, 0, 7); g.fill();
      return (made[c] = v.toDataURL());
    },
    dispose() { made.length = 0; },
  };
}
