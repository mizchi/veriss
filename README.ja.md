# veriss

[English](README.md)

veriss は、CSS がマークアップにどう当たるかを、ブラウザーを開かずに検査します。HTML かコンポーネントのソースを読み、
コンポーネントが取りうる状態を展開して、状態ごとにビューポート幅の範囲全体をまとめて配置します。報告するのは、
1 つの幅で撮ったスクリーンショットではなく、崩れる幅の範囲です。

```
src/broken/ProfileCard.vue:7  error    E_LAYOUT_ITEM_SIZE  .card requires 480px but receives 400px on inline axis at viewport 400px × 690px (also: 1 box inside it reaches past the viewport)
    fix: give the box room (a flexible track, max-width: 100%, min-width: 0) or let it shrink
src/broken/ProductCard.vue:8  error    E_CSS_MODULE_CLASS  $style.titel: the CSS module has no class .titel, so the element gets no class from it
    fix: name a class the module defines (or add the rule to the module)
```

この 2 行は `examples/vue` の出力で、そこでは壊れたコンポーネントと直したものが並んでいます。配置の問題(はみ出し、
縮められないトラック、状態が変わったときのずれ)のほかに、マークアップと CSS から読めるアクセシビリティの問題
(ラベルのない入力欄、コントラスト、リストの意味が失われる指定)と、ブラウザーが黙って捨てる CSS も報告します。
警告を出す検査は Chromium・Firefox・WebKit で実測してあり、`e2e/` が今も 3 つのブラウザーと突き合わせています。

結果は `verified`・`violated`・`unknown` のどれかです。veriss は CSS のすべてをモデル化しているわけではありません。
モデル化していないものに当たったときや、ブラウザーによって挙動が違うときは、理由を付けて `unknown` を返し、
合格を推測で出すことはありません。コンポーネントの checker の出力では、その理由が `info` の行になります。

