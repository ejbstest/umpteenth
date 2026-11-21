/**
 * HDBSCAN (Campello, Moulavi and Sander 2013; McInnes, Healy and Astels 2017), written for the
 * browser worker. Memory is linear: distances are recomputed instead of stored, so a few
 * thousand 384-dimension vectors fit easily. Time is O(n² · d), with progress callbacks.
 *
 * Steps: core distances (k nearest neighbours), a minimum spanning tree over mutual
 * reachability distance (Prim), single-linkage merges, the condensed tree, then cluster
 * selection by excess of mass.
 */

export interface HdbscanOptions {
  /** Smallest group that counts as a cluster. */
  minClusterSize: number;
  /** Neighbours used for core distance, including the point itself. Defaults to minClusterSize. */
  minSamples?: number;
  /** 'cosine' expects unit-length vectors. */
  metric?: 'cosine' | 'euclidean';
  onProgress?: (phase: 'core' | 'tree', done: number, total: number) => void;
}

export interface HdbscanResult {
  /** Cluster index per point, or -1 for noise. */
  labels: Int32Array;
  /** How firmly each point belongs to its cluster, 0–1 (0 for noise). */
  probabilities: Float32Array;
  clusterCount: number;
}

function flatten(vectors: ArrayLike<number>[]): { data: Float32Array; n: number; d: number } {
  const n = vectors.length;
  const d = n ? vectors[0]!.length : 0;
  const data = new Float32Array(n * d);
  vectors.forEach((v, i) => {
    for (let j = 0; j < d; j++) data[i * d + j] = v[j]!;
  });
  return { data, n, d };
}

