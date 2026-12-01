import * as THREE from 'three';
import type { RawImg } from './ai/vision';

/** 2.5D model from one photo: the depth map lifts a textured mesh; optional mask cuts the subject out. */
export function reliefFromDepth(photo: HTMLImageElement, depth: RawImg, mask: RawImg | null, opts: { strength: number; res: number; solid: boolean }): THREE.Mesh {
  const aspect = photo.naturalWidth / photo.naturalHeight;
  const nx = opts.res, ny = Math.max(2, Math.round(opts.res / aspect));
  const W = 2 * aspect, H = 2;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const sample = (img: RawImg, u: number, v: number) => {
    const x = Math.min(img.width - 1, Math.floor(u * img.width)), y = Math.min(img.height - 1, Math.floor(v * img.height));
    const i = (y * img.width + x) * img.channels;
    return img.channels === 4 ? img.data[i + 3] / 255 : img.data[i] / 255;
  };
  const keep: boolean[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny;
    const d = sample(depth, u, v);
    pos.push((u - 0.5) * W, (0.5 - v) * H, d * opts.strength);
    uv.push(u, 1 - v);
    keep.push(!mask || sample(mask, u, v) > 0.5);
  }
  const front = (nx + 1) * (ny + 1);
  const at = (i: number, j: number) => j * (nx + 1) + i;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    if (keep[a] && keep[b] && keep[c] && keep[d]) idx.push(a, c, b, b, c, d);
  }
  if (opts.solid) {
    // Back side: a flatter mirrored copy so the model reads as a closed object.
    for (let k = 0; k < front; k++) { pos.push(pos[k * 3], pos[k * 3 + 1], -pos[k * 3 + 2] * 0.35 - 0.02); uv.push(uv[k * 2], uv[k * 2 + 1]); }
    const n = idx.length;
    for (let k = 0; k < n; k += 3) idx.push(idx[k] + front, idx[k + 2] + front, idx[k + 1] + front);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const tex = new THREE.Texture(photo); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 }));
  mesh.name = 'relief';
  return mesh;
}

export interface View { photo: HTMLImageElement; mask: RawImg }

/**
 * Multi-photo reconstruction by silhouette carving (visual hull): photos taken
 * all around the object at equal angles (e.g. on a turntable).
 */
export function carveFromViews(views: View[], res = 56, onProgress?: (p: number) => void): THREE.Mesh {
  const N = views.length;
  // Bounding box of each silhouette, normalised to a common scale.
  const boxes = views.map(({ mask }) => {
    let x0 = mask.width, y0 = mask.height, x1 = 0, y1 = 0;
    for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
      const a = mask.data[(y * mask.width + x) * mask.channels + (mask.channels === 4 ? 3 : 0)];
      if (a > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    return { x0, y0, x1, y1, cx: (x0 + x1) / 2, h: Math.max(1, y1 - y0) };
  });
  const inside = (vi: number, u: number, v: number) => {
    // u, v in [-1, 1] (v up); map using the silhouette's height so all views share scale.
    const b = boxes[vi], m = views[vi].mask;
    const px = Math.round(b.cx + (u * b.h) / 2), py = Math.round(b.y0 + ((1 - v) * b.h) / 2);
    if (px < 0 || py < 0 || px >= m.width || py >= m.height) return false;
    return m.data[(py * m.width + px) * m.channels + (m.channels === 4 ? 3 : 0)] > 128;
  };
  const grid = new Uint8Array(res * res * res);
  const c = (i: number) => (i + 0.5) / res * 2 - 1;
  for (let z = 0; z < res; z++) {
    onProgress?.(z / res);
    for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
      const px = c(x), py = c(y), pz = c(z);
      let ok = true;
      for (let k = 0; k < N && ok; k++) {
        const th = (2 * Math.PI * k) / N;
        const u = px * Math.cos(th) - pz * Math.sin(th);
        ok = inside(k, u, py);
      }
      if (ok) grid[(z * res + y) * res + x] = 1;
    }
  }
  // Colour each surface voxel from the photo that faces it most.
  const ctxs = views.map(({ photo }) => {
    const cv = document.createElement('canvas'); cv.width = views[0].mask.width; cv.height = views[0].mask.height;
    const cx = cv.getContext('2d')!; cx.drawImage(photo, 0, 0, cv.width, cv.height);
    return cx.getImageData(0, 0, cv.width, cv.height);
  });
  const colorAt = (px: number, py: number, pz: number) => {
    let best = 0, bestZ = -Infinity;
    for (let k = 0; k < N; k++) { const th = (2 * Math.PI * k) / N; const depth = px * Math.sin(th) + pz * Math.cos(th); if (depth > bestZ) { bestZ = depth; best = k; } }
    const th = (2 * Math.PI * best) / N; const u = px * Math.cos(th) - pz * Math.sin(th);
    const b = boxes[best], img = ctxs[best];
    const ix = Math.min(img.width - 1, Math.max(0, Math.round(b.cx + (u * b.h) / 2))), iy = Math.min(img.height - 1, Math.max(0, Math.round(b.y0 + ((1 - py) * b.h) / 2)));
    const i = (iy * img.width + ix) * 4;
    return [img.data[i] / 255, img.data[i + 1] / 255, img.data[i + 2] / 255];
  };
  const pos: number[] = [], col: number[] = [];
  const s = 2 / res;
  const filled = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < res && y < res && z < res && grid[(z * res + y) * res + x] === 1;
  const FACES: [number[], number[][]][] = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]]],
    [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]], [[0, -1, 0], [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]]],
    [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
  ];
  for (let z = 0; z < res; z++) for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
    if (!filled(x, y, z)) continue;
    let rgb: number[] | null = null;
    for (const [n, q] of FACES) {
      if (filled(x + n[0], y + n[1], z + n[2])) continue;
      rgb ??= colorAt(c(x), c(y), c(z));
      const v = q.map(([a, b, cc]) => [(x + a) * s - 1, (y + b) * s - 1, (z + cc) * s - 1]);
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...v[k]); col.push(...rgb); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  mesh.name = 'scan';
  return mesh;
}
