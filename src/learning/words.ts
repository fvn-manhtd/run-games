export interface Word {
  text: string;
  icon: string;
  topic: 'color' | 'animal' | 'fruit' | 'number';
  romaji?: string;
}

type Row = [icon: string, en: string, ja: string, romaji: string];

const TABLE: Record<Word['topic'], Row[]> = {
  color: [
    ['🔴', 'red', 'あか', 'aka'],
    ['🟠', 'orange', 'オレンジ', 'orenji'],
    ['🟡', 'yellow', 'きいろ', 'kiiro'],
    ['🟢', 'green', 'みどり', 'midori'],
    ['🔵', 'blue', 'あお', 'ao'],
    ['🟣', 'purple', 'むらさき', 'murasaki'],
    ['🟤', 'brown', 'ちゃいろ', 'chairo'],
    ['⚫', 'black', 'くろ', 'kuro'],
    ['⚪', 'white', 'しろ', 'shiro'],
  ],
  animal: [
    ['🐶', 'dog', 'いぬ', 'inu'],
    ['🐱', 'cat', 'ねこ', 'neko'],
    ['🐰', 'rabbit', 'うさぎ', 'usagi'],
    ['🐻', 'bear', 'くま', 'kuma'],
    ['🐘', 'elephant', 'ぞう', 'zou'],
    ['🐵', 'monkey', 'さる', 'saru'],
    ['🐦', 'bird', 'とり', 'tori'],
    ['🐟', 'fish', 'さかな', 'sakana'],
    ['🦁', 'lion', 'ライオン', 'raion'],
    ['🐮', 'cow', 'うし', 'ushi'],
    ['🐷', 'pig', 'ぶた', 'buta'],
    ['🐢', 'turtle', 'かめ', 'kame'],
  ],
  fruit: [
    ['🍎', 'apple', 'りんご', 'ringo'],
    ['🍌', 'banana', 'バナナ', 'banana'],
    ['🍓', 'strawberry', 'いちご', 'ichigo'],
    ['🍇', 'grapes', 'ぶどう', 'budou'],
    ['🍑', 'peach', 'もも', 'momo'],
    ['🍊', 'orange', 'みかん', 'mikan'],
    ['🍉', 'watermelon', 'すいか', 'suika'],
    ['🍈', 'melon', 'メロン', 'meron'],
    ['🍋', 'lemon', 'レモン', 'remon'],
  ],
  number: [
    ['1', 'one', 'いち', 'ichi'],
    ['2', 'two', 'に', 'ni'],
    ['3', 'three', 'さん', 'san'],
    ['4', 'four', 'よん', 'yon'],
    ['5', 'five', 'ご', 'go'],
    ['6', 'six', 'ろく', 'roku'],
    ['7', 'seven', 'なな', 'nana'],
    ['8', 'eight', 'はち', 'hachi'],
    ['9', 'nine', 'きゅう', 'kyuu'],
    ['10', 'ten', 'じゅう', 'juu'],
  ],
};

const rows = (Object.keys(TABLE) as Word['topic'][]).flatMap((topic) => TABLE[topic].map((row) => ({ topic, row })));

export const EN_WORDS: Word[] = rows.map(({ topic, row: [icon, text] }) => ({ topic, icon, text }));
export const JA_WORDS: Word[] = rows.map(({ topic, row: [icon, , text, romaji] }) => ({ topic, icon, text, romaji }));

/** 29 chữ cái, đọc theo âm như ở lớp mầm non và lớp 1. `group` gom các chữ dễ nhầm. */
export const VI_LETTERS: { char: string; say: string; group: string }[] = [
  ['A', 'a', 'a'], ['Ă', 'á', 'a'], ['Â', 'ớ', 'a'], ['B', 'bờ', 'b'], ['C', 'cờ', 'c'],
  ['D', 'dờ', 'd'], ['Đ', 'đờ', 'd'], ['E', 'e', 'e'], ['Ê', 'ê', 'e'], ['G', 'gờ', 'c'],
  ['H', 'hờ', 'n'], ['I', 'i', 'i'], ['K', 'ca', 'k'], ['L', 'lờ', 'i'], ['M', 'mờ', 'n'],
  ['N', 'nờ', 'n'], ['O', 'o', 'o'], ['Ô', 'ô', 'o'], ['Ơ', 'ơ', 'o'], ['P', 'pờ', 'b'],
  ['Q', 'quờ', 'o'], ['R', 'rờ', 'b'], ['S', 'sờ', 's'], ['T', 'tờ', 'i'], ['U', 'u', 'u'],
  ['Ư', 'ư', 'u'], ['V', 'vờ', 'u'], ['X', 'xờ', 'k'], ['Y', 'i dài', 'u'],
].map(([char, say, group]) => ({ char, say, group }));

/** Từ để điền chữ đầu; chỉ dùng từ có chữ đầu không mang dấu thanh */
export const VI_SPELL: { word: string; icon: string }[] = [
  { word: 'CÁ', icon: '🐟' }, { word: 'GÀ', icon: '🐔' }, { word: 'MÈO', icon: '🐱' },
  { word: 'VOI', icon: '🐘' }, { word: 'THỎ', icon: '🐰' }, { word: 'HOA', icon: '🌸' },
  { word: 'BÒ', icon: '🐮' }, { word: 'LỢN', icon: '🐷' }, { word: 'RÙA', icon: '🐢' },
  { word: 'DƯA', icon: '🍉' }, { word: 'XE', icon: '🚗' }, { word: 'SAO', icon: '⭐' },
  { word: 'KEM', icon: '🍦' }, { word: 'NHÀ', icon: '🏠' }, { word: 'ONG', icon: '🐝' },
  { word: 'ĐÈN', icon: '💡' }, { word: 'CUA', icon: '🦀' }, { word: 'VỊT', icon: '🦆' },
];
