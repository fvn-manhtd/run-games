import * as THREE from 'three';
import { JUMP_HEIGHT, LANE_WIDTH, STAGES, laneX, type Character, type Theme } from '../config';
import type { GameEvent, Simulation } from '../game/simulation';
import { VIEW_AHEAD } from '../game/simulation';
import { disposePanels, makeCoin, makeFinish, makeObstacle, makePanel, makeQuestionGate, makeRunner, makeTree, mat, part, type Runner } from './models';

const BAND = 8;
const BANDS = Math.ceil((VIEW_AHEAD + 30) / BAND);
const TRACK_WIDTH = LANE_WIDTH * 3;
const CONFETTI = ['#ff5b6e', '#ffd23f', '#1fb6a6', '#5b8def', '#b56cff', '#ffffff'];
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

interface Slot { obj: THREE.Object3D; index: number }

export class Stage3D {
  private renderer: THREE.WebGLRenderer;
  private world: World | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    const fit = () => {
      this.renderer.setSize(innerWidth, innerHeight, false);
      this.world?.resize(innerWidth / innerHeight);
    };
    addEventListener('resize', fit);
    fit();
  }

  load(sim: Simulation, chars: Character[], theme = STAGES[sim.options.stage ?? 0]) {
    this.world?.dispose();
    this.world = new World(sim, chars, theme);
    this.world.resize(innerWidth / innerHeight);
  }

  handle(events: GameEvent[]) {
    this.world?.handle(events);
  }

  render(dt: number) {
    if (!this.world) return;
    this.world.update(dt);
    this.renderer.render(this.world.scene, this.world.camera);
  }

  get drawCalls() {
    return this.renderer.info.render.calls;
  }
}

