import * as THREE from 'three';
import { LANE_WIDTH, type Character } from '../config';
import type { ObstacleKind } from '../game/spawner';

// Hình khối và màu dùng chung, không tạo lại cho từng vật
const sphere = new THREE.SphereGeometry(1, 20, 14);
const box = new THREE.BoxGeometry(1, 1, 1);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 18);
const cone = new THREE.ConeGeometry(1, 1, 14);
const torus = new THREE.TorusGeometry(1, 0.16, 8, 28);
const disc = new THREE.CircleGeometry(1, 20);
const geos = { sphere, box, cyl, cone, torus, disc };

const mats = new Map<string, THREE.MeshLambertMaterial>();
export function mat(color: string) {
  let m = mats.get(color);
  if (!m) mats.set(color, (m = new THREE.MeshLambertMaterial({ color })));
  return m;
}
const shadowMat = new THREE.MeshBasicMaterial({ color: '#1b1440', transparent: true, opacity: 0.25, depthWrite: false });

type V3 = [number, number, number];
export function part(parent: THREE.Object3D, geo: keyof typeof geos, color: string, pos: V3, size: V3, rot: V3 = [0, 0, 0]) {
  const m = new THREE.Mesh(geos[geo], mat(color));
  m.position.set(...pos);
  m.scale.set(...size);
  m.rotation.set(...rot);
  parent.add(m);
  return m;
}
export function shadow(parent: THREE.Object3D, rx: number, rz: number) {
  const s = new THREE.Mesh(disc, shadowMat);
  s.rotation.x = -Math.PI / 2;
  s.scale.set(rx, rz, 1);
  s.position.y = 0.02;
  parent.add(s);
  return s;
}

export interface Runner {
  root: THREE.Group;
  body: THREE.Group;
  shadow: THREE.Mesh;
  limbs: { legL: THREE.Group; legR: THREE.Group; armL: THREE.Group; armR: THREE.Group };
}

/** Nhân vật cao khoảng 1,7 m, quay lưng về phía camera */
export function makeRunner(c: Character): Runner {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const sh = shadow(root, 0.55, 0.45);
  const dark = '#3a2f4a';

  part(body, 'sphere', c.body, [0, 0.72, 0], [0.4, 0.42, 0.34]);
  part(body, 'sphere', c.accent, [0, 0.66, 0], [0.42, 0.25, 0.36]); // áo
  const head: V3 = [0, 1.28, 0];
  if (c.kind === 'robot') part(body, 'box', c.body, head, [0.82, 0.66, 0.66]);
  else part(body, 'sphere', c.body, head, [0.46, 0.43, 0.43]);
  for (const s of [-1, 1]) {
    part(body, 'sphere', dark, [s * 0.17, 1.32, -0.38], [0.06, 0.09, 0.06]);
    part(body, 'sphere', '#ffb3c7', [s * 0.28, 1.2, -0.34], [0.07, 0.05, 0.05]);
  }
  switch (c.kind) {
    case 'bunny':
      for (const s of [-1, 1]) {
        part(body, 'sphere', c.body, [s * 0.18, 1.86, 0], [0.11, 0.36, 0.09], [0, 0, -s * 0.15]);
        part(body, 'sphere', c.accent, [s * 0.18, 1.86, 0.06], [0.06, 0.26, 0.05], [0, 0, -s * 0.15]);
      }
      part(body, 'sphere', c.accent, [0, 0.55, 0.38], [0.16, 0.16, 0.16]);
      break;
    case 'bear':
      for (const s of [-1, 1]) part(body, 'sphere', c.body, [s * 0.33, 1.64, 0], [0.16, 0.16, 0.1]);
      part(body, 'sphere', c.body, [0, 0.55, 0.36], [0.11, 0.11, 0.11]);
      break;
    case 'cat':
      for (const s of [-1, 1]) part(body, 'cone', c.body, [s * 0.27, 1.7, 0], [0.15, 0.3, 0.1], [0, 0, -s * 0.25]);
      part(body, 'cyl', c.body, [0.08, 0.85, 0.5], [0.06, 0.65, 0.06], [0.5, 0, -0.2]);
      part(body, 'box', '#e07b1f', [0, 1.5, 0.28], [0.4, 0.06, 0.2], [0.6, 0, 0]);
      break;
    case 'frog':
      for (const s of [-1, 1]) {
        part(body, 'sphere', c.body, [s * 0.24, 1.66, -0.05], [0.17, 0.17, 0.17]);
        part(body, 'sphere', '#ffffff', [s * 0.24, 1.7, -0.15], [0.11, 0.11, 0.11]);
      }
      break;
    case 'robot':
      part(body, 'cyl', dark, [0, 1.72, 0], [0.03, 0.25, 0.03]);
      part(body, 'sphere', c.accent, [0, 1.88, 0], [0.1, 0.1, 0.1]);
      for (const s of [-1, 1]) part(body, 'cyl', c.accent, [s * 0.45, 1.28, 0], [0.12, 0.1, 0.12], [0, 0, Math.PI / 2]);
      part(body, 'box', dark, [0, 0.78, 0.33], [0.4, 0.32, 0.12]);
      break;
    case 'dino':
      for (let i = 0; i < 4; i++) part(body, 'cone', c.accent, [0, 1.68 - i * 0.28, 0.22 + (i === 0 ? -0.1 : 0.14)], [0.12, 0.26, 0.12], [0.9, 0, 0]);
      part(body, 'cone', c.body, [0, 0.45, 0.55], [0.2, 0.7, 0.2], [1.9, 0, 0]);
      break;
  }
  const limb = (x: number, y: number, len: number, r: number, color: string, tip: string) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    part(g, 'cyl', color, [0, -len / 2, 0], [r, len, r]);
    part(g, 'sphere', tip, [0, -len, 0], [r * 1.35, r * 1.1, r * 1.6]);
    body.add(g);
    return g;
  };
  return {
    root, body, shadow: sh,
    limbs: {
      legL: limb(-0.18, 0.42, 0.32, 0.11, c.body, dark), legR: limb(0.18, 0.42, 0.32, 0.11, c.body, dark),
      armL: limb(-0.4, 0.88, 0.34, 0.085, c.accent, c.body), armR: limb(0.4, 0.88, 0.34, 0.085, c.accent, c.body),
    },
  };
}

