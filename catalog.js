import asteroids from './data/asteroids.json';

const major = [
  ['Sun', '太陽'], ['Moon', '月'], ['Mercury', '水星'], ['Venus', '金星'],
  ['Mars', '火星'], ['Jupiter', '木星'], ['Saturn', '土星'], ['Uranus', '天王星'],
  ['Neptune', '海王星'], ['Pluto', '冥王星'],
].map(([id, name], code) => ({ id, name, code, enabled: true, tags: ['main'] }));

export const axes = ['ASC', 'MC', 'DSC', 'IC'].map(id => ({
  id, name: id, enabled: id === 'ASC' || id === 'MC', tags: ['main'],
}));

const points = [
  { id: 'MeanNode', name: 'ドラゴンヘッド（ミーン）', code: 10, family: 'head' },
  { id: 'TrueNode', name: 'ドラゴンヘッド（トゥルー）', code: 11, family: 'head' },
  { id: 'MeanTail', name: 'ドラゴンテイル（ミーン）', code: 10, symbol: 'MeanNode', rotate: true, family: 'tail', opposite: 'MeanNode' },
  { id: 'TrueTail', name: 'ドラゴンテイル（トゥルー）', code: 11, rotate: true, family: 'tail', opposite: 'TrueNode' },
  { id: 'MeanApogee', name: 'ブラックムーンリリス（ミーン）', code: 12, marker: 'M', family: 'lilith' },
  { id: 'TrueApogee', name: 'ブラックムーンリリス（接触軌道）', code: 13, marker: 'T', family: 'lilith' },
  { id: 'InterpolatedApogee', name: 'ブラックムーンリリス（補間式）', code: 21, symbol: 'TrueApogee', marker: 'I', family: 'lilith' },
  { id: 'Vertex', name: 'バーテックス' },
  { id: 'AntiVertex', name: 'アンチバーテックス', symbol: 'Vertex', marker: 'A', rotate: true, opposite: 'Vertex' },
  { id: 'PartOfFortuneDayNight', name: 'パート・オブ・フォーチュン（昼夜切替）', symbol: 'PartOfFortune', marker: 'S', family: 'fortune' },
  { id: 'PartOfFortuneDay', name: 'パート・オブ・フォーチュン（昼式固定）', symbol: 'PartOfFortune', marker: 'D', family: 'fortune' },
  ...[
    ['Cupido', 'クピド'], ['Hades', 'ハデス'], ['Zeus', 'ゼウス'], ['Kronos', 'クロノス'],
    ['Apollon', 'アポロン'], ['Admetos', 'アドメトス'], ['Valkanus', 'ヴァルカヌス'], ['Poseidon', 'ポセイドン'],
  ].map(([id, name], index) => ({
    id, name, code: 40 + index, tags: [index === 0 || index === 6 ? 'roman' : 'greek', 'uranianVirtual'],
  })),
].map(body => ({
  ...body,
  tags: body.tags ?? [body.code === undefined ? 'virtualPoint' : 'lunar'],
}));

const entries = [...major, ...axes, ...asteroids, ...points];
export const bodiesById = new Map(entries.map(body => [body.id, body]));
export const bodyGroups = [
  ['main', '主要天体'], ['lunar', '月関係'], ['big4', '四大小惑星'],
  ['centaur', 'ケンタウルス族'], ['minor7', 'マイナー小惑星7天体'], ['musa', 'ムーサ9柱'],
  ['moira', '運命の三女神'], ['greek', 'ギリシャ神話'], ['roman', 'ローマ神話'],
  ['uranianVirtual', 'ウラニアン 架空天体'], ['other', 'その他'],
  ['virtualPoint', '架空点'], ['person', '現代の人物'],
].map(([id, title]) => ({ id, title, entries: entries.filter(body => body.tags.includes(id)) }));
export const planetNames = Object.fromEntries([...bodiesById].map(([id, body]) => [id, body.name]));
export const majorIds = new Set(major.map(({ id }) => id));
const axisPairs = new Map([['DSC', 'ASC'], ['IC', 'MC']]);
export function isOpposite(a, b) {
  const opposite = id => axisPairs.get(id) ?? bodiesById.get(id)?.opposite;
  return opposite(a) === b || opposite(b) === a;
}