class World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 260);
  private trackX: number[];
  private runners: Runner[];
  private objects = new Map<string, { obj: THREE.Object3D; pos: number }>();
  private bands: Slot[] = [];
  private trees: Slot[] = [];
  private backdrop = new THREE.Group();
  private time = 0;
  private focus = 0;
  private shake = 0;
  private sky: THREE.Texture;
  private confetti: THREE.InstancedMesh;
  private bits: { p: THREE.Vector3; v: THREE.Vector3; life: number; spin: number }[] = [];
  private nextBit = 0;
  private dummy = new THREE.Object3D();

  constructor(private sim: Simulation, chars: Character[], private theme: Theme) {
    const two = sim.players.length === 2;
    this.trackX = two ? [-4.3, 4.3] : [0];
    this.sky = skyTexture(theme);
    this.scene.background = this.sky;
    this.scene.fog = new THREE.Fog(theme.horizon, 45, VIEW_AHEAD);
    this.scene.add(new THREE.HemisphereLight('#ffffff', theme.horizon, 2.1));
    const sun = new THREE.DirectionalLight('#fff4e0', 1.9);
    sun.position.set(6, 12, 8);
    this.scene.add(sun);

    this.buildTracks();
    this.buildScenery();

    this.runners = sim.players.map((p) => {
      // Hai bé chọn trùng nhân vật vẫn phân biệt được nhờ màu áo
      const c = chars[p.index];
      const r = makeRunner(two ? { ...c, accent: p.index ? '#ff4f93' : '#2f9bff' } : c);
      if (two) {
        const tag = makePanel(`Bé ${p.index + 1}`, 1.3, 0.5, '#ffffff', '#2b2140', p.index ? '#ff4f93' : '#2f9bff');
        tag.position.y = 2.65;
        r.root.add(tag);
      }
      this.scene.add(r.root);
      return r;
    });

    if (sim.course.length)
      this.trackX.forEach((x) => {
        const f = makeFinish();
        f.position.set(x, 0, -sim.course.length!);
        this.scene.add(f);
      });

    this.confetti = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 0.04), new THREE.MeshBasicMaterial(), 260);
    this.confetti.frustumCulled = false;
    const color = new THREE.Color();
    for (let i = 0; i < 260; i++) {
      this.bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, spin: hash(i) * 8 });
      this.confetti.setColorAt(i, color.set(CONFETTI[i % CONFETTI.length]));
    }
    this.scene.add(this.confetti);
    this.update(0);
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    // Màn hình hẹp: mở góc nhìn để vẫn thấy đủ đường chạy
    this.camera.fov = aspect > 1.5 ? 52 : Math.min(85, 52 * (1.5 / aspect));
    this.camera.updateProjectionMatrix();
  }

  private buildTracks() {
    for (let i = 0; i < BANDS; i++) {
      const g = new THREE.Group();
      for (const x of this.trackX) {
        part(g, 'box', '#ffffff', [x, -0.12, 0], [TRACK_WIDTH + 0.5, 0.2, BAND]);
        const top = part(g, 'box', '#ffffff', [x, -0.02, 0], [TRACK_WIDTH, 0.04, BAND]);
        top.name = 'top';
        for (const s of [-0.5, 0.5]) part(g, 'box', '#ffffff', [x + s * LANE_WIDTH, 0.004, 0], [0.07, 0.01, BAND]);
      }
      this.scene.add(g);
      this.bands.push({ obj: g, index: NaN });
    }
  }

  private buildScenery() {
    const { theme } = this;
    part(this.backdrop, 'box', theme.horizon, [0, -3.2, -40], [400, 1, 320]);
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1;
      part(this.backdrop, 'sphere', theme.hills[i % theme.hills.length],
        [side * (24 + hash(i) * 34), -3.5, -15 - i * 7], [13 + hash(i + 9) * 12, 3 + hash(i + 5) * 6, 10]);
    }
    for (let i = 0; i < 7; i++) {
      const cloud = new THREE.Group();
      for (let k = 0; k < 3; k++) part(cloud, 'sphere', '#ffffff', [k * 1.8 - 1.8, k === 1 ? 0.5 : 0, 0], [1.7, 1.1, 1]);
      cloud.position.set((hash(i + 30) - 0.5) * 90, 15 + hash(i + 40) * 9, -55 - hash(i + 50) * 25);
      this.backdrop.add(cloud);
    }
    this.scene.add(this.backdrop);
    for (let i = 0; i < 22; i++) {
      const t = makeTree(theme.treeShape, theme.trees[i % theme.trees.length], theme.trunk);
      this.scene.add(t);
      this.trees.push({ obj: t, index: NaN });
    }
  }

  /** Vật ở xa phía sau được dời lên phía trước thay vì tạo mới */
  private recycle(slots: Slot[], spacing: number, place: (o: THREE.Object3D, i: number) => void) {
    const first = Math.floor((this.focus - 20) / spacing);
    for (let k = 0; k < slots.length; k++) {
      const i = first + k;
      const slot = slots[((i % slots.length) + slots.length) % slots.length];
      if (slot.index === i) continue;
      slot.index = i;
      place(slot.obj, i);
    }
  }

  update(dt: number) {
    const { sim, theme } = this;
    this.time += dt;
    const target = sim.focus;
    this.focus += (target - this.focus) * Math.min(1, dt * 10);
    if (Math.abs(target - this.focus) > 15 || dt === 0) this.focus = target;

    this.recycle(this.bands, BAND, (o, i) => {
      o.position.z = -(i + 0.5) * BAND;
      const n = theme.track.length;
      let t = 0;
      o.children.forEach((c) => {
        if (c.name === 'top') (c as THREE.Mesh).material = mat(theme.track[(((i + t++ * 2) % n) + n) % n]);
      });
    });
    const edge = (this.trackX.length === 2 ? 4.3 : 0) + TRACK_WIDTH / 2;
    this.recycle(this.trees, 6.2, (o, i) => {
      const s = 0.8 + hash(i + 3) * 0.7;
      o.scale.setScalar(s);
      o.position.set((i % 2 ? 1 : -1) * (edge + 3.5 + hash(i) * 9), -2.4, -i * 6.2);
      o.rotation.y = hash(i + 7) * 6;
    });
    this.backdrop.position.z = -this.focus;

    this.syncObjects();
    this.animateRunners(dt);
    this.animateConfetti(dt);
    this.moveCamera(dt);
  }

  private syncObjects() {
    const { sim } = this;
    const near = (pos: number) => pos > this.focus - 12 && pos < this.focus + VIEW_AHEAD - 5;
    this.trackX.forEach((x, t) => {
      const add = (key: string, pos: number, make: () => THREE.Object3D) => {
        if (!near(pos) || this.objects.has(key)) return;
        const obj = make();
        obj.position.x += x;
        obj.position.z = -pos;
        this.scene.add(obj);
        this.objects.set(key, { obj, pos });
      };
      for (const row of sim.course.rows)
        add(`${t}r${row.id}`, row.pos, () => {
          const g = new THREE.Group();
          g.name = 'row';
          row.lanes.forEach((k, l) => {
            if (!k) return;
            const o = makeObstacle(k, l);
            o.position.x = laneX(l);
            o.userData = { kind: k, phase: l * 1.3 };
            g.add(o);
          });
          return g;
        });
      for (const c of sim.course.coins)
        if (c.pos > sim.players[t].dist)
          add(`${t}c${c.id}`, c.pos, () => {
            const o = makeCoin();
            o.name = 'coin';
            o.position.set(laneX(c.lane), c.high ? JUMP_HEIGHT * 0.95 : 0.75, 0);
            return o;
          });
      for (const g of sim.course.gates) add(`${t}g${g.id}`, g.pos, () => makeQuestionGate(g.question.options));
    });

    for (const [key, { obj, pos }] of this.objects) {
      if (pos < this.focus - 12) {
        this.remove(key);
        continue;
      }
      if (obj.name === 'coin') obj.rotation.y = this.time * 3 + pos;
      else if (obj.name === 'row')
        for (const o of obj.children) {
          const { kind, phase } = o.userData as { kind: string; phase: number };
          const s = Math.sin(this.time * 5 + phase);
          if (kind === 'baby') o.scale.y = 1 + s * 0.07;
          else if (kind === 'big') o.rotation.z = s * 0.05;
          else if (kind === 'ptero') {
            const fly = o.getObjectByName('fly')!;
            fly.position.y = 1.65 + s * 0.06;
            const flap = Math.sin(this.time * 11 + phase) * 0.5;
            fly.getObjectByName('wingL')!.rotation.z = -flap;
            fly.getObjectByName('wingR')!.rotation.z = flap;
          }
        }
    }
  }

  private remove(key: string) {
    const e = this.objects.get(key);
    if (!e) return;
    this.scene.remove(e.obj);
    disposePanels(e.obj);
    this.objects.delete(key);
  }

  private animateRunners(dt: number) {
    this.sim.players.forEach((p, i) => {
      const { root, body, limbs, shadow } = this.runners[i];
      const tx = this.trackX[i];
      const ease = Math.min(1, dt * 12);
      let y = p.y;
      let swing = Math.sin(p.dist * 1.6) * 0.95;
      let arms = -swing;
      if (p.status === 'running') {
        root.position.set(tx + p.x, 0, -p.dist);
        root.rotation.y = 0;
        body.rotation.z += ((p.x - laneX(p.lane)) * 0.16 - body.rotation.z) * ease;
      } else {
        // Về đích hoặc hết tim: quay lại nhảy cổ vũ, đi theo camera
        const side = p.status === 'out' ? (this.trackX.length === 2 ? (i ? 1 : -1) : 0) * 2 : p.x;
        root.position.set(tx + side, 0, -Math.max(p.dist, this.focus) - (p.status === 'finished' ? 2 : 0));
        root.rotation.y += (Math.PI - root.rotation.y) * ease;
        body.rotation.z *= 1 - ease;
        y = Math.abs(Math.sin(this.time * 5 + i)) * 0.5;
        swing = 0;
        arms = Math.PI * 0.95;
      }
      body.position.y = y;
      const squash = p.crouching ? 0.52 : 1;
      body.scale.y += (squash - body.scale.y) * Math.min(1, dt * 18);
      body.rotation.x = p.airTime >= 0 ? -0.12 : p.crouching ? -0.3 : -0.08;
      limbs.legL.rotation.x = p.airTime >= 0 ? 0.9 : swing;
      limbs.legR.rotation.x = p.airTime >= 0 ? -0.6 : -swing;
      limbs.armL.rotation.x = p.airTime >= 0 ? 2.6 : arms;
      limbs.armR.rotation.x = p.airTime >= 0 ? 2.6 : p.status === 'running' ? -arms : arms;
      shadow.scale.setScalar(0.55 * (1 - Math.min(0.5, y * 0.2)));
      body.visible = p.status !== 'running' || p.invulnerable <= 0 || Math.floor(this.time * 12) % 2 === 0;
    });
  }

  private burst(x: number, y: number, z: number, n: number, power: number) {
    for (let k = 0; k < n; k++) {
      const b = this.bits[this.nextBit++ % this.bits.length];
      b.p.set(x, y, z);
      b.v.set((Math.random() - 0.5) * power, (0.4 + Math.random()) * power * 0.8, (Math.random() - 0.7) * power);
      b.life = 0.7 + Math.random() * 0.6;
    }
  }

  private animateConfetti(dt: number) {
    this.bits.forEach((b, i) => {
      if (b.life > 0) {
        b.life -= dt;
        b.v.y -= 12 * dt;
        b.p.addScaledVector(b.v, dt);
      }
      this.dummy.position.copy(b.p);
      this.dummy.rotation.set(this.time * b.spin, this.time * b.spin, 0);
      this.dummy.scale.setScalar(Math.max(0, Math.min(1, b.life * 2)));
      this.dummy.updateMatrix();
      this.confetti.setMatrixAt(i, this.dummy.matrix);
    });
    this.confetti.instanceMatrix.needsUpdate = true;
  }

  private moveCamera(dt: number) {
    this.shake = Math.max(0, this.shake - dt);
    const two = this.trackX.length === 2;
    const s = this.shake * 0.5;
    const jitter = Math.sin(this.time * 60) * s;
    // Một bé: camera nghiêng nhẹ theo làn
    const follow = two ? 0 : this.sim.players[0].x * 0.35;
    const x = this.camera.position.x + (follow - this.camera.position.x) * Math.min(1, dt * 5);
    if (two) this.camera.position.set(0, 7.4, -this.focus + 11.5);
    else this.camera.position.set(x, 5, -this.focus + 7.8);
    this.camera.lookAt(two ? 0 : x * 0.7, (two ? 0.2 : 1) + jitter, -this.focus - (two ? 9 : 8));
  }

  handle(events: GameEvent[]) {
    for (const e of events) {
      if (e.type === 'question') continue;
      const p = this.sim.players[e.player];
      const x = this.trackX[e.player] + p.x;
      if (e.type === 'coin') {
        this.remove(`${e.player}c${e.id}`);
        this.burst(x, p.y + 1.2, -p.dist - 0.5, 4, 3);
      } else if (e.type === 'hit') this.shake = 0.35;
      else if (e.type === 'finish') this.burst(x, 2.5, -p.dist - 2, 90, 9);
      else if (e.type === 'answer') {
        if (e.right) this.burst(x, 2, -p.dist - 1.5, 50, 7);
      }
    }
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
        o.dispose();
      }
    });
    disposePanels(this.scene);
    this.sky.dispose();
  }
}

function skyTexture(theme: Theme) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, theme.sky);
  grad.addColorStop(0.5, theme.horizon);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