function eyes(g: THREE.Object3D, y: number, z: number, gap: number, r: number) {
  for (const s of [-1, 1]) {
    part(g, 'sphere', '#ffffff', [s * gap, y, z], [r, r * 1.15, r * 0.7]);
    part(g, 'sphere', '#2b2140', [s * gap * 0.92, y, z + r * 0.5], [r * 0.5, r * 0.62, r * 0.4]);
  }
}

/** Vật cản cho một làn, quay mặt về phía bé */
export function makeObstacle(kind: ObstacleKind, lane: number): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case 'baby': {
      const c = ['#4cc26b', '#3fb6d8', '#f08a4b'][lane];
      shadow(g, 0.7, 0.6);
      part(g, 'sphere', c, [0, 0.38, -0.1], [0.5, 0.4, 0.55]);
      part(g, 'sphere', '#fff3c4', [0, 0.34, 0.16], [0.34, 0.3, 0.34]);
      part(g, 'sphere', c, [0, 0.82, 0.18], [0.38, 0.32, 0.36]);
      eyes(g, 0.92, 0.46, 0.16, 0.1);
      for (let i = 0; i < 3; i++) part(g, 'cone', '#ffd23f', [0, 1.14 - i * 0.2, 0.1 - i * 0.24], [0.1, 0.22, 0.1], [-0.4 * i, 0, 0]);
      for (const s of [-1, 1]) part(g, 'sphere', c, [s * 0.3, 0.08, 0.2], [0.16, 0.1, 0.22]);
      break;
    }
    case 'log':
      shadow(g, LANE_WIDTH / 2, 0.45);
      part(g, 'cyl', '#a9683a', [0, 0.36, 0], [0.36, LANE_WIDTH, 0.36], [0, 0, Math.PI / 2]);
      part(g, 'cyl', '#8a5230', [0.35, 0.36, 0], [0.37, 0.12, 0.37], [0, 0, Math.PI / 2]);
      part(g, 'sphere', '#6cc24a', [-0.4, 0.68, 0], [0.3, 0.1, 0.24]);
      if (lane !== 1) part(g, 'cyl', '#f1cf9b', [lane === 0 ? -1.01 : 1.01, 0.36, 0], [0.3, 0.04, 0.3], [0, 0, Math.PI / 2]);
      break;
    case 'ptero': {
      const c = '#f26b8a';
      shadow(g, 0.9, 0.35);
      const fly = new THREE.Group();
      fly.name = 'fly';
      fly.position.y = 1.65;
      part(fly, 'sphere', c, [0, 0, 0], [0.3, 0.28, 0.5]);
      part(fly, 'sphere', c, [0, 0.16, 0.42], [0.25, 0.23, 0.26]);
      part(fly, 'cone', '#ffc93c', [0, 0.1, 0.82], [0.13, 0.5, 0.13], [Math.PI / 2, 0, 0]);
      part(fly, 'cone', '#ffc93c', [0, 0.36, 0.2], [0.1, 0.45, 0.1], [-1.1, 0, 0]);
      eyes(fly, 0.24, 0.6, 0.13, 0.08);
      for (const s of [-1, 1]) {
        const w = new THREE.Group();
        w.name = s < 0 ? 'wingL' : 'wingR';
        w.position.x = s * 0.2;
        part(w, 'sphere', '#ff9db2', [s * 0.4, 0, -0.05], [0.48, 0.05, 0.32]);
        fly.add(w);
      }
      g.add(fly);
      break;
    }
    case 'big': {
      const c = ['#7d5be0', '#e8533f', '#2f9e77'][lane];
      shadow(g, 1, 1);
      part(g, 'sphere', c, [0, 1.1, -0.2], [0.85, 1.0, 0.8]);
      part(g, 'sphere', '#ffe9b8', [0, 1.0, 0.2], [0.6, 0.78, 0.5]);
      part(g, 'sphere', c, [0, 2.3, 0.2], [0.72, 0.58, 0.66]);
      part(g, 'sphere', c, [0, 2.12, 0.7], [0.5, 0.32, 0.4]);
      eyes(g, 2.55, 0.68, 0.3, 0.19);
      for (const s of [-1, 1]) {
        part(g, 'sphere', '#2b2140', [s * 0.14, 2.25, 1.06], [0.04, 0.04, 0.03]);
        part(g, 'cone', '#ffffff', [s * 0.2, 1.88, 0.95], [0.06, 0.16, 0.06], [Math.PI, 0, 0]);
        part(g, 'sphere', c, [s * 0.72, 1.4, 0.4], [0.16, 0.16, 0.34]);
        part(g, 'sphere', c, [s * 0.45, 0.22, 0.2], [0.32, 0.24, 0.5]);
      }
      for (let i = 0; i < 4; i++) part(g, 'cone', '#ffd23f', [0, 2.95 - i * 0.42, -0.2 - i * 0.25], [0.18, 0.42, 0.18], [-0.35 * i, 0, 0]);
      break;
    }
  }
  return g;
}

