# ADR-0023: Solid のコンポーネントを React の JSX 展開で検査する(veriss-solid)

状態: 採用

## 背景

Solid のコンポーネントは JSX で書くが、React と DOM への出し方が違う。`class` と `classList` でクラスを付け、`style` の
オブジェクトはキーと値をそのまま書く(camelCase を変換せず、数値に px を付けない)。分岐は `solid-js` の `<Show>`、`<For>`、
`<Index>`、`<Switch>` / `<Match>` で書く。CSS-in-JS は Solid 専用のものとして solid-styled-components(goober を土台にしたもの)がある。

対象の版は Solid 1.x にした。2026-12 の時点で npm の週間ダウンロードは 1.x が 1,335 万、2.x が 89 万で、SolidStart の latest
(2.2.5)と solid-styled-components(0.28.5)の peerDependencies も 1.x を指す(測定)。

## 決定

- **一つの実装**: React の JSX 展開(`expandReact`)に `jsx: 'solid'` を足し、Solid の方言で読む。`veriss-solid` は linaria と
  同じく、その入口に名前を付ける package にする。Unknown の code は `U_REACT_*` を `U_SOLID_*` と言い換える。
- **属性**: `class` は `className` と同じに読む。`classList={{ name: cond }}` は名前ごとに条件の状態にする(空白を含む名前は
  複数のクラス)。計算キー(`[pinned]`)は、値が静的に分かるとき(`css` の class、文字列の定数)だけその class にし、
  ほかは Unknown。`style` のオブジェクトは Solid と同じくキーと値をそのまま書く。`on:` / `oncapture:` / `use:` / `prop:` と、
  式を渡した `on…` は属性にしない。`attr:x` と `bool:x` は属性 `x`。`innerHTML` / `textContent` / `innerText` は中身が静的に
  分からないので Unknown。React に固有の規則(prop の DOM への漏れの警告、`size` などを 1 以上の数のときだけ書く規則)は当てない。
- **制御フロー**: `solid-js`(と `solid-js/web`)から import した名前だけを制御フローとして展開する。同じ名前のローカルな
  コンポーネントは子コンポーネントの境界のまま。`<Show>` は `when` の真偽で中身と `fallback`、`<For>` / `<Index>` は項目の数
  (0 件で `fallback`)、`<Switch>` は最初に成り立つ `<Match>` と、どれも成り立たないときの `fallback`。関数の子
  (`{(item) => …}`)は返す JSX を中身にする。`<Dynamic>` は描くものが実行時に決まるので境界と Unknown、`<Portal>` は中身が
  ほかの場所に出るので Unknown。
- **solid-styled-components**: styled-components の評価器で読む。`styled` は名前付きの import、`styled('tag')` と
  `styled.tag` の両方、`createGlobalStyles` を受け付ける。`css` は class 名を返す(styled-components の断片ではない)ので、
  module の最上位の `css` は Linaria の class と同じ読み方になる。JSX の中に書いた `css` は描くたびに評価されるので
  (Linaria のビルド時の評価とは違う)、差し込む値(module の定数、リテラル、リテラルの union の props、それらの条件)の
  組ごとに class を作り、値ごとの状態にする。ほかの値を差し込むものは Unknown。solid-styled-components から import した
  `css` だけをこう読み、Linaria の `css` を JSX の中に書いたものは今までどおり Unknown。styled-components と挙動が違って確かめていないものは推測
  しない。`${Other}`(goober のコンポーネントはセレクターにならない)と `styled(Component)`(クラスの順序を測っていない)は Unknown。

## 確かめ方

`packages/solid-adapter/test/ssr.mjs` で、babel-preset-solid(`generate: 'ssr'`)の出力を solid-js/web の `renderToString` で
描き、solid-styled-components の CSS を goober の `extractCss` で集める。各状態の choices を props にして描いた実物と、展開した
マークアップを比べる(属性の順番と空白、class の順番は比べない)。

## 見送ったもの

- `style` の camelCase のキー(Solid はそのまま書き、ブラウザーが捨てる)を警告にすること。今は未対応のプロパティとして
  `U_LAYOUT_CSS` になる。警告にするには 3 ブラウザーの実測と e2e が要る。
- `<Suspense>` と `<ErrorBoundary>` の分岐(今は子コンポーネントの境界)。

## 追記: Solid 2.0

`jsx: 'solid2'` で読む。veriss-solid は `{solid: 2}`、`@solidjs/web` の import、file に近い `node_modules/solid-js` の版の順に
決める(`require.resolve` は使わない。pnpm の bin shim が NODE_PATH に hoist 先を入れ、別の solid-js 2 を拾う)。
2.0 で測った差は、`class` のオブジェクトと配列、true で空の属性・false/null/undefined で属性なし(aria- と data- も)、
`Loading` / `Errored` / `Reveal` / `Repeat`。1.x にあって 2.0 で消えたもの(`classList`、`className`、`htmlFor`、
`attr:`、`bool:`、`use:`、`<Index>`)は、2.0 では同名の属性として書かれるので 1.x の読み方をせず Unknown
(`U_SOLID_REMOVED_API`)にする。確かめ方は `examples/solid2/test/`(Solid 2.0 の SSR と状態ごとに比べる)。solid-js 1 と 2 は
同じ package に入れられない(`@solidjs/web` が solid-js 2 を要求する)ので、別の workspace package に置いた。

空の class: SSR は literal の `false` 以外なら `class=""` を書く(`class={[]}`、`class={null}`、条件が偽のとき)。SSR に合わせて書く。
ブラウザー側だけの描画は `null` や空の配列で属性を書かないので、`[class]` セレクターだけはその描画と違いうる。`class={0}` は Unknown。

`<For>` / `<Index>` / `<Repeat>` の子が index をテキスト以外で読むとき(`i() === 0`、class に使う)は Unknown。項目ごとに
分岐が変わり、「すべての項目が同じ分岐をとる」という前提が必ず崩れるため。項目の値による分岐は、その前提として記録する。
