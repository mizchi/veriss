# SPA のルートにスケルトンを適用する

`veriss/skeleton` は、読み込み後の HTML と CSS をビルド時に解析し、ルートが占める高さとプレースホルダーの矩形を CSS に変換する。
SPA はこの小さなプランを最初の描画で適用し、データとルートのスタイルが揃ったら実 DOM に差し替える。

375px・640px の記事で、スケルトンの有無によるフッターの移動量と CLS を比較できる。[ブラウザーで読み込みを再生する](https://mizchi.github.io/veriss/examples/#spa-skeleton)

## ビルド時

```js
import {writeFile} from 'node:fs/promises';
import {generateSkeleton, packSkeleton} from 'veriss/skeleton';

const route = '<main><section class="hero" data-veriss="skeleton: placeholder"></section><section class="results" data-veriss="skeleton: placeholder"></section></main>';
const css = '*{margin:0}.hero{height:20vw}.results{height:52px}@media(min-width:600px){.results{height:100px}}';
const plan = generateSkeleton(route, {
  css, viewport: {min: 320, max: 1440, height: {min: 320, max: 1000}},
});
if (plan.status === 'unknown') throw new Error(plan.reasons.join(', '));
await writeFile('route-skeleton.json', JSON.stringify(packSkeleton(plan)));
```

入力は、SPA が中身を入れ替える要素（outlet）をルートにした断片。ヘッダーの高さや兄弟セレクタが効く画面では、最終状態の HTML 文書を渡し、
outlet を1つだけ `data-veriss="skeleton: outlet"` で指定する。解析用の CSS は `css` にまとめて渡す。測定済みの文字の契約は `boxes`、画像の自然寸法は `images` で指定できる。

`data-veriss="skeleton: placeholder"` を付けた要素を塗る。指定を省略すると outlet の直下のボックスを使う。全対象サイズで初期画面より下にあるボックスは塗りを省き、その分の高さは予約する。
CSS には最終コンテンツの文字列、画像 URL、アプリのセレクタは入らない。連続する画面幅・高さに対する寸法式を使い、単一のブレイクポイントで共通の寸法は1回だけ出力する。

## SPA の最初の描画と差し替え

```js
import {applySkeleton, observeLayoutShifts} from 'veriss/runtime';
import {unpackSkeleton} from 'veriss/skeleton/compact';
import packed from './route-skeleton.json' with {type: 'json'};

// シェルの最初の描画で同期的に実行する。ルートを fetch する前に後続要素の位置が決まる。
const outlet = document.querySelector('main');
const monitor = observeLayoutShifts();
const loading = applySkeleton(outlet, unpackSkeleton(packed));
try {
  const {renderRoute} = await import('./route.js');
  const fragment = await renderRoute(); // スタイル・必要なデータが揃った DocumentFragment
  loading.replace(fragment);
} catch (error) {
  loading.remove();
  throw error;
}
// 開発・E2E では、差し替えの描画を待ってから予算を検査する。
await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
if (monitor.supported) monitor.assertBudget(0);
monitor.disconnect();
```

同じ outlet への適用が重なると、古い `replace()` と `remove()` は `false` を返す。キャンセルには `remove()` を使う。
フレームワークが自身で outlet を描き替える場合は、コミット直後の同期ライフサイクルで `remove()` を呼ぶと `aria-busy` が元に戻る。
読み込み中の図形は `inert`・`aria-hidden` とし、スタイルは Shadow DOM に閉じる。塗り色は `--veriss-skeleton-color`、CSP 用の nonce は
`applySkeleton(outlet, plan, {nonce})` で指定できる。

## 配信サイズ

通常の `plan.css` でも、同じ宣言を持つボックスをまとめ、等間隔に並ぶ要素は `:nth-child(3n)` などで表す。生成器は宣言ごとにまとめた CSS とルールごとにまとめた CSS の短い方を選ぶ。同じ内容の隣接したメディアクエリは条件を列挙して本体を共有する。

`packSkeleton(plan)` は CSS を辞書で符号化した JSON 配列を返す。ルート内で繰り返す寸法式には、配列全体が短くなるときだけ追加の辞書を使う。任意の CSS を含む ready プランも扱え、符号化で大きくなるときは平文の配列に切り替える。`unpackSkeleton()` は同期的に元の CSS と要素数を復元する。CDN の通常の gzip・Brotli と併用できる。

| 検証画面 | 通常 JSON | 圧縮 JSON | 通常 JSON + Brotli | 圧縮 JSON + Brotli |
| --- | ---: | ---: | ---: | ---: |
| 空のルート | 214 B | 10 B | 120 B | 14 B |
| 幅で切り替わるカード2枚 | 508 B | 97 B | 248 B | 84 B |
| 3列×4行のカード | 635 B | 147 B | 288 B | 126 B |
| ブレイクポイント2個で寸法が共通の画面 | 507 B | 103 B | 244 B | 93 B |

表は JSON 本体のサイズ。3列×4行で従来 1,382 B だった単体 CSS は 597 B になる。`node --test packages/veriss/test/skeleton-compact.test.mjs` で JSON、gzip レベル9、Brotli のサイズを再計測できる。

初回のダウンロード量には共有の復号器も含まれる。esbuild 0.28.2 の ESM bundle を minify した復号器は 1,040 B、Brotli 圧縮で 556 B。カード2枚と同程度の別々の JSON を取得する場合は、Brotli で4ルート分から合計の転送量が小さくなる。単一ルートで初回サイズを優先する場合は、通常の `plan` をそのまま JSON に書き出して `applySkeleton(outlet, plan)` に渡せる。

## 適用条件と実測

- v1 は横書き LTR で、outlet が解析と同じ viewport の横幅を占める静的な block が対象。outlet 自身の padding・border はゼロにし、カードの余白や grid はその内側に置く。
  入力の viewport は overlay スクロールバーを前提とする。幅を消費するスクロールバーや sidebar で利用幅が変わるシェルは対象外。
- 結果が `unknown` の場合は理由を返す。子の上下マージンが outlet の外に相殺される場合や、未測定テキスト、未解決の配置、幅と高さを独立に区切れない領域などでは、アプリ側の既知の高さを使うか、読み込み中は現画面を保持する。
  `:has()` や `[aria-busy]` などが永続するシェルの要素に一致するかどうかが読み込み中に変わる場合も `unknown` を返す。
  生成した CSS の予約は指定した viewport 範囲で有効。実 DOM、フォント、画像やデータ件数が設計時の入力から変われば、その差は実測で検知する。
- 空の outlet とフッターを先に描画した場合は、後からスケルトンを入れる操作自体がシフトになる。初回はアプリシェルの描画と同時に適用する。
  既に表示済みの SPA ルート間で高さが異なる場合、その最初の切り替え量も別途計測する。
- `e2e/layout-spa-skeleton.spec.mjs` は Chromium・Firefox・WebKit でプレースホルダーと実コンテンツの矩形、コミット前後のフッター位置を照合する。
  390 × 700px の対照ではフッターが 138px 動き、Chromium で CLS は 0.0563。予約ありの 390・599・600・900px 幅では CLS が 0。Layout Instability API がないブラウザーでは位置差を照合する。
- seed 91248 から生成した24件の grid でも、カードとフッターを実 DOM と照合する。計測値はブラウザーごとに `seed-91248.json` に出力する。