export function hdbscan(vectors: ArrayLike<number>[], opts: HdbscanOptions): HdbscanResult {
  const { data, n, d } = flatten(vectors);
  const mcs = Math.max(2, opts.minClusterSize);
  const k = Math.max(1, opts.minSamples ?? mcs);
  const cosine = (opts.metric ?? 'cosine') === 'cosine';
  const empty = (): HdbscanResult => ({ labels: new Int32Array(n).fill(-1), probabilities: new Float32Array(n), clusterCount: 0 });
  if (n < mcs) return empty();

  const dist = (a: number, b: number): number => {
    const oa = a * d;
    const ob = b * d;
    let s = 0;
    if (cosine) {
      for (let j = 0; j < d; j++) s += data[oa + j]! * data[ob + j]!;
      return Math.max(0, 1 - s);
    }
    for (let j = 0; j < d; j++) {
      const x = data[oa + j]! - data[ob + j]!;
      s += x * x;
    }
    return Math.sqrt(s);
  };

  // 1. Core distance: distance to the (k-1)th nearest other point (k counts the point itself).
  const core = new Float64Array(n);
  const need = k - 1;
  if (need > 0) {
    // Per-row max-heaps of the `need` smallest distances, filled from each pair once.
    const heaps = new Float64Array(n * need).fill(Infinity);
    const push = (row: number, v: number) => {
      const o = row * need;
      if (v >= heaps[o]!) return; // heap root is the largest kept
      heaps[o] = v;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < need && heaps[o + l]! > heaps[o + m]!) m = l;
        if (r < need && heaps[o + r]! > heaps[o + m]!) m = r;
        if (m === i) break;
        const t = heaps[o + i]!;
        heaps[o + i] = heaps[o + m]!;
        heaps[o + m] = t;
        i = m;
      }
    };
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const v = dist(i, j);
        push(i, v);
        push(j, v);
      }
      if (opts.onProgress && i % 64 === 0) opts.onProgress('core', i, n);
    }
    for (let i = 0; i < n; i++) core[i] = heaps[i * need]!;
  }

  // 2. Minimum spanning tree over mutual reachability distance (dense Prim).
  const inTree = new Uint8Array(n);
  const best = new Float64Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const edges: { a: number; b: number; w: number }[] = [];
  let u = 0;
  inTree[0] = 1;
  for (let step = 1; step < n; step++) {
    let next = -1;
    let nextW = Infinity;
    const cu = core[u]!;
    for (let v = 0; v < n; v++) {
      if (inTree[v]) continue;
      const w = Math.max(cu, core[v]!, dist(u, v));
      if (w < best[v]!) {
        best[v] = w;
        from[v] = u;
      }
      if (best[v]! < nextW) {
        nextW = best[v]!;
        next = v;
      }
    }
    inTree[next] = 1;
    edges.push({ a: from[next]!, b: next, w: nextW });
    u = next;
    if (opts.onProgress && step % 64 === 0) opts.onProgress('tree', step, n);
  }
  edges.sort((x, y) => x.w - y.w);

  // 3. Single-linkage merges. Node ids 0..n-1 are points; n.. are merges.
  const parentUF = new Int32Array(2 * n - 1).map((_, i) => i);
  const find = (x: number): number => {
    while (parentUF[x] !== x) {
      parentUF[x] = parentUF[parentUF[x]!]!;
      x = parentUF[x]!;
    }
    return x;
  };
  const left = new Int32Array(n - 1);
  const right = new Int32Array(n - 1);
  const height = new Float64Array(n - 1);
  const size = new Int32Array(2 * n - 1).fill(1);
  edges.forEach((e, i) => {
    const ra = find(e.a);
    const rb = find(e.b);
    const id = n + i;
    left[i] = ra;
    right[i] = rb;
    height[i] = e.w;
    size[id] = size[ra]! + size[rb]!;
    parentUF[ra] = id;
    parentUF[rb] = id;
  });
  const root = 2 * n - 2;
  const lambdaOf = (w: number) => (w > 0 ? 1 / w : Number.MAX_VALUE);

  // 4. Condensed tree: (parent cluster, child cluster or point, lambda, size).
  type Row = { parent: number; child: number; lambda: number; size: number };
  const rows: Row[] = [];
  const clusterOfNode = new Int32Array(2 * n - 1).fill(-1);
  let nextLabel = n; // cluster labels start at n, root cluster = n
  clusterOfNode[root] = nextLabel++;
  const leavesOf = (node: number, out: number[]) => {
    const stack = [node];
    while (stack.length) {
      const x = stack.pop()!;
      if (x < n) out.push(x);
      else {
        stack.push(left[x - n]!, right[x - n]!);
      }
    }
  };
  const queue = [root];
  while (queue.length) {
    const node = queue.shift()!;
    if (node < n) continue;
    const c = clusterOfNode[node]!;
    const i = node - n;
    const l = left[i]!;
    const r = right[i]!;
    const lam = lambdaOf(height[i]!);
    const ls = size[l]!;
    const rs = size[r]!;
    if (ls >= mcs && rs >= mcs) {
      for (const child of [l, r]) {
        clusterOfNode[child] = nextLabel++;
        rows.push({ parent: c, child: clusterOfNode[child]!, lambda: lam, size: size[child]! });
        queue.push(child);
      }
    } else {
      for (const [child, s] of [
        [l, ls],
        [r, rs],
      ] as const) {
        if (s >= mcs) {
          clusterOfNode[child] = c; // the cluster carries on, shrinking
          queue.push(child);
        } else {
          const pts: number[] = [];
          leavesOf(child, pts);
          for (const p of pts) rows.push({ parent: c, child: p, lambda: lam, size: 1 });
        }
      }
    }
  }

  // 5. Stability of each cluster.
  const clusterIds = [...new Set(rows.map((r) => r.parent).concat(rows.filter((r) => r.child >= n).map((r) => r.child)))].sort((a, b) => a - b);
  if (clusterIds.length === 0) return empty();
  const birth = new Map<number, number>([[n, 0]]);
  for (const r of rows) if (r.child >= n) birth.set(r.child, r.lambda);
  const stability = new Map<number, number>(clusterIds.map((c) => [c, 0]));
  const children = new Map<number, number[]>();
  for (const r of rows) {
    stability.set(r.parent, stability.get(r.parent)! + (Math.min(r.lambda, 1e12) - Math.min(birth.get(r.parent) ?? 0, 1e12)) * r.size);
    if (r.child >= n) {
      const list = children.get(r.parent) ?? [];
      list.push(r.child);
      children.set(r.parent, list);
    }
  }

  // 6. Excess of mass: keep a cluster unless its children together are more stable. The root is never selected.
  const selected = new Map<number, boolean>();
  const descend = (c: number, f: (x: number) => void) => {
    for (const ch of children.get(c) ?? []) {
      f(ch);
      descend(ch, f);
    }
  };
  for (const c of [...clusterIds].reverse()) {
    if (c === n) continue;
    const kids = children.get(c) ?? [];
    const sum = kids.reduce((a, ch) => a + stability.get(ch)!, 0);
    if (kids.length && sum > stability.get(c)!) {
      selected.set(c, false);
      stability.set(c, sum);
    } else {
      selected.set(c, true);
      descend(c, (x) => selected.set(x, false));
    }
  }

  // 7. Labels: a point belongs to the selected cluster it fell out of, or one of its ancestors.
  const parentCluster = new Map<number, number>();
  for (const r of rows) if (r.child >= n) parentCluster.set(r.child, r.parent);
  const chosen = clusterIds.filter((c) => selected.get(c));
  const index = new Map(chosen.map((c, i) => [c, i]));
  const labels = new Int32Array(n).fill(-1);
  const pointLambda = new Float64Array(n);
  const maxLambda = new Map<number, number>();
  for (const r of rows) {
    if (r.child >= n) continue;
    let c: number | undefined = r.parent;
    while (c !== undefined && !selected.get(c)) c = parentCluster.get(c);
    if (c === undefined) continue;
    labels[r.child] = index.get(c)!;
    pointLambda[r.child] = r.lambda;
    maxLambda.set(c, Math.max(maxLambda.get(c) ?? 0, Math.min(r.lambda, 1e12)));
  }
  const probabilities = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    if (labels[p]! < 0) continue;
    const m = maxLambda.get(chosen[labels[p]!]!) ?? 1;
    probabilities[p] = m > 0 ? Math.min(1, Math.min(pointLambda[p]!, 1e12) / m) : 1;
  }
  return { labels, probabilities, clusterCount: chosen.length };
}
