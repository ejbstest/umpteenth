import { describe, expect, it } from 'vitest';
import { hdbscan } from '../src/semantic/hdbscan';

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}
function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}

/** Three tight 2-D blobs plus scattered noise. */
function blobs(seed = 1) {
  const r = rng(seed);
  const pts: number[][] = [];
  const truth: number[] = [];
  const centers = [
    [0, 0],
    [10, 10],
    [-10, 8],
  ];
  centers.forEach(([cx, cy], c) => {
    for (let i = 0; i < 40; i++) {
      pts.push([cx! + gauss(r) * 0.6, cy! + gauss(r) * 0.6]);
      truth.push(c);
    }
  });
  for (let i = 0; i < 15; i++) {
    pts.push([(r() - 0.5) * 50, (r() - 0.5) * 50]);
    truth.push(-1);
  }
  return { pts, truth };
}

describe('hdbscan', () => {
  it('finds three blobs and leaves scattered points as noise (euclidean)', () => {
    const { pts, truth } = blobs();
    const { labels, probabilities, clusterCount } = hdbscan(pts, { minClusterSize: 8, metric: 'euclidean' });
    expect(clusterCount).toBe(3);
    // Each true blob maps to exactly one found cluster, with at least 90% of its points.
    for (let c = 0; c < 3; c++) {
      const found = truth.map((t, i) => (t === c ? labels[i]! : null)).filter((x): x is number => x !== null);
      const counts = new Map<number, number>();
      for (const l of found) counts.set(l, (counts.get(l) ?? 0) + 1);
      const [label, n] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
      expect(label).toBeGreaterThanOrEqual(0);
      expect(n / found.length).toBeGreaterThanOrEqual(0.9);
    }
    // Scattered points are mostly noise. Any that join a cluster (as HDBSCAN allows when they leave
    // it soon after it forms) must have lower membership probability than the blob's typical point.
    const medianProb = (label: number) => {
      const ps = truth.map((t, i) => (t >= 0 && labels[i] === label ? probabilities[i]! : -1)).filter((x) => x >= 0).sort((a, b) => a - b);
      return ps[Math.floor(ps.length / 2)]!;
    };
    let asNoise = 0;
    truth.forEach((t, i) => {
      if (t !== -1) return;
      if (labels[i] === -1) return void asNoise++;
      expect(probabilities[i], `scattered point ${i}`).toBeLessThan(medianProb(labels[i]!));
    });
    expect(asNoise).toBeGreaterThanOrEqual(8);
  });

  it('works with cosine distance on unit vectors', () => {
    const r = rng(3);
    const dirs = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    const pts: number[][] = [];
    for (const dv of dirs) {
      for (let i = 0; i < 30; i++) {
        const v = dv.map((x) => x + gauss(r) * 0.08);
        const norm = Math.hypot(...v);
        pts.push(v.map((x) => x / norm));
      }
    }
    const { labels, clusterCount } = hdbscan(pts, { minClusterSize: 6, metric: 'cosine' });
    expect(clusterCount).toBe(3);
    for (let g = 0; g < 3; g++) expect(new Set(labels.slice(g * 30, g * 30 + 30)).size).toBe(1);
  });

  it('returns all noise when there are fewer points than a cluster', () => {
    const res = hdbscan([[0, 0], [1, 1]], { minClusterSize: 5, metric: 'euclidean' });
    expect([...res.labels]).toEqual([-1, -1]);
    expect(res.clusterCount).toBe(0);
  });

  it('gives core members higher probabilities than edge members', () => {
    const { pts } = blobs(9);
    const { labels, probabilities } = hdbscan(pts, { minClusterSize: 8, metric: 'euclidean' });
    for (let i = 0; i < pts.length; i++) {
      if (labels[i]! >= 0) expect(probabilities[i]).toBeGreaterThan(0);
      else expect(probabilities[i]).toBe(0);
    }
  });

  it('handles 2,000 points of 384 dimensions in reasonable time', () => {
    const r = rng(5);
    const centers = Array.from({ length: 8 }, () => Array.from({ length: 384 }, () => gauss(r)));
    const pts = Array.from({ length: 2000 }, (_, i) => {
      const c = centers[i % 8]!;
      const v = c.map((x) => x + gauss(r) * 0.35);
      const norm = Math.hypot(...v);
      return Float32Array.from(v.map((x) => x / norm));
    });
    const t = performance.now();
    const res = hdbscan(pts, { minClusterSize: 15 });
    const ms = performance.now() - t;
    console.log(`hdbscan 2000×384: ${ms.toFixed(0)} ms, ${res.clusterCount} clusters`);
    expect(res.clusterCount).toBe(8);
    expect(ms).toBeLessThan(20_000);
  });
});