export function makeCoin(): THREE.Group {
  const g = new THREE.Group();
  part(g, 'cyl', '#ffc400', [0, 0, 0], [0.34, 0.09, 0.34], [Math.PI / 2, 0, 0]);
  part(g, 'torus', '#ff9f0a', [0, 0, 0], [0.32, 0.32, 0.5]);
  part(g, 'cyl', '#fff0a0', [0, 0, 0], [0.16, 0.12, 0.16], [Math.PI / 2, 0, 0]);
  return g;
}

const FONT = '"Baloo 2", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif';

/** Vẽ chữ vừa khít khung, trả về texture. Người gọi tự dispose. */
export function textTexture(text: string, w: number, h: number, bg: string | null, fg: string, border?: string) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  if (bg) {
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(6, 6, w - 12, h - 12, h * 0.2);
    g.fill();
    if (border) {
      g.lineWidth = 12;
      g.strokeStyle = border;
      g.stroke();
    }
  }
  let size = h * 0.66;
  do g.font = `800 ${(size *= 0.94)}px ${FONT}`;
  while (g.measureText(text).width > w * 0.84 && size > 12);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = fg;
  g.fillText(text, w / 2, h / 2 + size * 0.06);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const plane = new THREE.PlaneGeometry(1, 1);
export function makePanel(text: string, w: number, h: number, bg: string | null, fg: string, border?: string) {
  const map = textTexture(text, Math.round((256 * w) / h), 256, bg, fg, border);
  const m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map, transparent: true, fog: false }));
  m.scale.set(w, h, 1);
  return m;
}
export function disposePanels(o: THREE.Object3D) {
  o.traverse((c) => {
    if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshBasicMaterial && c.material.map) {
      c.material.map.dispose();
      c.material.dispose();
    }
  });
}

