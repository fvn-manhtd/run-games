// Mọi thông số cân bằng game nằm ở đây. Đơn vị: mét và giây.

export type LevelId = 'easy' | 'medium' | 'hard';
export type Lane = 0 | 1 | 2;

export interface Level {
  id: LevelId;
  name: string;
  age: string;
  icon: string;
  speedStart: number;
  speedMax: number;
  /** Quãng đường để tăng từ speedStart lên speedMax */
  rampDistance: number;
  hearts: number;
  /** Thời gian nhân vật ở trên không; dài hơn thực tế để bù trễ camera */
  airTime: number;
  /** Thời gian tối thiểu giữa hai hàng chướng ngại vật, và phần ngẫu nhiên cộng thêm */
  gapMin: number;
  gapExtra: number;
  duck: boolean;
  combos: boolean;
  /** Thời gian đọc câu hỏi trước khi tới cổng */
  readTime: number;
  /** Báo trước động tác bao lâu */
  hintTime: number;
  /** Giới hạn thời gian chế độ vô tận (giây) */
  endlessLimit: number | null;
}

export const LEVELS: Record<LevelId, Level> = {
  easy: {
    id: 'easy', name: 'Dễ', age: '3-5 tuổi', icon: '🐣',
    speedStart: 7, speedMax: 7, rampDistance: 1, hearts: Infinity,
    airTime: 1.2, gapMin: 3.2, gapExtra: 0.8, duck: false, combos: false,
    readTime: 7, hintTime: 1.3, endlessLimit: 180,
  },
  medium: {
    id: 'medium', name: 'Vừa', age: '5-8 tuổi', icon: '🦊',
    speedStart: 9, speedMax: 12, rampDistance: 900, hearts: 5,
    airTime: 1.05, gapMin: 2.3, gapExtra: 0.7, duck: true, combos: false,
    readTime: 6, hintTime: 1.15, endlessLimit: null,
  },
  hard: {
    id: 'hard', name: 'Khó', age: '8-12 tuổi', icon: '🦖',
    speedStart: 11, speedMax: 17, rampDistance: 1200, hearts: 3,
    airTime: 0.95, gapMin: 1.7, gapExtra: 0.5, duck: true, combos: true,
    readTime: 5, hintTime: 1.0, endlessLimit: null,
  },
};

export interface Theme {
  name: string;
  icon: string;
  seconds: number;
  sky: string;
  horizon: string;
  hills: string[];
  track: string[];
  trees: string[];
  trunk: string;
  treeShape: 'round' | 'cone' | 'palm' | 'planet';
}

export const STAGES: Theme[] = [
  {
    name: 'Đồi Kẹo', icon: '🍭', seconds: 60, sky: '#8fc7f5', horizon: '#f0a8e4',
    hills: ['#5fcf9a', '#7fd8e8', '#f2b6ea'], track: ['#f0489b', '#ffc93c', '#35bfe0', '#8a5be8'],
    trees: ['#ee3f86', '#3f8df0', '#2fae66', '#ff9d42'], trunk: '#b5622f', treeShape: 'round',
  },
  {
    name: 'Rừng Khủng Long', icon: '🦕', seconds: 70, sky: '#7fd0c7', horizon: '#d9efaa',
    hills: ['#4da65a', '#79bd4c', '#2f8f70'], track: ['#e9a13b', '#d9713c', '#f3cd58', '#9fbf45'],
    trees: ['#2e8b4f', '#57a83f', '#1f7a63'], trunk: '#8a5a33', treeShape: 'cone',
  },
  {
    name: 'Bãi Biển', icon: '🏖️', seconds: 75, sky: '#52b9f2', horizon: '#ffe6ad',
    hills: ['#f7d283', '#4ecbd6', '#8ce0d5'], track: ['#ff7f66', '#ffd166', '#2ec4b6', '#fff0d0'],
    trees: ['#35b56a', '#5ccb5f'], trunk: '#b57a42', treeShape: 'palm',
  },
  {
    name: 'Núi Tuyết', icon: '⛄', seconds: 80, sky: '#7fa9ea', horizon: '#eaf3ff',
    hills: ['#ffffff', '#cfe3fa', '#b5d2f5'], track: ['#5b8def', '#9fd3ff', '#e36fa5', '#7a6fe0'],
    trees: ['#3c8c7c', '#e8f4ff', '#2f7392'], trunk: '#7a5440', treeShape: 'cone',
  },
  {
    name: 'Vũ Trụ', icon: '🚀', seconds: 90, sky: '#1b1650', horizon: '#6b3fa8',
    hills: ['#43308c', '#7d4cc2', '#2c5aa8'], track: ['#ff4fa3', '#37d5e8', '#ffd23f', '#7b61ff'],
    trees: ['#ff9d5c', '#5ce1e6', '#f15bb5', '#fee440'], trunk: '#5a4a9c', treeShape: 'planet',
  },
];

export const LANE_WIDTH = 2;
export const JUMP_HEIGHT = 2.1;
export const COIN_SCORE = 10;
export const ANSWER_SCORE = 50;
export const ANSWER_COINS = 5;
/** Số giây giữa hai cổng câu hỏi */
export const GATE_EVERY = 20;

export const laneX = (lane: number) => (lane - 1) * LANE_WIDTH;

export function speedAt(level: Level, dist: number): number {
  const k = Math.min(1, Math.max(0, dist) / level.rampDistance);
  return level.speedStart + (level.speedMax - level.speedStart) * k;
}

/** Chiều dài một màn để chạy hết trong `seconds` giây */
export function stageLength(level: Level, seconds: number): number {
  let d = 0;
  for (let t = 0; t < seconds; t += 0.1) d += speedAt(level, d) * 0.1;
  return Math.round(d);
}

export interface Character {
  id: string;
  name: string;
  icon: string;
  price: number;
  body: string;
  accent: string;
  kind: 'bunny' | 'bear' | 'cat' | 'frog' | 'robot' | 'dino';
}

export const CHARACTERS: Character[] = [
  { id: 'bunny', name: 'Thỏ Bông', icon: '🐰', price: 0, body: '#ffffff', accent: '#ff8fb8', kind: 'bunny' },
  { id: 'bear', name: 'Gấu Mật', icon: '🐻', price: 100, body: '#c98445', accent: '#ffd166', kind: 'bear' },
  { id: 'cat', name: 'Mèo Cam', icon: '🐱', price: 200, body: '#ff9f43', accent: '#54a0ff', kind: 'cat' },
  { id: 'frog', name: 'Ếch Cốm', icon: '🐸', price: 350, body: '#5fcf65', accent: '#ffe066', kind: 'frog' },
  { id: 'robot', name: 'Robot Bíp', icon: '🤖', price: 500, body: '#a9b8d0', accent: '#ff5d5d', kind: 'robot' },
  { id: 'dino', name: 'Khủng Long Tí', icon: '🦖', price: 800, body: '#8f6df2', accent: '#ffb703', kind: 'dino' },
];
