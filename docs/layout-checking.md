# Grid とボックスモデルの静的検査

テンプレートの [scoped CSS と Z3](https://github.com/mizchi/isle/blob/HEAD/docs/inline-css.md) に対応した。Vite のチェック付きビルドは抽出した制約を Z3 Wasm でも検査し、結果を証明書の `proof` に記録する。playground は専用 Worker で同じモデルを検査する。以下の geometry/cascade 解析器自体の正しさを Z3 が証明する、という意味ではない。

[CSS 変数の静的解決](css-variables.md)にも対応する。継承と条件ごとに `var()` を解決し、未解決値・不明な外部継承・fallback 経由の循環を使った geometry は成功扱いしない。

[レイアウト契約の形式化](https://github.com/mizchi/isle/blob/HEAD/docs/layout-contract-language.md)では、component の要求と保証を CSS 由来の配置から分離し、独立した API で被覆と適合を検査する。

2026-11-06。Grid と親子のサイズ契約を検査する compiler adapter を実装した。横方向に加え、container size query と明示した高さ契約による縦方向を扱う。標準 CSS を PostCSS で解析し、MoonBit frontend が composition を展開した template IR から box tree を作る。component / handler を browser で実行せずに解析する。

```sh
just layout
just layout-axes
just layout-reset
just layout-subgrid
just layout path/to/app.isle path/to/layout.json
just layout-check
just layout-build
just layout-build-quality
just layout-dynamic
just layout-dynamic-quality
```

CLI の明示的な解析に加え、Vite の `layout` オプションで配信する HTML/CSS を検査する build gate を提供する。production runtime には解析器・依存ライブラリ・検査用 metadata を import しない。CSS chunk の一般的な最適化や CSS-ready runtime とは別の build-only pass である。

[リジェクト例](https://github.com/mizchi/isle/blob/HEAD/docs/layout-rejections.md)は `just layout-rejections` で、拒否されるコードと対応版を一組ずつ実行できる。

## Vite build で保証範囲を閉じる

アプリからは `@isle/prototype/vite` の `isle` に次のオプションを渡す。[実行例](https://github.com/mizchi/isle/blob/HEAD/examples/responsive-checked)と[設定全文](https://github.com/mizchi/isle/blob/HEAD/examples/responsive-checked/vite.config.mjs)を参照。

```js
isle({
  entry,
  mounts: [{ component: 'App', props: {} }],
  wrapMounts: false,
  layout: {
    css: './app.css',
    reset: ['./reset.css'],
    viewport: { min: 320, max: 1280, height: { min: 240, max: 900 } },
    boxes: { '.copy': { minInlineSize: 200, minBlockSize: 24 } },
  },
})
```

`css` と `reset` は **`.isle` entry からの相対パス**である。CLI の sidecar 相対とは区別する。指定した reset→app の cascade を、所有する一つの inline stylesheet として自動配信する。コメント・不要な空白をビルド時に除去し、別の stylesheet link や style block は拒否する。CSS 内の相対 URL は配信先 HTML を基準に解決される。

このモードは document を一つ所有する最初の厳格な profile であり、次を要求する。

- mount は一つ、`wrapMounts:false`。HTML に SSR marker が一つあり、body の描画要素はその component の tree と一致すること。
- html/body を viewport 全体の Grid shell として出力し、実際の class/id・reset・padding/border を含めて両軸を解析する。`hostInset` や、解析のためだけの仮の ancestor は受け取らない。
- 幅と高さの有限区間を両方指定する。到達可能な media/container query の組み合わせを有理数の領域として検査し、違反と **unknown の両方**で production build を失敗させる。成功を少数の viewport のサンプリングで代用しない。
- `Show`/`Switch`/同期 `ErrorBoundary` の各候補、有限な class/id、上限を静的に導ける `For` を含めて検査する。text 更新だけの状態を構造の直積に含めない。以下の動的構造の節を参照。
- `clientEntry`、`resources`、widget 設定、追加の実行 script、未所有の client module、inline style、popover、noscript、CSP meta 等は拒否する。head・snapshot・loader の非描画要素を CSS が表示する場合も拒否する。HTTP の CSP 等、配信側の policy は所有する stylesheet の適用を許可する前提である。
- overflow 契約は fit/clip/scroll。scrollbar は指定した native profile ごとに占有幅を差し引く。visible 契約による無制限の流出は拒否する。CLI 単体では visible 契約も利用できる。

成功時に `isle.layout.json` を出力する。検査の profile、component、正確な領域・各義務・サイズ・前提、入力 CSS と配信 HTML の SHA-256 を保存する。最終 HTML の解析では、CSS が同じであること、component の native element tree と一致することも確認する。ブラウザーはレポートを取得せず、検査で JS チャンクは変化しない。static component のサンプルは JS 0。

Vite/Rolldown の HTML transform 後、Isle manifest 注入後の `generateBundle` で検査する。後続 plugin・デプロイ時の HTML/CSS 書き換え、外部 CSS の後挿入等まで自動的に許可する証明ではない。配信 HTML を変えた場合は記録されたハッシュが無効になる。build toolchain と生成コードは信頼する実装に含まれる。[Vite hook の仕様](https://vite.dev/guide/api-plugin#transformindexhtml)と、HTML tree の解釈に使う [parse5](https://parse5.js.org/)を参照。

`verified` は、宣言領域・CSS 部分集合・利用者の信頼する内容/font のサイズ上界に対して義務を満たしたという判定である。任意の入力や Web 全体に対する無条件の保証ではなく、browser のピクセル丸め、ink overflow、判定器の健全性の機械証明は含まない。これらの前提はレポートにも残す。[検証結果と今後の adapter](https://github.com/mizchi/isle/blob/HEAD/evals/reports/layout-build.md)を参照。

## 動的構造の集合を検査する

[実行例](https://github.com/mizchi/isle/blob/HEAD/examples/responsive-dynamic)は、リストの追加・全削除、class の切り替え、空状態を持つ。`Show`/`Switch` の候補と同期 `ErrorBoundary`/`fallback` を結合し、現在の SSR に現れない構造も調べる。同じ component の有限な scalar state は繰り返し内でも同じ値として扱う。class/id は有限な文字列集合へ解決できる式を許可し、任意入力からの class 等は unknown にする。

```text
state items = [0];
on click {
  items = items.length < 4 ? items.concat([items.length]) : items;
}
```

配列の初期値、immutable props、各 handler の代入を抽象解釈し、長さの区間を不動点まで保守的に結合する。literal、concat、map、filter、length 比較のガードを扱う。代入途中の値も含めて overapproximation するため、実際には到達しない候補を含むことがある。例では上限4、clear があれば下限0を導き、**0〜4の全件数**を検査する。最大件数だけの計測ではない。

CLI/API には `props` を固定の初期値として渡せる。Vite は実際の mount props を自動入力する。任意の将来の props の型全体を表す契約ではない。任意コードを実行して件数を求めることもない。無制限の concat、未解決の配列、解析上限超過は `U_LAYOUT_CARDINALITY` / `U_LAYOUT_LIMIT` とし、利用者が maxItems を宣言するだけで成功扱いにはできない。現在の上限は繰り返し32件・構造256候補で、構造/profile を通じた共有 work budget も置く。上限超過で一部の候補を黙って省略しない。

`structure` に候補と件数上界、各義務・診断には `variant` を保存する。全体の件数上界が未確定なら max は null。繰り返す地点のガードで有限化できる場合だけ展開する。内容/font の上界は各候補にも適用する信頼する契約のままであり、件数の静的推論と区別する。compiler が決定した native tree の集合へ初期 HTML が属することと、配信 snapshot が解析した初期値に一致することも確認する。

## Native scrollbar の占有幅

```js
layout: {
  css: './app.css',
  viewport: { min: 320, max: 1280, height: { min: 360, max: 900 } },
  scrollbars: [
    { name: 'overlay', inlineSize: 0, blockSize: 0 },
    { name: 'classic', inlineSize: 15, blockSize: 15 },
  ],
  // overflow-y: auto / scroll の箱は契約なしでも縦にスクロールする(ADR-0021)。収まることを要求するなら fit を書く。
  boxes: { '.must-fit': { overflowBlock: 'fit' } },
}
```

`inlineSize` は縦 scrollbar が横に消費する幅、`blockSize` は横 scrollbar が縦に消費する高さ。両軸とも正確な CSS px の値を宣言する。各 profile の幅×高さ領域を検査し、一つでも違反/unknown があれば失敗する。profile は **列挙した環境の正確な寸法という信頼する契約**であり、全OS、0〜15pxの連続範囲、任意の zoom/user 設定を保証する指定ではない。必要なら対応環境の実際の profile を追加する（最大8つ）。thin は `thinInlineSize` / `thinBlockSize` も要求する。

`auto` の表示・非表示を両軸で保守的に組み合わせ、scrollbar 出現によるもう一方の軸への影響も含める。`scrollbar-gutter:stable` は縦 scrollbar の領域を先に確保し、both-edges は左右二つを差し引く。横 scrollbar の高さは別に扱う。減少した content box を Grid、割合サイズ、container query、内容の契約に渡す。content-box の padding/border と gutter も区別する。[CSS Overflow 3](https://www.w3.org/TR/css-overflow-3/#scrollbar-gutter-property) に基づく。

`scrollbar-width:none` は占有0として扱える。寸法の未宣言を黙って0とは扱わない。native の太さはUA/OSに依存し、thin が auto として扱われる環境もあるため、対象環境の契約が必要になる。[CSS Scrollbars](https://www.w3.org/TR/css-scrollbars-1/#scrollbar-width) を参照。

html の scrollbar は viewport へ一度だけ適用する。root の `overflow-y: auto`(stable な gutter なし)の縦 scrollbar は、ページが viewport より高いところでだけ出る。scrollbar なしで配置したページが収まる領域ではその配置だけを、超える領域では scrollbar の幅だけ狭めた配置だけを検査し、html・body とその子は狭めた幅の中に配置される(はみ出し `E_LAYOUT_PROTRUSION` にはならない)。`overflow-y: scroll` は常に狭める。scrollbar なしでは超え、狭めると収まる(幅に比例して高さが決まる箱で、狭めると低くなる)領域と、ページの下端が分からない領域では、出るかどうかが決まらないので `U_LAYOUT_SCROLLBAR` にする(Chromium はこの場合 scrollbar を残す)。viewport の高さを渡さない場合は従来どおり両方の配置を全域で検査する。Chromium(classic scrollbar)と WebKit(`::-webkit-scrollbar` で幅を付けた scrollbar)で、短いページ・長いページ・`html, body { height: 100% }`・高さの境界の前後・`100vw` について、body の幅・はみ出しの有無・横スクロールが一致することを確かめた(`e2e/layout-root-scrollbar.spec.mjs`)。headless の Firefox は overlay scrollbar しか描かない(`ui.useOverlayScrollbars` は headed でのみ効く)ので照合していない。body の特別な overflow 伝播は現在 unknown とし、html に overflow を明示することを要求する。`html{overflow:auto}` で viewport を使うか、`html{overflow:hidden}` で body を local scroller にできる。正の gutter を持つ subgrid 自身の共有軸への inset は未対応で、親の通常 Grid を scroller にする。native button は appearance:none、display:block と box-sizing/min-size/padding/border の明示的 reset を要求し、未モデル化の UA 寸法を仮定しない。

レポートの `scrollbars`、`scrollbarProfile`、content size と各構造の義務を確認できる。[240通りの実測と有限モデル](https://github.com/mizchi/isle/blob/HEAD/evals/reports/layout-dynamic.md)を参照。

## 入力

[実行できる fixture](https://github.com/mizchi/isle/blob/HEAD/evals/scenarios/layout/fixture.isle) と [CSS](https://github.com/mizchi/isle/blob/HEAD/evals/scenarios/layout/layout.css) に対して、次の sidecar を与える。CSS のパスは sidecar 自身からの相対パスである。

```json
{
  "component": "Board",
  "css": "./layout.css",
  "viewport": { "min": 352, "max": 1280 },
  "boxes": {
    ".side": { "minInlineSize": 120 },
    ".body": { "minInlineSize": 320 },
    ".copy": { "minInlineSize": 320, "wrap": "anywhere" }
  }
}
```

公開 API は [layout.d.mts](https://github.com/mizchi/isle/blob/HEAD/lib/layout.d.mts)、入出力の型は [layout-contracts.d.ts](https://github.com/mizchi/isle/blob/HEAD/lib/layout-contracts.d.ts)。`analyzeLayout(ir, options)` では `css` にファイルパスではなくソース本文を渡す。`hostInset` は、選択した root の外側で host が消費する横幅の合計で、既定は0。root の包含領域は `viewport - hostInset` とする。

`minInlineSize` は、許可する全入力・font・折り返し条件で内容を収めるための必要幅の上界を、呼出し側が宣言する契約である。compiler が文字列や font metrics から導いた証明ではない。割当幅がこれを下回る診断は契約違反を意味し、任意の具体的な文字列が必ずあふれることまでは意味しない。fixture には320pxの子を実際に置き、反例の overflow を browser でも再現する。

text leaf の fit 検査にはこの幅契約が必要。契約の selector は、型名・class・id の複合 selector に限定する。同じ box へ複数契約が一致した場合や、一つも一致しない契約は入力エラーにする。

[略記と上書きの対応範囲](https://github.com/mizchi/isle/blob/HEAD/docs/css-shorthands.md)も参照してください。最終カスケードを検査する機能と、意図しない上書きを警告するlintは区別しています。

## CSS reset と継承

reset を暗黙の border-box として仮定せず、実際に使う CSS を先行する author stylesheet として与える。CLI の `reset` は sidecar 相対のファイルパス配列で、配列順→`css` の順に解析する。

```json
{
  "reset": ["./reset.css"],
  "css": "./app.css",
  "ancestors": [{ "tag": "html" }, { "tag": "body" }],
  "viewport": { "min": 320, "max": 1000 }
}
```

```css
/* reset.css */
html { box-sizing: border-box; }
*, *::before, *::after { box-sizing: inherit; }
:where(*) { margin: 0; padding: 0; }
```

API の `reset` はソース配列 `[{ css: resetSource, file: 'reset.css' }]` を受け取る。ファイルを自動 fetch する API ではない。CLI は明示されたローカルファイルを読む。解析への入力は browser への reset 挿入を意味しないため、アプリにも同じ CSS を同じ順序・layer で配布する必要がある。

box-sizing 自体は非継承 property である。reset が inherit を指定した場合は、実際の親の computed value を参照する。`ancestors` は一番外側から mount 直前までの祖先を指定し、tag / 任意の id・classes で reset の一致を計算する。先頭の html を document root として :root に一致させ、選択した component の root は :root とみなさない。祖先が足りず明示 inherit を解決できなければ unknown。

ancestor 入力は継承用であり、host の寸法を再計算する入力ではない。包含サイズは引き続き viewport / hostInset / hostBlockInset の契約に従う。祖先は検査対象で使える HTML 要素と html/body に限定する。祖先自体が query container、または display:none の場合はサイズの前提が不足するため unknown にし、実際の template 内で検査することを要求する。ShadowRoot の widget 等では存在しない html/body の祖先を入力しない。

対応する reset 構文は次の範囲である。

- universal・型・class・id・:root と、その複合 selector。:where の specificity は0、:is は一致しない枝も含めた最大 specificity を保持する。combinator、属性 selector 等は未対応。
- **文字のコントラストの差分 fuzzing(`e2e/layout-fuzz-contrast.spec.mjs`)**: 生成器(`e2e/support/contrast-fuzz.mjs`)が、不透明・半透明の背景の入れ子、group の `opacity`、半透明の文字色、通常と大きな文字(`font` shorthand を含む)、幅と `prefers-color-scheme` の media 分岐を作る。Chromium 側は画素で測る。文字の中に `currentColor` で塗った probe を置いて実効の文字色を(すべての opacity group を通して)取り、probe と文字を隠した同じ点で背景を取る。文字・viewport・配色ごとに、静的な `E_A11Y_CONTRAST` の有無が画素の比の判定と一致し、比が ±0.15 で一致することを求める。8 bit の画素で決められない閾値 ±0.1 の判定と、静的に Unknown の文字(group opacity など)は数えて除く。dark の判定は、同じ結果なら light の finding に `alsoUnder` として載る点も扱う。この fuzz で、`font` shorthand が解析されず大きな文字が 4.5:1 で判定されていた(正しくは 3:1)ことが見つかり、`[style] [weight] size[/line-height] family` の形を展開するようにした。seed 300–399 で 3,370 の判定がすべて一致した。
- **覆われる button の差分 fuzzing(`e2e/layout-fuzz-occlusion.spec.mjs`)**: 生成器(`e2e/support/occlusion-fuzz.mjs`)が card の grid に absolute の overlay(軸ごとに 1 つか 2 つの inset、px と %、寸法か inset で埋める)、overlay か button の z-index、`pointer-events: none`、overlay を動かす・隠す・button の幅を変える media 分岐を作る。各 button について、静的な `E_A11Y_OCCLUDED` がその viewport を含む領域にあるかと、Chromium の hit test(button と正の面積で重なる他の要素が、重なりの中心で pointer を受け取るか)が一致することを求める。最初の 20 seed で、ある cover が見つかると他の cover の領域を捨てていた不具合が見つかった(card からはみ出した button が、390px 未満では隣の button に、390–414px では隣の card にだけ覆われる場合、後者を報告していなかった)。cover ごとに、まだ報告していない領域を報告するように直した。seed 500–599 で 2,825 の判定がすべて一致した。
- **安全なサブセットの差分 fuzzing(`e2e/layout-fuzz-safe-subset.spec.mjs`)**: [安全なサブセット](safe-subset.md) §1〜§3 の文法から seed つきで作る入れ子の grid / flex / block flow / absolute のページを、3 ブラウザーで照合する。veriss が矩形を出した箱はブラウザーと同じ位置と大きさ、幾何の違反はブラウザーでもその箱のはみ出し、verified のページにはみ出しがないこと。Unknown は数えるだけで、決まった割合を報告する。食い違いは最小のページに縮めて回帰の例にする(`FUZZ_CASES` / `FUZZ_SEED` / `FUZZ_FIRST`)。見つけたものは[チェックリスト I27](static-check-checklist.md)。
- **不可視な領域の差分 fuzzing(`e2e/layout-fuzz-visibility.spec.mjs`)**: seed つきの生成器(`e2e/support/visibility-fuzz.mjs`)が、入れ子の grid を作る。内容は px と `minmax(0, fr)` の track、gap、padding、px か伸長する item、`overflow: hidden` の容器で、そこに幅・高さ・向き・解像度(`min-resolution: 2dppx`)の media 分岐を加え、track・item の寸法・`display: none` を切り替える。各 grid item が置かれた grid area に収まるか(収まらない部分は容器に切られるか隣に覆われる、不可視な領域)を、静的には item 自身の `E_LAYOUT_ITEM_SIZE` がその viewport を含む領域にあるかで、Chromium では親の解決済み track・gap・padding から area を計算して border box が収まるかで判定し、item × viewport × pixel ratio ごとに一致を求める。viewport は乱数の点と、CSS の px の閾値の両側、向きの分岐があれば w = h の上と両側。領域の判定は範囲(外接矩形)ではなく制約式で行う(向きは対角に切るため)。静的に Unknown の case は数え、一致とはみなさない。通常の実行は 15 seed、`FUZZ_SEEDS`/`FUZZ_FIRST` で増やせる。150 seed で 25,528 の判定がすべて一致した(4 case は解析の作業上限で Unknown)。`FUZZ_MUTATE=ignore-dpr` は静的な判定から pixel ratio の区別を外し、harness 自身がその誤りを検出することを確かめる。flex の版(`generateCase(seed, {flex: true})`)は、行・列の flex 容器と、縮まない(`flex-shrink: 0`)px 幅の子を加え、容器ごとに「表示された子が content box を出る」を、静的には容器の `E_LAYOUT_TRACKS` か子の `E_LAYOUT_ITEM_SIZE` がその viewport の領域にあるかで比べる(縮む子は宣言幅を満たさない `E_LAYOUT_ITEM_SIZE` になるが、Chromium では縮んで収まり不可視ではないので、生成しない)。seed 2000–2099 で 647 の判定がすべて一致した(3 case は下記の Unknown)。この fuzz で、高さの決まった grid の auto の行にスクロールコンテナ(`overflow` が visible でない箱)があり、行の合計が高さを超えると、Chromium はその行を中身ではなく padding まで縮める(スクロールコンテナの自動最小サイズは 0)ことが見つかった。静的な model は中身の高さで行を取るので、その領域を `U_LAYOUT_GRID_SHRINK`(Unknown)にした。
- 結合子: 子(`>`)、子孫(空白)、隣接兄弟(`+`)、後続兄弟(`~`)。祖先と前の兄弟要素へ照合し、specificity は各複合 selector の和。状態(`:hover` など)や疑似要素は最後の複合 selector にだけ置ける(途中にあれば Unknown)。`:is()`/`:where()` の中の結合子も Unknown。Chromium の照合(`e2e/layout-combinators.spec.mjs`)は、乱数の木と結合子の規則で、すべての葉の高さが Chromium と一致することを確かめる。
- 属性セレクタ(`[a]`、`[a=v]`、`~=`、`|=`、`^=`、`$=`、`*=`、`i`/`s` フラグ。詳細度は class と同じ)と `:not(…)`(引数のどれにも一致しない要素に一致し、詳細度は最も高い引数の値)。要素の属性(html adapter が受け付ける属性、`aria-*`、`data-*`)と照合する。adapter は動的な属性値を `"dynamic"` というプレースホルダーで描画するので、その値を値の比較で検査する selector は `U_LAYOUT_ATTRIBUTE`(Unknown)にする。属性があるかどうかは動的な値でも分かるので、存在の検査はそのまま判定する。`:not()` の中の状態(`:hover` など)、疑似要素、結合子は Unknown にする。Chromium の照合(`e2e/layout-flex.spec.mjs`)では、属性セレクタと `:not()` で選ばれる規則の矩形が一致することを確かめる。
- 構造の疑似クラス: `:first-child`、`:last-child`、`:only-child`、`:nth-child(An+B)`、`:nth-last-child()`、`:first-of-type`、`:last-of-type`、`:only-of-type`、`:nth-of-type()`、`:nth-last-of-type()`、`:empty`(詳細度は class と同じ)。兄弟の要素の中での位置で判定する。`:empty` は、子要素もテキストもない要素に一致する。空白だけのテキストがあれば一致せず、コメントだけなら一致する(Chromium で測った)。解析するルートがコンポーネントのとき、その外の兄弟は分からないので、ルートの位置を問う selector は `U_LAYOUT_STRUCTURAL`(Unknown)にする。`of S` の形は Unknown にする。adapter の `{#each}`/`v-for`/`.map()` の要素数の状態ごとに、兄弟の並びが決まる。Chromium の照合(`e2e/layout-flex.spec.mjs`)では、選ばれる規則の矩形が一致することを確かめる。
- `:has(…)`: 引数は、先頭に結合子(なければ子孫、`>` は子、`+` は直後の兄弟、`~` は後の兄弟)を付けられる 1 つの compound。詳細度は最も高い引数の値。引数の中の状態(`:hover`、`:checked` など)、複合の引数(`:has(.a .b)`)、入れ子の `:has` は Unknown にする。コンポーネントのルートの兄弟を問う `:has(+ …)`/`:has(~ …)` は `U_LAYOUT_STRUCTURAL` にする。Chromium の照合(`e2e/layout-flex.spec.mjs`)では、選ばれる規則の矩形が一致することを確かめる。
- **selector とテンプレートの対応(`options.selectors`、opt-in)**: stylesheet の各 selector を解析した木の要素へ照合し、`report.selectors.rows`(selector、file、line、一致した要素の数)に記録する。状態(`:hover` など)と疑似要素は、それが付く要素で判定する。どの要素にも一致しない selector は `W_CSS_SELECTOR_UNMATCHED`(近い class 名があれば示す。転置も 1 文字の違いとして数える)。各複合 selector はどこかの要素に一致するのに結合子の関係が成り立たない selector は `W_CSS_SELECTOR_RELATION` で、壊れた結合子と、実際の親・祖先・兄弟を示す(「`.page > .item`: `.item` は 2 つあるが、親は `.list` と `.card`」)。1 つの木はテンプレートの 1 つの状態なので、分岐のある adapter は状態ごとの警告の共通部分をとる。Chromium の照合は、乱数の木と selector で一致数が `querySelectorAll` と同じことを確かめる。
- before / after の単一・二重コロン。reset の宣言は読めるが、その selector を実 element へ適用しない。content が生成する追加 box は未対応で unknown。content:none / normal だけを許可する。
- 平坦な名前付き layer、順序宣言、再開、匿名 layer block。通常宣言は後の layer、重要宣言は先の layer を優先する。layer 外の宣言も標準の優先順位に従う。nested layer と条件付き layer 宣言は未対応。layer 内の media / container 条件は扱える。
- 検査対象 property の inherit / initial / unset / revert と、padding / margin / border 等の対応 shorthand、all reset。revert-layer は未対応。UA 由来の未知の margin 等を0だと推測しない。

`styleSources` に入力順と file、`sizes` に有効な `boxSizing` と `boxSizingSource` の file / line / selector / layer / specified value を記録する。reset 内の構文・未対応宣言の診断も、app CSS と区別して元ファイルを指す。

[実行可能な reset fixture](https://github.com/mizchi/isle/blob/HEAD/evals/scenarios/layout-reset/layout.json)は `just layout-reset` で検査できる。[評価記録](https://github.com/mizchi/isle/blob/HEAD/evals/reports/layout-reset.md)には content-box へ戻してあふれる故障版と browser の computed style を保存する。

## 縦方向の入力

`viewport.height` の有限な閉区間を渡すと両軸の検査になる。`block: true` でも明示できるが、その場合も height 区間を要求する。`hostBlockInset` は host が外側で消費する高さで、既定は0。

```json
{
  "component": "QueryPanel",
  "css": "./layout.css",
  "block": true,
  "viewport": { "min": 432, "max": 1000, "height": { "min": 320, "max": 600 } },
  "boxes": {
    ".copy": { "minInlineSize": 400, "minBlockSize": 200 },
    ".text": {
      "minInlineSize": 200,
      "intrinsicBlockSize": [
        { "atLeastInlineSize": 200, "blockSize": 80 },
        { "atLeastInlineSize": 400, "blockSize": 40 }
      ]
    }
  }
}
```

これは形を示す断片であり、selector と契約は実際の tree に合わせる。[実行可能な両軸 fixture](https://github.com/mizchi/isle/blob/HEAD/evals/scenarios/layout-axes/layout.json)は `just layout-axes` で検査できる。

`minBlockSize` は内容を収める必要高さの上界を宣言する。自動高さの計算には、実際の content 高さを表す **trusted な exact 値** `intrinsicBlockSize` を使う。単一数値、または inline content 幅ごとの profile を宣言できる。profile は閾値の昇順で、最後に成立する値を選ぶ。定義域を覆わない幅は unknown。font の変更や入力の変化で exact 契約が崩れないことは caller の責任であり、font metrics の自動証明ではない。

固定 block-size、または definite な row に伸長する leaf には、自動高さの profile は不要。ただし text の fit を検査するには、minBlockSize または intrinsicBlockSize が必要である。percentage block-size は definite な包含サイズがある場合に扱う。auto 行の intrinsic 計算と percentage が循環する場合は unknown にする。

## 保証する範囲

Grid と Flex(row・nowrap)の座標の計算は、engine から独立した参照仕様 [ADR-0018](adr/0018-coordinate-subset.md)(`models/layout/`)でも定義し、engine と幅の範囲全体で照合している。

各条件領域で cascade / specificity / source order / `!important` を計算し、親の content box から子の grid area へ渡す幅と高さを求める。物理・論理プロパティの対応は horizontal-tb / ltr に固定する。

- 子 element を配置する container は Grid か下記の flex サブセットを要求する。block container が子を持つ場合、effective な non-none float、意図を宣言していない重なり、明示列の外への配置は違反にする。
- **flex サブセット**([ADR-0011](adr/0011-flex-and-contents-subsets.md)): `flex-direction` は `row` / `column`、`flex-wrap` は nowrap と row の `wrap`、全 item の `order: 0`。
  - item の主軸: flex base size は 0、px、px の主軸サイズと `auto`、column では block の内容高さ。grow / shrink は任意で、仮の主軸サイズの合計で grow モードと shrink モードを区間分割し、§9.7 の凍結(min を下回る item を min に固定して配り直す)を段階ごとに区間分割して再現する。shrink は shrink × 内側の base に比例。
  - 最小サイズ: 明示の min、空の box と scroll container(overflow が visible / clip 以外)の0、column の内容サイズ item の内容高さ。row で px か % の `width` を持つ `auto` basis の item(`min-width: auto`、overflow が visible / clip)の自動最小は min(specified size suggestion, content size suggestion)(css-flexbox §4.5): `width`(`max-width` で抑える)と、中身の min-content 幅(`max-width` で抑える。grid の auto 列と同じ寄与の計算で、px 幅の箱、幅の契約のあるテキストの葉、それらを並べた flex 行)の小さいほう。% の `width` では、割合が中身の min-content 幅を下回る区間で最小が割合そのもの(基準と同じ)になるので、そこで区間を分け、その item を基準で固定する。中身の min-content 幅が分からなければ、縮まない場合だけ扱い、縮む場合は測れなかった理由を添えた unknown。`overflow: hidden`(両軸が hidden / clip / visible)で幅が auto の item は、自動最小が 0 で、基準は中身の max-content 幅(`overflow: auto` / `scroll` はスクロールバーが入りうるので unknown)。grow / shrink の和が1未満で凍結や縮小が起きる場合は unknown。Chromium・Firefox・WebKit で矩形と行のはみ出しを比べた(`e2e/layout-flex-automatic-minimum.spec.mjs`)。
  - `flex-wrap: wrap`: 仮の主軸サイズ(定数)で貪欲に行分割し、閾値で区間を分ける。行ごとに主軸を解き、行の高さは item の最大、定義済みの高さでは `align-content` normal / stretch で余りを等分する。
  - 位置: 主軸の auto margin が正の余白を等分し、なければ `justify-content`(flex-start / end / center / space-between / space-around / space-evenly、row では left / right)で配る。余白が負の区間は flex-start に戻る値以外の位置を出さない(サイズは検査する)。
  - 交差軸: `align-items` / `align-self` の normal / stretch は伸長、start / center / end 系は item 自身の高さで行内に置く。column で伸長しない item は、幅が auto なら中身に縮む(fit-content、issue #6): `min(max-content, max(min-content, 利用できる幅))` を px の `min-width` まで上げ、`max-width` で抑える。利用できる幅(容器の内容幅から item の margin を引いたもの)が 2 つの内容幅をまたぐ所で区間を分け、max-content 以上ではその px 幅、min-content 以下ではその px 幅(容器より広ければはみ出し、center・end は負の位置まで寄る。px の幅と同じ)、その間では利用できる幅(伸長と同じ)とする。内容幅は grid の auto 列と同じ寄与の計算(テキストの葉は契約の `minInlineSize` / `maxInlineSize`)で求め、分からなければ Unknown。測る中身は最終の配置と揃える: 閉じた `details` は最初の `summary` だけ(`summary` が無い・`open` が実行時に決まる場合は Unknown)、子がすべて inline の phrasing 要素の block は 1 つのテキストの葉に畳んだ契約、`max-width` が padding と border より小さくても border box はそれらを下回らない。流れの中に内容を生成する `::before` / `::after`(テキストの葉の契約が含む場合を除く)と、1 行に並ぶ inline レベルの兄弟は幅が分からないので Unknown(絶対配置の生成 box は幅に寄与しない)。Chromium・Firefox・WebKit で矩形を比べた(`e2e/layout-flex.spec.mjs`)。baseline、交差軸の auto margin、`wrap-reverse`、column の wrap、`*-reverse`、%・content の basis は `U_LAYOUT_FLEX` の unknown。
  - Grid の `justify-content` も固定 track の位置に同じ配分を適用する。
- **`display: contents`**: box を作らず、子を親の Grid / flex の item として扱う。継承は要素の木に従う。text・契約・noshift の対象を持つ場合、解析の root にある場合、領域によって contents かどうかが変わる場合は unknown。
- 列は固定 px と `minmax(0, Nfr)`。固定列・column gap を引いた残りを fr の比で配分し、fr 合計が1未満なら残余幅を一部残す。通常の `1fr` は intrinsic minimum を持つため未対応として unknown にする。
- 列・行の正の数値 line、`start / span N`、`start / end`、`span N` と sparse な通常の auto-placement を扱う。確定した row を先に配置する。確定 row には明示 column を要求する。暗黙の追加列、名前付き area、dense は未対応。
- `aspect-ratio`(`auto`・`w/h`・`auto w/h`)は、高さが auto の `img` と内容のない箱の高さを、`box-sizing` の示す箱の幅から求める。`img` の `width`/`height` 属性は、作者の CSS がないときの幅と高さの既定値と、`aspect-ratio: auto w/h` になる。静的な画像の大きさは `images` option で渡す。属性の比は読み込み前だけのもの(読み込むとファイルの比が勝つ)なので、`images` にファイルの大きさがない `img` で、その比で大きさが決まるもの(`height: auto`、高さから決まる幅)は既定で `U_LAYOUT_IMAGE` にする。`trustImageAttributes: true` を渡すと属性をファイルの大きさとみなし、読み込み前の配置を検査する(仮定として `assumptions` に書く。#55)。`video` の `width`/`height` 属性も同じく大きさの既定値と `aspect-ratio: auto w/h` になり、比で高さを予約できる(Chromium と一致)。`images` option にファイルの大きさ(メタデータの大きさ)を渡せば、比の食い違いも検査する。予約のない `video` は unknown。`picture` の `img` は、条件領域ごとに、前にある `source` のうち `srcset` を持ち、`media` が一致し、`type` を Chromium が扱える(avif・webp・png・jpeg・gif・svg)最初のものを選ぶ。`media` は media rule と同じく領域を分ける。選ばれた `source` に `width`/`height` があればそれが、なければ `img` の属性が予約になり、`srcset` の1つの URL(`1x` まで)のファイルの大きさが読み込み後の大きさになる。画素密度による選択は下の `devicePixelRatios` を参照。preference の `media`、動的な属性、未知の `type` は unknown。予約がない画像は `E_LAYOUT_IMAGE_UNRESERVED`、比が違う画像は `E_LAYOUT_IMAGE_RATIO`(読み込みで layout shift が起きる)。ファイルの大きさによらず、大きさ(幅と高さ、または片方と `aspect-ratio`)を宣言していない描画される `img` / `video` は `E_LAYOUT_IMAGE_SIZE_UNDECLARED`(`E_LAYOUT_IMAGE_UNRESERVED` を出す画像には重ねない。規則の詳細は `docs/rule-catalog.md` の 7 節)。この違反は配置によらず決まるので、その画像の下の配置が Unknown でも報告は `violated` になり、Unknown の診断は残る(reset matrix と css-lint の `--resets` も、Unknown の診断がある branch を、`status` によらず決まっていない branch として扱う)。中身で大きさが決まる包含ブロックに対する割合の幅・高さは宣言にならない(循環して auto と同じ)。`width` / `height` 属性は HTML の寸法値の規則で読み(`400px`・`40%`・`400.5` は有効、`auto` や空は無効で既定値にも比にもならない)、`%` の属性は CSS の割合と同じに配置する。
- auto・固定 px・割合の inline/block-size、content-box / border-box、px の padding・solid border・gap を扱う。px と割合(包含ブロックの幅に対する)の `max-inline-size`(`max-width`)は推奨幅を上限で抑える(`max(min, min(推奨, max))`、区間を分ける)。行の flex item の主軸の px の max-width は、§9.7 の凍結で扱う(目標を [min, max] に収め、違反の合計の符号で min 側・max 側・全部のどれを凍結するかを区間で分ける)。px の `max-block-size`(`max-height`)は、明示か伸ばされた高さと、葉の内容の高さを抑える(抑えられた内容は契約が溢れを許さなければ E_LAYOUT_CONTENT)。auto の高さで子を持つ容器の max-height と、割合の flex item の max は Unknown。margin は0だけを許可する。p / heading 等の native な block margin は明示的な reset を要求する。CSS min-inline-size / min-width は auto / 固定 px、min-block-size は auto / 0、max は none に限定する。
- `min-block-size`(`min-height`。px、%、viewport 単位、計算式): 次の高さを、その値まで引き上げる。中身の高さで決まる leaf の高さ、明示した高さ(`max-block-size` で抑えた後の値。min が max に勝つ)、grid の行に伸ばされる item の高さ(auto の行は min を含めて決まる。固定の行より大きければ item がはみ出し、`E_LAYOUT_ITEM_SIZE` になる)、block flow の container(中身は上に置いたまま。`align-content` が start のときだけ)。grid と flex の container(高さが auto)は、まず自然な高さで配置する。それが min より低い場所では、高さを min にして配置し直す(Grid §12.7.1、Flexbox §9.4。auto の行と fr の行、flex の行が伸びる)。親の grid の行に伸ばされる container は、max(行, min) の高さで配置する。flex の item の min と、flex の column で高さが明示されていない場合は Unknown のまま。Chromium の照合では `<!doctype html>` が要る(quirks mode では html と body の grid の中で高さが min まで縮む)。Chromium の照合(`e2e/layout-flex.spec.mjs`)では、これらの矩形が一致することを確かめる。
- **デバイスの画素密度(`devicePixelRatios` option)**: 画素密度(dppx)の一覧を渡すと、それぞれを1つの case として解析する(scrollbar の profile と同じく、行と反例に `devicePixelRatio` が付く)。`resolution` の media query(`min-`/`max-resolution` の dppx・x・dpi・dpcm、`-webkit-min`/`max-device-pixel-ratio`)は、その case では定数になる。`srcset` の密度記述子(`1x`・`2x`…)の候補は、その画素密度以上の最小の密度、なければ最大の密度のファイルを読むとして選ぶ(`img` の `src` は `1x` の候補。`picture` の `source` も同じ)。Chromium で、3 つの `srcset` を 4 つの画素密度(1・1.5・2・3)で比べ、読むファイル・CLS の有無・`resolution` による大きさが一致した。option がない場合、`resolution` の query は unknown になる。比の違う候補を複数持つ `srcset` も unknown になる。幅の記述子(`400w`、`sizes` が要る)は、読むファイルが決まらないので画像の検査をしない。
- **カルーセルのスライド切り替えによる layout shift**: WAI-ARIA の carousel パターン(`aria-roledescription="carousel"` の要素と、その中の `"slide"` の要素)では、表示するスライドを1枚ずつ切り替えて配置し直す。スライドの外にある箱の開始位置が動けば `E_LAYOUT_CAROUSEL_SHIFT` を報告する。表示中のスライドは、`hidden` 属性のない1枚か、`active`・`current`・`selected`・`show` などの状態を表すクラスを持つ1枚とし、切り替えではその目印を他のスライドへ移す。どのスライドも表示されている場合(scroll で送るトラック)は、切り替えで配置が変わらないので検査しない。表示中のスライドが特定できない場合と、切り替え後の配置が決まらない場合は `U_LAYOUT_CAROUSEL_SHIFT`。スライドは 16 枚まで、カルーセルは 8 個までを扱う。Chromium で、`hidden` とクラスで切り替える 4 つの例(高さの違うスライド、固定の高さ、`display: none`、同じセルに重ねて `visibility` で切り替え)を比べ、CLS の有無が一致した。
- **Web フォントの入れ替わり(`W_LAYOUT_FONT_SWAP`、警告)**: `@font-face` を受け付ける(箱は作らない。以前は unknown)。font-family の最初が `@font-face` の family で、`font-display` が `optional` でないテキストのうち、箱の大きさがテキストで決まるものを警告する。
  - 高さで決まる:line-height が px でない、または折り返しうる。
  - 幅で決まる:px の幅のない flex の item。
  フォールバックの `@font-face` が size-adjust などで metrics を合わせている場合は、その family を `fallback` として示す(変化を小さくするだけなので、警告は残す)。警告は status を変えない。実際に動くかは、2つのフォントの metrics と Chromium の 3px のしきい値で決まる。Chromium では、警告のない例(px の line-height で1行、`optional`)が CLS 0 で、警告の1例が CLS > 0 だった。
- **行数の切り詰め(`-webkit-line-clamp`、`W_LAYOUT_LINE_CLAMPED`)**: `display: -webkit-box`・`-webkit-box-orient: vertical`・`-webkit-line-clamp: N` のテキストの葉(px の line-height)は、高さを「テキストの行数と N の小さい方 × line-height」とする。行の契約(折り返しの行数の profile)が N 行を超える条件領域では、残りの行が切られるので警告する(切り詰めは意図した overflow なので、内容の不足の違反にはしない)。Chromium で、5 つの幅の高さと切り詰めの有無が一致した。接頭辞のない `line-clamp` と、vertical でない組み合わせは unknown。
- **viewport のスクロール**: 文書の root(html)の overflow-y が hidden/clip でないとき、viewport がスクロールするので、root が viewport より高くてもよい(長いページ)。overflow-y が visible でスクロールバーの profile を宣言していない場合、root が viewport より高い区間があるなら unknown(スクロールバーの幅が分からない)。visible でクラシックなスクロールバーの profile を宣言した場合は、スクロールバーで狭くなる配置を計算しないので、従来どおり収まることを要求する(auto/scroll なら計算する)。hidden/clip の root は viewport の外の内容に届かないので、違反のまま。以前は、長いページはすべて違反だった。
- **HTML の断片(fragment)の root**: `<html>` を持たない HTML adapter の入力(断片、または `<body>`)は、文書の body の中身とみなす。body は margin のない箱(root は viewport の幅を受け取る)、html は UA のまま(overflow visible)なので、root が viewport より高ければ viewport がスクロールする。`scrollbars` でスクロールバーの profile を宣言した場合、上の文書の root と同じく、root の block 方向の `E_LAYOUT_ITEM_SIZE` ではなく `pageScroll.overflows` になる(overlay の profile)。クラシックな profile ではスクロールバーがページを狭めるので Unknown(`U_LAYOUT_SCROLLBAR`。断片には overflow-y を指定する html がないので、その配置を検査するには文書全体を渡す)。profile を宣言しない場合は、スクロールバーの幅が分からずページのスクロールを配置できないので、従来どおり root を viewport の高さに収まるべきものとして検査する(Unknown にすると root の下の配置とアクセシビリティの検査がすべて止まるため。文書の root とはここが違う)。root 自身の overflow は viewport のスクロールに関係しない。stylesheet の html/body の規則は断片に適用されないので、`assumptions` にその selector を書く(適用するには文書全体を渡す)。box tree の入力(`analyzeLayout`)は従来どおりコンポーネントの契約で、root は host(viewport から `hostInset`/`hostBlockInset` を引いた大きさ)に収まることを要求する(root の `pageContent: true` で断片と同じ扱いになる)。以前は断片の root も host の契約で検査していたので、`html, body { height: 100% }` と `min-height: 100vh` の中身を持つ全幅の wrapper が、ブラウザーでは問題のない短い viewport で `E_LAYOUT_ITEM_SIZE` になっていた。Chromium・Firefox・WebKit で、断片を margin のない body・UA の body・`html, body { height: 100% }` の文書に置き、root が viewport の高さで切られないことを照合した(`e2e/layout-fragment-page.spec.mjs`)。
- **`html, body { height: 100% }` の長いページ(page flow)**: html と、その子の body は、block 方向で箱をはみ出した内容を viewport のスクロールに渡す(body の overflow は html へ、html の visible・auto・scroll は viewport へ伝わる)。そのため、高さを viewport に固定した html・body の中身が長いページは、箱からのはみ出し(`E_LAYOUT_TRACKS`、子の block 終端側の `E_LAYOUT_PROTRUSION`)ではなくページのスクロールとして扱う。内容の下端が viewport を超えれば、上の root と同じく `pageScroll.overflows` になり、スクロールバーの profile による Unknown の判定も同じ。対象外(違反のまま): html の overflow-y が hidden/clip のとき(スクロールで届かない)、border を持つ箱、html と body の両方に背景があるときの body(body の背景は viewport の高さで切れて見える)、中身を center/end に揃える箱(始端側にもはみ出し、ページの上で届かない)、body より下の箱(`#app { height: 100% }` は自分の背景が切れる)。Chromium・Firefox・WebKit で、body の箱を超えた内容まで viewport がスクロールすることを照合した(`e2e/layout-page-scroll.spec.mjs`)。
- **貼り付かない sticky(`W_LAYOUT_STICKY_INERT`、警告)**: `position: sticky`(`top: 0`。integrity か accessibility の検査で扱う)の箱が、親の content box の下端より下に伸びる余地がない(親の高さが自分と同じ、など)場合、どのスクロール位置でも貼り付かないので警告する(よくある、ヘッダを自分の高さの wrapper で包む誤り)。Chromium で、100px スクロールした後の上端の位置と一致した(3 例)。
- **`overflow: hidden` の中の sticky(`W_LAYOUT_STICKY_SCROLLER`、警告)**: `overflow: hidden` の祖先はスクロールコンテナなので、その中の sticky はその箱に貼り付き、ページのスクロールでは貼り付かない。初期のスクロール位置では流れの位置にあるので、relative として配置して警告する(以前は unknown)。`overflow: clip` の祖先はスクロールコンテナでないので、ページに貼り付く(unknown のまま)。Chromium で一致した。
- **inset のない sticky(`W_LAYOUT_STICKY_NO_INSET`、警告)**: `position: sticky` で `top`/`bottom`/`left`/`right` がすべて `auto` の箱は、inset によってだけ貼り付くので、`position: relative` と同じくスクロールで流れる。relative として配置し(以前は Unknown)、`top: 0` の書き忘れとして警告する。Chromium の照合は、スクロール後に流れることと警告とが一致するかを確かめる。
- **`overflow-x` の wrapper の中の sticky(同じ `W_LAYOUT_STICKY_SCROLLER`)**: 表を横スクロールさせる `overflow-x: auto`/`scroll` の wrapper では `overflow-y` が `auto` に計算され、wrapper がスクロールコンテナになる。wrapper が自身の高さを持たない(内容の高さ、`max-height` なし)なら縦にスクロールしないので、上端に sticky な見出しはページに貼り付かない。`hidden` と同じく警告し、relative として配置する。自身の高さで縦にスクロールする wrapper と、`left`/`right` の sticky(先頭列の固定)は Unknown のまま。`overflow-x: clip`(`overflow-y: visible`)はスクロールコンテナを作らないので、中の sticky はページに貼り付く(以前は Unknown だった)。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)は、500px スクロールして見出しが上端に残るかと警告とが一致するかを確かめる。
- **描画幅より小さい `sizes`(`W_LAYOUT_SIZES_SMALL`、警告)**: `srcset` に幅の記述子(`400w`)がある `img` では、ブラウザは `sizes` の幅(× 画素密度)でファイルを選ぶ。`sizes` を layout と同じく評価し(media 条件で条件領域を分け、`vw`・`calc()` などは viewport の一次式)、描画される幅より小さい条件領域を警告する(小さすぎるファイルが拡大されてぼやける)。10w 刻みの候補で、5 つの `sizes` を 4 つの幅で比べ、Chromium が描画幅より小さいファイルを選ぶ場合と一致した。`sizes=auto` と密度の記述子は対象外。
- **`sizes` のない幅記述子の `srcset`(`W_LAYOUT_SIZES_MISSING`、警告)**: `sizes` を省くと、ブラウザは画像を `100vw` 幅として候補を選ぶ。描画幅が viewport の半分以下になる領域では、表示幅の 2 倍以上の幅のファイルを読み込む(どの画素密度でも同じ)。報告はその領域だけに出す。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、10w 刻みの `srcset` を使い、警告の出る場合が、選ばれたファイルの幅が描画幅の 2 倍以上になる場合とちょうど一致することを確かめる。
- **使われない picture の source(`W_LAYOUT_SOURCE_SHADOWED`、警告)**: `<picture>` は、`media` が一致する最初の `<source>` を使う。報告するのは、検査した範囲で一度も選ばれない source である。理由は 2 通りある。1 つは、その source の `media` が一致する所では、必ず前の source も一致する場合(`(min-width: 600px)` の後ろに `(min-width: 900px)` を置いたとき、`media` のない source の後ろの source)。もう 1 つは、その `media` が範囲内で一度も一致しない場合。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、各領域の幅で読み込まれたファイルを調べ、報告した source のファイルは一度も読み込まれず、他は読み込まれることを確かめる。
- **一番大きいファイルより広く描かれる画像(`W_LAYOUT_IMAGE_UPSCALED`、警告)**: `img` の描画幅が、使えるファイルの中で一番広い幅を超える領域を報告する。比べる幅は、`srcset` の最大の幅記述子か、`srcset` のない単一の `src` で寸法が分かるファイル(`images` オプション)の幅である。ブラウザーは画像を引き伸ばすので、画素密度 1 でもぼやける。`source` を持つ `picture` は対象外。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、幅を指定した SVG のファイルを使い、警告の出る場合が、表示されたファイルの幅が画像の箱より狭い場合とちょうど一致することを確かめる。
- **iframe の UA の枠線と古い属性**: iframe には UA の `border: 2px inset` がある(Chromium・Firefox・WebKit で測った)。content-box なら幅と高さの外側に 2px ずつ付くので、`width="300" height="250"` の iframe は 304×254 の箱になる(以前は枠線を 0 として扱い、4px 小さく見積もっていた)。広告タグが書く古い属性は次のとおり扱う。`frameborder` は枠線の幅を 0 にする presentational hint で、author の CSS が勝つ(style の inset は残るので、`border-width` だけを書けば再び描く)。`"0"` と `"no"`(大文字小文字を問わない)は 3 つのエンジンとも枠線を消し、整数として 0 以外に読める値(`"1"`・`"-1"`)は残す。それ以外(`"yes"`・`""`・`"0px"` など)は Chromium と WebKit が消し、Firefox が残すので、`ua` でエンジンを指定しない限り `U_LAYOUT_HTML`(Unknown)にする。`scrolling`・`marginwidth`・`marginheight`(と `allowtransparency`)は iframe の中の文書にだけ効くので、このページの配置には何もしない(以前は `U_LAYOUT_HTML`)。iframe 以外の要素に付けた場合は効かない属性として扱う。`width`/`height` 属性は従来どおり寸法のヒント(整数のみ。`"300px"`・`"50%"` は Unknown のまま)。照合は `e2e/layout-iframe-attributes.spec.mjs`(3 エンジン)。
- **幅だけ指定した iframe(`W_LAYOUT_EMBED_NO_RATIO`、警告)**: `display: block` の iframe は、既定で 300×150 の置換要素として扱う。`width`/`height` 属性(整数)は寸法のヒントになる。iframe には自身の縦横比がない。そのため幅だけを CSS で決めると(`width: 100%`)、どの幅でも高さは 150px のままになり、埋め込んだ動画や地図は切れるか余白が付く。報告するのはこの場合である。`aspect-ratio` を書くと高さは幅に従う。Chromium の照合(`e2e/layout-flex.spec.mjs`)では、既定の寸法、属性の寸法、幅 100%、`aspect-ratio` の各 iframe の矩形が一致することを確かめる。
- **画面外で高さ 0 になる箱(`W_LAYOUT_CONTENT_VISIBILITY_SIZE`、警告)**: `content-visibility: auto` の箱は、画面内では通常どおり配置され、画面外では配置を省いて `contain-intrinsic-size` だけで大きさが決まる。`contain-intrinsic-size`(block 方向。`contain-intrinsic-height`/`-block-size` を含む)がなく高さが auto の箱は、画面外で 0px になる。そのため、読み進めるとページのスクロール高さとスクロールバーが跳び、その先へのページ内リンクの着地位置もずれる。検査する配置は画面内の配置である。幅が中身で決まらない場所(block flow と、中身で決まる列を持たない grid の item)でだけ受け入れ、flex の item、`auto` の列、単独の `fr` の列（`minmax(auto, fr)` と同じで、item の min-content まで広がる）、absolute の箱では Unknown にする。単独の `fr` は 2026-12-23 に Chromium・Firefox・WebKit で測った。幅 300px の grid に `1fr 1fr` の列を置き、幅 200px の中身を持つ item を入れると、列は画面内で 200/100px、画面外で 150/150px になる。`minmax(0, 1fr)` と px の列では変わらない。`content-visibility: hidden` も Unknown にする。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、画面内の高さがモデルの高さと一致すること、警告の出る場合が画面外(2000px 下)で高さが変わる場合とちょうど一致することを確かめる。
- **閉じているのに見える dialog(`W_LAYOUT_DIALOG_CLOSED_SHOWN`、警告)**: 閉じた `<dialog>`(`open` 属性なし)は UA の `dialog:not([open]) { display: none }` で描画されない。author の `display`(`dialog { display: flex }` など)はこれを上書きするので、閉じた dialog が UA の `position: absolute` の箱としてページの上に出る。直し方は display を `dialog[open]` に書くこと。警告を出したうえで、その配置は Unknown にする。開いた dialog と動的な `open` も Unknown にする(UA の中央寄せの配置はモデル化していない)。属性セレクタ(`:not([open])`)はまだ扱えないので、それを使った CSS も Unknown になる。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、警告の出る場合が、閉じた dialog が大きさを持って描画される場合とちょうど一致することを確かめる。
- **寸法のない inline svg(`W_LAYOUT_SVG_UNSIZED`、警告)**: HTML adapter は、inline の `<svg>` を 1 つの置換要素として読む。中身の SVG 要素は CSS の箱ではないので読まない。寸法は Chromium で測った規則で決める。`width`/`height` 属性(数値・px・%)は寸法のヒントになる。幅が決まる場合、高さは次の順に決まる:`height` 属性、幅 × viewBox の比、150px。高さだけが決まる場合、幅は高さ ÷ 比で、viewBox がなければ 300px になる。どちらも決まらない場合、viewBox があれば grid の領域いっぱいに広がり、なければ 300×150 になる。この最後の場合を報告する。アイコンがレイアウトに合わせて大きくなるからである。flex container の中で寸法のない svg は Unknown にする。名前は、`aria-label`/`aria-labelledby` か子の `<title>` で付き、それを含むリンクやボタンの名前(内容からの名前)にも入る。`aria-hidden` の svg は名前に入らない。この点も Chromium のアクセシビリティツリーと照合した(`e2e/layout-accessibility.spec.mjs`)。Chromium の照合(`e2e/layout-flex.spec.mjs`)では、属性・viewBox・CSS の各組み合わせの矩形が一致することを確かめる。
- **子を持つボタン**: `appearance: none` と寸法のリセットを書いた `<button>` は、子要素(アイコンとラベル)を持つ `display: grid` / `flex` の container として扱う。この場合、同じ CSS の div と同じ配置になる(Chromium で測った)。名前は子から付く(`aria-hidden` の svg は除く)。Chromium の照合では、次の 2 点を確かめる。`e2e/layout-flex.spec.mjs`:grid と flex のボタンで矩形が一致する。`e2e/layout-accessibility.spec.mjs`:アイコンだけのボタンに Chromium が名前を付けるのは、`E_A11Y_NAME` が出ない場合とちょうど一致する。
- **引き伸ばされる画像(`W_LAYOUT_IMAGE_DISTORTED`、警告)**: `object-fit: fill`(初期値)の `img` は、絵を内容 box の縦横それぞれに合わせて拡大する。box の比が絵の比(ファイルの大きさが `images` で分かればそれ、なければ `trustImageAttributes` のときだけ `width`/`height` 属性)と 2% を超えて違う領域を、横に伸びる/縦に伸びるの別に報告する。典型は `width: 100%` だけを書き、`height` 属性のヒント(固定の px)が残る形。`aspect-ratio: auto …` で一方の寸法が auto の box は読み込んだファイルの比に従うので対象外。padding か border のある img は判定しない。`object-fit` は描画だけの性質として読む(`object-position` は無視)。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)は、複数の幅で描画した box と `naturalWidth`/`naturalHeight` の比を比べ、警告の領域と一致するかを確かめる。あわせて、`aspect-ratio: 1` や `16 / 9` のような値が正規化されずにいた不具合を直した(以前は比を読めず、高さの予約なしとして Unknown になっていた)。
- **transform の祖先の中の `position: fixed`(`U_LAYOUT_FIXED_CONTAINED`、Unknown)**: transform を持つ祖先は fixed の子孫の包含ブロックになる(CSS Transforms 1 §2)。そのため box はその祖先に対して置かれ、viewport ではなくページと一緒にスクロールする(下に固定したつもりのバーが、カードの下端に出て流れていく)。この配置は model しないので Unknown のままだが、他の未対応(`clip`・`clip-path` の祖先、subgrid)とはコードを分け、原因の祖先(`ancestor`)と性質(`property`)を診断に載せる。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)は、500px スクロールして fixed の box の位置が動くことと、この診断が出ることとが一致するかを確かめる。
- **はみ出しを隠す・スクロールする祖先の中の `position: fixed`**: `overflow` が visible 以外(hidden・clip・auto・scroll)の祖先は、包含ブロックでない限り fixed の子孫を切りもスクロールもしない(CSS Overflow 3 §3: overflow が切るのは、包含ブロックの連鎖がその箱を通る子孫だけ。fixed の箱の連鎖は viewport に直接つながる)。そのため、祖先が fixed で overflow: hidden の場合も含めて、viewport に対して配置する(以前は Unknown)。fixed の箱の子孫は、その fixed の箱から下の祖先の overflow でだけ切れる(焦点の輪が切れる `W_A11Y_FOCUS_RING_CLIPPED` などもこれに従う)。transform などで祖先が包含ブロックになる場合は上の `U_LAYOUT_FIXED_CONTAINED`、`clip`・`clip-path` の祖先は Unknown のまま。Chromium と WebKit の照合(`e2e/layout-fixed-escape.spec.mjs`)は、親の外に描かれる矩形と `elementFromPoint` の当たりが一致することを確かめる。
- **`backdrop-filter: blur()` と `will-change`**: 箱を動かさないので受け付ける。どちらも、transform と同じく fixed(と absolute)の子孫の包含ブロックになる(`backdrop-filter`、`will-change: transform / filter / perspective` など。`will-change: opacity` はならない。Chromium で測った)ので、その中の `position: fixed` は `U_LAYOUT_FIXED_CONTAINED` にする。blur 以外の backdrop-filter は背後の色を変えるので、これまでどおり Unknown にする。 閉じ込められた fixed の箱は、ほとんどが意図しない配置(viewport に出すつもりのトーストやモーダル)なので、Unknown に加えて `W_LAYOUT_FIXED_TRAPPED`(warning、recommended)を出し、包含ブロックになった祖先と原因のプロパティを示す。
- **重なり順のスタッキングコンテキスト**: 整数の z-index、1 未満の opacity、`isolation: isolate`、transform に加えて、`position: fixed` と `sticky`(z-index が auto でも、sticky は top などの指定がなくても)、backdrop-filter、重なりを作るプロパティ(transform、opacity、filter など)を挙げる `will-change` も、子孫の z-index を閉じ込める(Chromium で測った。`will-change: scroll-position` は閉じ込めない)。sticky のヘッダーの中の `z-index: 100` のドロップダウンが、後ろの `z-index: 1` の main の下になる、という覆いを検出する(`e2e/layout-accessibility.spec.mjs` の重なり順の差分)。
- **はみ出しを隠す包含ブロックの中の absolute(`E_LAYOUT_ABSOLUTE_CLIPPED`、error)**: 包含ブロック(absolute の親)が `overflow: hidden` で、ほかにクリップする祖先がなければ、absolute の箱をいつもどおり配置し、包含ブロックのパディングボックスを超えた分を「切れて見えない」として報告する(角丸のためにカードに overflow: hidden を付け、その中のメニューが下で切れる、など)。overflow が auto / scroll(スクロールで位置が動く)や、ほかの祖先のクリップは Unknown のまま。Chromium で 4 通りを比べた(`e2e/layout-accessibility.spec.mjs`)。
- **包含ブロックからはみ出す absolute(`E_LAYOUT_ABSOLUTE_START` / `_END` / `_CLIPPED`、error。`src/layout/overhang.mjs`)**: 包含ブロックより大きい、または外に置かれた absolute の箱(メニュー項目から吊るす 430px のポップオーバー、タイムラインの行より長いカーソル線)は意図した重ね描きで、はみ出しだけでは何も隠さない。以前は包含ブロックの外に出ること自体を `E_LAYOUT_ABSOLUTE_START` / `_END`(と横軸の `E_LAYOUT_ITEM_SIZE`)にしていたが、ブラウザーで正しく描かれる UI を誤って報告していた(管理画面のヘッダーのポップオーバー、広告 UI のタイムラインのカーソル線の修正後)。いまは、はみ出した区間ごとにその結果を判定する。包含ブロックとその祖先のうち、その軸で overflow が visible でない最も近い箱(CSS Overflow 3 §3: 包含ブロックの連鎖が通る箱だけが切る。position: fixed の祖先より上は見ない)が hidden / clip なら、その padding box を出た分は切れる(`_CLIPPED`)。auto / scroll なら、始端より前は届かない(`_START`)。終端では、padding box とその中の流れの中の内容(absolute・fixed とその子孫、間で切られる箱は除き、終端の padding を足す)のどちらよりも先まで届くとき、スクロールできる範囲を広げる。中身が収まっていた箱をスクロールさせる(何もない所からスクロール範囲を作る)か、すでにある範囲を 24px(`SCROLL_GROWTH_TOLERANCE`、小さい target の大きさ)より広げるなら `_END`(高さ 20px の行の中の 10000px のカーソル線)。すでにスクロールする中身の終わりを 24px 以内で越えるだけなら `W_LAYOUT_ABSOLUTE_SCROLL_GROWTH`(警告。増える量と容器を示す)。実アプリの修正後のカーソル線は、再生ヘッドの下で行の高さと同じだけ伸びるので、行の終わりを 3px 越えて scrollHeight を 728 から 731 にする(Chromium、WebKit は 730)。本物だが空のスクロールではないので、10000px のバグとは重大度で分ける。そのような祖先がなければページで、左端・上端より前は届かない(`_START`)、viewport とページの流れの中の内容より先は、ページが横に(または viewport に収まるページが縦に)スクロールする(`_END`。すでにスクロールするページを 24px 以内で広げるだけなら同じ警告)。fixed の祖先の中では viewport が限界。結果は切る・スクロールする箱(`container`。ページなら `viewport`)と包含ブロック(`containingBlock`)を示す。スクロールコンテナの中の箱は最初の配置で位置を持たないので、スクロール位置 0 で配置し直して判定する(切り取りもスクロール範囲もスクロール位置によらない)。そこでも位置が決まらなければ `U_LAYOUT_ABSOLUTE_OVERHANG`(Unknown)。どれにも当たらないはみ出しは報告せず、integrity の検査では `exempted`(`rule: 'absolute-overhang'`)に残す。警告にしないのは、ドロップダウン・ツールチップ・バッジのすべてに出て、害のない警告は読まれなくなるため。横幅の `E_LAYOUT_ITEM_SIZE` も、高さと同じく absolute の箱には課さない。PositionedGrid の契約(`overlays` の `within`)は宣言した空間に収めることを求めるので、従来どおり包含ブロックの外を `E_LAYOUT_ABSOLUTE_START` / `_END` にする。3 ブラウザーの照合(`e2e/layout-absolute-overhang.spec.mjs`)は、13 構成 × 3 viewport で、ブラウザーの害(祖先に切られる、箱を表示したときだけ `scrollWidth`/`scrollHeight` が増えて client を超える、ページかスクロールコンテナの始端より前)と静的な結果が一致すること、すでにある範囲を 24px 以内で広げるだけの害が警告にだけなることを確かめる。ページの縦の判定は viewport の高さの範囲があるときだけ行う。classic なスクロールバーで狭まる scrollport は数えない。内容の箱が区間の一部でだけ表示される場合は、その部分だけで判定する(残りは報告しない側に倒す)。
- **両側の inset を持つ absolute**: 同じ軸の両側の inset(`inset: 0` の overlay、`left` と `right`)があり、その軸の寸法が `auto` なら、包含ブロックの間を埋める(幅 = 100% − 始点 − 終点、content-box では自身の padding と border も引く。CSS 2 §10.3.7)。寸法も指定されていれば過剰指定で、終点の inset(ltr では `right`、rtl では `left`、ブロック軸は `bottom`)を無視する。以前は「軸ごとに inset は 1 つ」に限っていたため Unknown だった。疑似要素にも同じく適用するので、card 全体を覆う「stretched link」(`a::after { position: absolute; inset: 0 }`)が card 内の他の button を覆う誤りは、既存の `E_A11Y_OCCLUDED` で検出される(`::after` に `pointer-events: none` があれば対象外)。Chromium の照合(`e2e/layout-rtl-logical.spec.mjs`)は、inset・寸法・box-sizing・direction を乱数で組み合わせ、矩形が一致することを確かめる。
- **positioned な祖先のない absolute(`W_LAYOUT_ABSOLUTE_PAGE`、警告)**: `position: absolute` の箱に positioned(か transform)の祖先がないと、初期包含ブロック(ページ先頭にある viewport の大きさの矩形)に対して置かれ、ページと一緒にスクロールする。入れるつもりだった箱(カードの角のバッジ)ではなくページの角に出るので、多くは親の `position: relative` の書き忘れ。以前は Unknown だったが、初期包含ブロックに配置して警告する。間に clip やスクロールする祖先があれば Unknown のまま。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)は、上下左右と % の inset で、幅と高さを変えて位置が一致することを確かめる。
- **スクロールコンテナの外に包含ブロックがある absolute(`W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE`、警告)**: `position: absolute` の箱の包含ブロック(positioned・transform・`contain: layout / paint`・size container の最も近い祖先、なければページ)と箱の間に、`overflow` が auto / scroll のスクロールコンテナがあると、箱はその外の包含ブロックに対して置かれるので、スクロールコンテナがスクロールしても動かない(ファイルツリーの行の [+] ボタンで、行に `position: relative` がなく、行は流れるのにボタンが残る)。inset や大きさによらない構造の判定なので、style の段階で全ての箱に対して見る(配置が Unknown でも出る)。結果はスクロールコンテナ(`scroller`)と包含ブロック(`containingBlock`。ページなら `the page`)を示し、修正は行(親)に `position: relative` を付けるか、箱をスクロールコンテナの外に出す。意図した重ね描きとは区別できないので警告にとどめる。html の overflow と、html が visible のときの body の overflow は viewport のスクロールで、初期包含ブロックも一緒に動くので数えない。`overflow: hidden` もスクリプトでスクロールでき、箱は同じく取り残される(3 ブラウザーで確認)が、ほとんどは切り取りのためで利用者はスクロールしないので報告しない。配置は従来どおり Unknown(`U_LAYOUT_GEOMETRY`)のまま: スクロール位置 0 では位置が決まるが、その箱はスクロールコンテナに切られず、どのスクロール位置で見るかで行との関係が変わる。3 ブラウザーの照合(`e2e/layout-absolute-scroll-escape.spec.mjs`)は、7 構成でリストを 70px スクロールし、箱が行と違う量だけ動くことと警告が出ることが一致することを確かめる。
- **display で効かない宣言(`W_LAYOUT_DECLARATION_INERT`、警告)**: 親が flex の箱の `grid-column`/`grid-row`、親が grid の箱の `flex-grow`/`flex-shrink`/`flex-basis`、自身が flex の箱の `grid-template-*`/`grid-auto-*`、自身が grid の箱の `flex-direction`/`flex-wrap`。レイアウトはこれらを無視するので結果は正しいが、書いた意図(2 列にまたがる、伸びる)は起きない。初期値と同じ値は報告しない。absolute の箱の item の性質は対象外。ほかに、幅と高さを両方指定した箱の `aspect-ratio`(大きさを決める auto の軸がない)と、grid/flex の item の `vertical-align`(inline の箱と table cell にしか効かない。`align-self` を使う)も報告する。描画の宣言では、inline 方向の overflow が `visible` の箱の `text-overflow`(切り取られないので省略記号を付ける場所がない。`overflow: hidden` か `clip` が要る)と、`display: -webkit-box` でない箱の `-webkit-line-clamp` も報告する。flex の item の `justify-self` と flex container の `justify-items` も報告する(flex は両方を無視する。`margin-inline-start: auto` か親の `justify-content` を使う)。grid の item と absolute の箱では、`justify-self`/`justify-items` の既定値(`auto`/`normal`/`stretch`)以外の位置揃えはモデル化していないので Unknown にする。`flex-basis` が auto でない flex item の主軸の寸法(`flex: 1; width: 200px` の `width`)も報告し、レイアウトでは auto として扱う。flex-basis が主軸の寸法を置き換えるためである。ただし寸法は自動最小サイズ(specified size suggestion)にも効く。そのため報告するのは、自動最小サイズを使わない場合(明示した `min-width`、スクロールコンテナ、中身のない箱)だけにした。自動最小サイズを使う場合は Unknown のまま残す。1 行の flex container(`flex-wrap: nowrap`)の `align-content`(配分する行がない。`align-items` を使う)と、置換要素でない箱(img・video などでない)の `object-fit` も報告する。高さ(か幅)が画像自身の比で決まる img(`aspect-ratio` が auto、または属性からの `auto w/h`、その軸に min/max なし)の `object-fit` も報告する。箱が画像と同じ形なので、合わせる余地がない(Chromium で、消してもピクセルが変わらないことを確かめた)。最小より小さい最大寸法(`min-width: 200px; max-width: 100px`)は報告しない。伸びる幅を最大で抑えてから最小で戻すので、最大寸法には効果がある(Chromium で確認した)。position が static の箱の `top`/`right`/`bottom`/`left`(位置を動かすのは positioned の箱だけ)、block flow の container の `gap`(block には item の間隔がない)、親が block の箱の `flex-grow`/`flex-shrink`/`flex-basis` と `vertical-align` も報告する。`z-index` は、grid と flex の item と positioned の箱には効くが、親が block で static の箱には効かない(transform があっても効かない。Chromium で重なりの前後を測った)ので、その場合だけ報告する。宣言の file・line・selector を載せる。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、警告の出る場合が次とちょうど一致することを確かめる。配置の宣言は、消しても全ての箱の位置と寸法が変わらない場合。描画の宣言は、文字を入れた箱で、消しても画面のピクセルが変わらない場合。 block の container(`display: block`)に書いた flex と grid の container の宣言(`justify-content`、`align-items`、`flex-direction`、`flex-wrap`、`grid-template-*`、`grid-auto-flow`。`display: flex` の書き忘れなど)も報告する。`align-content` と `justify-items` は block の container にも効くので報告しない。 block flow の子の `order`(並びは source の順のまま)、表でない箱の `table-layout`、list item でなく中に箱もない箱の `list-style-type`(親から継いだ値は報告しない)、スクロールしない箱(overflow が visible か clip。html と body は除く)の `overscroll-behavior` と `scroll-snap-type` も報告する。`scroll-snap-type` は、スクロールしない箱に書くと Chromium でスナップしないこと、スクロールする root に書くとスナップすることを確かめた。 スナップの容器(いちばん近いスクロールする祖先。なければ viewport で、`html` の値を使う)に `scroll-snap-type` がない子の `scroll-snap-align` も報告する(容器に指定がないとスナップせず、指定するとスナップすることを Chromium で確かめた)。 overflow が visible の箱の `resize` も報告する(Chromium で角をドラッグしても大きさが変わらない)。overflow が visible でない箱の `resize` は、利用者が大きさを変えられるので Unknown にする。 スクロールしない箱と `body` の `scroll-padding` も報告する(viewport は `html` の値を使う。`body{scroll-padding-top:100px}` では `scrollIntoView` の止まる位置が変わらず、`html` に書くと 100px 下がることを Chromium で確かめた)。 要素そのもの(`::before` / `::after` でない)に書いた `content` の文字列も報告する(Chromium では何も描かれず、空の箱は幅 0 のまま)。 `display: contents` の要素に書いた大きさ、padding、border、margin、background、overflow、aspect-ratio も報告する(自分の箱を作らないので、Chromium で消しても子の位置も画面も変わらない。color や font のように子に継がれるものは報告しない。フォームの部品と置換要素は除く)。 表のセルの `margin`、行と行グループの `padding`、`margin`、幅も報告する(Chromium で消してもレイアウトが変わらない)。行と行グループの大きさ(`tr{height:50px}` は 20px のセルの行を 50px にする)と背景はモデルにないので、`U_LAYOUT_TABLE` の Unknown にする(以前は無視して成功にしていた)。 セルの min/max の大きさ(仕様で効き方が決まっていない。Chromium は `td{min-height:50px}` も `td{max-width:50px}` も無視する)と、表の min/max の高さ(Chromium は行に配る。`.t{min-height:100px}` で 20px のセルが 100px になる)も、モデルが違う大きさを出していたので Unknown にした。
- **flex item の container query がつぶれる(`W_LAYOUT_CONTAINER_COLLAPSE`、警告)**: `container-type: inline-size`(または `size`)はインライン方向のサイズ封じ込めを課す。そのため箱の幅は中身を見ない(CSS Containment §3.2)。幅も flex-basis も auto で伸びない(`flex-grow: 0`)flex 行の item は、padding と border だけの幅になり、中身がはみ出す。engine はこの封じ込めを flex item の内容寸法 0 と自動最小サイズ 0 としてモデル化する。中の子の要求幅は `E_LAYOUT_ITEM_SIZE` として出る。幅が auto の absolute の箱(左右の inset の片方だけ)も同じで、内容に合わせて縮む幅が padding と border だけになる。Chromium の照合(`e2e/layout-flex.spec.mjs`)は、つぶれる item、`flex-grow: 1` で伸びる item、つぶれる absolute の箱(border-box と content-box)の矩形が一致することを確かめる。
- **一致しない container query(`W_CSS_CONTAINER_QUERY_NEVER`、警告)**: `@container` の規則が、検査した範囲でどの要素にも一致しない場合に報告する。原因は次の 3 つで、`reason` に区別して載せる。祖先に `container-type` がない(`no-container`)。`container-name` の一致する祖先がない(`no-container`)。見つかった container がその寸法にならない(`size`、検査した viewport の範囲で)。この規則は適用されない。解析する root の外に container がないこと(既存の前提)は、この判定にも使う。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、警告の出る規則がどの幅でも効かず、出ない規則はどこかの幅で効くことを確かめる。
- **フォーカスで動くレイアウト(`W_LAYOUT_FOCUS_SHIFT`、警告、accessibility 有効時)**: レイアウトを変える `:focus`/`:focus-visible` の規則(`border-width`、`padding`、`height` の変更)があると、フォーカスした箱ごとにページを配置し直し、開始位置の動く箱を報告する。キー入力の直後のずれは Layout Instability では除外されるので CLS にはならない。それでも、Tab で移動する利用者の目の前で内容が跳ぶ。`outline` や `box-shadow`、色の変更は配置を変えない。Chromium の照合(`e2e/layout-accessibility.spec.mjs`)では、Tab でフォーカスしたときに次の箱が報告した量だけ動き、報告しない規則では動かないことを確かめる。
- **margin を付けた幅 100%(`W_LAYOUT_FULL_WIDTH_MARGIN`、警告)**: `width: 100%` は領域の全幅なので、px の始端 margin がその分だけ箱を押し出す(引き伸ばし、つまり `width: auto` なら margin を引いた幅になる)。はみ出しの `E_LAYOUT_ITEM_SIZE` の原因として報告する。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、警告の出る場合が、item が領域の右端を越える場合とちょうど一致することを確かめる。
- **見えないリストの marker(`W_LAYOUT_MARKER_HIDDEN`、警告)**: 外側の marker(`list-style-position: outside`、既定)は、li の始端より前(ltr では左)に描かれる。li の始端が viewport の左端にある場合(`ul { padding: 0 }` のリストが画面の端にあるとき)、marker は丸ごと外にあり見えない。報告するのはこの場合である。`overflow-x: clip` の祖先はスクロールしないので、その下の位置は正確である。そこでは祖先の padding の端を基準にして判定する。hidden / auto / scroll の祖先の下はスクロールされうるので報告しない。一部だけ切れる小さな隙間はフォントによるので、これも報告しない。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)では、marker を赤で描き、警告の出る場合が、画面に marker の画素が 1 つもない場合とちょうど一致することを確かめる。
- **px だけの grid の列(`W_LAYOUT_FIXED_TRACKS`、警告。違反は inline 軸の `E_LAYOUT_TRACKS`)**: `grid-template-columns` が px の track だけ(`repeat(3, 200px)` など)の grid は、track と gap の和より縮まないので、狭い親からはみ出す。その違反が出たとき、伸縮する track(`repeat(N, minmax(0, 1fr))`)か、media/container query で列を減らすことを示す。Chromium の照合は、grid の `scrollWidth > clientWidth` と警告の範囲とが幅ごとに一致するかを確かめる。
- **収まらない長い単語(`W_LAYOUT_LONG_WORD`、警告。違反は inline 軸の `E_LAYOUT_CONTENT`)**: 折り返す文字(`white-space: normal` など)で `overflow-wrap: normal` なら、改行は単語の間だけなので、最小幅は最長の単語になる。URL や長い複合語が箱より広い違反が出たとき、その原因と `overflow-wrap: anywhere`(または `break-word`)を示す。`nowrap` の文字は別の原因なので対象外。Chromium の照合は、単語の幅を測って最小幅とし、`normal` ではみ出し `anywhere` では収まることと警告とが一致するかを確かめる。
- **width 属性の幅のままの画像(`W_LAYOUT_MEDIA_NO_MAX`、警告。違反は inline 軸の `E_LAYOUT_ITEM_SIZE`)**: `img`/`video` の `width` 属性は幅のヒントになるので、CSS の `width` も `max-width` もなければ、その px 幅のまま狭い親からはみ出す。その違反が出たとき、属性が原因であることと `max-width: 100%`(比を保つなら `height: auto`)を示す。Chromium の照合は、画像が親より広くなることと警告とが一致するかを確かめる。
- **content-box の `width: 100%`(`W_LAYOUT_CONTENT_BOX_FULL`、警告。違反は inline 軸の `E_LAYOUT_ITEM_SIZE`)**: `box-sizing: content-box`(ほとんどの箱と text input の既定)で `width: 100%` を書くと、それは内容の幅なので padding と border が上乗せされ、箱が親からはみ出す。その違反が出たとき、原因の padding/border を名指しして `box-sizing: border-box` を勧める。Chromium の照合は、箱が親の右端を越えることと警告とが一致するかを確かめる。
- **classic スクロールバーのページの `100vw`(`W_LAYOUT_VW_SCROLLBAR`、警告。違反は inline 軸の `E_LAYOUT_ITEM_SIZE`)**: `vw` はスクロールバーを含む viewport 全体の割合なので、classic なスクロールバーで縦にスクロールするページでは、`100vw` の箱はスクロールバーの横の幅より広く、横スクロールが生じる。幅を `vw` で書いた箱が inline 軸で収まらないとき、その原因を警告で示す。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)は、`--hide-scrollbars` を外し overlay scrollbar の feature を切った Chromium(15px の classic スクロールバー)で横スクロールが起きることと警告とが一致するかを確かめる。あわせて、`overflow-y: visible` の root が classic プロファイルで viewport より高い場合は、違反ではなく Unknown にした(ブラウザではスクロールする。スクロールバーで狭まる配置は `html { overflow-y: auto }` のときに model する)。`overflow-y: auto` の root のスクロールバーは、ページが viewport より高いところでだけ出る(下記の「root の `overflow-y: auto`」)ので、収まるページの `100vw` は報告しない。
- **言語のない `hyphens: auto`(`W_LAYOUT_HYPHENS_NO_LANG`、警告)**: ハイフネーションは内容の言語の辞書で行う。要素にも祖先にも html にも `lang` がなければブラウザはハイフネーションしないので、`hyphens: manual` と同じに折り返す。この場合は manual として配置し、宣言が効いていないことを警告する(以前は一律に Unknown だった)。`lang` がある場合は辞書の切れ目を model しないので Unknown。html 要素のない断片では文書の言語が分からないので Unknown。文字のない箱では関係しないので verified。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)は `lang` なしで auto と manual の行の高さが同じことを確かめる。この環境の headless Chromium にはハイフネーション辞書がなく、`lang` がある場合の違いは確かめていない。
- **page の font-size を継承しない form control(`W_LAYOUT_CONTROL_FONT`、警告)**: `button`・`input`・`select`・`textarea` は親の `font-size` を継承せず、UA の control の大きさ(既定 − 2.67px、16px の既定で 13.33px。Chromium で測定)になる。祖先が author の font-size を持つのに control に font-size がない場合に警告する(`font: inherit` で解消)。あわせて、control の font-size を親から継承するとしていた model の誤りを直し、author が設定するまで `ua` として扱う。Chromium の照合は、control と親の計算値の font-size が異なることと警告とが一致するかを確かめる。
- **既定の文字サイズに従う文字の px の height(`W_LAYOUT_HEIGHT_FIXED_TEXT`、警告)**: 文字を持つ箱の `height` が px で、文字の `font-size` が既定に従う場合、既定を大きくすると文字が箱より高くなり、はみ出すか(`overflow: hidden` なら)切れる。`min-height` は伸びるので対象外。閉じた折りたたみパネル(padding box の高さが 0 で、block 方向の overflow が visible でない箱)は、どの文字の大きさでも意図して中身を隠すので、その箱と中の箱は対象外(padding があれば中身が見えるので対象)。中身が adapter の動的な子('…'、`{expression}` や children)だけの箱は、文字とは限らないので「文字が」とは言わず、動的な中身として警告する(`content: 'dynamic'`)。inline のアイコン(svg・img)も strut の baseline に乗り、strut は既定の文字の大きさで伸びるため(Chromium で、overflow: hidden の 12px の箱の inline svg は、既定 16px で 2px 下がり、32px で箱の外に出て見えなくなる)、警告自体は正しい。直し方はアイコンなら display: block。Chromium の照合は、既定を 32px にして `scrollHeight > clientHeight` と警告とが一致するかを確かめる(`e2e/layout-cls-facts.spec.mjs`)。折りたたみパネルとアイコンの箱は、はみ出しが見える(切り取る祖先の外に出る)かどうかと警告が一致するかを確かめる(`e2e/layout-height-fixed-text.spec.mjs`)。
- **既定の文字サイズに従う文字の px の line-height(`W_LAYOUT_LINE_HEIGHT_FIXED`、警告)**: `line-height` が px で、`font-size` が利用者の既定の文字サイズに従う(root に px の font-size がなく相対値か、`medium` などのキーワード)文字。既定を大きくすると文字だけ大きくなり行は広がらないので、折り返した行が重なる。単位なしや em の line-height、px の font-size は対象外。Chromium の照合は、CDP の `Page.setFontSizes` で既定を 32px にし、文字の大きさが行の高さを超えることと警告とが一致するかを確かめる。
- **page zoom で大きくならない文字(`W_LAYOUT_FONT_ZOOM`、警告)**: page zoom z は viewport を CSS px で W/z に縮め、CSS px を z 倍で描くので、`font-size` f(W) は z·f(W/z) で表示される。px と rem は z 倍になるが vw/vh は大きくならない。200% zoom で 2 倍に届かない幅(f(W/2) < f(W) のところ)を、宣言した要素で報告する(SC 1.4.4)。`5vw` は全域で 1 倍、`calc(1rem + 1vw)` は 2 倍未満、`clamp(1rem, 4vw, 3rem)` は 4vw が下限を超える幅(400px 超)で不足する。px・rem・vw/vh/vmin/vmax・`calc`・`min`・`max`・`clamp` を評価し、`em` と `%` は親の大きさによるので判定しない。`rem` は html の px の font-size が分かる場合だけ評価する。区分線形なので幅は 1px ごとに評価する。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)は、200% zoom を「CSS 幅を半分、pixel ratio を 2 倍」で再現し、物理的な大きさが 2 倍に届かないことと警告の範囲とが一致するかを確かめる。
- **html/body の絶対長の `font-size`(`W_LAYOUT_ROOT_FONT_FIXED`、警告)**: `html` か `body` の `font-size` を px・pt などの絶対長にすると、ブラウザの設定にある利用者の既定の文字サイズを置き換えるので、ページの文字がそれに従わなくなる(%、em、rem、medium は従う)。部品の箱の px は対象外。Chromium の照合(`e2e/layout-cls-facts.spec.mjs`)は、CDP の `Page.setFontSizes` で既定を 16px から 24px に変え、文字の大きさが変わらないことと警告とが一致するかを確かめる。なお、この検査器は `rem` を html の px の font-size から解くので、`%` の root では `rem` の寸法が Unknown になることがある。
- **セーフエリア(`safeArea` option、`W_LAYOUT_SAFE_AREA`、警告)**: `env(safe-area-inset-*)`(px の fallback 付き、`calc()`・`min()`・`max()`・`clamp()` の中も)を padding・gap・幅・高さで扱う。viewport の meta が `viewport-fit=cover` のときは `safeArea` option(機種の inset、px)で解決し、宣言がなければ unknown。cover でなければ 0(ブラウザと同じ)。cover のページで下端に固定した(`bottom: 0`)バーの padding-bottom が下の inset より小さいと、中身がホームインジケータの下に入るので警告する。長さは Chromium の DevTools の上書きと照合している(`e2e/layout-safe-area-lengths.spec.mjs`)。警告そのものの照合はしていない。
- **`letter-spacing` と `text-wrap-style`**: `letter-spacing` は px・em・rem を受け付ける(`.02em`・`-.01em` のように整数部を省いた数も同じ値)。em は宣言した要素の px の font-size(rem の font-size は先に px にする)、rem はルートの font-size で、正確な小数の積として px にしてから継承する(CSS の computed value。子孫の font-size には依らない)。Chromium・Firefox・WebKit で `body { font-size: 16px; letter-spacing: .02em }` が 12px・24px の子でも 0.32px になることを確認した(Firefox は宣言した要素の font-size を 1/64px に丸めてから掛けるので 13.33px × .07em は 0.932969px になるが、letter-spacing のあるテキストは ua firefox / webkit では元から unknown)。font-size が px に決まらない要素の em と、パーセント(要素ごとの font-size に対して継承し直す)は unknown のまま。text 契約の font に `letterSpacing`(px)を書くと、計測は文字ごとにその値を足し、0 以外では合字を外す(Chromium と同じ)。CSS の値と計測の値が違えば unknown。Roboto で 4 つの間隔 × 3 つの文字列の幅が [計測値, 上界] に収まった。`text-wrap-style: balance`/`pretty` は継承し、折り返すテキストの葉にかかるときだけ unknown(1 行のテキストは変わらない。Chromium で確認)。`white-space` と略記の `text-wrap`(と `text-wrap-mode`)は、どちらも折り返しのモードを書く(CSS Text 4)。カスケードで後か詳細度の高い方が勝ち、その結果を `white-space` に戻す(nowrap ↔ normal、pre ↔ pre-wrap。`pre-line`・`break-spaces` の nowrap は対応する値がないので unknown)。10 の組み合わせ(順序・詳細度・継承)で Chromium の計算済みの `text-wrap-mode` と一致した。
- **配置に影響しないプロパティ**: スクロールの振る舞い・選択・キャレットとアクセントの色・フォントの平滑化・スクロールスナップ・view transition・画像の補間・`object-fit` などは、受け付けて無視する。改行・字形・包含ブロック・描画を変えうるプロパティ(`word-break`・`hyphens`・`text-wrap`・`font-variant-*`・`font-feature-settings`・`filter`・`contain`・`will-change`・`content-visibility`・`resize`・`mix-blend-mode` など)は、既定の値のときだけ受け付け、それ以外は unknown。受け付けたものを全て付けたページで、Chromium の全ての箱の位置と大きさが付けないページと一致した。`text-rendering` は `optimizeLegibility`・`geometricPrecision` も受け付ける(カーニングと合字は既定でも shaping が当てていて、幅と高さが 3 つのブラウザーで `auto` と一致した。ただし WebKit は `optimizeLegibility` でフォントの AAT テーブル(morx・kerx・trak)を当て、どの文字でも幅を変えるので、それを持たないと分かったフォントで測るテキストだけを判定する)。`optimizeSpeed` は Chromium と WebKit でカーニングと合字を切るので unknown。`font-kerning` は `auto`・`normal` を受け付け、`none` は unknown(3 つのブラウザーで幅が広がる)。どちらも var() で与えた値は置換後に確かめる。`font-synthesis`(と `font-synthesis-weight`・`-style`・`-small-caps`)は文法上正しい値を受け付ける。ただし `position` を含む値は Chromium と WebKit が宣言ごと捨てる(Firefox は受け付ける)ので unknown、`font-synthesis-position` は `font-variant-position`(モデル外)にしか効かないので無視する。ブラウザーがどの面・どの wght で描き、合成するかは、ファイルではなくページの `@font-face` の記述子(`font-weight`・`font-style`・`unicode-range`)で決まる。そこで、フォントで測ったテキストの family をページが `@font-face` で宣言しているときは、そのウェイトを範囲に含む `font-style: normal` の面がちょうど 1 つあり、その `unicode-range` が全ての文字を含むときだけ判定し、それ以外は unknown(`font-weight` の記述子が無いか `auto` なら、可変フォントは wght 軸の範囲、静的ファイルは 400 とみなす。条件付きの `@font-face`・読めない記述子も unknown。その family の面に `font-stretch`・`font-width`・`size-adjust`・`ascent-override` などの metrics の上書き・`font-variation-settings`・`font-feature-settings` が初期値以外であれば、選ばれる面や描き方が変わるので unknown。同じ記述子が 2 回あれば最後のもの、`!important` の記述子はブラウザーが捨てるので無いものとして読み、family 名の CSS エスケープは解いて比べる)。測定: 可変フォントを 400 と宣言して 700 を求めると、Chromium と WebKit は 400 のインスタンスで描き(測った 700 より 3px 狭い)、Firefox は合成太字で広い。太字の静的ファイルを記述子なしで宣言すると Firefox は再び合成太字で広げる。`unicode-range` の外の文字は次の family で描かれる。こうして判定するテキストに合成は起きず、ウェイトを持つ面では、どの値でも幅と高さが初期値と 3 つのブラウザーで一致した。`auto` や重複した語など不正な値は unknown。コントラストでは、`font-synthesis-weight: none` のとき bold は太字に描かれるとは限らない(太字の面が無ければ通常の太さ)ので、56/3px 以上 24px 未満の bold を大きな文字とはみなさず、3:1 は満たすが 4.5:1 は満たさない文字は unknown にする。
- **省略記号での切り詰め(`text-overflow: ellipsis`、`W_LAYOUT_TRUNCATED`、警告)**: `text-overflow`(`clip`・`ellipsis`)を受け付ける(以前は unknown)。1 行(nowrap)で overflow が hidden か clip のテキストに ellipsis があれば、入りきらない条件領域は意図した切り詰めとして警告し、内容の不足の違反にはしない。ellipsis のない切り詰めは従来どおり違反。Roboto の実フォントで、5 つの幅で Chromium の切り詰めと一致した。
- **モバイルのブラウザの挙動(警告)**: どちらもデスクトップの Chromium では再現しないので、ブラウザとの照合はしていない。
  - `W_LAYOUT_INPUT_ZOOM`:16px 未満の文字の入力欄。iOS Safari はフォーカスするとページを拡大する(拡大を禁じたページは対象外。それは meta-viewport が報告する)。
  - `W_LAYOUT_VH_TOOLBAR`:高さが `vh`(`vmin`・`vmax`)で決まる箱。モバイルのブラウザの vh はツールバーを隠したときの大きい viewport なので、ツールバーが出ている間は下端がその下に隠れる。`svh`・`dvh` は対象外。
- **画面内の遅延読み込み画像(`W_LAYOUT_LAZY_IN_VIEWPORT`、警告)**: `loading="lazy"` の `img` が、初期のスクロール位置で viewport の中にある条件領域を警告として示す(LCP の画像の読み込みが遅れる)。その領域は、Chromium で4つの大きさの viewport の表示の有無と一致した。
- **layout shift の score の上界(`scoreBound`)**: viewport の高さがある場合、`E_LAYOUT_HOVER_SHIFT` と `E_LAYOUT_CAROUSEL_SHIFT` に、その変化(1 フレーム)の Layout Instability の score の上界を付ける。上界は、影響の割合 × 距離の割合で求める。
  - 影響の割合:動いた全てのレイアウトの箱の前後の矩形の和集合を viewport で切り取り、その面積を viewport の面積で割る。
  - 距離の割合:最大の横か縦の移動量を、viewport の幅と高さの大きい方で割る。
  Chromium が数える箱(描画される箱)はこの部分集合なので、どちらの割合も大きく見積もるだけで、上界になる(初期のスクロール位置)。Chromium の実測は、hover の 2 例とカルーセルの 2 例で上界と一致した(どの箱も描画されている場合)。アニメーションの `E_LAYOUT_ANIMATION_SHIFT` には、Chromium の CLS の 1 つの窓(間隔 1 秒未満、最大 5 秒)の上界を、前提つきで付ける(`scoreBound`: `window`・`perIteration`・`iterations`・`assumes`)。前提は「キーフレームの間で箱が単調に動く」と「フレームの遅れが 1 イテレーションより短い」で、`assumes` に記録する(前提のない上界ではない)。
  - 隣り合うキーフレームの間の影響は、動く箱の 2 つの位置を囲む矩形の和集合で抑える。フレームごとの最大の移動の和は、各箱の移動量の和で抑える。
  - 1 つの窓に入る回数を掛ける。窓は 5 秒未満だがイテレーションの途中から始まりうるうえ、フレームは表す時刻より少し遅れて描かれるので、イテレーションの各部分(キーフレームの区間と 100% から 0% への跳び)は最大 `floor(5 / duration) + 2` 回入る(`tools/shift-eval` で、1 イテレーションに 2 回跳ぶ steps が 1 秒で 10 回、1.25 秒で 9 回入ったのを測った)。回数は `ceil(count)` で頭打ちにする。小数の count は最後のイテレーションのどこで終わってもよいように丸ごと数える。`normal`/`reverse` の繰り返しでは、100% から 0% への跳びと、開始時の基本の配置からの跳びを、1 回の変化の上界で足す。
  - 矩形は整数ピクセルに広げ、移動は LayoutUnit(1/64px)に乗らなければ 1/64px 足す(Chromium は量子化した幾何で数える)。
  - 相対オフセットのキーフレーム(配置し直さないもの)には付けない。
  Chromium の最大の窓は、4 例で上界以下だった(例:0.069 に対して 0.127)。初期化の前後のような2つの状態の比較は、既存の noshift API(2つの解析結果)で行う。
- **CSS アニメーションによる layout shift**: 動いている(`paused` でも時間 0 でもない)アニメーションの `@keyframes` に、配置を変える宣言(transform・不透明度・色などの描画だけの宣言以外)があれば、キーフレームごとに、その宣言をその箱だけに当てて配置し直す。アニメーションが動く条件領域で、開始位置が動いた箱を `E_LAYOUT_ANIMATION_SHIFT` として報告する。margin のキーフレームは、ほかの配置の宣言と同じく配置し直す(後ろの箱も動く。以前はその箱自身だけを報告していたが、Chromium では後ろの箱も動くことを `tools/shift-eval` で測った)。`position: relative` の箱の `top`・`left`・`bottom`・`right` を px で動かすキーフレームも、その箱だけが元の値との差だけ動くので、配置し直さずに報告する(以前は配置が決まらず Unknown だった)。`top` が `auto` でないときの `bottom`、`left` が `auto` でないときの `right` は効かないので報告しない。rtl の箱は配置し直す側に回す。3 つのブラウザーで、動いた箱と報告した箱が一致することを確かめた。キーフレームの間のフレームは列挙しない。キーフレームで動けば、動いている間は毎フレーム動く。キーフレームの配置が決まらない場合は `U_LAYOUT_ANIMATION_SHIFT`。
  - **easing の行き過ぎ**: キーフレームの間の値は `v0 + (v1 − v0)·y`(y は easing の出力)で、`cubic-bezier(0.34, 1.56, 0.64, 1)` のように y が [0, 1] を超える easing では、値がキーフレームの外まで行く。`packages/veriss/src/layout/easing.ts` は、easing の出力の範囲と、その内側の極値(極大・極小と、その順)を求める。cubic-bezier は `y'(s) = 0` の根から、`linear()` は点の値から、`steps()` は [0, 1]。値はブラウザーの数値計算と丸めを含むよう、進み具合の 1e-4 だけ外側に丸める(Chromium は `cubic-bezier(0.5, -0.5, 0.5, 1.5)` で厳密な値より 1.2e-5 大きい値を出した)。アニメーションの検査は、キーフレームに加えて極値での値(負になれない幅や高さは 0 で止める)のフレームも配置し直すので、キーフレームでは動かず、行き過ぎたときだけ動く箱も報告する(例: 幅 100px → 140px の箱の横の箱が、143.2px で次の行に落ちる)。区間の easing は、始まりのキーフレームの `animation-timing-function`(なければ箱の easing)。そのプロパティを書いていないキーフレームの easing は、Chromium は使い、Firefox と WebKit は使わないので、両方を調べる。両端が同じ単位の長さなら、その単位で補間する(`rem` はルートのフォントサイズが分かれば px に換算する)。同じキーフレームの区間を同じ easing で動くプロパティは、同じ進み具合を共有するので、すべてを同じ極値に置いた 1 つのフレームで調べる(幅と高さを一緒に動かす場合など)。プロパティごとにキーフレームの区間や easing が違う場合は、すべてのプロパティのキーフレームの位置と、各プロパティの easing の極値の時刻(cubic-bezier は媒介変数 s ではなく入力の進み具合 x(s)、`linear()` は点の位置)を「調べる時刻」とし、それぞれの時刻で全部のプロパティをその時刻の値に置いたフレームを配置し直す(ほかのプロパティの値は easing の曲線をその時刻で計算する)。隣り合う調べる時刻の間では、どのプロパティも一方向に動く。以前は、キーフレームごとにそこで書いたプロパティだけを当てていたので、ほかのプロパティは途中の値ではなく元の値で配置していた。ブラウザーによって区間の easing が違う場合(そのプロパティを書いていない 0% の easing)は、選び方の組み合わせ(8 通りまで)ごとのフレームをすべて調べる。単位が混ざる値(px と %・vw・vh。チェックリスト A5)は、単位ごとの量を別々に補間した `calc(a·(1−y)px + b·y%)` に置き、極値では各量を外側(y をさらに外へ進めた向き)に 6 桁で丸める。負になれない幅や高さで量の一方が負なら、% の基準次第で 0 で止まるので `max(0px, calc(…))` にする(エンジンは min/max を解く)。ブラウザーの値は 1ms ごとに測って、この範囲に入り 0.25px 以内で極値に届く。em や長さでない値は、行き過ぎがあれば Unknown。flex の項目の `max(0px, calc(…))` の幅も解く(例: 100px → 56% の幅の行き過ぎで隣の箱が次の行に落ちるのを報告する)。14 の easing で 3 つのブラウザーの補間値がすべて範囲に入り、極値に 0.05px まで届くこと(`e2e/layout-easing.spec.mjs`)、行き過ぎで動く箱がブラウザーで動く箱と一致すること(`e2e/layout-animation-easing.spec.mjs`)を確かめた。
  - **スクロール連動のアニメーション**(以前は Unknown): `animation-timeline: scroll()` / `view()` は進み具合をスクロールの位置に結び付ける。CLS ではスクロールは直前の入力に入らないので、配置を変えるキーフレームは、スクロールするたびに箱を動かすシフトになる。進み具合 0〜1 の全体(キーフレームと easing の極値)を調べ、報告に `scrollDriven` を付ける。ページは何度でも行き来してスクロールできるので、時間の窓で区切る CLS の上限(`scoreBound`)は出さない。`animation-range` は進み具合の一部を選ぶだけなので読み飛ばす(調べる状態はその中に含まれる)。名前付きのタイムライン(`scroll-timeline-name` などの `--name`)は Unknown。`animation` の一括指定は、仕様どおり `animation-timeline` を `auto` に戻す。スクロール連動に対応する Chromium と WebKit で、スクロールで動く箱と報告が一致し、対応しない Firefox でも見落としがないことを確かめた。
  - **複数のアニメーション**(以前は Unknown): `animation: fade 1s, grow 1s` のような並びは、アニメーションごとに調べる。個別のプロパティの並び(`animation-name: a, b; animation-duration: 1s`)は、名前の数まで繰り返して当てる(CSS Animations 1 §4)。`@keyframes` のない名前は何も動かさず、ほかの名前は動く。レイアウトのシフト、点滅(`E_A11Y_FLASH`)、長い動き(`W_A11Y_MOTION`)のどれも、並びのすべてのアニメーションを調べる。3 つのブラウザーで、並びの 2 つ目の行き過ぎで動く箱と報告が一致することを確かめた。
  - **CLS の値の上限**(`scoreBound`、viewport の高さを指定したとき): 5 秒のセッションウィンドウでの CLS(影響範囲の割合 × 移動距離の割合)の上限。キーフレームと easing の極値の間では箱が一方向に動くとして、その間に通る範囲で見積もる。始まりの飛び、繰り返しのたびの飛びに加え、有限のアニメーションが終わって箱の元の配置に戻る飛びも足す(以前は足しておらず、linear で測った 0.0135 が上限 0.0089 を超えていた)。`animation-fill-mode: forwards`/`both` は最後のフレームを保つので、戻りを足さない。始まりの飛び(元の配置から最初のキーフレームへ)は、正の `animation-delay` があって `backwards`/`both` でないときだけ足す(遅延がなければ、最初に描かれるフレームがすでに最初のキーフレーム)。3 つのブラウザーで、一時停止したアニメーションを 30・60・120 fps で進めて計算したスコアが上限を超えないことを確かめた。
- **`:hover` による layout shift**: 配置を変える `:hover` のルール(複合セレクタ)は、一致する箱ごとに、その箱と祖先を hover 状態にして配置し直す。全ての箱の開始位置(inlineStart・blockStart、transform を除いたレイアウトの矩形)を、条件領域の共通部分の頂点で厳密に比べ、動いた箱を `E_LAYOUT_HOVER_SHIFT` として報告する(hover は CLS を免除する入力ではない。Chromium で測定)。大きさだけが変わり開始位置が動かない場合(末尾の箱が伸びる、幅が始点から縮む)は報告しない。hover 時の配置が決まらない場合や、レイアウトの矩形がない箱(clip の中など)がある場合は `U_LAYOUT_HOVER_SHIFT`。対象は最初の 64 個の箱まで。
- **長さの単位と計算式**: `svw`・`lvh`・`dvh`・`svmin` など(small・large・dynamic の viewport 単位)は、option の静的な viewport では `v` の単位と同じ値として扱う(ブラウザの UI で viewport が変わることは扱わない)。`inline-size`・`block-size`・`max-inline-size`・`max-block-size`(明示の高さを抑える場合)は px と % に加えて `vw`・`vh`・`vmin`・`vmax`・`rem`・`em` と `calc()`(`+ − × ÷`、× ÷ は数値との間だけ)・`min()`・`max()`・`clamp()` を受け付ける。長さは viewport の幅 W と高さ H のアフィン関数になる。`vmin`/`vmax` と `min()`/`max()`/`clamp()` は、引数が交わる位置で条件領域を分ける(例: `clamp(200px, 50vw, 500px)` は W = 400 と 1000 で3区間)。`vh`/`vmin`/`vmax` には viewport の高さの範囲が要る。`rem` は解析する木の html ルートの px の font-size で解決する。`analyzeHTML` に `<html>` から始まる文書を渡すと html ルートを持てる(head は捨てる。meta と title 以外の要素を含む head は unknown)。fragment には html ルートがないので、`rem` は unknown。`em` は要素の px の font-size で解決する。padding・gap の `rem` も同じ扱い。単位のない数値の長さ、長さ同士の積、0 での除算、未知の単位は unknown。`hsl()`/`hsla()` の色はコントラストの計算に使える。Chromium の実測と、幅5通り・高さ2通りで照合した(e2e)。
- **`calc()` などの中の単位なし `0`**(健全性の修正): 関数の中の `0` は長さではなく数なので、`calc(0 + 10px)`・`min(0, 50%)`・`calc(0)` は不正で、ブラウザーは宣言を捨てる。以前は 0px として計算し、`left: calc(0 + 10px)` や `width: max(0, 30px)` を verified にしていた。今は Unknown(`packages/veriss/test/math-unitless-zero.test.ts`)。`0px` と書けば計算する。`e2e/layout-math-unitless-zero.spec.mjs` がブラウザーでの扱いを測る。
- **既定のフォントサイズ(`defaultFontSize`、option)**: `rem` は html のフォントサイズで決まる。html に px のフォントサイズがなければ、利用者のブラウザー設定で決まるので Unknown にする。`defaultFontSize`(px)を渡すと、html の `medium`(初期値)、`%`、`em`、`rem` をその値に対して解決し、`rem` の長さも解決する。これは呼び出し側が置く仮定であり、他の設定の利用者は検査しない。lint の CLI は既定で 16px を渡し、そのことを info に出す。
- row は固定 px、`minmax(0, Nfr)`、auto。implicit row は grid-auto-rows を反復する。auto row は子の自動高さを下から集約し、definite な container では余りの伸長を反映する(`align-content: start | center | end` では伸ばさず、center・end は行を余白の半分か全部ずらす。溢れると負にずれる)。indefinite な fr row は max-content に対応する契約値から flex fraction を求める。
- item の block alignment は normal / stretch、content alignment は normal / stretch / start。row span は独立にサイズを確定できる row 間で扱う。intrinsic size の分配が必要な row span、他の alignment、intrinsic column は未対応である。
- 折り返し条件は `white-space` と `overflow-wrap` の継承を含めて照合する。`anywhere` と `break-word` を同一視しない。

CSS による通常の in-flow parent と child の関係を検査する。pure component と client island の root を追い、有限な動的 class/id・分岐・上限付き loop の集合を検査する。opaque children、inline style、reset/adapter のない native control 等は unknown。初期 SSR に存在する構造だけで将来の構造を判断しない。

## block flow

`display: block` の container で、子がすべて block レベルで、子に縦の margin がない場合は、行が伸びない(`align-content: start`)1 列の grid として配置する。子は上から積まれ、幅いっぱいに広がる。container に高さがあっても子は伸びない。% は container の幅に対して解決し、左右の margin はそのまま効く。grid の性質と gap は block には効かないので使わない。子の `grid-column`/`grid-row`/`align-self` も block では効かないので、auto として配置し、`W_LAYOUT_DECLARATION_INERT` として報告する。子の `justify-self` は Chromium では block レベルの箱にも効く(CSS Box Alignment、測った)ので、Unknown にする。container の `align-content` は block にも効く。`center` と `end` は中身を動かし、それ以外の値は start と同じになる(測った)。テキストの葉の `align-content` は Unknown にする。`display: list-item`(li の既定)は block として配置する。外側の marker は配置に関わらない(測った)。内側の marker(`list-style-position: inside`)は最初の行に入る inline の箱なので、Unknown にする。ul/ol の UA の padding-inline-start(40px、ltr では左、rtl では右)もモデル化する。UA の上下の margin(1em)は、リセットしない限り Unknown のままにする。幅が auto で左右が `auto` margin の子は、幅いっぱいを `max-width` で抑えたうえで中央に置く(`max-width: 1200px; margin: 0 auto` のラッパー)。幅、%、左右の margin、padding、border、入れ子の grid、画像、auto margin について、Chromium での配置が同じであることを測った。高さのある block container の中で、スクロールコンテナの子は縮まない(grid の auto の行なら縮む。Chromium で測った)。このため、grid の auto 行の縮み(`U_LAYOUT_GRID_SHRINK`)は block flow には当てはめない。子は自分の大きさを保ってはみ出し、それを `E_LAYOUT_TRACKS`(block 方向)として報告する。隣り合う子の縦の margin は相殺され、大きい方だけが残る(Chromium で測った)。そのため、次の子の上 margin を「max(前の下, 自分の上) − 前の下」に置き換えて配置する。container を通り抜ける相殺(その側に padding も border もない場合や、高さが auto の下端)は、container が formatting context を作る場合(grid / flex の item、overflow が hidden / auto / scroll、absolute)には起きない。このとき子の margin は container の内側に残る(測った)。ルート要素(html)も常に formatting context を作るので、body の margin(と body を通り抜けた子の margin)は html の内側に残る(測った)。formatting context を作らない block の子(display: block、overflow が visible か clip、static)の場合は、その最初の子の上 margin(子の上に padding も border もないとき)と最後の子の下 margin(下に padding も border もなく、高さが auto のとき)が、子を通り抜けて子自身の margin と相殺される。子の margin を 2 つのうち大きい方に置き換え、子の中ではその孫の margin を 0 として配置する(Chromium で測った)。この通り抜けは、条件を満たす block が何段続いても同じように繰り返す(最も外の子の margin が、通り抜けた全段の margin の最大値になる。Chromium で測った)。孫が inline レベルの場合、孫のスタイルが領域の中で変わる場合、中身のない子の自身の margin の相殺は Unknown にする。子要素と混ざった直接のテキストも Unknown にする。子が、テキストを持つ inline の phrasing 要素ただ 1 つの block(`<p><a>続きを読む</a></p>`、`<li><a>項目</a></li>`)は、その要素を inline の中身とするテキストの葉として扱い、要素のテキスト契約を引き継ぐ。子がテキストを持つ inline の phrasing 要素だけで 2 つ以上ある block(`<p><a>著者</a> <span>日付</span></p>`)は、container 自身のテキスト契約(adapter の仮定のテキストでは container に付く)があれば、それらを inline の中身とする 1 つのテキストの葉として扱う。それ以外の inline レベルの子(img を含む行や、契約のない場合)は Unknown にする。Chromium の照合は 2 つある。`e2e/layout-flex.spec.mjs` は矩形の一致を確かめる。`e2e/layout-fuzz-visibility.spec.mjs` の block 版は、40 seed・4,348 件の判定の一致を確かめる。

## details と summary

閉じた `<details>` は、最初の `<summary>` だけを描画する。`open` 属性があれば全部を描画する(Chromium で測った)。実行時に決まる `open` は Unknown にする。`summary` は内側に開閉の marker を持つ list item で、既定では Unknown になる(`list-style: none` で外せる)。`summary` はフォーカスでき、名前の必要な操作要素として扱う。Chromium の照合では、次の 2 点を確かめる。`e2e/layout-flex.spec.mjs`:開いた状態と閉じた状態の矩形が一致する。`e2e/layout-accessibility.spec.mjs`:Tab が summary に届き、名前のない summary が `E_A11Y_NAME` になる。

## grid item の margin

grid item には、負でない px の margin を書ける(grid と flex の margin は相殺しない)。item は、grid の領域から margin を引いた幅と高さの中に配置され、左上の margin の分だけずれる。auto の行は、item の margin を含めた大きさで決まる。収まるかどうかは、始端の margin と border box を合わせて領域と比べる。終端の margin がはみ出しても、何も隠れず、スクロールも起きない(Chromium で測った)。幅を指定した item(px か %、ltr)の inline の `auto` margin は、領域の空きを取って item を中央(両側 auto)か端へ寄せる。空きが負なら取らずに始端に置く(Chromium で測った)。幅が auto で `auto` margin の item は内容に合わせて縮むので、Unknown にする。flex の行(row)の item の px margin は、主軸の外側の大きさ(基準・最小・最大)に含め、item はその内側に配置する。交差軸では、伸びる大きさから margin を引き、行の高さは margin を含めて決める。行がはみ出したかどうかの判定では、最後の item の終端の margin を除く。column の flex item の px margin も同じように扱う。上下の margin が主軸の外側の大きさに入り(内容で決まる高さには測った後に足す)、左右の margin は伸びる幅から引く。最後の item の下の margin のはみ出しは除く。負の margin、subgrid の margin、rtl で左右の値が異なる margin は Unknown にする。Chromium の照合は 2 つある。`e2e/layout-flex.spec.mjs` は、入れ子と auto の行を含めて矩形が一致することを確かめる。`e2e/layout-fuzz-visibility.spec.mjs` の margin 版は、40 seed・5,944 件で、item が収まるかどうかの判定が一致することを確かめる。flex の margin 版は、40 seed で、flex の行がはみ出すかどうかの判定が一致することを確かめる。

## 静的位置の absolute と視覚的に隠したテキスト

inset がどちらも auto の absolute の箱は、静的位置に置かれる。grid container の中では、それは container の padding の端である(css-grid-1 §9.4)。その container 自身が containing block(positioned)の場合に限り、始端の inset 0(rtl では right: 0)として扱う。それ以外の場合は Unknown にする。こうして、inset を書かない sr-only の定番のパターンやバッジを扱える。

視覚的に隠した箱(`clip-path: inset(50%)`、`clip: rect(0 0 0 0)`、または overflow を隠した 1px 以下の箱)の中身は、見せないことが目的である。そのため、収まるかどうか(`E_LAYOUT_CONTENT`)と固定高さのテキスト(`W_LAYOUT_HEIGHT_FIXED_TEXT`)は判定しない。名前には入る。Chromium の照合では、次の 2 点を確かめる。`e2e/layout-flex.spec.mjs`:静的位置の矩形が、padding・border・rtl を含めて一致する。`e2e/layout-accessibility.spec.mjs`:sr-only のテキストでリンクに名前が付くのは、`E_A11Y_NAME` が出ない場合とちょうど一致する。

## 最小幅のある fr トラックと auto-fill

`minmax(Lpx, Nfr)` は、空き幅の取り分が L 未満のトラックを L で固定し、残りを分け直す(css-grid-1 §12.7.1 の fr の大きさの求め方)。各回は「取り分 ≥ L」による領域の分割になる。全てのトラックが L に固定され、さらに幅が足りない領域は `E_LAYOUT_TRACKS` になる。`minmax(min(Lpx, 100%), Nfr)` では、container の幅が L 未満の所で最小幅が container の幅になり、はみ出さない。

列の素の `Nfr`(と `minmax(auto, Nfr)`)は `minmax(auto, Nfr)` であり、その最小は、列に入る item の最小寄与の最大値になる(Grid §6.6)。最小寄与は、px の `width` があればその値(`max-width` で抑え `min-width` まで上げる。overflow や `min-width` にかかわらずこの値で、以前は `min-width: 0` や `overflow: hidden` で 0 にしていたが、3 つのブラウザーは幅を使う)、なければ `min-width` があればその値、スクロールコンテナなら 0、それ以外は min-content の幅(`max-width` で抑える)で、左右の margin を足し、padding と border を下回らない。min-content の幅は、テキストの葉では契約の `minInlineSize`、空の箱では padding と border、block flow では子の寄与の最大値(子の px 幅か min-content、min/max で抑え margin を足す)、grid では px と `minmax(L, fr)`(L)と入れ子の素の fr の列の和に gap を足したものとする。どの item の最小寄与も定数になる場合だけ、その列を `minmax(Cpx, Nfr)` に書き換え、上の固定の繰り返しで解く。それ以外(% の幅、テキストに契約がない、置換要素、flex の中身、複数の列にまたがる item、`grid-row` で置いた item、ビューポートで変わるスタイル)は `U_LAYOUT_GRID_FR`(Unknown)にする。行の素の fr(`grid-template-rows: auto 1fr auto` など)は、行の item を測った高さを最小とする fr の行として解く。item の `min-height` があればその値、スクロールコンテナならその padding と border を最小にする(`min-height: 0` で中身より低くできる。Chromium で測った)。auto の行は測った高さのまま残り、残りの空きは fr の行が取る。複数の行にまたがる item は Unknown にする。Chromium の照合(`e2e/layout-flex.spec.mjs`)では、幅の指定、`max-width`、子の幅、`min-width: 0`、入れ子の grid、margin、padding、border を含めて矩形が一致することを確かめる。

中身で決まる列(`auto`、`min-content`、`max-content`、`fit-content(Lpx)`)も、item の寄与から解く。`min-content` と `max-content` の列は、item の min-content / max-content の寄与の最大値に固定する。`auto` の列は最小寄与(上と同じ)から始め、空き幅(fr の列は最小の大きさとする)を均等に受け取って max-content の寄与まで伸びる(上限に達した列はそこで止まる。Grid §12.6)。残りは fr の列が取る。fr の列がなければ `auto` の列が均等に伸びる(`justify-content: normal` のとき。start などなら伸びない)。`fit-content(L)` は伸びる上限が min(max-content, L)(最小は下回らない)で、残りへは伸びない。max-content の幅は、テキストの葉では契約の `maxInlineSize`、block flow では子の最大、flex の行では item の和(1 行の場合と max-content)か最大(折り返す場合の min-content)とする。flex-basis で大きさの決まる flex item や、契約のないテキストは Unknown にする。Chromium の照合(単体テストの期待値は Chromium の実測、`e2e/layout-flex.spec.mjs` は幅の範囲全体の矩形)で一致を確かめる。

列を指定しない grid(`grid-template-columns: none` で `grid-template-areas` もない。`gap` だけの縦並びや、`place-items: center` で中身を中央に置くボタンなど)は、行方向に流す限り、item を `grid-auto-columns` で大きさの決まる 1 本の暗黙の列に置く(Grid §7.6)。初期値の `auto` なら、明示した `auto` の 1 列と同じに解く(以前は `In-flow Grid children require explicit supported columns` の Unknown だった)。`justify-content` が normal / stretch なら、列は容器の幅まで伸びる。item の最小寄与の最大値が容器より広い区間だけ、その幅になる(grid ははみ出す)。この場合は max-content の寄与は結果に効かないので測らない(伸長が残りを埋めるため)。start などでは max-content の寄与まで伸びて容器の幅で止まる。入れ子の grid の min-content / max-content の幅では、列を指定しない grid は伸長しない(内容で大きさを決める制約の下)。max-content の幅は item の max-content の寄与の最大値、min-content の幅は item の最小寄与の最大値とする。最小寄与は、幅が auto なら `min-width` があればその値、スクロールコンテナ(overflow が hidden / auto / scroll)なら 0、それ以外は min-content の寄与(`overflow: clip` はスクロールコンテナでないのでこちら)。px の幅があればその幅。どれも padding と border を下回らず、margin を足す(3 つのブラウザーで測った。以前は min-content の寄与を使っていて、`min-width: 0` や `overflow: hidden` の item で広すぎる幅を verified にしていた)。% の `min-width` は Unknown。`grid-auto-columns` の指定、`grid-auto-flow: column`、2 列目以降に置いた item や列をまたぐ item(暗黙の列が増える)、`grid-template-areas` だけの grid、流れの中に生成される `::before` / `::after`、契約のないテキストなど最小寄与の分からない item は Unknown のまま。最小寄与が分からない場合の Unknown は item を配置するところで出すので、箱そのものの検査(`float` の `E_LAYOUT_FLOAT` など)が先に報告される。3 つのブラウザーで矩形を比べた(`e2e/layout-grid-implicit-column.spec.mjs`)。

内容で大きさを決める箱(min-content / max-content の寄与を測る箱。中身で決まる列の item、flex item の中身の大きさの提案など)の中にある、幅がパーセント(`100%`、`calc(50% + 10px)` など)の子孫は、その箱の幅に対して循環する(CSS Sizing 3 §5.2.1)。置換要素でない箱は、寄与を測るときだけ幅を `auto` として扱い、パーセントは大きさの決まった箱に対して後から解く。`<button>` もこれに当たる(§5.2.2 の圧縮可能な要素ではない。`width: 100%; padding: 0 16px` のボタンは中身の 150px と padding で 182px を寄与する)。`input`・`textarea`・`img` などは 0 を寄与し、`select` は WebKit だけ違うので、これらは Unknown のまま。パーセントの `min-width`、grid item 自身のパーセントの幅も Unknown のまま。負の px の左右の margin は、block の子と grid item の寄与から引く(寄与の最大値をとり、0 を下回らない)。flex の行の item では寄与の和に入り、折り返す行の max-content で Firefox だけ違うので Unknown にする。伸長する grid item(幅が auto、`justify-self` が normal / stretch、`min-width` / `max-width` なし、置換要素やフォーム部品でない)の負の左右の margin は、領域から両方の margin を引いた幅とし、開始側の margin だけずらして置く。3 つのブラウザーで矩形を比べた(`e2e/layout-grid-cyclic-percentage.spec.mjs`)。

`order`(整数): flex の item と、すべて自動配置の grid の item は、`order` で安定に並べ替えた順(order-modified document order)に配置する。在フローの item は重ならないので、描画順の違いは結果に関わらない。明示的に配置した grid の item、transform か相対位置のずれを持つ item がある場合は Unknown にする。Tab の順は DOM の順のままなので、見た目の順との違いは `W_A11Y_ORDER`(visual-order)で報告する。Chromium の照合(`e2e/layout-flex.spec.mjs`)では矩形が一致することを確かめる。

flex の行の item で、`flex-basis` が auto(か content)で幅が auto、`min-width` が auto、スクロールコンテナでないものは、同じ寄与の計算で、max-content の幅を flex の基準の大きさ、min-content の幅を自動の最小とする(Flexbox §9.2、§4.5)。中身のない item は padding と border の幅になる。中身の幅が分からない場合(契約のないテキストなど)は Unknown のまま。`min-width` が px の場合も(issue #7)、基準の大きさは中身の max-content の幅のままで、`min-width` は仮の大きさを抑えるだけである(§9.7)。中身のない入力欄 `flex: 1 0 auto; min-width: 160px` の基準は 0 になる。伸びる 2 つの item(`flex: 1 0 auto; min-width: 160px` と `flex: 2 0 auto; min-width: 40px`)を 600px に置くと 200px と 400px になり、基準を 160px とした場合の値とは違うことを、Chromium・Firefox・WebKit で確かめた(`e2e/layout-flex.spec.mjs`)。`max-width` も基準の大きさを抑えない(§9.2 C)。max-content が 400px で `max-width: 100px` の item と `flex: 0 1 400px` の item を 300px の行に置くと 100px と 200px になり、基準を 100px とした場合の 60px と 240px とは違う(`min-width` が 20px・0・auto のいずれでも、3 ブラウザーで同じ)。自動の最小(中身の大きさの提案)のほうは `max-width` で抑える(§4.5)。`aspect-ratio` を持つ item は、中身ではなく交差軸の大きさと比から基準が決まる(中身のない `aspect-ratio: 2; height: 40px` の基準は 80px)ので、この道には入れず Unknown のままにする。

flex の行の item の主軸の負の px margin(`margin-right: -12px` で重ねたアバターなど)は、item の外側の大きさをその分だけ小さくして解く(Chromium と矩形を比べた)。交差軸や grid の item の負の margin は Unknown のまま。

block flow(1 列の grid として解く)の中の block の箱は、負の px の inline margin も書ける(チェックリスト I25)。幅が auto なら包含ブロックの幅から両側の margin を引いた幅になり(負なら広がって親の padding に入る)、px か % の幅なら決まりすぎで、ltr では margin-right を捨てる。Chromium・Firefox・WebKit で矩形を比べた(`e2e/layout-inline-margins.spec.mjs`)。% の margin、rtl で左右の値が異なる margin、auto の margin との組は Unknown のまま。

flex の行の item で中に子のない箱(ボタンなど)の `min-height` は、その item の内容の高さを引き上げ、行の交差方向の大きさもそれに従う(`align-items` が stretch でも center でも。Chromium と矩形を比べた)。中に子のある item も、中身が block の流れ(子が上から積まれ、下に余白が足されるだけ)なら同じに扱う(中身のほうが高ければ中身の高さ)。grid や flex を中身に持つ flex item の `min-height` は、行や item が伸びて子の配置が変わるので Unknown のまま。

`flex-basis` が px で `min-width: auto` の item(`flex: 0 0 120px` のボタンなど)も、自動の最小サイズは中身の min-content になる(css-flexbox §4.5)。折り返さないラベルのボタンは、基準より広い中身の幅まで広がる(Chromium で測った)。button の UA の `min-width` も、div と同じ auto(以前は 0 としていたが誤り)。

`flex-basis` が % の item は、縮まない(`flex-shrink: 0`)なら、伸びるもの(`flex: 1 0 30%`)も含めて、容器の内容幅の割合(viewport の一次式)を基準の大きさにする。margin と content-box の edges も足す。折り返す行(`flex-wrap: wrap`)では、行の分け方もその一次式で決まるので、幅のしきい値で分かれる(4 つの `flex: 1 0 30%` と 16px の gap で、内容幅 320px 以上なら 1 行に 3 つ)。縮む % の item(`flex: 1 1 30%`)は、明示した `min-width`(0 か px)まで縮む。縮み方の重み(shrink × 内側の基準の大きさ)は、縮む item の内側の大きさがどれも同じ内容幅の割合(padding・border・margin なし)のとき一定なので解く。border-box の padding と border がある場合も、内側の大きさ P·W − e がどの item でも P·(W − r)(r = e / P が同じ。同じ割合に同じ edges など)なら、W > r の区間で重みは P に比例するので解く(margin は内側の大きさに入らない)。r が違う % の item や、一緒に縮む px の item が混ざると重みが幅で変わるので Unknown。`min-width: auto` の % の item は、中身の min-content を自動の最小サイズとして縮む(`minmax(0, 1fr)` の grid なら 0 なので、中身より小さく縮む。Chromium で測った)。最小サイズが % の基準を超える幅では、仮の大きさが最小サイズになる(css-flexbox §9.7)ので、幅の範囲をそこで分ける。縮むときはその item を最小サイズで固定し、伸びるときは基準から伸ばして最小サイズで切り詰める(Chromium と矩形を比べた)。Chromium と矩形を比べた(`e2e/layout-flex.spec.mjs`)。

`aspect-ratio` を持ち、高さが px で幅が auto の grid の item(と block flow の子)は、伸ばされない。`justify-self: normal` はこの item では start として働き、幅は比から決まる(Grid §6.2。box-sizing の箱に比を当てる。測った)。`justify-self: stretch` と column の flex の item は伸びる。高さが % の場合は Unknown のまま(Chromium の循環する % の解決はモデル化していない)。

`repeat(auto-fill, T)`(T は `Lpx` か上記の minmax)は、最小幅で並ぶ数だけトラックを作る(1 本以上)。本数は、container の幅に対する閾値 `n·L + (n−1)·gap` で領域を分けて決める。`auto-fit` は、item の入らないトラックとその gap をつぶす。そのため、すべての子が自動配置で 1 マスの item で、どの状態でも描画される場合に限り、auto-fill の本数を item 数で頭打ちにしたものとして扱う(Chromium で測った)。それ以外の場合は Unknown にする。

Chromium の照合は 2 つある。`e2e/layout-flex.spec.mjs` は、本数が変わる閾値の前後の幅で矩形が一致することを確かめる。`e2e/layout-fuzz-visibility.spec.mjs` の minmax 版では、これらのトラックを混ぜた入れ子の grid を生成し、item が Chromium の解決したトラックに収まるかどうかの判定が一致することを確かめる(auto-fill は 60 seed で 7,796 件、auto-fit を加えた版は 30 seed で 3,166 件の判定)。

## 名前付きの grid 領域

`grid-template-areas` と `grid-area: <名前>` を扱える。`grid-row` / `grid-column` に名前を書いた場合も、その領域の線として扱う。名前は大文字と小文字を区別する。item は DOM の順序ではなく名前で配置される。以下は Unknown にする。

- 長方形でない領域や、列数の揃わない行(宣言として無効)
- `grid-template-columns` より列の多いテンプレート(暗黙の列ができる)
- 行番号を書く形の `grid-area`(`1 / 2 / 3 / 4`)
- `grid-template` 略記

テンプレートに無い名前を指す item(`grid-area: header` に対して領域が `head`)は `W_LAYOUT_GRID_AREA_UNKNOWN`(警告)になり、レイアウトは Unknown になる。ブラウザーはその名前の暗黙の線を明示グリッドの後ろに作り、item をそこへ置くからである。Chromium の照合では、次の 2 点を確かめる。

- `e2e/layout-flex.spec.mjs`:名前で配置した item の矩形が一致する。
- `e2e/layout-cls-facts.spec.mjs`:警告の出る場合に、item が明示グリッドの外に置かれる。

## Subgrid の共有トラック

`grid-template-columns: subgrid` と `grid-template-rows: subgrid` を扱う。子の幅でもう一度 fr を配分せず、直接の親 Grid から、配置された span に対応する **解決済みトラック列**を渡す。ローカル line は1から始まり、入れ子でも共有を維持する。CSS の `inherit` による track 定義のコピーとは区別する。

```css
.board {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr) 144px;
  grid-template-rows: 100px minmax(0, 1fr);
  block-size: 360px;
  gap: 16px;
}
.group {
  display: grid;
  grid-column: 1 / span 2;
  grid-row: 1 / span 2;
  grid-template-columns: subgrid;
  grid-template-rows: subgrid;
  padding: 8px;
}
```

通常の Grid の `gap: normal` は0、subgrid の共有軸では親の使用 gap とする。省略時も normal。明示した別の gap では、親と子の gap の差の半分を内部の端へ加減し、共有境界の中央を維持する。padding と border は最初・最後のトラックから引き、入れ子の調整を積み重ねる。これらは [CSS Grid Level 2 の subgrid](https://www.w3.org/TR/css-grid-2/#subgrids)に基づく。

制約は次の通り。

- 親の列は既存の固定 px / `minmax(0, Nfr)`。行共有には高さを含む両軸検査を要求し、親の row は独立に確定できる固定 px または definite な高さに対する fr とする。固定 row だけなら親全体の高さは auto でもよい。
- 子の内容を親の auto row や indefinite な fr row へ押し上げる intrinsic contribution は未実装で `U_LAYOUT_SUBGRID`。単なる最小高さの仮定で安全としない。
- 共有する軸の子のサイズは auto、min-size は auto / 0 を要求する。名前付き line、`repeat()`、解析境界外の親、調整後に負のトラック幅が生じる場合も unknown。非共有軸は既存の明示 Grid subset に従う。
- 共有軸の範囲外への配置や暗黙トラックは `E_LAYOUT_SUBGRID_PLACEMENT`、意図しない重なりは `E_LAYOUT_OVERLAP`。ブラウザーが範囲外を clamp する有効な CSS でも、この検査 subset では拒否する。
- media / 親の container 条件、reset、box-sizing は既存の条件領域ごとに解決する。subgrid 自身の `container-type: inline-size / size` は、独立 formatting context の実装差があるため unknown とし、size query container を親に置く。subgrid 自身への正の scrollbar inset は unknown とし、親の通常 Grid の gutter を考慮する。

`LayoutSummary.subgrids` に共有元の box/path、軸、親での開始 line、span、使用 gap、端の inset とトラック幅の有理数 affine 式を記録する。検査は build-only で、browser runtime と配布 JS は増えない。

[ソース](https://github.com/mizchi/isle/blob/HEAD/examples/layout-contracts/subgrid.isle)・[CSS](https://github.com/mizchi/isle/blob/HEAD/examples/layout-contracts/subgrid.css)・[sidecar](https://github.com/mizchi/isle/blob/HEAD/examples/layout-contracts/subgrid.json)を `just layout-subgrid` で実行できる。`just layout-subgrid-check` は MoonBit/veri の有限モデルと JS kernel を照合し、ブラウザーで共有 line の中央と各 box の両軸サイズを比較する。[範囲と結果](https://github.com/mizchi/isle/blob/HEAD/evals/reports/layout-subgrid.md)を参照。

## Overflow の契約

横方向は `overflow`、縦方向は `overflowBlock` を宣言する。契約がない軸では、computed overflow が auto / scroll なら `scroll`、それ以外なら `fit` として扱う(スクロールコンテナの内容はスクロールで届く。[ADR-0021](adr/0021-scroll-intent-from-css.md))。`overflow-y: auto` だけでも overflow-x は auto に計算されるので、横も scroll になる。明示した契約は CSS より優先し、`fit` を書けば auto / scroll の箱でも内容が収まることを要求する。オプション `scrollIntent: 'contract'` は、以前の既定(契約がなければ CSS によらず `fit`)に戻す。以下の x を、縦方向では y として照合する。

| 契約 | 検査 |
|---|---|
| fit | 子と内容が割当領域へ収まることを要求する |
| scroll | computed overflow-x が auto / scroll であることを要求し、当該内容の幅不足を許可する |
| clip | computed overflow-x が hidden / clip であることを要求し、明示した切り取りを許可する |
| visible | computed overflow-x が visible であることを要求し、明示した領域外表示を許可する |

非 fit の container では、その子が割当領域を越えることも許可する。子自身の fit 契約は独立して検査する。CSS における overflow-x/y の computed value の相互作用を反映する。scrollbar の占有幅は宣言した profile に従って検査する。スクロール操作性、切り取られる情報の妥当性、focus の可視性自体はサイズの保証に含めない。

## Media と反例

screen 用の width / height 条件、min/max、比較演算、and、comma による選言、入れ子の media を扱う。条件の長さは px のほか、media の `em`・`rem` を利用者の既定の文字サイズ(`defaultFontSize` の前提)で、container の `rem` をルート要素の文字サイズで解く(container の `em` は Unknown)。orientation と、利用者の設定(`prefers-reduced-motion`・`prefers-color-scheme`・`prefers-contrast`・`forced-colors`。paint と animation、`scroll-behavior` だけを変える状態として扱う)に対応する。入力の機器(`hover`・`any-hover`・`pointer`・`any-pointer`、#60)も同じ状態として扱う: レイアウトはマウス(`hover: hover`・`pointer: fine`)で証明し、中の規則は描画だけを変えられる(レイアウトを変える規則は `U_LAYOUT_QUERY`)。CSS にタッチ向け(マウス以外の値)の規則があれば、コントラストの規則をタッチの画面(`hover: none`・`pointer: coarse`)でも走らせ、そこだけの違反は `(hover: none, pointer: coarse)` を付けて報告する(dark と同じく、両方で出るものは `alsoUnder`)。値のない形(`(hover)`)、未対応の条件と相対単位は unknown。

container query は width / height / inline-size / block-size の px 条件と and、名前付き・無名・入れ子を扱う。名前は大文字・小文字を区別する。`container-type: inline-size` は inline 条件に、`size` は両軸に適格で、`container` shorthand も扱う。条件に使う全 feature を照会でき、名前も合う最も近い祖先を選ぶ。対象自身は選ばず、適格な祖先がなければ条件は不成立とする。

query は container の **content box** に対して評価する。例えば padding が左右16pxなら、600pxの container 条件は viewport 632pxから成立する。`container-type: size` の自動高さは size containment に従って内容を空として決め、その内部の Grid と overflow は別に検査する。

選択した root より外には query container がないことを、現在の解析境界の前提とする。外部 host に依存する場合は、その ancestor を解析対象へ含める必要がある。style / scroll-state query、or / not、container query list、cq 単位は未対応で unknown。

有理数の半平面で条件を分割し、幅×高さの凸領域を厳密に切り出す。strict な境界と、線・一点に退化する等号領域も保持する。単一の代表幅のサンプル検査ではない。横方向だけの検査では、同じ義務が破綻する隣接区間を結合する。

```text
親の content 幅 = V - 32
必要幅 = sidebar 240 + gap 16 + main 320 = 576
二列は V >= 608 で成立

600 から二列にすると:
E_LAYOUT_CONTENT .body
違反区間 [600, 608)
```

寸法と係数には BigInt の有理数を使う。`minExact` / `maxExact` が正本で、数値の min/max と witness.viewport は表示用の近似値。小数入力は小数点以下6桁まで、viewport / 契約幅は0〜1,000,000 CSS pxに制限する。CSS / box 数と解析の組合せにも上限を置き、超過を unknown にする。

両軸の診断は `axis`、`heightRange`、高さを含む witness、`region` を持つ。range / heightRange は各軸への射影で、直積が反例領域と一致するとは限らない。正本は region の vertices が張る閉包と strict constraints の共通部分である。`sizes` は計算したサイズ式、`queries` は選んだ target と条件成立を説明する。

## vlmkit の integrity 規則(opt-in)

`integrity: true`(または `{targetSize: 24, protrusion: 'painted'}`)を渡すと、`vlmkit check integrity` のボックスモデルの規則を viewport の全域で静的に判定する([ADR-0012](adr/0012-static-integrity-rules.md))。
ページの横溢れ(`E_LAYOUT_PAGE_OVERFLOW`)、子の親からのはみ出し(`E_LAYOUT_PROTRUSION`)、テキスト box の重なり(`E_LAYOUT_TEXT_COLLISION`)、
button / a の target 寸法(`E_LAYOUT_TARGET_SIZE`)はエラー、overflow で切れる内容(`W_LAYOUT_CLIPPED`)と入れ子のスクロール(`W_LAYOUT_NESTED_SCROLL`)は警告になる。
契約で溢れを許した場合も報告する。vlmkit の4px閾値は持たない。text-collision は、フォント由来のテキスト契約を持つ leaf では描かれる1行の範囲(上界の幅を `text-align` で配置し、入りきらなければ行頭寄せ)、それ以外は content box(`white-space: nowrap` の 1 行で、中身を中央・末尾に寄せない box なら content box の上端から 1 行の高さ)で判定し、absolute の box が関わる重なりは免除として記録する。上に描かれる文字が不透明な背景(自身か祖先)の上にあり、その背景が下の文字より上に描かれて重なりを覆う所は、下の文字が隠れているだけなので遮蔽として免除に記録する(全体が隠れれば `E_A11Y_TEXT_OBSCURED`)。`protrusion: 'painted'` は border か背景を持つ親だけを対象にする(vlmkit と同じ)。Vite の `layout.integrity` で検査付き build の失敗条件に加わり、警告は build の警告になる。vlmkit との差分は `e2e/layout-integrity.spec.mjs` で確認する。


## DOM と CSS を組み合わせたアクセシビリティ規則(opt-in)

`accessibility: true`(または `{contrast: 'AAA'}`)を渡すと、DOM の事実(名前、`aria-hidden`、id、木の順序)と
CSS の結果(`display`・`visibility`・`pointer-events`・色・配置)を組み合わせた69規則を viewport の全域で判定する
([ADR-0013](adr/0013-static-accessibility-rules.md))。名前のない button/link、コントラスト不足、覆われた・重なった操作対象、
`aria-hidden` の内側のフォーカス、空の見出しと階層の飛び、入れ子の操作対象、重複 id と存在しない参照、
フォーカスできない scroll 領域、alt のない画像、ラベルのない form field(隠れた label は名前にならない)、どこも指さない `label[for]`、ul/ol 以外の li、下線も 3:1 の色差もない文中のリンク、可視のテキストを含まない `aria-label`(SC 2.5.3)、ARIA の必須の文脈・状態・属性名・値、無視される `role=presentation`、空の th、value のない input button、autofill にない `autocomplete`、不正な `scope`、lang のない html と不正な言語タグ、片方の向きでだけ消える main(`orientation` の media query に対応)、フォーカスしても何も変わらない要素と hover/focus 時のコントラスト不足(paint だけを変える `:hover`・`:focus` の規則に対応)、line-height 1.5 や字間 0.12em・語間 0.16em で入らない clip された text、hover では現れるのに focus では現れない control、dark scheme でのコントラスト不足、一行の測った文字列の中の inline リンクを覆う箱(`text.inline` で範囲を測る)、reduced motion でも止まらない長い animation、interactive でない要素の `cursor: pointer`、marker のない list(WebKit で role を失う)、marquee、dl の構造、重複する accesskey、`ismap`、body の aria-hidden、title のない iframe、字幕 track のない video、Vite では title のない文書と zoom を禁じる viewport、header が描画されない table と同じ table の th を指さない `headers`、WAI-ARIA にない role、フォーカスできない widget role、320px での横スクロール、完全に隠れるフォーカス、面積のない focusable、
`pointer-events: none` の操作対象、SC 2.5.8 の target size(24px 未満でも 24px の円が他と交わらなければ合格する spacing 例外、`a11y-equivalent` で宣言して検証する equivalent 例外、`a11y-essential` の免除を含む。`targetLevel: 'AAA'` で SC 2.5.5 の 44px)をエラーに、表示順と DOM 順の不一致・正の tabindex・複数の main・まとまっていない同名の radio・名前のない複数の nav・legend のない fieldset・同じ名前で行き先の違うリンク・汎用のリンク文言・隣のテキストと同じ alt・title だけの名前・h1 のない領域・landmark の外の内容・skip link のない nav・入れ子や重複した landmark・見出しを装う p・音の出る autoplay・th のない data table・12px 未満の文字を警告にする。
メディアクエリで変わる状態は区間として報告する(例:`@media (width < 600px)` で label を隠すと、その区間で名前がない)。
fieldset の最初の legend は border の中に描く(px の寸法が必要)。`direction: rtl`(と `dir` 属性の ltr/rtl)は、容器が直接の子の部分木を content box の中で左右反転した位置に平行移動する(子の中身は子自身の向き。入れ子で合成され、grid・flex・入れ子の dir=ltr で Chromium と一致)。絶対配置の箱は物理的な inset で置かれるので反転せず、containing block が動く部分木の中にあるときだけ一緒に動く(Chromium と一致)。rtl のスクロール容器は scrollbar が左に出るが、容器の箱と content の幅は変わらず、スクロール容器の中の位置はもともと渡さないので扱える。`dir=auto` は文字列の最初の強い向きの文字で決める(Hebrew・Arabic などは rtl、他の文字は ltr、なければ ltr。自分の dir を持つ子孫は飛ばす。Chromium と一致)。HTML と Vite の adapter は文字と子要素の DOM 上の順序(`runs`)を木に渡すので、混ざっていても順に決まる(6通りの順序で Chromium と一致)。順序のない木で両方に強い文字があるときだけ Unknown。`style` 属性はその要素だけに一致する宣言として cascade に入れ、Cascade 5 の element-attached として selector と layer の全てに勝ち、重要度だけには負ける(id・layer の !important・属性の !important で Chromium と一致)。動的な値は Unknown。HTML adapter でも同じで、属性の値はブラウザーと同じく宣言の並びとして読む(CSS Syntax の consume a list of declarations)。属性の中の規則・at-rule・対のない `}`・`{}` を含む値はブラウザーと同じく捨て、`W_CSS_STYLE_ATTRIBUTE_DROPPED` で報告する(他の要素には届かない。3 ブラウザーで実測)。単位のない長さなど 1 つの宣言だけで決まる CSS の誤りはシートと同じ警告を `.a [style]` の名前で出す。`style` 属性で定義したカスタムプロパティはシートの `var()` に届く。HTML の値はすべて静的なので、`style="dynamic"` は動的な値の印ではなく捨てられる宣言として扱う。インライン SVG の図形の `style` 属性は、fill・stroke と線の形だけを書くときに読み(属性より強い)、それ以外(opacity・display・`var()` など)は塗りを `dynamic` にする。`overflow: clip` はスクロールしないので中の位置は正確に決まる(focus-clipped だけが使い、他の規則には従来どおり位置を渡さない)。`clip-path`(`none` 以外)と絶対配置の箱の `clip` は描画とヒットテストだけを変えるので、配置はそれがないものとして検査し、切り取られる箱が覆うという判定とその中のターゲットの大きさだけを `U_A11Y_CLIPPED` にする(`e2e/layout-paint-clip.spec.mjs` で、3 つのブラウザーの箱の矩形が切り取りの有無で変わらないこと、切り取られた点で下の箱にヒットすること、`clip: rect(auto, auto, auto, auto)` が何も切らないことを確かめた)。覆う箱そのものの `clip-path: inset()`(px・% の負でない長さ、`round` なし、参照の箱は border-box、transform なし)は、occluded-target・invisible-blocker・focus-obscured でその矩形を覆う範囲とする(四辺の inset で切り詰めた矩形。左右か上下の和が箱の大きさ以上なら何も覆わない)。3 つのブラウザーで、ボタンの上の格子の点で層がクリックを取るかどうかと、`E_A11Y_OCCLUDED` の有無が一致することを確かめた(`e2e/layout-clip-path-inset.spec.mjs`、12 通りの inset)。切り取られる箱の子孫、click-trap、`polygon()` などほかの形は Unknown のまま(#49 の残り)。`contain: layout`・`paint`(と `content`)は、絶対配置と fixed の子孫の包含ブロック(fixed の子孫は transform の祖先と同じく `W_LAYOUT_FIXED_TRAPPED`)、重ね合わせの文脈、子の margin が突き抜けない独立した整形文脈として扱い、`paint` は `overflow: clip` と同じく padding box で切る(`e2e/layout-contain.spec.mjs` で 3 つのブラウザーと一致)。`size`・`inline-size`・`strict` は Unknown のまま。`transform` は accessibility・integrity の検査でだけ、px の translate・正の scale・90° の倍数の rotate とその列を扱う(描画の矩形を写し、絶対配置の子の containing block になる)。`content: ""` で絶対配置・px 寸法の `::before`/`::after` は覆う箱として扱い、文字を生成する content は Unknown。`table-layout: fixed` の table と、内容が px の列に収まる自動レイアウトの table は同じ形の grid として検査する(1行目の cell の幅で列を決め、`border-spacing` を gap にする。colspan、中身のない rowspan、spacing のない table の caption にも対応。rowspan の cell の中身は、px の高さの箱・計測した text・行の flex・px の行の grid の積み重ねに加えて、px の `row-gap` を持つ1列の grid と、高さが auto の column flex(nowrap・伸長する item・`flex-basis: auto`)を、子の高さの和と gap で積み重ねる。Chromium と一致)。自動レイアウトの table の % の列(`th{width:20%}` など。どの行の cell に書いてもよく、列の % はその最大。先の列から足して 100% を超える分は削る)は、CSS Tables 3 §3.10 の幅の分配を Chromium の実装(`table_layout_utils.cc`)どおりに解く(`src/layout/auto-table.mjs`)。割り当てる幅 S(表の幅から border・padding・spacing を引いたもの)を、全列が最小の幅、% の列が max(最小, %·S)、px の列が px、auto の列が max-content、の順の推測の和と比べて区間に分け、各区間で列幅を S のアフィン式にする。% は cell の box-sizing によらず列の border box の幅で、auto の幅の表の最大幅は % から決まる(`max(Σmax, % でない列の max の和 / (1 − Σ%), 各 % の列の max / %)`。100% と % でない列があれば上限なし)。% の列が最小の幅に止まり、ほかの % の列が最小 / % の違う比で伸びる区間(最小の推測と % の推測の間)は列幅が S の 1 次式にならないので、その viewport の幅の範囲だけ `U_LAYOUT_TABLE` の Unknown にする(1 列だけが伸びる場合と、最小 / % が揃う場合は解く)。cell は空か、`minInlineSize` を持つ葉(auto の列と auto の幅の表では `maxInlineSize` も)に限る。px と % の混ざった列は Unknown。Chromium と Firefox では全ての cell の矩形が 1 列あたり 1/64px 以内で一致する。WebKit は、auto の列が min-content と max-content の間で幅を分ける区間だけ違う(% のない自動レイアウトの表と同じ違い。`e2e/layout-auto-table-percent.spec.mjs`)。文中の `a`・`span` などは text の inline の内容として扱い(inline のままで左右の余白がないこと)、文中の操作対象は target size の対象外。リンクの色は UA のリンク色なので、`color` を指定しない限りコントラストは Unknown。動的な属性値、画像の背景、`opacity`、宣言されていない色は Unknown。Vite では `layout.accessibility` で検査付き build の失敗条件に加わる。

論理的な inline の辺(`padding-inline-start`/`-end`、`padding-inline`、`margin-inline-*`、`inset-inline-*`)は、箱の `direction` で物理の辺に解く(rtl では start が右)。物理の辺と同じ cascade で競い、後に勝った方が効く。以前は向きによらず ltr の辺(start が左)に固定していたため、rtl の箱で左右が逆になっていた。Chromium の照合(`e2e/layout-rtl-logical.spec.mjs`)は、rtl と ltr の箱に論理・物理の padding を乱数で混ぜ、子の位置と幅が一致することを確かめる。

- **rtl の箱の物理の辺(`W_LAYOUT_PHYSICAL_IN_RTL`、警告)**: rtl の箱で、物理の辺として書いた左右の値(padding・border・margin の left/right が反対側と違う、positioned の `left`/`right`)と `text-align: left/right`。読む向きに合わせて反転しないので、ltr 用の style を rtl の内容へ持ち込んだ形になる。論理の辺(inline-start/end)で書いたもの、左右が同じもの、ltr の箱は対象外。意図して物理の辺を使う場合もあるので警告。Chromium の照合は、同じ CSS を ltr と rtl で描き、子の位置が鏡像にならないことと警告とが一致するかを確かめる。

## 反例の出典

幾何の違反(`E_LAYOUT_ITEM_SIZE`、`E_LAYOUT_TRACKS`、`E_LAYOUT_CONTENT`、`E_LAYOUT_BOX_EDGES`)は、[ADR-0002](adr/0002-layout-counterexample-explanations.md)の`explanation`を持つ。両辺を決めたcascadeの勝者を、宣言のfile・line・selector・layer・指定値と、勝者を囲む`@media`/`@container`条件で示す。

- `available`: 親のtrack・gap・itemの配置と、親から上の寸法の連鎖。定まったpx長さ、または全てが長さのtrackで止まり、autoのrootはviewportへ到達する。
- `required`: 対象box自身のbox-sizing・size・min-size・padding・border。`minInlineSize`等は`kind: 'contract'`、`trusted: true`の呼出し側の前提として区別する。
- `overridden`は勝者に負けた宣言、`dormant`は同じboxに一致するが反例の領域で条件が成立しない宣言。

説明は幾何の判定後に付ける付加情報で、status・range・witness・checks・Z3の結果を変えない。CSSの値を再計算して原因を推測せず、実際に使った勝者だけを引用する。最小原因集合ではない。unknownの診断には説明を付けない。`layout --summary`は`offered by`/`required by`/`overridden`/`not applied here`の行で表示する。

```text
E_LAYOUT_ITEM_SIZE: .cell requires 40px but receives 53/2px on inline axis at viewport 154px
  offered by: .row grid-template-columns: repeat(4, minmax(0, 1fr)) (app.css:2); .row column-gap: 16px (app.css:8 under @media (max-width: 300px) (app.css:7)); …; viewport inline size
  required by: .cell box-sizing: border-box (app.css:1); .cell min-inline-size: 40px (app.css:3)
  not applied here: .row grid-template-columns: repeat(2, minmax(0, 1fr)) (app.css:5 under @media (min-width: 400px) (app.css:4))
```

検査は`packages/veriss/test/explanations.test.mjs`と[説明のeval](../evals/scenarios/layout-explanations/check.mjs)。playgroundの模式図とnoshift反例への接続は未実装。

## フォントから導出するテキスト寸法

`layout.json`の`fonts`にCSSのfamilyとフォントファイルを対応させ、text boxへ`text`契約を書くと、
[mizchi/font](https://github.com/mizchi/font)のshapingで幅を導出する([ADR-0010](adr/0010-font-derived-text-metrics.md))。
固定文字列(`content`)と、文字集合と最大文字数(`characters`・`maxLength`)を扱う。

```json
"fonts": { "Noto Sans JP": { "file": "./fonts/NotoSansJP.ttf" } },
"boxes": {
  ".name": { "text": { "font": { "family": "Noto Sans JP", "size": 16, "lineHeight": 24, "weight": 400 },
                       "characters": "日本語のテキスト…ABC123", "maxLength": 12 } }
}
```

導出した幅は`minInlineSize`、1行の高さは`intrinsicBlockSize`、`wrap: "nowrap"`になり、既存の検査が全てのviewportで照合する。

`wrap: "one-line"` は「CSS は折り返しを許す(`white-space: normal`)が、1 行に収まるはず」という期待を書く。折り返さない幅で測り、箱がそれより狭い幅では折り返してしまうので `E_LAYOUT_CONTENT` を出す。`wrap: "nowrap"` と違って、CSS に `nowrap` を要求しない(`E_LAYOUT_WRAP` を出さない)。固定文字列(`content`)にも、文字集合と最大文字数(`characters`・`maxLength`)にも使える。Chromium の照合(`e2e/layout-text-fonts.spec.mjs`)では、違反の出る幅が、Chromium でテキストが 2 行以上に折り返す幅とちょうど一致することを確かめる。

**生成テキストの計測(`withGeneratedText`)**: `::before`/`::after` の `content` の文字列は、葉の text と同じ行に並ぶ。`metrics.withGeneratedText(options => analyzeHTML(html, options), options)` を使うと、次の 2 段階で解析する。
1. 1回目の解析で、各葉の生成テキスト(`generatedText`:path、契約の selector、before/after、文字列)を報告する。
2. 固定の `content` を持つ text 契約で、その契約の葉がどれも同じ生成テキストを持つなら、`before + content + after` を計測して、もう一度解析する。

条件(media)や箱によって生成テキストが違う契約は合成しない(unknown のまま)。`::before`/`::after` の display の既定値は、要素のタグによらず inline にした。Chromium で、`"$ " 1,200 " USD"` を 4 つの幅で表示し、静的に収まるとした幅では溢れなかった。
### 折り返すテキスト

`wrap: "normal"`(または `"anywhere"`)と固定文字列を書くと、行分割をモデルにして行数の profile を導出する。

```json
".body": { "wrap": "normal",
  "text": { "font": { "family": "Noto Sans JP", "size": 16, "lineHeight": 24, "weight": 400 }, "content": "折り返しを確認します。日本語のテキスト幅検査。" } }
```

内容の幅ごとの行数 × line-height が `intrinsicBlockSize`、最長の分割できない区間が `minInlineSize` になる。
分割位置は空白の後と漢字・仮名の前後で、開き括弧は行末に、閉じ括弧・句読点・`・！？々` などは行頭に来ない。
隣接する全角約物(`。」` など)は Chromium が詰めるので入力エラー、行末の閉じ括弧が詰められるかで行数が変わる幅は Unknown。
Chromium は段落ごとに組んだ字形の位置で行末を決める(測った、`e2e/layout-text-break-kerning.spec.mjs`)。
- 地の文では、行末が正の kerning の対の途中(Noto Sans JP の `パ|ン` は +0.05em)ならその kerning を足した幅で、行末に掛かる空白の手前なら、`text-align` が start・left(方向で解いた start)のときだけ空白への kerning を(負でも)足した幅で収まる必要がある(right・center・end・justify、`text-align-last: right` では足さない)。契約は揃えを知らないので、両方で行数が変わる幅は Unknown。次の文字への負の kerning は使わない(行を組み直す)。行頭が kerning の対の途中なら、行を組み直して行末の kerning を使わないこともあるので、両方で行数が変わる幅は Unknown。
- 文字の中に要素(span、リンク、生成内容)があると、要素の境目をまたぐ kerning を外して行末を決めることがある(行末でも行の中でも)。また item はそれぞれ別に layout unit に丸まるので、測った最悪の場合で 2 文字目から 1 文字ごとに 1 unit 広くなる(Linux で ン<span>ち</span>ン は 16px で 48.03125px から、あい|うえ|おか|きく|けこ は 160.140625px から 1 行)。契約はどこに要素があるかを知らないので、要素のある場合の計測(`edgeContract`: 行の中の負の kerning をすべて外した幅と正の kerning をすべて外した幅の間で、行が収まるのは上限に 2 文字目から 1 文字 1 unit を足した幅からだけ)が文字だけの計測と行数の違う文字にはそれを付け、要素を含む箱にはそちらを使う。既定はこの要素のある場合の計測で、文字の計測(要素の無い場合)を使うのは、veriss 自身が書かれたままに解析した静的な HTML で、文字がその要素のただ 1 つの子のテキストノードであるときだけ。コメント(`<!---->`)・他の要素・複数のテキストノード(`splitText`、別々の文字列の append)があれば Chromium はノードや要素ごとに item を分けうる。アダプター(React・Vue・Svelte、adapter-core の `wrapTextRuns`)の展開したマークアップは実際の DOM と同じではない(Vue の v-if は `<!--[-->…<!--]-->`、Svelte の `{#if}` はアンカーを置き、React は `.map` の文字列や隣り合う文字の子を別のテキストノードにする)ので、その文字はすべて要素のある場合の計測で判定する(`analyzeHTML` の `expandedMarkup: true`)。表のセルの文字の並び(`textRuns`)、入力として与えた箱の木(`oneTextNode: true` と明示しない限り)、生成内容と合わさった文字も同じ。描いた行の幅は kerning を保つ(測った)ので、変わるのは行分割だけ。
ASCII の記号は Chromium の対の表に従う(`well-known` は `-` の後、`ABCD-1234` も分けるが `-1` は分けない、括弧・句読点は語に付く)。
`$ % + \` と日本語の隣接、Latin-1 の文字と ASCII 記号の隣接は入力エラー。`lang` で字形が変わる文字(Noto Sans JP の `'` など)は各言語で測り、行数が言語で変わる幅は Unknown。
行が入るかは Chromium の規則で決める: 行の shaping の幅 s(script の run ごとではなく行全体)が 1/64px の格子に乗らなければ、幅 W の箱に
入るのは W ≥ floor64(s) のとき(Chromium は文字の幅を layout unit に切り上げ、行が箱を 1 unit 越えるのを許す)。s は、行の終わりのカーニングを読み(前述の plain の low/high、要素の境界の widest/narrowest)ごとに足した幅で、規則はどの読みの
幅にも当て、読みの間で行数が食い違う幅は Unknown(日日パン日日 は 16px で パ|ン の +0.8px を足した floor64(48.8px) から 2 行)。段落の中で 1/64px の格子から外れた位置から始まる行(前の字のカーニングで位置がずれた行や、カーニングの組の途中から
始まる行)は、Chromium が 2 つの丸めた位置の差で幅を測るので、1000 units per em のフォントでは規則より 1 unit 狭くても(macOS。ハトハト は 24px で
48.703125px から 3 行)、1 unit 広くないと入らないこともある(Linux)ので、その前後の 1 unit ずつは Unknown。2^n units per em のフォントも同じで、空白の後でも、字の幅が 1/128px の倍数なので行は半 unit ずれて始まりうる(Roboto 16px の wo Vo Type wo は Type wo が 47.7265625px から始まり幅 59.140625px で、59.140625px からしか入らない)。min-content の幅の箱は、モデルでは最も広い語の上限の幅、Chromium では最大 1 unit ほど狭いので、その間で行数が変わる文字は min-content の幅で Unknown(Roboto 16px の office red id は 39.65625px では red id が 1 行に入るが、Chromium の 39.640625px では入らない)。テキストの契約の内在サイズ(`minInlineSize` / `maxInlineSize`)もこの規則に合わせる。規則が厳密に決まるところ(整数 px、既定のインスタンス、要素の境目がない)では、Chromium の max-content は文全体の shaping 幅を 1/64px に切り上げた値、min-content は各片(折り返せない単位)の幅を切り上げた値の最大(先頭以外の片は段落の中で 1 unit 狭いこともある)で、macOS と Linux で測って一致した(Roboto 16px の office は両方 39.640625px)。片の最後の字が次の字(ぶら下がる空白も)へ kerning するときは、Chromium は text-align: start でその kerning を片の幅に含める(Roboto 16px の AT&T id は T と空白の −0.3125px で 38.171875px)が、空白への kerning は揃え方によっては数えないので、kerning を含む幅と含まない幅の間の範囲にする。1000 units per em のフォントでは Linux が 1 unit 広いことがあり、空白のある文は上限まで、min-content は段落の文脈で測られるので範囲にする。規則が決まらないところでは、その幅より狭いと確実に入らない幅(fit.lower)から上限までの範囲にする。契約は最も広い値を `minInlineSize` / `maxInlineSize` に、狭い側を `intrinsicLow` に持つ。grid の内容で決まる列、flex の item、shrink-to-fit や fit-content の箱、自動の table の列がこの値を使ったとき(:hover や :active、focus、animation の frame、slide などの再配置の中で使ったときも)は、狭い側で分析全体をもう一度行い、両方で違うもの(箱の位置と大きさを両軸で、inline の箱の bounds、エラーと警告、integrity と accessibility の警告、transition の大きさ、ページのスクロール)を Unknown(`U_LAYOUT_INTRINSIC`)にする。2 つ以上のテキストの値を使ったときは、範囲の角すべて(どのテキストを狭い側にするかの組み合わせ、2^n 通り)で分析して比べる(auto の grid の列のように余った幅を分け合うと、ある列の幅は自分の min-content で広がり他の列の min-content で狭まるので、全部を狭くしても同じ幅になり、最も広い・狭いのは一部だけを狭くした角になる。16.3px の office red id と layout Ta AV の 2 列はどちらも 43.875px、Chromium は 43.859375px)。4 つを越えるときは箱の位置と大きさをすべて Unknown にする。角の間では、各箱の幅と自分のテキストの行数は各テキストの値について単調なので角で同じなら間でも同じだが、複数の箱から作られる大きさや位置(最も高い item に揃う行、逆向きに段が変わる 2 つの箱の下の箱)は間で変わって角で戻りうる。容器の大きさは中の箱をどこにでも動かす(align-content: end なら上の行も動く)。そこで、block 方向の位置か大きさが角で違う箱、または幅が角の間で自分のテキストの行数の段(自分の max-content で 1 行になる段は、どの角でもその角の max-content 以上の幅なら除く)をまたぐ箱があれば、すべての箱の位置と大きさを Unknown にし、幅だけが違う箱では、同じ容器の中の箱(兄弟とその子孫、祖先を除く)を Unknown にする。折り返す flex 容器の item が範囲のある値を使ったときは、どこで折り返すかが範囲の中で変わるので、すべての箱を Unknown にする。その箱のエラーや警告は、どの角にもあっても Unknown にする(量や領域が角で違いうる。hover で動く量は 38.171875px から 38.484375px)。letter-spacing が 1/64px の格子に乗らないときは内在サイズを範囲のままにする(review で見つかった: office の min-content の列で red id の行数、その下の inline の箱の位置、hover で min-content になる箱の下の段の位置、28.09375px の列が 28.109375px とされた幅。照合は `e2e/layout-text-exact-fit.spec.mjs`)。min-content の幅より狭い箱の `E_LAYOUT_CONTENT` も、狭い側より狭いときだけ違反で、その間は Unknown にする。そうした
位置(カーニングの組の途中、ー の前後)から始まる行は行全体を shaping し直されて、行末の次の字へのカーニングを持たずに入ることもある(Linux:
へっ の後の ーハ は 16px で 32.140625px に入る)ので、その分も Unknown。Chromium は run ごとに幅を切り上げ、その run の切れ目はモデルの script の run と
必ずしも一致しない(〜 で切れる: ィくみ〜ごて は 13px で 78.65px、78.65625px から入る。17 の run を持つ きぅちも…京ギプ は 12px で macOS は
371.265625px から、Linux は 371.28125px から 1 行)。そこで 1000 units per em のフォントでは、字形ごとに切り上げた和より 1 unit 狭い幅から入ることだけを
確かとし、それより狭い幅は Unknown。また Linux は空白を含む行の語と空白を 1 つずつ切り上げて並べる(ド パン ハト 。 。 は 20px で shaping 159.48px、Chromium で 159.53125px)ので、1000 units per em のフォントでは空白 1 つごとに上限へ 2 unit を足し、空白を含む行は上限からだけ入るとする。組の 2 字目に付くカーニングと、1 つの cluster に
なる組は測っていないので、その行には規則を使わない。平仮名と片仮名の間の ー は両側とカーニングする(アーて は 100px で 288px、アー と て を別々に
shaping すると 294px)ので、その組のカーニングを足す。s が格子 g にちょうど乗ると、
浮動小数の誤差がどちらに出るかで g − 1/64 から入るか g から入るかが分かれる: 2^n units per em のフォント(Roboto)で letter-spacing が 1/64px の
倍数なら両方で g − 1/64 から、1000 units per em の Noto Sans JP の仮名は Linux で g から、macOS で g − 1/64 から入るので、その 1 unit は Unknown。
この規則は整数 px の大きさで、字形が既定のインスタンスと同じ幅のとき(静的なフォント、可変フォントの既定の wght、または太さで幅の変わらない仮名)に限る。
それ以外(小数の大きさ、補間した太さの欧文)は、上限(shaping の幅を 1/64px に切り上げ、run ごとの丸めと誤差を足す)と下限(shaping の幅から 1/512 と
2k/64px を引いて切り下げ、k は script の run の数)の間の幅が Unknown。どれも Chromium の Linux と macOS(`--font-render-hinting=none`、e2e と同じ)で、
1/64px 刻みに入る最も狭い幅を測って決めた(Roboto・Noto Sans JP、10〜48px、letter-spacing −0.5〜2px、wght 100〜700、別の乱数の文字列でも
13,600 行が規則どおり)。小数の大きさでは Chromium が最大 0.148% 狭く描く(macOS では 0.085%)。1 行の幅の範囲(text-align)と inline の箱の位置の下端も、
規則の条件の外ではこの分だけ下げる。幅の範囲が Unknown の幅をまたぐと、その範囲は Unknown になる(`e2e/layout-text-exact-fit.spec.mjs`)。
`text` に `"lang": "ja"` を書くとその言語だけで測る。要素の `lang` 属性(継承、CLI では `ancestors` の `lang`、Vite では配信する `<html lang>`)と一致しなければ Unknown。分割位置は en・ja・ko で照合済みで、中国語は対象外。
[例](https://github.com/mizchi/isle/blob/HEAD/examples/layout-contracts/text-wrap.json)では 48px の行に本文が3行必要になる幅を報告する。

```text
E_LAYOUT_CONTENT: .body requires 72px but receives 48px on block axis at viewport 24487/128px × 400px
  width [160, 14247/64)px; height [200, 600]px
  text: wraps into 3 lines at this width; 2 fit
```

見出し(`h1`–`h6`)などの UA のフォント指定は継承しないので、計測したフォントを CSS で明示する。

Vite の検査付き build では `layout.fonts` に同じ形で渡す(パスは `.isle` entry からの相対)。

```js
isle({entry: './app.isle', mounts: [{component: 'Card'}], wrapMounts: false,
  layout: {css: './app.css', viewport: {min: 240, max: 1000, height: {min: 200, max: 600}},
    fonts: {'Noto Sans JP': {file: './fonts/NotoSansJP.ttf'}},
    boxes: {'.title': {text: {font: {family: 'Noto Sans JP', size: 16, lineHeight: 24, weight: 400}, content: '日本語のテキスト幅検査'}}}}})
```

溢れる幅があれば build が失敗し、成功時は `isle.layout.json` の `contracts.fonts` にフォントの SHA-256 が残る。`fonts` なしの `text` 契約は設定エラー。

反例には収まる文字数が付く。[例](https://github.com/mizchi/isle/blob/HEAD/examples/layout-contracts/text-fonts.json)では、名前欄の割当が`V − 88`、12文字の上界が`192 + 1/64`pxなので、
viewport `[240, 17921/64)`で溢れ得ると報告する。

```text
E_LAYOUT_CONTENT: .name requires 12289/64px but receives 22017/128px on inline axis at viewport 33281/128px × 400px
  text: up to 10 of 12 characters fit here (widest "日"); 11 or more may overflow
  required by: .name minInlineSize 192.015625px (derived from Noto Sans JP 16px/400 12 × "日" ".name")
```

上界はshapingのadvanceを1/64 pxへ切り上げ、さらに1/64 pxを加える。Chromiumの実測は常に`[advance, 上界]`に入る。
文字集合は各文字と全ての順序対をshapingし、`n·最大advance + (n−1)·最大対調整`を上界にする。

導出した値はCSSの計算値と照合する。family(先頭)、px の font-size、px か数値の line-height、絶対値の font-weight、
normal の font-style/stretch/variant、`text-transform: none`、normal の letter/word-spacing が契約と一致しなければ`U_LAYOUT_TEXT_FONT`のunknownにする。
mediaで font-size を変えると、その領域だけunknownになる。`font`shorthand、`line-height: normal`、UA既定のfamily・size、
未収録グリフ(フォールバック)、RTL、結合文字、`white-space`がnowrap以外の折り返しは対象外。

`ua` の profile が Chromium 以外のときは、表、折り返すテキスト、inline 要素の位置、字間・語間のあるテキスト、右から左のテキスト、全角の約物を含むテキストを`U_LAYOUT_BROWSER`のunknownにする(測った値と根拠は [css-baseline.md](css-baseline.md))。`firefox` では 1 行のテキストを Firefox の幅(字形ごとに 1/60px に丸めた和、text 契約の `textMetrics.engines.firefox`)で配置し、それを持たない契約は`U_LAYOUT_BROWSER`のunknownにする。プラットフォームに依らない profile(`webkit`、`firefox`)で Linux と macOS の値が違うフォームの部品の padding に依る配置も`U_LAYOUT_BROWSER`のunknownにする(`webkit-linux` / `webkit-macos` で決まる)。

## mizchi/cssとのcascade差分検査

[mizchi/css](https://github.com/mizchi/css)はMoonBitの独立したCSS parser・selector・cascade・computed style実装である。開発用の差分オラクルとして`packages/veriss/oracle/`でJSへbuildし、同じCSSとbox treeについて、共通の部分集合の計算値を比較する。対象はdisplay・position・box-sizing・overflow・size・padding/border/margin・gap・Grid track。

決定的に生成した入力(詳細度、`:is`/`:where`、`!important`、source順、media境界、`var()`と継承、wide keyword)を使う。差分は両者のどちらかの誤りの手掛かりであり、片方の正しさの証明ではない。mizchi/css 0.8.3を使い、差分は全て失敗にする。flex系(`flex`・`flex-basis`・`flex-flow`等)も比較する。既知差分の分類は持たない。

0.8.0では次の7種類が差分になり、全てmizchi/css側の誤りだった。0.8.1で修正され、各最小例を「両者が仕様の値で一致する」回帰テストとして残している。

| 0.8.0の差分 | 0.8.0の挙動 |
| --- | --- |
| shorthandとlonghandの優先順位 | 別のkeyでcascadeし、source順に適用するため、後に書かれた低い詳細度・非importantの宣言が勝つ |
| overflowの計算値 | 片方の軸がscrollでもvisible/clipをauto/hiddenへ変換しない |
| 初期値と`inherit` | padding・gap・displayの初期値と、非継承プロパティの`inherit` |
| `column-gap: normal` | autoになる |
| `var()` | shorthand内のfallbackを失う。祖先の`--h: var(--g)`を子で再解決する |
| flex(0.8.1、0.8.2で修正) | `flex: 30px 2 0`等の順序・単位なし0、`flex-basis: content`、`flex-flow`の省略側 |
| border(0.8.2、0.8.3で修正) | style が none のときの幅を、style の宣言を当てたときだけ 0 にしていた(`border: 2px`、style のない `border-width`、順序の逆が幅を残す)。一括指定で省いた幅を 1.5px、省いた style を solid にしていた |

veriss側の`!important`無視、詳細度無視、順序反転、media無視、padding左右の入替、gapの消失を加えた変異は全て差分として検出する。`@layer`、container query、幾何、Z3は対象外。`gap: var(--missing)`等のguaranteed-invalid参照は両者とも`unset`として計算し、30,000ケースで比較対象外は0件。実行は`just css-oracle-check`、結果は[report.json](../evals/results/css-cascade-oracle/report.json)。未リリースのmizchi/cssを試す場合は、それへ接続したbuildを`CSS_ORACLE_JS`で指定する。接続は `moon.work` で行う(`moon.mod` はローカルのパスの依存を受け付けない): oracle の `moon.mod` と `computed_oracle` を別のディレクトリに写し、`moon work init` と `moon work use <写した oracle> <mizchi/css の checkout>` のあと、その oracle で `moon build --target js --release` する。初めての環境では、`pnpm build:oracle` の前に `moon update`(レジストリの索引を取る)が要る。

比べないもの: veriss が配置のために捨てた宣言(`$dropped`。inline の箱の overflow。overflow は両軸をまとめて)と、モデルにない宣言が当たる箱(`$unmodeled`。その箱の配置は Unknown)。

## 検査結果と前提

### 40px の箱を4つ並べる場合

折り返さず、重ならず、全てを親の中へ収めるなら、子の外側最小幅を `m`、gap を `g` として親の content 幅には `4m + 3g` を要求する。m=40px、gap=0 なら160px。親の border-box 幅にはさらに左右の padding/border を加える。子が content-box なら、その子の padding/border も各 m に加える。

```css
.row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)
                         minmax(0, 1fr) minmax(0, 1fr);
}
.cell { min-width: 40px; }
```

固定 px の CSS 最小幅を使って、子の使用幅を計算し、割当トラックに収まることを検査する。この例は親幅 `[100, 300]` に対して違反区間 `[100, 160)` を返し、160px以上の領域は通る。親の幅を自動で広げる変換はしない。CSS は小さい親の中でも子の min-width を守ってあふれることがあり、それを検査する。

160pxは必要条件であり、列の配分も検査する。例えば `20px 20px 20px 100px` は合計160pxでも、最初の3列へ40pxの子は収まらない。gap 8px・親 padding 12px・border 2px なら必要幅は `160 + 24 + 24 + 4 = 212px`。min-width は内容が収まることの証明ではないため、文字列には別途 content-size 契約を要求する。

media と container 条件は、到達可能な領域の共通部分で評価する。4列への切替を159pxにすると `[159,160)` が違反し、160pxで切り替える版は通る。高さ条件と幅条件の組み合わせにも同様に制約をかけ、同時に成立しない条件は除外する。未対応 CSS、解析上限、未知の内容を含む場合は unknown。Vite では layout オプションでこの pass を明示的に有効にする。未指定の build に保証を付与するものではない。

192構成の独立した下限和の oracle、96件のブラウザー計測を[回帰テスト](https://github.com/mizchi/isle/blob/HEAD/tests/layout-minimum.test.mjs)・[ブラウザー照合](https://github.com/mizchi/isle/blob/HEAD/e2e/layout-minimum.spec.mjs)に置く。[要約と実測](https://github.com/mizchi/isle/blob/HEAD/evals/results/layout-minimum/latest.json)・[完全な symbolic checks](https://github.com/mizchi/isle/blob/HEAD/evals/results/layout-minimum/full.json.gz)は固定境界、box-sizing と条件の組み合わせを含む。これは下記の数理モデルの検査であり、判定器の実装自体の健全性証明や任意の UI の無条件保証ではない。

### 結果の意味

- `verified`: 宣言した幅、または幅×高さの全実数入力について、対応する数理モデル内で指定した契約を満たした。
- `violated`: 契約違反の区間・義務、または禁止規則を検出した。
- `unknown`: 未対応の構造・CSS・情報不足・上限超過があり、全体を保証できない。既知部分の診断が併記されることもある。

CLI は verified のときだけ exit 0。入力エラー、コンパイルエラー、violated、unknown は非0にする。解析できない幾何の CSS や未知の selector / at-rule を、装飾だと推測して無視しない。reset を含む閉じた author cascade を渡すことは呼出し側の前提であり、host の全 CSS を自動収集したという保証ではない。

任意 font の glyph 幅・改行位置の自動推論、paint / ink overflow、画像、スクロールや layout の実時間、未宣言の scrollbar 寸法、browser の subpixel rounding はモデル外。非対応の幾何プロパティは unknown にする。実ブラウザとの完全同値性の証明でもない。

今回は静的な純粋制約の判定であり、既存 veri の時相モデルを増やして寸法を離散化する方法は採らない。有理数の領域判定、独立した1次元・2次元の bounded arithmetic oracle、browser での反例再現を組み合わせる。判定器そのものの形式的な健全性証明は未着手。既存の MoonBit / veri 92ケースは別の検査として維持する。

検証方法と結果は [両軸の評価記録](https://github.com/mizchi/isle/blob/HEAD/evals/reports/layout-axes.md)、[初段の横幅検査](https://github.com/mizchi/isle/blob/HEAD/evals/reports/layout.md)、記述・読解は [両軸の課題](https://github.com/mizchi/isle/blob/HEAD/evals/scenarios/layout-axes/brief.md)。参考: [Grid](https://www.w3.org/TR/css-grid-2/)、[Box sizing](https://www.w3.org/TR/css-sizing-3/)、[Overflow](https://www.w3.org/TR/css-overflow-3/)、[Media Queries](https://www.w3.org/TR/mediaqueries-4/)、[Container queries](https://www.w3.org/TR/css-conditional-5/#container-queries)、[Size containment](https://www.w3.org/TR/css-contain-2/#containment-size)。

## 宣言ごとの差分照合(`e2e/layout-differential.spec.mjs`)

grid、flex、block、縦の flex の小さなレイアウトに、よく使う宣言(margin、min/max、padding、border、flex、整列、位置、割合、calc、折り返し、gap など 50 個)を 1 つずつ当て、解析が verified と言った場合は、すべての箱の位置と大きさが Chromium と一致することを確かめる。解析が Unknown や violated と言った場合は照合しない。verified なのに位置や大きさが違えば、間違った成功(健全性の不具合)になる。

この照合で、幅を指定した flex item の `flex-grow`(`width: 50px; flex-grow: 2` の箱を 50px のままにしていた)と、縦の flex item の `min-height` が、モデルに反映されていないことが分かり、直した。flex item の主軸の大きさは、container が解いた大きさ(伸縮と min/max の後)を使う。

組み合わせを 10 のレイアウト(`repeat(auto-fill, minmax())`、fr の行、入れ子の grid、absolute、折り返す flex、割合の高さを追加)と約 100 の宣言に広げた照合で、さらに 3 つの間違った成功を直した。

- 折り返す flex の行分けが、max-width で縮める前の大きさを使っていた(180px の item に `max-width: 20px` を付けても次の行に送っていた)。行分けは、max で縮め、min で広げた後の仮の大きさを使う。
- block の container の `justify-items`(normal と stretch 以外)を無視していた。Chromium は子を寄せ、幅が auto の子を中身の幅に縮める(`justify-items: start` でも空の子は幅 0)。モデルにないので Unknown にした。
- grid の `align-content: center` / `end` の空きを、fr の行を 0 と数えて計算していた。fr の行が空きを取るので、行は動かない。空きは解いた後の行の大きさから計算する。

宣言を 2 つ重ねた照合(レイアウトごとに、決まった乱数で選んだ 120 組)で、さらに 2 つの間違った成功を直した。

- auto の margin で寄せる箱の位置を、min-width / max-width で変わる前の幅から計算していた(`width: 300px; min-width: 350px; margin-left: auto` の箱を 50px 左にずらしていた)。px の幅と px の上下限(border-box)なら、上下限で決まった幅から計算する。それ以外は Unknown にする。
- aspect-ratio で高さが決まる箱を、container が高さを決める場合(縦の flex で伸びる item、`align-self: stretch` を明示した grid item)にも比で計算していた。Chromium では container の大きさが勝つ。モデルにないので Unknown にした。

入れ子のレイアウト(flex の中の grid、grid の中の flex、3 段)を照合に加え、次を直した。

- 中身のある箱の aspect-ratio は、比の高さになる場合と中身の高さになる場合がある(grid item は 30px の中身で 30px、中身が 38px の flex container は比の 20px)。モデルは中身の高さにしていたので、Unknown にした。
- 縦の flex で中身の高さで決まる item に px の min-height がある場合(以前は Unknown): 基準は中身の高さ、最小は min-height(中身より小さくてもよい)の普通の item として解く。
- 高さが px の 1 行の flex row で stretch される item の min-height(以前は Unknown): 高さは行の高さと min-height の大きい方。行の高さが決まらない場合は Unknown のまま。

- 高さが決まらない flex row の item の min-height(以前は Unknown): 行の高さは、各 item の中身の高さを px の min-height まで上げたものの最大。stretch される item はその行の高さになる。
- min-height まで上げた grid や flex の container が、grid の area で寄せられている(`align-self: center` など)場合、中身の高さのまま寄せていた(間違った成功)。上げた高さで寄せる。

- 寄せられる(stretch されない)flex row の item の min-height(以前は Unknown): item の高さは中身の高さを min-height まで上げたもの。行の中での位置は、行の高さとその高さから決める。

- flex の main 軸で、空きが負のときの `justify-content: center` / `end` / `flex-end`(以前は Unknown): Chromium と同じく、同じ割合で寄せ、中身は始まりの側にもはみ出す(unsafe)。`space-around` / `space-evenly` は Unknown のまま。
- flex item の割合の高さは、container の確定した高さに対して解く(margin を引いた残りに対してではない。`height: 50%; margin-top: 10px` は 100px の row で 50px)。以前は 45px にしていた(間違った成功)。
- grid の中の absolute な箱で、top と bottom が auto の場合、grid の `align-items`(または自分の `align-self`)が static position を動かす(80px の grid で `align-items: flex-end` なら 20px の箱は 60px)。モデルにないので Unknown にした(以前は 0 に置いていた)。
- スクロールコンテナが containing block の absolute な箱(以前は Unknown): スクロール位置 0 の padding box に対して置き、中身と一緒にスクロールする。大きさは決まるので解析する。位置は中身と同じく、スクロール位置 0 で解くときだけ持つ。末尾にはみ出しても切り取られず、スクロールできる範囲が広がるだけなので `E_LAYOUT_ABSOLUTE_CLIPPED` にはしない(中身より先まで広げるときだけ `E_LAYOUT_ABSOLUTE_END`)。差分照合(`absscroll`)で、大きさが Chromium と一致することを確かめた。照合は `scrollIntent: 'css'` で解き、スクロールコンテナの中の箱は大きさだけを比べる。
- 位置を持つスクロールコンテナの中のテキストのコントラスト(以前は Unknown): テキストはスクロール位置で動くので位置を持たないが、そのスクロールコンテナで切り取られる。後ろに来うるのはスクロールコンテナに重なる箱だけなので、それがなければ祖先の背景で判定する。同じスクロールコンテナの中に塗られた箱がある場合は、位置が分からないので Unknown のまま。
- block の中身が inline の置換要素 1 つだけ(前後の空白は可)の場合(広告タグが入れる `display: inline` の iframe、img・video・canvas・embed・object)は、その要素だけの行として配置する(以前は `U_LAYOUT_INLINE`)。行の高さは親の strut で決まる。vertical-align: baseline では、要素の下に strut の baseline より下の部分(ディセンダーと half-leading)が空き、要素が strut の baseline より上の部分より低ければ、その差だけ下がる。strut が分かるのは次の場合だけ。親の `font-size: 0`(line-height が normal か数値):strut は空で、行は要素の高さと同じ(3 エンジン)。親の font 契約に `ascent`・`descent`(Chromium の丸めた px。`/text` が導く baseline と同じ値)を書いた場合:baseline は行の上端から A + floor((L − A − D) / 2) の位置(Chromium。Roboto 16px で line-height 10〜30px と 1.5 を測って一致)。Firefox・WebKit は丸めない寸法で置くので、`ua` がそれらなら Unknown。`vertical-align: top` / `bottom` で、行の高さ(px か数値 × px の line-height)が要素以下の場合:隙間なし。`text-align: center` / `right` は余りを左右に配る。それ以外(既定の line-height: normal の baseline など)は、理由(フォントのディセンダーの分の隙間が分からないこと)と直し方を添えて `U_LAYOUT_INLINE` のまま。文字や別の inline の箱と混ざる行も Unknown のまま。照合は `e2e/layout-inline-replaced.spec.mjs`。
  - 要素の高さが px でなくても、比から決まる場合は置く: auto の高さで、比(画像ファイルの大きさ、`aspect-ratio`)と px か %(親の内容の幅に対する)の幅を持つ要素。% の幅で viewport によって高さが変わる場合は、範囲での最小の高さが strut の baseline より上の部分以上なら下がらない(下回りうるなら Unknown)。% の高さは、親の高さが px(min / max の高さなし)なら親の内容の高さに対して解く。
- 同じ行に、置換要素を包むリンク 1 つだけ(バナーの `<div><a href><img></a></div>`。`a` でも `span` でもよい)の場合も、その画像だけの行として配置する(チェックリスト I28。以前は `its line layout is not modeled` の `U_LAYOUT_INLINE`)。リンクが行を変えないのは、リンクに文字がなく、子が置換要素 1 つだけ(前後の空白は可)で、padding・border・margin がすべて 0、`position: static`、`vertical-align: baseline`、フォント(family・size・line-height・style・weight)が親と同じ(リンクの strut が親の strut と同じ)ときだけ。画像は上と同じ規則で親の行に置く。画像の包含ブロックは親の block なので、% の幅はリンクの幅(リンクがその % で、画像はその 100%)、`max-width: 100%` はリンクの上限(リンクは画像の px の幅かファイルの幅で、画像はその 100%)、% の高さは親の px の高さに対して解く。リンクの箱は、画像の margin の箱の幅で行の高さ全体を占める(クリックできる範囲。ブラウザーの `getBoundingClientRect` はリンクのフォントの content area なので、照合するのは横の位置と幅だけ)。外れる形(リンクの padding・margin・border、別のフォントの大きさや line-height、`vertical-align`、`position: relative`、文字や 2 つ目の画像、リンクの中の箱、生成内容、% の `max-width` で 100% 以外)は理由を添えて Unknown のまま。高さが固定で `overflow: hidden` の親では、画像の下の strut の descent の分(Roboto 16px/20px で 5px)が親からはみ出すので `E_LAYOUT_TRACKS` になる(切れるのは空の行の部分。`W_LAYOUT_IMAGE_BASELINE_GAP` が理由を言う)。照合は `e2e/layout-inline-link-image.spec.mjs`(Chromium・Firefox・WebKit で画像の矩形、リンクの横の位置と幅、親の高さ、次の箱の位置。font 契約の baseline は Chromium)。
- px の `flex-basis` と px の `width` を両方持ち `min-width: auto` の flex の item(以前は `U_LAYOUT_FLEX`): 基準は basis、自動の最小幅は min(width(max-width で抑える), 中身の min-content 幅)(css-flexbox §4.5)。basis より大きい width では最小幅が基準を超えうるので、縮まない item でも中身を測り、測れなければ Unknown。照合は `e2e/layout-flex-automatic-minimum.spec.mjs`(3 ブラウザー)。
- `width: fit-content` / `min-content` / `max-content` の block(I18)は、自分の px の `min-width` / `max-width` があっても配置する(以前は Unknown): キーワードの幅に max-width、次に min-width を掛ける。column の flex の item と、inset が片方だけの absolute の箱の `width: fit-content` も扱う。照合は `e2e/layout-fit-content.spec.mjs`(3 ブラウザー)。
- block の唯一の中身の inline-level の箱(I22)は、`text-align: center` / `right` / `end` でも配置する(以前は `U_LAYOUT_INLINE`): 行の空きのその割合だけ動き、行より広い箱は行頭に寄せる(左右の margin がある箱は Unknown のまま)。block のテキスト 1 つを包む inline-block(`<div style="display:inline-block"><p>…</p></div>`)の baseline はそのテキストの最後の行。親の strut がテキストと同じフォントなら、余りが 0 でも行は箱の高さ。照合は `e2e/layout-inline-align.spec.mjs`(3 ブラウザー)。
- inline の行レイアウトそのもの(inline-block や inline の画像を block の中に並べる)は、行の高さが親のフォントの寸法(strut)と baseline で決まるので Unknown のまま。ただし、配置を解かなくても DOM と computed style だけで分かる定番の不具合は警告する。
  - `W_LAYOUT_INLINE_GAP`: 2 つ以上の inline-level の箱が、マークアップ上で空白を挟んで並ぶ。間に親のフォントの空白 1 文字分の隙間ができる(font-size: 0 や white-space で空白が消える場合は出さない)。直し方は display: flex と gap。
  - `W_LAYOUT_IMAGE_BASELINE_GAP`: block の中の inline の `<img>`(vertical-align: baseline)。文字の baseline に乗るので、親がディセンダーの分だけ画像より高くなり、下に数 px の隙間ができる。直し方は display: block か vertical-align: top。
    行を解いた画像(上の 2 項目)で、高さの決まった箱からはみ出すのがその空いたディセンダーだけのときは、中身が収まらないこととしては扱わず、結果で判定する(チェックリスト I41、`strutOverflow`): 箱が hidden / clip なら切れるのは空きだけなのでエラーにしない。visible なら何も描かれないが、行の終わりが囲むスクロールコンテナやページのスクロール範囲を伸ばすので、絶対配置のはみ出しと同じ判定(`overhang.mjs`)で、収まっていた容器やページをスクロールさせるところ、すでにある範囲を 24px より広げるところをその箱の `E_LAYOUT_TRACKS` にする。箱が auto / scroll なら、空きのせいで中身の収まる箱がスクロールするので `E_LAYOUT_TRACKS`。リンクに background・box-shadow・outline があるとき(リンクの内容領域がディセンダーまで描かれる)と list-item の marker があるときはエラーのまま。画像自身のはみ出しは従来どおりエラー。
  どちらも Chromium で、隙間が出る場合と警告が一致することを確かめた(`e2e/layout-cls-facts.spec.mjs`)。
- `W_CSS_MEDIA_GAP`: `max-width: M` と `min-width: m` で M < m ≤ M + 1(767px と 768px)の 2 つの規則が、同じ selector の同じ property を決めている。その間の幅にはどちらも当たらない。Media Queries 4 は幅を連続値として扱い、この隙間を注意している(range 構文 `width < 768px` には隙間がない)。ページの拡大縮小や小数の device pixel ratio で、CSS のビューポート幅が小数になりうる。ブラウザーでは測れていない(Chromium・Firefox・WebKit とも iframe のビューポート幅を整数に丸め、ここではブラウザーの拡大縮小を動かせなかった)。0.02px 以下の隙間(Bootstrap の 767.98px)はよく使われる回避策なので出さない。
- flex や grid の container の `text-overflow`: 省略記号は箱自身の行に付くが、flex や grid の container の文字は item(無名の item も)の中にあるので、何も起きない(Chromium で、付けても付けなくても画面が同じことを確かめた)。`W_LAYOUT_DECLARATION_INERT` で、文字を持つ item に付けるよう促す。
- display: inline の(置換要素でない)箱の `width`、`height`、min/max の大きさ、`margin-top` / `margin-bottom`、`aspect-ratio`、`transform`: 行の中を流れる箱には効かない(Chromium で、付けても付けなくても画面が同じことを確かめた。`transform` は CSS Transforms 1 §1 で、変形できるのは block レベルの箱と atomic inline の箱だけと決まっており、Chromium・Firefox・WebKit で画面が同じことを確かめた。`display: inline-block` にすると効く)。`W_LAYOUT_DECLARATION_INERT` で、大きさを付けるなら inline-block か block にするよう促す。
- grid や flex の item の `float`: item は浮かないので何も起きない(Chromium で、付けても付けなくても箱の位置と大きさが同じことを確かめた)ので、`W_LAYOUT_DECLARATION_INERT` でもそう報告する。checked layout は float をどこでも禁じる方針なので、`E_LAYOUT_FLOAT` はこれまでどおり出す。
- **`em` の長さと、flex の項目の `%` の幅**(以前は Unknown、チェックリスト D2): 箱の長さ(幅、高さ、min/max、margin、padding、inset、gap、flex-basis)の `em` は、要素のフォントサイズが px なら px に直す(`rem` を root のフォントサイズで直すのと同じ)。フォントサイズが px でなければ Unknown。`flex-basis: auto` で `%` の幅の flex の項目は、`%` の flex-basis と同じく容器の幅の割合として扱う。ただし縮まない項目か、`min-width` を書いた項目だけ(自動の最小サイズには指定した幅も効くので、それ以外は Unknown)。`vw` の幅の flex の項目は、flex の解き方が定数の大きさを前提にしているので Unknown のまま。3 つのブラウザーで、6 通りの配置の箱の位置と幅が 2/64px の範囲で一致することを確かめた(縮む項目では、ブラウザーが 1/64px に丸める分だけずれる)。
- **flex の項目の `calc()` と `vw` の幅**(以前は Unknown、チェックリスト D2): `width: calc(50% - 10px)`、`20vw`、`flex: 0 0 calc(25% + 5px)` のような、px・%・vw・vh の和の幅や basis は、`%` の basis と同じく容器の内容の幅に対する viewport の式として基準の大きさにする。縮まない項目と、伸びるだけの行で解く。`min()`・`max()`・`clamp()` は、どちらが選ばれるかで viewport の区間を分け、区間ごとに 1 つの式として解く。縮む項目の重み(内側の基準の大きさ × flex-shrink)が 1 つの幅の割合にならない場合は Unknown のまま。
- **伸ばされた flex・grid の項目の中の `%` の高さ**(以前は Unknown、チェックリスト D2): 高さを宣言した 1 行の row で伸ばされる項目、高さを宣言した column で伸び縮みする項目、grid の領域に伸ばされる項目は、高さが auto でも定まった高さなので、その子の `%` の高さはそれに対して解く(Chromium・Firefox・WebKit で測った)。`align-self: start` などで伸ばされない grid の項目・row の flex の項目の中では `%` は auto になる(3 つのブラウザーで測った)ので、`W_LAYOUT_DECLARATION_INERT` を出して auto として解く。
- **flex の column の `%` の高さ**(以前は Unknown、チェックリスト D2): 高さを宣言した(使われる内容の高さが定数の)column の中の項目の `height: 25%`、`flex: 0 0 10%`、`min-height: %` は、その高さに対する px に書き換えてから解く。高さが auto の column では Unknown のまま。
- **grid の `%` のトラックと gap**(以前は Unknown、チェックリスト D2): `grid-template-columns: 25% minmax(0, 1fr)`・`column-gap: 5%` は容器の内容の幅が、`grid-template-rows: 50% 1fr`・`row-gap: 10%` は宣言した高さ(min/max で詰めたあと)が 1 つの定数のとき、px に書き換えてから解く。幅が viewport で変わる容器や、高さが auto の容器(% の行は auto になる)では Unknown のまま。
- **block flow の中の `%` の高さ**(以前は Unknown、チェックリスト D2): 親が高さを宣言している(px、vh、calc など。`auto` でない)とき、子の `height: 50%` や `calc(50% - 10px)` は、親の内容の高さ(padding を除き、min/max で詰めたあとの使われる高さ)に対して解く。親の高さが `auto` のときは今までどおり(block の中の block では `auto` になって `W_LAYOUT_DECLARATION_INERT`、grid の項目として伸ばされる親の中などは Unknown)。
- **0 でない `position: relative` のオフセット**(以前は Unknown、チェックリスト D1): px の `top`・`left`・`bottom`・`right` は、その箱と中身(中の absolute の箱も)をずらし、兄弟は配置し直さない(`top` が `bottom` に、ltr では `left` が `right` に勝つ)。transform と違い、重なり順の文脈と fixed の包含ブロックは作らない。`%` のオフセットと、rtl の箱の横のオフセット(中身が箱の右端から鏡写しに置かれる)は Unknown のまま。3 つのブラウザーで、ltr と rtl(縦のオフセット)の箱の位置が一致すること、差分照合の `position: relative; top: 5px` が一致することを確かめた。
- **`revert-layer`**(以前は Unknown、チェックリスト C4): そのプロパティを、より前の層での値に戻す(CSS Cascade 5 §7.3)。層に入っていない規則は最後の暗黙の層なので、そこでの `revert-layer` は明示した層の値に戻る(最初は `revert` と同じと読み違えていた。3 つのブラウザーで測って直した)。前の層に値がなければ `revert`(UA の値)。一括指定は個別のプロパティに分かれる。`!important` の `revert-layer` と、カスタムプロパティの `revert-layer` は Unknown のまま。
- **入れ子の CSS**(CSS Nesting、以前は Unknown): 読み込む前に平らな規則に直す(`packages/veriss/src/layout/nesting.ts`)。`&` は親のセレクター、`&` のないセレクターは親からの相対(子孫、または先頭の結合子 `>`・`+`・`~`)。入れ子の `@media`・`@supports`・`@container` は、親のセレクターの規則を包む。入れ子の規則のあとの宣言は、そのあとに置く別の規則になる(書いた順を保つ)。`&` は `:is(親の並び)` なので、詳細度は並びの最大になる。並びの詳細度がすべて同じで、結合子を含む親なら `&` が先頭に 1 つだけある場合は、親ごとに書き下す。それ以外(詳細度の違う並び、`.x &` のように結合子を含む親のあとの `&`)は `:is(…)` のまま残す(チェックリスト C3。`.x &` は `.x :is(.a .b)` で、`.x .a .b` と書き下すと一致が狭くなる)。そのため `:is()`・`:where()`・`:not()` の中に結合子を書けるようにした(それぞれの選択肢を、結合子を含むセレクターとして丸ごと照合する)。疑似要素の中の入れ子と、条件付き規則以外の入れ子(`@starting-style` など)は Unknown。17 通りの組み合わせで、解析の高さが Chromium・Firefox・WebKit と一致することを確かめた(`e2e/layout-nesting.spec.mjs`)。
- `@scope`(以前は Unknown): `@scope (根) { … }` の中の規則は、根に一致する要素の子孫にだけ効く。詳細度が同じなら、根が近い宣言が勝ち、`@scope` の外の宣言は最も遠いものとして扱う(CSS Cascade 6 の scope proximity。ソースの順より先に比べるので、後ろに書いた同じ詳細度の宣言にも勝つ)。詳細度が高い宣言と `!important` は、これまでどおり先に勝つ。根のセレクターの詳細度は加えない。範囲の終わり(`to (…)`)に一致する根の子孫と、その中の要素は範囲から外す(終わりより外側の根から見ても同じ)。中の `:scope` は根そのもの(詳細度は疑似クラス 1 つ分)、`&` は `:where(:scope)`(詳細度 0。根のセレクターが `#x` でも 0 であることを 3 つのブラウザーで測った)で、`:scope > x`・`& > x`・`& x` は根の子・子孫に一致する(チェックリスト C2)。終わりの中で `:scope`・`&` を使うもの、`:scope`・`&` のあとに結合子が 2 つ以上続くもの、根を省いた `@scope`、入れ子の `@scope`、中の結合子を含むセレクター(`.card .k` など)、祖先が分からないコンポーネントの根での判定は Unknown のまま。範囲の終わりを含む 16 通りの組み合わせで、解析の高さが Chromium・Firefox・WebKit と一致することを確かめた(`e2e/layout-scope-rule.spec.mjs`)。
- `@property`(以前は Unknown): 登録したカスタムプロパティの `inherits` と `initial-value` を、`var()` が読む値に反映する。`inherits: false` のプロパティは、自分に設定がなければ親の値ではなく初期値を読む。`inherits: true` のものは、ルートで設定がなければ初期値を読む。`initial` は初期値、`inherits: false` での `unset` も初期値になる。計算時に無効になった値(値のない `var()`、循環)は、初期値ではなく値なしのまま(Chromium・Firefox・WebKit で測った)。`syntax` は `"*"` と、`<length>`・`<number>`・`<integer>`・`<percentage>`・`<length-percentage>`・`<color>` を扱う。型付きのものは、値と `initial-value` が計算しても変わらない形(px の長さ、数、% 、16 進の色)のときだけで、`em`・`var()`・`calc()` の値は宣言した要素で計算されるため Unknown のまま。記述子が欠けた規則と、条件付き規則の中の `@property` も Unknown。15 通りの組み合わせで、解析の高さがブラウザーと一致することを確かめた(`e2e/layout-property-rule.spec.mjs`)。
- **`pointer-events` の SVG 用の値**(以前は Unknown、#46): `all`・`visiblePainted`・`visibleFill`・`visibleStroke`・`visible`・`painted`・`fill`・`stroke` は、SVG でない要素では `auto` と同じに当たる(CSS UI 4 §5.2.2、SVG 2 §15.6)。宣言どおりの値で継承し、当たり判定(`E_A11Y_OCCLUDED`・`E_A11Y_POINTER_DISABLED` など)では `none` でない値として読むので、継承した `none` を取り戻す overlay(`pointer-events: all`)も判定できる。inline の svg に(継承でも)届いた場合は、svg のどの描画部分が当たるかをモデル化していないので Unknown のまま。`auto`・`none` 以外の未知の値も Unknown。
- `@supports`(以前は Unknown): 条件が、すべての対象ブラウザーが対応していると分かっている宣言とセレクター(`packages/veriss/src/layout/supports.ts` の表。`display: grid`、`gap`、`aspect-ratio`、`position: sticky`、`container-type`、`overflow: clip`、`100dvh`、`subgrid`、`selector(:has(a))` など)だけで決まるときは、真なら中の規則を適用し、偽(`not (display: grid)` など)なら読み飛ばす。`and`・`or`・`not` と入れ子を扱う。表にない機能や値を含んで決まらない条件と、`and` と `or` を括弧なしで混ぜた条件は Unknown のまま。表のすべての条件が Chromium・Firefox・WebKit の `CSS.supports()` と同じ答えになること、中の規則がブラウザーでも同じように効くことを確かめた(`e2e/layout-supports.spec.mjs`)。表を広げた(チェックリスト C1): 色(名前の一覧、16 進、`rgb()`・`hsl()`・`oklch()` などの数の引数、`color-mix()`)、論理プロパティ(`inset-inline`、`margin-block` など)、`contain`、`overscroll-behavior`、`scroll-snap-type`、`scrollbar-gutter`・`scrollbar-width`、`backdrop-filter`、`rotate`・`scale`、`min()`・`max()`・`clamp()`・`calc()`(試した形だけ)、`svw`・`cqi` などの単位、2 語の `display`、`field-sizing`、`anchor-name`、`view-transition-name`、transform の関数(引数の種類まで)など。セレクターは、疑似クラスと疑似要素がすべて対応済みの名前なら受け付ける。どのブラウザーも対応しない `grid-template-rows: masonry` と、接頭辞のない `line-clamp` は偽と決める。表は Playwright のブラウザーの版で確かめたもので、古いブラウザーでは違いうる。正しい値と壊した値(知らない語、崩した関数、重なったキーワード、入れ替えた軸)を混ぜた照合(`e2e/layout-supports-fuzz.spec.mjs`)で、表が決めた答えが 3 つのブラウザーの `CSS.supports()` と一致することを確かめた(この照合で、単位のない `rotate(45)` を真としていた誤りを見つけて直した)。
- `@starting-style` と `@namespace`(以前は Unknown): `@starting-style` は箱が現れるときのトランジションの開始値だけを決め、落ち着いたあとのレイアウトは変えない。中が描画だけの宣言(`opacity`、色、`transform`・`translate`・`rotate`・`scale`、`filter`、`box-shadow`、`visibility` など)なら読み飛ばす。配置を変える開始値(`height: 0` など)は、その箱がそのプロパティをトランジションする(`transition-property` が `all` かそのプロパティで、時間が 0 より大きい)なら、現れるときに開始値から落ち着いた値へ動くアニメーション(キーフレーム 2 つ、トランジションの easing)として、アニメーションのシフト検査(easing の極値と CLS の上限を含む)に通す。トランジションしないなら開始値は描かれないので、何も変えない。条件付き規則の中の `@starting-style` は Unknown。3 つのブラウザーで、箱が現れる間の毎フレームの位置と報告が一致することを確かめた(`e2e/layout-animation-easing.spec.mjs`)。接頭辞付きの `@namespace`(`@namespace svg url(...)`)は、その接頭辞を書いたセレクターにしか効かないので読み飛ばす。接頭辞のない既定の名前空間は、型セレクターと `*` の一致を変える。既定の名前空間が XHTML(`@namespace url(http://www.w3.org/1999/xhtml)`)なら、それらは HTML の要素にだけ一致するので、ページに SVG と MathML の要素がなければ何も変わらず、読み飛ばす(CSS と DOM の両方で決まる)。SVG・MathML の要素がある場合と、XHTML 以外の既定の名前空間は Unknown のまま。3 つのブラウザーで、HTML の要素だけのページでは箱が変わらず、SVG の要素には型セレクターが効かなくなることを確かめた。Chromium・Firefox・WebKit で、描画だけの開始値では後ろの箱が一度も動かず、`height` の開始値では動くことを、毎フレーム測って確かめた(`e2e/layout-cls-facts.spec.mjs`)。入れ子の CSS の中の `@starting-style` は、入れ子そのものが未対応なので Unknown。
- `@charset`・`@page`・`@view-transition`・`@counter-style`・`@font-palette-values`(以前は Unknown): 画面のレイアウトを変えないので、読み飛ばす。`@charset` は解析がすでに文字列として持っているバイトの文字コードを決めるだけ、`@page` は印刷などのページ媒体のページの箱にだけ効き、`@view-transition` は文書間の遷移にだけ効く。`@counter-style` はリストの marker の文字を決めるだけで、外側の marker は箱の横に描かれて何も配置しない(内側の marker はもともと Unknown)。幅の広い marker でも項目の箱が変わらないことも確かめた。`@font-palette-values` と `font-palette` プロパティは、カラーフォントの字形の色を決めるだけなので、同じく受け付ける。Chromium・Firefox・WebKit で、これらを足しても画面の箱の位置と大きさが変わらないことを確かめた(`e2e/layout-cls-facts.spec.mjs`)。
- `W_CSS_KEYFRAMES_MISSING`・`W_CSS_ANIMATION_NO_DURATION`・`W_CSS_VAR_INVALID`・`W_LAYOUT_MIN_ABOVE_MAX`・`W_CSS_MEDIA_NEVER`・`W_CSS_DUPLICATE_DECLARATION`・`W_CSS_TRANSITION_AUTO`・`W_CSS_PSEUDO_NO_CONTENT`・`W_CSS_TRANSITION_NO_DURATION`・`W_CSS_BORDER_NO_STYLE`・`W_CSS_STATE_UNREACHABLE`・`W_CSS_VISITED_IGNORED`・`W_CSS_MARKER_IGNORED`(チェックリスト F)、`W_A11Y_SUMMARY_INDICATOR`(チェックリスト G): ブラウザーが受け入れるのに何もしない CSS。`@keyframes` のないアニメーション名、長さのない(0s の)アニメーション、値も代わりもない `var()`(宣言が unset になる)、min より小さい max(大きさがいつも min になる)、どの viewport にも当たらない `@media`、同じ規則で 2 回書いたプロパティ(新しい値への代わりの書き方は除く)、auto や none と長さの間の transition(補間されず跳ぶ)、content のない `::before`・`::after`(作られない)、長さのない transition(一度に変わる)。配置が Unknown でも、style だけをたどって報告する。
- `W_LAYOUT_SCROLLBAR_SHIFT`(チェックリスト E1): コンポーネントのある状態ではページが viewport に収まり、別の状態では超える。通常のスクロールバーの環境(Windows、スクロールバーを常に表示する macOS)では、状態が変わるとページのスクロールバーが出たり消えたりして、ページの幅が狭まり中身がずれる。`html { scrollbar-gutter: stable }`(または `overflow-y: scroll`)で溝を保つ。解析の報告の `pageScroll` が `{fits, overflows, stable}` を持ち、adapter-core が状態を比べる。
- `W_LAYOUT_BALANCE_LINES`(チェックリスト E3): `text-wrap: balance` の箱に、長さの上限(`max-length`)のない動的な文字(アダプターが式を描いた `…`)がある。Chromium と Firefox は 6 行を超える段落を揃えない(WebKit は試した 17 行まで揃えた。3 つのブラウザーで、通常の折り返しでは最後の行が短くなる文字で測った)ので、値が長くなると揃わなくなる。決まった文字は、フォントがないと行数が分からないので報告しない。
- `W_CSS_IMPORT_IGNORED`: ほかの規則より後ろ、または `@media` などの中に書いた `@import`。`@import` が有効なのはシートの先頭(`@charset` と `@layer` 文のあと、ほかのどの規則よりも前)だけで、それ以外の位置ではブラウザーが無視し、読み込まない(CSS Cascade 5 §2)。無視されるので、解析は残りのシートで続ける(以前はどの位置でも Unknown だった)。先頭の `@import` は解析にない別のシートを読み込むので、Unknown のまま。Chromium・Firefox・WebKit で、先頭の `@import` は読み込まれ、後ろと `@media` の中のものは読み込まれないことを確かめた(`e2e/layout-cls-facts.spec.mjs`)。
- `W_CSS_KEYFRAME_IMPORTANT`: `@keyframes` の中の宣言に `!important` が付いている。キーフレームでは `!important` の宣言は無効で、ブラウザーはその宣言だけを無視する(CSS Animations 1 §3)。アニメーションはもともと通常の宣言より強いので、`!important` は要らない。無視される宣言は、点滅とアニメーションのレイアウトシフトの検査でもフレームの値に数えない(以前は数えていた)。Chromium・Firefox・WebKit で、`!important` の付いた高さは変わらず、同じフレームのほかの宣言は効くことを確かめた(`e2e/layout-cls-facts.spec.mjs`)。
- `W_CSS_FONT_NO_GENERIC`: 文字を含む箱の `font-family` が総称ファミリー(`sans-serif`、`serif`、`monospace`、`system-ui`、`ui-*`、`cursive`、`fantasy`、`math`、`emoji`、`fangsong`)で終わらない。挙げたフォントがどれも使えない(入っていない、Web フォントの読み込みに失敗した、まだ読み込み中)と、ブラウザーは近い種類のフォントではなく既定のフォント(`font-family` を指定しない場合と同じ。Chromium と Firefox では多くの環境で Times New Roman などの serif)で描く。祖先から継いだ値は祖先の宣言で報告し、宣言ごとに 1 回だけ報告する。`var()` を使った値と `inherit` などのキーワードは対象外。あると分かっているファミリーも報告しない。lint に渡したフォントファイル(CLI の `--font`、解析の option では `knownFonts` にファミリー名を並べる)と、`src` がすべて `data:` URL の `@font-face`(埋め込みなので読み込みに失敗しない)である。Chromium・Firefox・WebKit で、存在しないファミリーだけの文字が `font-family` なしと同じ幅になり、`monospace` を足すと monospace の幅になることを確かめた(`e2e/layout-cls-facts.spec.mjs`)。
- `W_CSS_TRANSITION_DISPLAY`: `transition`(または `transition-property`)に `display` を含み、`allow-discrete` がない。display は `transition-behavior: allow-discrete` がないと遷移しないので、箱はすぐ消える(フェードアウトが途中で切れる)。Chromium で、allow-discrete がなければ `display: none` がすぐ効き、あれば遷移の間は残ることを確かめた。
- `W_LAYOUT_SCROLL_NEVER`: block の流れの中で、高さが auto で max-height もない箱の `overflow-y: auto` / `scroll`。箱は中身に合わせて伸びるので縦にはスクロールせず、ページのほうがスクロールする(Chromium で scrollHeight と clientHeight が等しいことを確かめた)。高さの決まった縦の flex や grid の中では縮んでスクロールするので出さない。
- 高さが auto の block の親の中の、割合の高さ(`height: 100%` など。以前は Unknown): 親の高さが中身で決まるので、割合の高さは auto になる(CSS 2.2 §10.5。Chromium で、付けても付けなくても配置が同じことを確かめた)。`W_LAYOUT_DECLARATION_INERT` として報告し、auto として解析する。親が grid や flex の item として stretch される場合は高さが決まるので、ここでは扱わない(Unknown のまま)。
- 幅が auto で max-width もない block の左右の auto margin(`margin: 0 auto` など): 箱は横いっぱいに広がるので margin は 0 になり、中央に寄らない(Chromium で、付けても付けなくても配置が同じことを確かめた)。`W_LAYOUT_DECLARATION_INERT` で、width か max-width を付けるよう促す。画像やフォームの部品は自分の幅を持つので中央に寄る(出さない)。
- fr の列を持つ grid の `justify-content`、高さが px で fr の行を持つ grid の `align-content`(start と stretch 以外): fr の track が空きを全部取るので、配る空きがない(Chromium で、付けても付けなくても配置が同じことを確かめた)。`W_LAYOUT_DECLARATION_INERT` で報告する。
- 折り返さない横並びの flex で、上限なく伸びる item(`flex-grow` > 0、max-width なし)があるときの `justify-content`: その item が空きを全部取るので、配る空きがない(Chromium で確かめた)。container の `W_LAYOUT_DECLARATION_INERT` として報告する。
- `grid-column` の負の線番号(以前は Unknown): 明示した grid の終わりから数える(`-1` は最後の線なので、`1 / -1` はすべての列にまたがる)。列について解析し、差分照合で Chromium と一致することを確かめた。始まりと終わりが入れ替わる指定(`-1 / 1`)は Unknown のまま。
- `grid-row` の負の線番号: `grid-template-rows` が行を並べている場合は、その終わりから数える(`1 / -1` は明示したすべての行)。行が明示されていない場合は Unknown のまま。差分照合で 3 つのブラウザーと一致することを確かめた。
- 行だけを指定した grid item(`grid-row: 2` だけ。以前は Unknown): Grid §8.5 のとおり、行と列の両方が決まった item の次に、その行の中で重ならない最初の列(同じ段階で先に置いた item より後ろ)に置き、そのあと残りの item を自動で置く。その行の明示した列に入りきらない場合は、暗黙の列が足されるので Unknown。差分照合で 3 つのブラウザーと一致することを確かめた。
- `grid-auto-flow: dense` / `row dense`(以前は Unknown): 自動で置く item ごとに grid の始まりから探し、入る最初の穴に置く(Grid §8.5 の dense)。差分照合で 3 つのブラウザーと一致することを確かめた。行だけを指定した item も、dense ではその行の始まりから探す(以前は先に置いた item より後ろに置いていて、ブラウザーと違った)。
- 配置の照合(`e2e/layout-grid-placement.spec.mjs`): 生成した grid(sparse と dense、行と列、1 つの流れにつき 3000 個)で `place()` の位置をブラウザーと比べる。Chromium は次の行へ進むときに、今の行を覆う item のうち最初に終わるものの終わりまで飛ぶ近道があり、まれに Grid §8.5 なら入る空きのセルを飛ばす(実測: Chromium 159。生成した grid の約 0.02%)。`grid-cursor.ts` がこの探索を写し、仕様の位置と違う grid は Unknown にする。
- `grid-auto-flow: column` / `column dense`(以前は Unknown): `grid-template-rows` が行を並べる場合、Grid §8.5 の軸を入れ替えて配置する。両方の線を指定した item、列だけ指定した item(その列の cursor から)、残りの item の順に置く。残りは列ごとに上から下へ埋める。行だけ指定した item は cursor の行を動かす。dense では item ごとに grid の始まりから探す。差分照合(固定幅の 2 列の layout)で 3 つのブラウザーと一致することを確かめた。行が明示されていない場合と、暗黙の列や明示した行の外の行ができる場合は Unknown のまま。
- `translate`・`rotate`・`scale` のプロパティ(以前は Unknown): CSS Transforms 2 §6 の順(translate、rotate、scale、そのあと `transform`)に合成した 1 つの transform として扱う。値ごとの対応は `transform` と同じ(px と % の移動、正の拡大、90° 単位の回転。角度は deg・turn・grad・rad で、`.25turn` のように整数部を省いた数も受け付ける。rad は 0 以外では 90° 単位にならない(π は無理数)ので、任意の角度の回転として扱う。指数表記になるほど小さい角度は Unknown。ほかの角度の回転は accessibility の検査でだけ扱い、移動と拡大と組み合わせてもよい。合成した写像の外接矩形を、箱が覆うかもしれない範囲にする(半分の幅は |L11|·w/2 + |L12|·h/2、高さは |L21|·w/2 + |L22|·h/2 を外側に丸め、中心は移動の分だけずらす。`em`・`rem` の移動は Unknown。3 つのブラウザーで、無作為な 40 通りのうち描かれた範囲が次のボタンに重なるすべてで、解析が覆いなしと言い切らないことを確かめた))。奥行きのない 3D の書き方は 2D と同じに扱う(平らな箱は z = 0 なので、z の移動が 0 なら何も変えず、z の倍率は効かず、z 軸まわりの回転は 2D の回転): `translateZ(0)`(GPU 合成のためによく書く)、`translate3d(x, y, 0)`、`scale3d(x, y, z)`、`scaleZ()`、`rotateZ()`、`rotate3d(0, 0, n, a)`、`translate: x y 0`、`scale: x y z`、`rotate: z a` と `rotate: 0 0 n a`。`translateZ(0)` でも transform は none でないので、重なり順の文脈と fixed の包含ブロックは作る。0 でない z の移動、x・y 軸まわりの回転、`perspective()` は、`perspective` で見た目が変わるので Unknown のまま。3 つのブラウザーで、親に `perspective` があってもなくても、2D の書き方と同じ位置に描かれることを確かめた。3 つのブラウザーで、60 通りの無作為な組み合わせが、合成した transform と同じ位置に描かれることを確かめた(`e2e/layout-individual-transforms.spec.mjs`)。display: inline の箱では `transform` と同じく効かない宣言として報告する。
- `transform-origin`(以前は中心以外は Unknown): 原点 O のまわりの写像 `O + A(p − O) + t` は、中心 C のまわりの写像に、移動 `(I − A)(O − C)` を足したものと同じなので、そう直して扱う。O − C は px の部分と、箱の幅と高さの割合の部分(`%` と `left`・`center`・`right`・`top`・`bottom`)に分けて移動に入れる。任意の角度の回転と組み合わせた場合も、同じ式を浮動小数で当てる。z の 0 でない値と `em` の長さは Unknown。3 つのブラウザーで、無作為な 40 通りの原点と 90° 単位の回転・拡大で、原点の書き方と、計算した移動を足した書き方が同じ位置に描かれることを確かめた。