export const LANE_COLORS = ['#ff5b6e', '#ffb300', '#1fb6a6'];

/** Cổng ba đáp án */
export function makeQuestionGate(options: string[]): THREE.Group {
  const g = new THREE.Group();
  const half = LANE_WIDTH * 1.5;
  for (const s of [-1, 1]) part(g, 'cyl', '#ffffff', [s * half, 1.9, 0], [0.12, 3.8, 0.12]);
  part(g, 'cyl', '#ffffff', [0, 3.85, 0], [0.12, half * 2, 0.12], [0, 0, Math.PI / 2]);
  options.forEach((o, i) => {
    const p = makePanel(o, 1.8, 1.5, '#ffffff', '#2b2140', LANE_COLORS[i]);
    p.position.set((i - 1) * LANE_WIDTH, 2.95, 0.05);
    p.name = `option${i}`;
    g.add(p);
    part(g, 'box', LANE_COLORS[i], [(i - 1) * LANE_WIDTH, 0.04, 0], [LANE_WIDTH * 0.92, 0.04, 1.4]);
  });
  return g;
}

export function makeFinish(): THREE.Group {
  const g = new THREE.Group();
  const half = LANE_WIDTH * 1.5 + 0.2;
  for (const s of [-1, 1]) {
    part(g, 'cyl', '#ffffff', [s * half, 2, 0], [0.16, 4, 0.16]);
    part(g, 'sphere', '#ffb300', [s * half, 4.3, 0], [0.4, 0.4, 0.4]);
  }
  for (let i = 0; i < 14; i++)
    for (let j = 0; j < 3; j++)
      part(g, 'box', (i + j) % 2 ? '#22202e' : '#ffffff', [-half + (i + 0.5) * ((half * 2) / 14), 3.3 + j * 0.45, 0], [(half * 2) / 14, 0.45, 0.16]);
  const label = makePanel('ĐÍCH', 2.8, 1.15, '#ffd23f', '#2b2140', '#2b2140');
  label.position.set(0, 3.75, 0.12);
  g.add(label);
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 2; j++)
      part(g, 'box', (i + j) % 2 ? '#22202e' : '#ffffff', [-3 + (i + 0.5) * 0.5, 0.02, j * 0.5], [0.5, 0.02, 0.5]);
  return g;
}

export function makeTree(shape: 'round' | 'cone' | 'palm' | 'planet', color: string, trunk: string): THREE.Group {
  const g = new THREE.Group();
  switch (shape) {
    case 'round':
      part(g, 'cyl', trunk, [0, 1, 0], [0.25, 2, 0.25]);
      part(g, 'sphere', color, [0, 3, 0], [1.3, 1.5, 1.3]);
      part(g, 'sphere', color, [0.9, 2.5, 0.2], [0.8, 0.8, 0.8]);
      break;
    case 'cone':
      part(g, 'cyl', trunk, [0, 0.6, 0], [0.25, 1.2, 0.25]);
      for (let i = 0; i < 3; i++) part(g, 'cone', color, [0, 1.9 + i * 1.0, 0], [1.5 - i * 0.35, 1.7, 1.5 - i * 0.35]);
      break;
    case 'palm':
      part(g, 'cyl', trunk, [0.15, 1.8, 0], [0.2, 3.7, 0.2], [0, 0, -0.1]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        part(g, 'sphere', color, [0.3 + Math.cos(a) * 0.9, 3.5, Math.sin(a) * 0.9], [1.1, 0.12, 0.35], [0, -a, -0.35]);
      }
      part(g, 'sphere', '#8a5a33', [0.3, 3.35, 0.3], [0.2, 0.2, 0.2]);
      break;
    case 'planet':
      part(g, 'sphere', color, [0, 3.4, 0], [1.2, 1.2, 1.2]);
      part(g, 'torus', '#ffffff', [0, 3.4, 0], [1.9, 1.9, 0.6], [1.2, 0.3, 0]);
      break;
  }
  return g;
}
