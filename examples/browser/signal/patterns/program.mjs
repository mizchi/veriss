// One clock shared by playback, seek, scroll, the CSS compiler and browser tests.
export const duration = 1400;
const track = (name, target, ms, delay = 0, ease = 'linear') => ({ name, target, ms, delay, ease });
export const patterns = [
  {
    id: 'type',
    label: '文字のスタガー',
    medium: 'HTML / CSS',
    title: '順に開く受信票',
    note: '3本の文字帯が 170 ms ずつ遅れて立ち上がる。',
    tracks: [0, 1, 2].map((i) =>
      track('reveal', '.sheet:nth-child(' + (i + 1) + ') .strip', 880, i * 170, 'cubic-bezier(.2,.72,.2,1)'),
    ),
  },
  {
    id: 'contour',
    label: '等高線の回転',
    medium: 'SVG / CSS 3D',
    title: '電波の等高線',
    note: 'SVG の輪郭が中心から広がり、面が奥行き方向に回転する。',
    tracks: [
      track('tilt', '.terrain', 1400),
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => track('trace', '.contour:nth-child(' + (i + 1) + ')', 700, i * 85)),
    ],
  },
  {
    id: 'layout',
    label: 'カードの再配置',
    medium: 'HTML LAYOUT',
    title: '観測カードの入れ替え',
    note: '予約した2枠の中でカードが位置を交換する。少し行き過ぎてから静止する。',
    tracks: [track('exchange', '.tile-a', 1100, 80), track('returning', '.tile-b', 1100, 80)],
  },
  {
    id: 'scroll',
    label: 'スクロール同期',
    medium: 'SCROLL',
    title: '通過する周波数帯',
    note: '観測窓を縦にスクロールすると、同じ時間軸を前後に移動できる。',
    tracks: [track('nearband', '.nearband', 1050), track('farband', '.farband', 1050, 350)],
  },
  {
    id: 'instances',
    label: '立体のインスタンス',
    medium: 'THREE.JS',
    title: '中継局の立体配列',
    note: '1つのメッシュにある35本の中継柱の高さと色を、位相をずらして更新する。',
    tracks: [],
  },
  {
    id: 'object',
    label: '数値から描画',
    medium: 'JS OBJECT',
    title: '受信機の分解図',
    note: '受信周波数とゲインを補間し、ゲインに合わせてレンズの間隔と色を変える。',
    tracks: [],
  },
];
export function meterAt(progress) {
  const t = Math.min(1, Math.max(0, progress));
  return { frequency: 88 + 20 * t, gain: t * t * (3 - 2 * t) };
}