[検査ルール一覧](https://mizchi.github.io/veriss/)には、検査を役割ごとに分け、検査できるもの・一部だけのもの・
Unknown になるものの区別と、役割ごとの NG と OK の例があります。

## 安全なサブセットと、作ろうとしていた言語

veriss という名前は verified stylesheet から来ています。veriss がサポートする安全なルールの範囲で書いた UI なら、
レイアウトを形式化したモデルで、幅の範囲で崩れないことを検証します。その範囲での CSS の書き方は
[docs/safe-subset.md](docs/safe-subset.md) にあります。

本来は、AltCSS のようなスタイルシートの生成器を作るつもりでした。安全なサブセットのレイアウト言語をゼロから作り、
そこから stylesheet を生成する形です。そこにはまだ辿り着いていません。

CSS の表現力を損なわずに安全なレイアウトの命令だけを抜き出すことは、実質的に今の CSS を形式化することで、見込まれる作業量が膨大だからです。今あるのは、
すでに書かれている CSS を検査する側の道具です。これまでに検討した言語の案は
[ADR-0014](docs/adr/0014-component-style-language.md)、[ADR-0015](docs/adr/0015-checkable-style-languages-and-portable-layout.md)、
[experiments/style-language/](experiments/style-language/README.md) にあります。

## どこから使うか

| 手元にあるもの | 使う package | 入口 |
| --- | --- | --- |
| Svelte 5 のコンポーネント | `veriss-svelte` | `npx veriss-svelte src/**/*.svelte` |
| Vue 3 の SFC | `veriss-vue` | `npx veriss-vue src/**/*.vue` |
| Linaria を使う React | `veriss-linaria` | `npx veriss-linaria src/**/*.tsx` |
| StyleX、vanilla-extract、CSS Modules、styled-components、素の `className` を使う React | `veriss-react` | `analyzeReact(source, options)` |
| Solid 1.x か 2.0 のコンポーネント | `veriss-solid`(npm には未公開) | `veriss-solid src/**/*.tsx` |
| TSRX のコンポーネント(`.tsrx`、Solid target) | `veriss-tsrx`(npm には未公開) | `veriss-tsrx src/**/*.tsrx` |
| HTML と CSS | `veriss` | `veriss/html` の `analyzeHTML(html, options)` |
| Playwright で動かしているアプリ | `veriss-playwright`(npm には未公開) | `analyzePage(page, options)` |

コンポーネントの checker は、テンプレートの分岐をそれぞれ状態として扱います。`v-if`、`{#if}`、`<Show>`、
`cond && <X/>`、条件で付く class、0 件と 2 件のリストなどです。指摘には、それが出た状態が `[pinned=true]` のように
付きます。

コンポーネントの CSS がコンポーネントの外に当たらないことも検査します(`E_SCOPE_*`)。作った人が想定していない
場所でコンポーネントを使い回したときに、ほかの要素の見た目を変えないためです。

オプションと出力の形式は [docs/component-lint.md](docs/component-lint.md) に、指摘の読み方と CI への組み込み方は
[導入ガイド](docs/guide/README.md)にあります。

`veriss-playwright` は別の経路をとります。アプリのスクリプトが動いた後の DOM を、CSS-in-JS が CSSOM に入れたルールも
含めて読み取り、そのスナップショットを幅の範囲全体で解析します。

`analyzeLocator` は、検査を 1 つの要素とその祖先に
絞ります。`checkContracts` は、アプリのある状態に固有の条件を、今のビューポートで確かめます。ある要素が別の要素を
含むこと、2 つの要素が重ならないこと、操作部品がクリックできること、ページが横にスクロールしないことです。

## インストール

Node.js 24 以上が要ります。本体、adapter core、checker は同じ版をそろえて入れてください。

```sh
npm install -D veriss veriss-adapter-core veriss-svelte   # veriss-vue、veriss-linaria、veriss-react も同じ形
npx veriss-svelte --viewport 320-1280 src/**/*.svelte
```

error が 1 件でもあれば終了コードは 1、引数の誤りは 2 です。版を上げるときに直すことは
[CHANGELOG.md](CHANGELOG.md) にあります。

`veriss-solid` と `veriss-playwright` は npm にまだありません。pnpm で git の package ディレクトリに依存します。

```json
{ "devDependencies": { "veriss-solid": "github:mizchi/veriss#<commit>&path:packages/solid-adapter" } }
```

同じ書き方で、どの package のどの commit にも依存できます。公開済みの package の、まだリリースしていない変更も
この方法で使えます。

## コードから HTML と CSS を検査する

次を `check.mjs` に保存して、`node check.mjs` で実行します。

```js
import { analyzeHTML } from 'veriss/html';

const report = analyzeHTML('<html lang="en"><body><main class="card"></main></body></html>', {
  name: 'Page',
  css: 'html, body { margin: 0 } .card { width: 360px; height: 20px }',
  viewport: { min: 320, max: 640, height: { min: 600, max: 600 } },
});

console.log(report.status);
console.log(report.diagnostics.find(finding => finding.code === 'E_LAYOUT_ITEM_SIZE')?.range);
```

`violated` と、320px(含む)から 360px(含まない)までの範囲が出ます。カードの幅が 360px なので、収まるのは
360px 以上です。配置のモデルと対応する CSS は [docs/layout-checking.md](docs/layout-checking.md) にあります。

## 例

`examples/` には、壊れたコンポーネントと直したものの組があり、どれもリポジトリのテストで検査しています。
[svelte](examples/svelte/)、[vue](examples/vue/)、[linaria](examples/linaria/)、[solid](examples/solid/) の 4 つです。
[vue-app](examples/vue-app/) と [svelte-app](examples/svelte-app/) は、アプリ全体を通して検査した例です。

ブラウザーで動かせるデモが 3 つあります。

- [SPA のスケルトン](https://mizchi.github.io/veriss/examples/#spa-skeleton)。画面遷移を再生し、スケルトンの有無で
  フッターの動きと CLS を 2 つの幅で比べます。
- [NIGHT RELAY](https://mizchi.github.io/veriss/examples/signal/)。keyframes をビルド時に検査し、再生中の CLS と
  操作部品の位置を測ります。[Signal Atlas](https://mizchi.github.io/veriss/examples/signal/patterns/) には動きの
  習作が 10 個あります。
- [PRISM PRESS](https://mizchi.github.io/veriss/examples/press/)。印刷ボタンの 2 つの状態と飾りの keyframes を
  ビルド時に検査する Svelte 5 のアプリで、12px の反例も試せます([ソース](examples/browser/press/README.md))。

## Package

| Package | ディレクトリ | npm |
| --- | --- | --- |
| `veriss` | `packages/veriss` | 0.2.0 |
| `veriss-adapter-core` | `packages/adapter-core` | 0.2.0 |
| `veriss-react` | `packages/react-adapter` | 0.2.0 |
| `veriss-vue` | `packages/vue-adapter` | 0.2.0 |
| `veriss-svelte` | `packages/svelte-adapter` | 0.2.0 |
| `veriss-linaria` | `packages/linaria` | 0.2.0 |
| `veriss-solid` | `packages/solid-adapter` | 未公開 |
| `veriss-tsrx` | `packages/tsrx-adapter` | 未公開 |
| `veriss-playwright` | `packages/playwright-adapter` | 未公開 |

各 package が何を読み、何が Unknown のまま残るかは、それぞれの README(英語)にあります。`veriss` は
[クリティカル CSS](docs/critical-css.md)(`veriss/critical`)と [配置の差分](docs/layout-diff.md)(`veriss/diff`)も
export しています。[mizchi/isle](https://github.com/mizchi/isle) はコンポーネントの配置の契約を `veriss` で検査し、
[vlmkit](https://github.com/mizchi/vlmkit) は描画したページに veriss をかけます(`vlmkit check css <page>`)。

## 文書

- [docs/static-check-checklist.md](docs/static-check-checklist.md): 検査する CSS と DOM の組み合わせと、それぞれを
  ブラウザーでどう測ったか
- [docs/adr/](docs/adr/): 設計の判断
- [CONTRIBUTING.md](CONTRIBUTING.md)(英語): 開発の準備、検査、リリースの手順

## ライセンス

[MIT](LICENSE)
