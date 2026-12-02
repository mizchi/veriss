import {createMotionTrack} from 'veriss/motion';

// One clock shared by playback, seek, scroll, the CSS compiler and browser tests.
export const duration = 1400;
export const dialSteps = 8;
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
    note: '周波数を先に合わせ、300ms 遅れてゲインを上げる。周波数が止まってからもレンズは開き続ける。',
    tracks: [],
  },
  {
    id: 'iris', label: '絞りを開く', medium: 'CLIP PATH', title: '稜線に昇る太陽',
    note: '夜の風景に丸い窓を開き、同じ稜線の朝焼けをのぞく。', tracks: [],
  },
  {
    id: 'waveform', label: '波形の筆記', medium: 'SVG STROKE', title: '記録紙を走る波形',
    note: '薄い記録線をなぞって、受信したパルスを左から右へ描く。', tracks: [],
  },
  {
    id: 'route', label: '経路をたどる', medium: 'SVG PATH', title: '中継局間の飛行',
    note: '機体が曲線に沿って一定の速さで進み、機首を進行方向に向ける。', tracks: [],
  },
  {
    id: 'dial', label: '段階式ダイヤル', medium: 'CSS STEPS', title: '選局ノブのクリック',
    note: '針は175msごとに次の目盛りへ跳び、目盛りと目盛りの間では静止する。',
    tracks: [track('detent', '.dial-pointer', duration, 0, `steps(${dialSteps},end)`)],
  },
];
export const irisRadius = createMotionTrack(4, [{duration, to: 74}]);
export const strokeOffset = createMotionTrack(100, [{duration, to: 0}]);
const frequency = createMotionTrack(88, [{duration: 900, to: 108}]);
const gain = createMotionTrack(0, [{duration: 300}, {duration: duration - 300, to: 1, easing: 'smoothstep'}]);
export const detents = createMotionTrack(0, Array.from({length: dialSteps}, (_, i) => ({
  duration: duration / dialSteps, to: i + 1, easing: 'step-end',
})));

export function meterAt(progress) {
  const time = progress * duration;
  return {frequency: frequency.sample(time).value, gain: gain.sample(time).value};
}
