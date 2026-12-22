# コンポーネントの CSS×DOM lint

`tools/css-lint.mjs` は、静的な CSS×DOM 検査をコンポーネント用の linter として動かします。対象は Svelte、Vue SFC、React（JSX/TSX）で、React は StyleX、Linaria、plain className に対応します。テンプレートの分岐を状態として展開し、各状態をビューポートの範囲で検査します。検出ごとに、ソースの行、その検出が出る状態、直し方を出力します。

```bash
node tools/css-lint.mjs --viewport 320-1280 src/**/*.svelte src/**/*.vue src/**/*.tsx
```

```
Wide.vue:4  error    E_LAYOUT_ITEM_SIZE  .bar.wide requires 480px but receives 400px on inline axis at viewport 400px × 690px  [compact=false]
    fix: give the box room (a flexible track, max-width: 100%, min-width: 0) or let it shrink
StylexCard.jsx:15  error    E_LAYOUT_PAGE_OVERFLOW  .sx-1a0nljt reaches past the viewport, so the page scrolls horizontally  [wide=true, open=true]
    fix: keep the box inside the viewport width
Card.vue:25  warning  W_CSS_SELECTOR_UNMATCHED  .empty.active matches no element of the template (no element has class .empty)
Card.vue  info     ASSUMPTION  v-for is checked at 0, 2 items, all items taking the same branch choices
```

1 行は `ファイル:行  重大度  コード  メッセージ  [状態]` で、コンパイラが列を返す指摘(下の `E_ADAPTER_COMPILE`)は `ファイル:行:列` です
(`--format json` では `column`)。error が 1 件でもあれば終了コードは 1 です。引数の誤りは終了コード 2 で、何も検査しません。知らない
オプションもその一つで、いちばん近い既知のオプションを示します(`css-lint: unknown option --image; did you mean --images?`)。
以前は知らない `--xxx` が次の引数を値として黙って取っていました。値を取るオプションに値がないとき(最後の `--css` など)も 2 です。

npm では、Svelte・Vue・Solid・Linaria の検査を CLI 付きの package として配っています。オプションと出力は `css-lint` と同じです
(実装は `veriss-adapter-core/cli` の `runLint` 一つ)。

```bash
npm install -D veriss-svelte veriss-vue veriss-solid veriss-linaria
npx veriss-svelte --viewport 320-1280 src/**/*.svelte
npx veriss-linaria --viewport 320-1280 src/**/*.tsx   # .js / .jsx / .ts / .tsx。Linaria の css`` と styled.tag``(veriss-react)
npx veriss-vue --viewport 320-1280 src/**/*.vue       # Vue 3 SFC
npx veriss-solid --viewport 320-1280 src/**/*.tsx     # Solid の JSX
npx veriss-tsrx --viewport 320-1280 src/**/*.tsrx     # TSRX(Solid target の出力を veriss-solid で読む)
```

導入の手順(インストール、出力の読み方、package.json と CI、指摘から構造を直す方法)は [導入ガイド](guide/README.md) に、壊れた例と直した例の組は
[`examples/svelte/`](../examples/svelte/)、[`examples/vue/`](../examples/vue/)、[`examples/linaria/`](../examples/linaria/)、[`examples/solid/`](../examples/solid/)、[`examples/tsrx/`](../examples/tsrx/) にあります。

## オプション

| オプション | 既定 | 意味 |
|---|---|---|
| `--viewport 320-1280` | `320-1280` | 検査する幅の範囲（`--height 480-900` で高さの範囲） |
| `--page-css <file>` | box-sizing と margin のリセット(html と body は block flow) | コンポーネントを置くページの CSS。何度でも指定でき、指定した順につながる(reset と、親が子に与える場所) |
| `--css <file>` | なし | plain className の React コンポーネントに当てる stylesheet |
| `--profile recommended\|strict\|all` | `recommended` | ルールセット(下の「ルールセット」) |
| `--each-counts 0,2` | `0,2` | `{#each}` / `v-for` / `.map()` の要素数 |
| `--no-assume-text` | 仮定あり | テキストを 1 行 24px と仮定せず、Unknown のままにする |
| `--font Family=file.ttf` | なし | 繰り返し指定できる。CSS の計算後のフォントがこの family になるテキストは、仮定の大きさの代わりに、フォントファイルから幅と改行を測る(`auto` の列や、中身で大きさの決まる flex の item を判定できるようになる)。測れないもの(px でない font-size、`line-height: normal`、letter-spacing、斜体)は仮定のまま。測った数は info に出す |
| `--default-font-size 16` | `16` | ブラウザーの既定のフォントサイズ(px)。html が px のフォントサイズを指定しないとき、`rem`(と html の `%`/`em`/`medium`)をこの値で解決する。仮定として info に出す。`none` で解決せず Unknown にする |
| `--default-colors light\|none` | `light` | ページが dark の color-scheme を宣言しないとき、light の preference では UA の既定の色(白い canvas に黒い文字)を仮定し、color を指定しないテキストのコントラストを検査する(Chromium で測った)。仮定として info に出す。dark の preference では Chromium が canvas を #121212 にするので仮定しない。`none` で Unknown のままにする |
| `--images <file.json>` | なし | 画像ファイルの自然な大きさ(`{"/logo.png": {"width": 120, "height": 30}}`)。`height: auto` の img の高さなどを、読み込むファイルの比で決める |
| `--trust-image-attributes` | なし | `--images` にないファイルの img の `width` / `height` 属性を、ファイルの大きさとみなす(読み込み前の配置を検査する)。仮定として info に出す。付けないと、その比で大きさが決まる img(`height: auto` など)は検査しない(`U_LAYOUT_IMAGE`、#55)。幅記述子のある `srcset` の img はファイルが決まらないので、これだけが効く |
| `--compose` | なし | 相対パスで import した子コンポーネント(Vue の `.vue`)を、タグの位置に展開して親と一緒に検査する。CSS は Vue と同じく scope する(子の root には親の scoped な規則が class を通して当たり、子の中には当たらない)。子の要素の指摘は子のタグの行に、子のファイルと行を添えて出す。状態の数が子の分だけ増え、検査に時間がかかる([ADR 0022](adr/0022-component-composition.md)) |
| `--format text\|json` | `text` | 出力形式 |
| `--resets none,modern-normalize,…\|all` | なし | UA × reset の枝ごとに検査する(下の「reset の行列」)。`--ua` を UA の軸にし、省くと chromium・firefox・webkit の 3 つ(`webkit-macos` などのプラットフォームの profile も枝にできる: `webkit-macos:none`)。`--page-css` の既定はなし(reset がページの初期条件になる) |
| `--sample N --seed S` | なし | `--resets` と一緒に: 枝から seed で決まる N 個だけを検査する |

## コンパイルできないコンポーネント(`E_ADAPTER_COMPILE`)

フレームワークのコンパイラが拒否するコンポーネントはビルドできないので、その位置の error になります。checker は止まらず、残りの
ファイルも検査します。たとえば Svelte 5 は `<p>` の中の `<div>` を拒否します(HTML の解析器は `<div>` の前で `<p>` を閉じるため):

```
src/broken/ArticleMeta.svelte:5:1  error    E_ADAPTER_COMPILE  the component does not compile (element_invalid_closing_tag_autoclosed): `</p>` attempted to close element that was already automatically closed by `<div>` (cannot nest `<div>` inside `<p>`); nothing else in it was checked
    fix: a <p> holds phrasing content only (text, <span>, <a>, <strong>, <img>…), so the HTML parser closes it before the <div>: make the <p> a <div> container, or make the <div> inside it a <span>
```

- Svelte: `svelte/compiler` のすべての `CompileError`。コード(`element_invalid_closing_tag_autoclosed`、`js_parse_error` など)と
  メッセージは Svelte のもの。「cannot nest `<X>` inside `<Y>`」には内容モデルの直し方を出し、ほかは汎用の直し方を出す。
- React(Linaria・StyleX を含む): Babel の構文エラー。import した module の中のものは、その module のファイルと位置で出す。
  Linaria の `css` のテンプレートの CSS が読めないとき(閉じていないブロックなど)は、styled-components の `U_STYLED_CSS` と同じく
  Unknown(`U_LINARIA_CSS`)にし、そのクラスの規則なしで検査を続ける。
- Vue: SFC の解析エラー(閉じていないタグなど)と `<script setup>` の構文エラー。以前は解析エラーは info(`U_VUE_PARSE`)で、
  `<script setup>` の構文エラーは黙って無視していた。今はどちらも error。Vue の解析器は立ち直るので、立ち直ったテンプレートは
  続けて検査する。
- パーサーが立ち直れないとき(Svelte と React)は、メッセージの最後に「nothing else in it was checked」と付き、そのファイルの
  ほかの検査はしない。
- API では、adapter はコンパイラの例外を投げず、`compileErrors`(`{code?, message, line, column, file?}`)を持つ結果を返す
  (`veriss-adapter-core` の `notCompiled`)。`lint` がそれを `E_ADAPTER_COMPILE` にする。
- コンパイルの誤りではない例外(checker の不具合)は、そのファイルについての `W_LINT_ANALYSIS_FAILED`(warning)になり、残りの
  ファイルは検査を続ける。状態ごとの解析の例外も同じコードの warning になる。どちらも checker の不具合なので、コンポーネントを添えて
  報告してください。

## ブラウザーごとの UA スタイル(`--ua`)

フォームの部品の UA スタイル(ボタンや入力欄の padding・border・margin など)は、ブラウザーごとに違います([CSS ベースライン](css-baseline.md))。`--ua webkit` は、そのブラウザーの値から解析します。`chromium`・`firefox`・`webkit` はプラットフォームに依らない profile で、Linux と macOS で違う値(WebKit の入力欄・textarea・ボタンの padding、コントロールのフォント)は持たず、それに依る配置は Unknown(`U_LAYOUT_BROWSER`、両方の値を名指す)になります。1 つのプラットフォームの値で解析するときは `--ua webkit-macos`(`webkit-linux`、`firefox-macos`、`firefox-linux`)。macOS の WebKit の入力欄と textarea の padding はフォントの大きさで変わるので、`webkit-macos` でも、作者がフォントの大きさか `appearance: none` を書いた欄の padding は書くまで Unknown です。`--ua chromium,firefox,webkit` は、それぞれの値で解析して結果をまとめ、一部のブラウザーでだけ成り立つ指摘には「(in chromium, webkit; not in firefox)」のようにブラウザーを添えます。たとえば、幅 100px のボタンの「Publish now」は、Chromium と WebKit(padding 6px)でははみ出し、Firefox(4px)では収まります。各ブラウザーで描いた結果と一致することを確かめました(`e2e/layout-ua-profiles.spec.mjs`)。

その差を打ち消す最小の reset は、`--suggest-reset chromium,firefox,webkit` で出せます(プラットフォームで違う値も打ち消す。値を残す `--ua` には、その値を知っている profile が要る: `--suggest-reset webkit-linux,webkit-macos --ua webkit-macos`)。

## reset の行列(`--resets`)

よく使われる reset(normalize.css、modern-normalize、sanitize.css、Josh Comeau の reset、Tailwind Preflight、destyle.css)のどれを先に読み込んでも成り立つかは、`--resets` で調べられます([UA × reset の行列](reset-matrix.md))。各 reset をページの CSS の前に置き、`--ua` の UA(省くと 3 つすべて)ごとに検査して、指摘を「すべての枝で出るもの」と「一部の枝だけで出るもの」に分けます。一部の枝のものは、それが出る枝を覆ういちばん小さい UA × reset の組で示し(`only in firefox × none, normalize`)、解析が決まらなかった枝を「not decided in …」と理由付きで名指しします。決まらなかった枝は、指摘が出なかった枝に数えません。reset のスタイルシートそのものについての指摘(コンポーネントのどの要素にも当たらない reset のセレクタなど)は出しません。どれかの枝で error があれば終了コードは 1 です。`--format json` は、枝ごとの status とメッセージ(`branches`)、`holdsEverywhere`、`onlyIn`(`in` / `absent` / `undecided` / `summary`)、`unknownBranches` をファイルごとに出します。`--sample 5 --seed 1` で枝の一部だけを検査します(同じ seed なら同じ枝)。

```bash
node tools/css-lint.mjs --resets all Note.svelte
node tools/css-lint.mjs --resets none,modern-normalize,tailwind-preflight --ua firefox,webkit Note.svelte
```

`--resets` があるときは、`--page-css` の既定(`*{box-sizing:border-box;margin:0}`)を置きません。reset がページの初期条件で、既定の CSS はその違いを消してしまうからです。ページに固有の CSS があれば `--page-css` で渡します(reset の後に置かれる)。

## ルールセット

`recommended` には、Chromium e2e または差分 fuzz harness で静的な判定とブラウザーの実測が一致すると確かめたルールだけを入れています。一覧と直し方は `packages/adapter-core/src/lint.mjs` の `recommended` にあります。

- **error**：ブラウザーで実際に壊れるもの。はみ出し（`E_LAYOUT_ITEM_SIZE`、`E_LAYOUT_PAGE_OVERFLOW`、`E_LAYOUT_TRACKS`、`E_LAYOUT_CONTENT`）、画像の領域未確保、名前のないコントロール、コントラスト不足、覆われたコントロール、小さすぎるターゲット、フォーカス表示の消失。
- **warning**：バグの可能性が高いもの。効かない宣言、inset のない sticky、`100vw` とスクロールバー、固定 line-height、固定高さのテキスト、RTL での物理方向、セレクタとテンプレートの不一致など。
- **info**：検査しなかったもの（Unknown）と、置いた仮定。Unknown を合格として扱うことはありません。
- 親子の構造の検査は下の「親子の構造と `strict`」と [content-model.md](content-model.md)。
- spec 層: WAI-ARIA / HTML の仕様違反のうち、マークアップだけで決まり描画には現れないもの(role の必須属性の欠落、不正な ARIA 属性・値、存在しない id への参照、id の重複、role の親子関係、入れ子の操作要素、ul/dl の子、th の scope など。一覧は `specRules`)。描画からは確かめられないので、recommended の error とは分けて warning にし、`tier: 'spec'` を付ける。メッセージは「spec:」で始まる。
- 同じルールの略記と longhand の衝突は、コンポーネントの CSS では warning(`W_CSS_SHORTHAND_CONFLICT`)にし、レイアウトも解析する(同じルールの中では後の宣言が勝ち、結果は決まる)。`shorthandConflicts: 'error'` を渡すと error(`E_CSS_SHORTHAND_CONFLICT`)になり、その状態のレイアウトは解析しないので「not checked」(`U_LAYOUT_NOT_ANALYZED`)として示す。
- recommended に含まれないルールの検出も、info として残す(「outside the recommended rules」)。解析が中に入らなかった箱(grid でも flex でもない container の `E_LAYOUT_CONTAINER`)は、「not checked」として、その箱と中身が検査されていないことを示す。検出が黙って消えることはない。
- ページ全体についてのルール(h1、main ランドマーク、スキップリンク、ランドマーク外のテキスト)は、コンポーネントには当てはまらないので出さない(API の `page: true` で出す)。

一つの原因は一件にまとめる。tracks や大きさのはみ出しの中で、ページの外へ出る箱は、いちばん外の検出に「(also: N boxes inside it reach past the viewport)」として足す。固定バーがテキストの一部を隠す `E_A11Y_FIXED_HIDES_PART` があるときは、同じテキストの `E_A11Y_TEXT_START_OBSCURED` は出さない。寸法は小数の px で出す。

`--profile all` にすると、エンジンの全診断を出します。

### 親子の構造と `strict`

親子の構造(HTML の内容モデルと ARIA の所有)の検査の一覧と実測は [content-model.md](content-model.md) にあります。

- `recommended` に入るもの: HTML の解析が書いた構造を組み替えるもの(`W_HTML_RESTRUCTURED`。表の外の `<td>`、`li` の中の `li` など。
  Vue・React のテンプレートでも、書いたままのマークアップから探して行を出す)と、置き場所でブラウザーの扱いが変わるもの
  (`W_HTML_SUMMARY_OUTSIDE`、`W_HTML_LEGEND_OUTSIDE`、`W_HTML_LABEL_EXTRA_CONTROL`)。どれも 3 つのブラウザーで照合した警告で、
  直し方(`fix`)に書くべき構造を出す。
- `--profile strict`(API では `lint(result, {profile: 'strict'})`)は、`recommended` に、内容モデルだけが禁じるもの
  (`W_HTML_CONTENT_MODEL`: `<button>` や `<span>` の中の `<div>`、`header` の中の `header`、`select` の外の `option` など)を警告として足す。
  ブラウザーは書いたとおりに保って描くので、描画で確かめた `recommended` には入れず(`recommended` では「outside the recommended rules」の
  info として残る)、ベストプラクティスとして直したいときに選ぶ。`recommended` の error と warning は変えない(`strict` は
  `recommended` の上位集合で、同じコードの重さも直し方も同じ)。新しい profile にしたのは、`recommended` の約束(ブラウザーで照合した
  ルールだけ)を崩さずに、照合できない規則を選べるようにするため。
- コンポーネントの根の要素の親は呼び出し側の要素なので、根の `<li>`、行のコンポーネントの根の `<tr>` などは警告にせず、
  「not checked」の info にする(`page: true` では報告する)。

## 作者が書く制約(`data-veriss` と `@veriss`)

要素についての制約は、1 つの文法で書き、`style` と同じく 2 か所のどちらにも書ける。要素の属性 `data-veriss` に宣言の並びを書くか、
CSS の `@veriss` ルールにセレクターと同じ宣言を書く。

```svelte
<h3 class="title" data-veriss="max-length: 40; lines: 1">{title}</h3>

<style>
  @veriss .title { max-length: 40; chars: "0123456789"; lines: 1 }
</style>
```

| 名前 | 値 | 意味 |
|---|---|---|
| `max-length` | 1〜1024 の整数 | 動的なテキストの最大文字数(下の「テキストの期待」) |
| `chars` | 引用符で囲んだ文字列 | その文字集合(既定は印字可能な ASCII) |
| `lines` | 正の整数 | `1` は 1 行に収まるはず。2 以上は下の「行数(`lines: N`)」 |
| `host` | `fill`、`fit`、`fill <min>px <max>px` | コンポーネントの根に書く。ページがその根をどう置くか(下の「置かれ方」) |
| `items` | 件数 `N` か範囲 `<min>..<max>`(0〜1024) | 一覧を包む要素の `data-veriss` にだけ書く。中身が 1 つの `{#each}`(Vue は `v-for` の要素、React は `.map()`)のとき、その範囲のすべての件数を展開して調べる(書かなければ `eachCounts` の件数だけを調べ、残りは前提)。template の制約で CSS からは見えないので、`@veriss` に書くと `E_CONTRACT_SYNTAX`。中身が 1 つの一覧でない要素に書いても `E_CONTRACT_SYNTAX` |
| `noshift` | 名前 | 状態の間でその要素の箱が変わらない(下の「レイアウトシフトの契約」) |
| `noshift-on` | 条件の名前(空白区切り) | `noshift` で比べる状態の組を、その条件だけが違う組に絞る |
| `skeleton` | `outlet` か `placeholder` | `veriss/skeleton` の outlet と、塗るプレースホルダー([spa-skeleton.md](spa-skeleton.md)) |
| `text` | `free` | `veriss/critical` で、そのテキストはどんな長さにもなりうる([critical-css.md](critical-css.md)) |
| `a11y-equivalent` | 同じ働きの操作対象の id | SC 2.5.8 の equivalent 例外([layout-checking.md](layout-checking.md)) |
| `a11y-essential` | 理由(引用符で囲む) | SC 2.5.8 の essential 例外 |

- `items` から `a11y-essential` までの 7 つは `data-veriss` 属性にだけ書く。adapter や runtime などが要素の属性だけを読むので、`@veriss` に書くと `E_CONTRACT_SYNTAX`。
- veriss 0.3 までの属性(`data-text-max-length`、`data-text-chars`、`data-text-one-line`、`data-text-free`、`data-noshift`、`data-noshift-on`、`data-skeleton`、`data-skeleton-outlet`、`data-a11y-equivalent`、`data-a11y-essential`)は読まない。書かれていれば、置き換える `data-veriss` の宣言を示して `E_CONTRACT_SYNTAX` にする(黙って無視すると、検査したように見えて検査しない)。
- 制約はどの幅でもどの状態でも成り立つものなので、`@veriss` を `@media` などの条件付きのルールや `@layer`、`@scope` の中に書くこと、
  セレクターに状態(`:hover`)や擬似要素を書くことは、`E_CONTRACT_SYNTAX`(error)になる。知らない名前、受け付けない値も同じ。
  読めない制約を捨てると、検査していないテキストが検査したように見えるため。
- 1 つの要素に複数の場所(`data-veriss`、`@veriss`、下の `data-text-*`)が違う値を与えると `E_CONTRACT_CONFLICT`(error)。
  カスケードはしない。同じ値なら問題ない。
- どの状態でもどの要素も選ばない `@veriss` は `W_CONTRACT_UNMATCHED`。
- ブラウザーは知らない at-rule をブロックごと無視するが、Svelte は `@veriss` を scope せずにそのまま出力の CSS に出す。ビルドでは
  `veriss-svelte` の `verissPreprocess()` を preprocess に加えると取り除ける。CSS の文字列からは `stripVerissRules`(`veriss`)。

### 行数(`lines: N`)

`max-length` の付いた動的なテキストが折り返すとき、`lines: N` は、その長さ以下のどの文字列も N 行以内に収まることを約束する。
フォントファイル(`--font`)で測り、`overflow-wrap: anywhere` で行を前から詰めるテキスト(`text-wrap: balance` / `pretty`、
`hyphens: auto`、`word-break` がないもの)だけを扱う。それ以外は Unknown(`U_LAYOUT_TEXT_LINES`)。幅ごとに次のどれかになる。

- **成り立つ**: 行を前から詰めるので、各行は、次に続くものが入らなかったところで終わる。c 文字の文字列ならどれでも入る幅では、
  続く 2 行は切れ目と合わせて c + 1 文字以上を持ち、k 行には ⌊k/2⌋(c + 1) + (k mod 2) 文字以上が要る。k = N + 1 のときにこれが
  `max-length` を超える幅では、どの文字列も N + 1 行にならない。
- **違反**(`E_LAYOUT_TEXT_LINES`): その長さの文字列で、実際に N 行を超えるものがある(フォントファイルで行を数える)。試す文字列は、
  いちばん幅のある文字を並べたものと、その文字で作った 1 文字の語と c − 1 文字の語を空白で交互に並べたもの(行を前から詰めると
  いちばん無駄の出る形)。メッセージにその文字列を出す。
- **Unknown**: 上の上界が締まっていない幅。

テキストの高さは 1 行から N 行のどれかなので、決まるのは `min-height`(か `height`)が N 行分あるときだけ。後ろの箱が行数で
動かない書き方でもある。足りなければ Unknown。

```svelte
<h3 class="title" data-veriss="max-length: 32; lines: 3">{title}</h3>
<style>.title { min-height: 75.6px; font-size: 18px; line-height: 1.4; overflow-wrap: anywhere; }</style>
```

Roboto の 18px で 32 文字なら、内容の幅 242.4px 未満は違反、265.2px 以上で 3 行以内が成り立つ。Chromium で、違反の区間で例の文字列が
N 行を超えることと、成り立つ幅で 1800 の文字列(乱数の文字、乱数の語、その幅の c に合わせた敵対的な形)が N 行を超えないことを
確かめた(`e2e/layout-text-lines-bound.spec.mjs`。対照として、同じ作り方の文字列が違反の区間では N 行を超える)。WebKit でも同じ区間が成り立った。
Firefox では、違反の区間の端で例の文字列が N 行に収まることがある(行の折り返しの丸めが違う)。`ua` で Firefox を選ぶと、
証明を Firefox の文字幅の上界でやり直し(成り立つ幅は 0.2〜0.4px 広がる)、違反の区間は Unknown にする。この形で 3 ブラウザーとも照合した。

### 置かれ方(`host`)

コンポーネントは、どこに置かれるかで判定できるかが変わる。既定では block の body に置き、viewport の幅を埋めるものとして解析する。

- `host: fill`: 割り当てられた幅を埋める(既定と同じ。ページの CSS が body を flex などにしていても block に戻す)。
- `host: fill 280px 640px`: 割り当てられる幅が 280px〜640px。viewport の範囲の代わりに、この範囲を解析する。grid の列やカードの枠に
  置くコンポーネント向け。CSS が viewport に依存する(`@media`、`vw` などの単位、`position: fixed`)と、置き場所の幅と viewport の幅が
  別のものになり、扱えないので Unknown(`U_LAYOUT_HOST`)。
- `host: fit`: flex の行に置き、中身の幅になる(ボタン、タグ)。inline-level の根(`inline-flex` のボタン)を block の中に単独で置く形は
  判定できない(`U_LAYOUT_INLINE`)が、置かれ方を `fit` と書けば判定できる。

`host` は根の要素にだけ書ける(ほかの要素では `E_CONTRACT_SYNTAX`)。状態によって根の `host` が違うと `E_CONTRACT_CONFLICT`。
解析は、各状態の根の `host` を読んでから、その置かれ方で解析し直す。置かれ方は仮定として info に出す。
`examples/safe-subset/svelte/` の例を、宣言した置かれ方で 3 ブラウザーに描き、解析が決めた箱の幅と高さが一致することを確かめた
(`e2e/layout-safe-subset.spec.mjs`)。

## テキストの期待(`--font` と組み合わせる)

`data-veriss` か `@veriss` に書く。

- `lines: 1`: その要素のテキストは 1 行に収まるはず(CSS が折り返しを許していても)。収まらない幅で `E_LAYOUT_CONTENT` を出す。
- `max-length: 12`: 動的なテキスト(`{name}` など、adapter は「…」として描画する)の最大文字数。その長さ以下のどの文字列でも収まるかを、最悪の幅で検査する。文字集合は `chars: '…'` で指定する(既定は印字可能な ASCII)。折り返し位置は決まらないので、`white-space: nowrap` か `lines: 1` が要る(なければ仮定のまま)。
- props の型が文字列・数値リテラルの union なら(`status: 'Active' | 'Pending review'`)、その props のテキストは型の値のどれかである。adapter は値ごとに状態を作り、そのテキストを測る。`{#if status === 'Active'}` のような比較は、選んだ値と矛盾しない状態だけを残す。React は props の引数の型(型リテラル、ローカルの type / interface)、Svelte は `let { … }: Props = $props()`、Vue は `defineProps<Props>()`(`<script setup lang="ts">`)を読む。省略可能な props(`status?:`)は渡されないことがあるので、これまでどおり測らない。既定値は実際の値と違いうるので使わない。
- 既定値のある props(`let { label = 'Save changes' } = $props()`、`({ label = '…' })`、Vue の `withDefaults` と `default`)は、呼び出し側が渡さないときに既定値を描くので、既定値の状態を 1 つ加えて測る(ほかの値の状態は、これまでどおり「…」)。
- フォントファイルで測れないテキスト(ファイルにない文字を含む、など)は、黙って「収まると仮定」にしない。理由を付けて `U_TEXT_NOT_MEASURED` の Unknown にする(コンポーネントの status も unknown)。
- `font-size: medium`(ページの既定。`font: inherit` で受け継いだものを含む)のテキストも、解析が前提にする既定の文字サイズ(16px、文字 200% の解析では 32px)で測る。
- 属性のない動的なテキストは測らない(実際の文字列が分からないため)。
- `--font` を渡すと、既定のフォントサイズを 2 倍(32px)にした状態も解析する(SC 1.4.4 のテキストの 200% 拡大)。rem・em・%・キーワードのフォントサイズはそれに従って大きくなり、測り直される。1 倍では起きず 2 倍でだけ起きるはみ出しや切り取りを `E_A11Y_TEXT_RESIZE` として出す(`--text-resize off` で外す)。Chromium の照合では、CDP で既定のフォントサイズを 32px にしたときにはみ出す場合とちょうど一致した。
- テキスト入力欄の `placeholder` も、入力欄のフォントで測る。入力欄の内容の箱より広い幅では、末尾が切れて見えないので `W_A11Y_PLACEHOLDER_CLIPPED`(警告)を出す(Chromium の描画と照合した)。

```svelte
<span class="name" data-veriss="lines: 1; max-length: 20">{user.name}</span>
```

## Linaria

`css`` ` と `styled.tag`` ` のテンプレートの補間は、Linaria のビルド(wyw-in-js)と同じように、モジュールの中で静的に決まるものを評価する。モジュールの `const` の文字列・数値、`const` のオブジェクトのメンバー(`${theme.colors.accent}`)、ほかの `css`` ` のクラス(クラス名そのもの。セレクタでは `.${row}` と書く)、styled のコンポーネント(`.クラス`)。props の関数や import した値は Unknown にする。`react-adapter/fixtures/LinariaSettings.jsx` は、Svelte の `Settings.svelte` と同じ検査(隠れたチェックボックス、コントロールのフォント、効かない grid-column、スクロールコンテナの中の sticky)を、実際の Linaria のビルドと react-dom/server の描画で Chromium と照合する(`e2e/layout-react.spec.mjs`)。

className のテンプレートリテラルは、補間が空白で区切られていれば(`` `${bar} ${active ? on : ''} wide` ``)、それぞれのクラスの並びとして展開する。`` `btn-${size}` `` のように文字とつながった補間はクラス名を作るので Unknown にする。

## CSS Modules

React と Solid のコンポーネントが import する `*.module.css`(`resolveModule` で、なければコンポーネントのファイルの隣をディスクから)
と、Vue の `<style module>` を読む。モジュールのクラスと `@keyframes` の名前はそのモジュールのもので、`cm-<モジュール名>-<クラス名>` に置き換えて解析し、
報告ではモジュールに書いた名前(`.list`)に戻す。`styles.card`、`styles['title-big']`、`styles[props.tone]`(literal union の props は
状態ごと)、`cx(styles.a, cond && styles.b)`、Solid の `classList={{ [styles.open]: cond }}` がそのクラスになる。

- モジュールのすべてのルール(CSS のネストを含む)を解析に入れ、セレクタの検査(`W_CSS_SELECTOR_UNMATCHED`、
  `W_CSS_SELECTOR_RELATION`)を `.module.css` のファイルと行で報告する。どの要素にも当たらないクラスのルール、テンプレートの
  親子関係と合わない結合子(`.list > .item` で `.item` が `li` の中にある)が分かる。
- モジュールにないクラスを読む(`styles.itme`)と `E_CSS_MODULE_CLASS`(error)。要素にはそのモジュールのクラスが付かない。
- `composes: a`、`composes: a from './other.module.css'`、`composes: a from global` は、そのクラスの export に加わる。
- モジュールのクラスはコンポーネントのもの(スコープの `owned`)。モジュールのクラスのない compound だけのルール(`p {}`)は
  `E_SCOPE_GLOBAL`、`:global(.dark) .panel` は `E_SCOPE_ESCAPE`。
- 同じファイルのほかのコンポーネントなど、解析するコンポーネントの外でモジュールのクラスを読んでいれば、そのクラスのルールが
  このコンポーネントの何にも当たらなくても `W_CSS_SELECTOR_UNMATCHED` にしない。ほかのファイルが読むクラスは分からないので、
  モジュールを複数のファイルで共有すると、ほかのファイルのクラスのルールが報告される。
- Unknown(`U_CSS_MODULES`): `@value`、`@layer`、id セレクタ(bundler がスコープする)、括弧のない `:global` / `:local`、
  エスケープしたクラス名(これらを含むモジュールでは、ないクラスを読んでも `E_CSS_MODULE_CLASS` にせず Unknown)、解決できないモジュール、
  静的に決まらないキー(`styles[name]`)、ダッシュを含むクラスの camelCase での参照(`styles.boxWide` と `.box-wide`。
  bundler の `localsConvention` で変わる)。`.module.scss` などは読まない(import しても CSS Modules として扱わない)。
- Vue: `<style module>` はテンプレートの `$style`、`<style module="name">` は `name` で読む。`:class` の `$style.card`、
  `$style['title-big']`、配列、三項演算子、`{ [$style.dark]: dark }` がそのクラスになり、モジュールのルールは SFC の行で報告する。
  `<script setup>` の最上位の `const s = useCssModule()`(`useCssModule('name')`)は、テンプレートの `s.x` を同じモジュールとして読む。
  それ以外の `useCssModule()`(`let`、関数の中、名前が文字列リテラルでない、通常の `<script>` の `setup()`)、名前に合う
  `<style module>` がないもの、`<style module scoped>`、`lang="scss"` などのモジュールは `U_VUE_CSS_MODULE`(Unknown)。

## コンポーネントのスコープ

Svelte、Vue、Linaria、styled-components のコンポーネントでは、セレクタと、セレクタが前提にする親子関係を、そのコンポーネントの中で閉じたものとして扱う。どの要素にどのスタイルが当たるかがコンポーネントの定義だけから決まり、置かれる場所や子のコンポーネントの中身に左右されず、コンポーネントの CSS がコンポーネントの外の要素(ページ、親、兄弟、子のコンポーネント、children)に当たらないようにするためである(外向きの保証。ページの CSS がコンポーネントの要素に当たるかは見ない)。次の 4 つを error にする(recommended に含む)。

| コード | 対象 | 内容 |
|---|---|---|
| `E_SCOPE_GLOBAL` | Vue の通常の `<style>`、ページ全体に効くコンポーネントの CSS | セレクタのどの compound にも、そのコンポーネントが生成するクラス(Linaria・styled-components・CSS Modules のクラス)がない(`li`、`.list`、`*`、`.list > li`、`:root`)。ページのどこの要素にも当たる。`<style scoped>`、CSS-in-JS のクラスにするか、コンポーネントのクラスを通して選ぶ。scoped と通常の `<style>` を併用したコンポーネントでは、通常の `<style>` のセレクタだけを見る。 |
| `E_SCOPE_ESCAPE` | Svelte の `:global(…)`、Vue の `:deep()` / `:slotted()` / `:global()`、Linaria と CSS Modules の `:global(…)`、styled-components の `createGlobalStyle`(描いたところ) | コンポーネントの外(ページ、親、子のコンポーネント)の要素を選ぶ。スタイルはその要素を描くコンポーネントに書き、文脈はカスタムプロパティか props で渡す。 |
| `E_SCOPE_OUTSIDE` | Vue の scoped と通常の `<style>`、Linaria | 結合子の左側(祖先や兄弟)が、どの状態でもコンポーネントのどの要素にも当たらない(`.theme-dark .card`、Linaria の `.x &`)。ルールが置かれる場所に依存している。どれかの状態で自分の要素に付くクラス(`class:open` など)なら閉じているので報告しない。 |
| `E_SCOPE_REACHES` | Linaria と styled-components | スタイルを当てる要素が、そのコンポーネントの持つクラスで固定されておらず、結合子の起点の下(`>` なら直下、子孫結合子なら中全体、`+` `~` なら同じ親)に子のコンポーネント、slot、`{children}`、`{@html}` / `v-html` がある。例えば `ul` の Linaria クラスに `& > li` と書き、`li` は `<Item>` が描く場合。その `li` のスタイルは `Item` に書く。 |

Svelte はセレクタのすべての compound をスコープするので、コンポーネントの外の祖先は当たらない(未使用のセレクタで、Svelte のコンパイラと `W_CSS_SELECTOR_*` が報告する)。`E_SCOPE_OUTSIDE` にはしない。Vue の scoped はスタイルを当てる要素だけをスコープするので、祖先はコンポーネントの外の要素にも当たる。StyleX はセレクタを持たない。外部のスタイルシート(`--css`)はページの CSS として扱い、検査の対象にしない。

adapter は、子のコンポーネントなどの境界を、状態のマークアップに `<!--isle-boundary:component Item-->` のようなコメントとして残す。veriss の `scope` オプション(`{mode: 'scoped' | 'global', ancestors?: 'scoped', owned?: [...], firstLine?, lastLine?}`)が、これと解析した木を照合する。

## レイアウトシフトの契約(`noshift`)

親子の配置についての契約も、コンポーネントの定義として書く。コンポーネントは、自分の要素に `data-veriss="noshift: 名前"` を付けて、その要素の箱(位置と大きさ)が状態の間で変わらないことを宣言する。adapter が展開した状態どうしを、検査する viewport の全区間で比べる。

- `noshift-on: open loading`: その条件(props の名前、`.map` / `v-for` / `{#each}` のリスト)だけが違う状態どうしを比べる。省略すると、すべての状態の組を比べる。
- 要素がない状態は比べない(条件付きの要素がないことはシフトではない)。
- `E_LAYOUT_NOSHIFT`(error): 要素が動くか大きさが変わる。反例の幅と、上・左・幅・高さのどれがいくつからいくつに変わるかを示す。Chromium で 2 つの状態を描いて比べ、判定が一致することを確かめた(`e2e/layout-svelte.spec.mjs`)。
- `U_LAYOUT_NOSHIFT`: どちらかの状態で箱が決まらない(その状態が Unknown か、検査する幅の一部しか分からない)。成功にはしない。
- `E_SCOPE_CONTRACT`(error): 子のコンポーネントのタグに `noshift` を付けた。その要素は子のコンポーネントのものなので、子の中で宣言するか、このコンポーネントの要素で包んで、その要素に付ける。

## 要素と並ぶテキスト(匿名の flex / grid item)

flex や grid の容器で、テキストが button や div、文字のない span(アイコン)と並んでいる(`<span class="tag">design<button …></button></span>`、`<a><span class="icon"></span>Inbox</a>`)と、テキストの並びは匿名の item になる。匿名の item は、その位置にある無指定の span と同じに並ぶ(blockify され、親の文字の指定を継承し、`flex: 0 1 auto`、`min-width: auto`)。そこで解析では、テキストの並びを印を付けた span で包み、ほかのテキストと同じくフォントで測る。button などの位置が Chromium と一致することを確かめた(`e2e/layout-svelte.spec.mjs`。測った文字幅は上限なので、1/64px 単位の差が並ぶ数だけ積み重なりうる)。

包んだ span に当たりうるセレクタ(`*`、`span`、`:first-child` などの構造の擬似クラス、`+` / `~`)が CSS にあるときは包まない。そのときは、これまでどおり Unknown(`U_LAYOUT_STRUCTURE`)。block の流れの中のテキストと要素(インラインの組版)も Unknown のまま。子がどれも文字を持つ phrasing(`Posted <strong>today</strong>`)なら、これまでどおり 1 つのテキストとして測る。

## 状態とソース行

- 状態はテンプレートの分岐で決まります。Svelte の `{#if}` / `class:`、Vue の `v-if` / `v-show` / `:class`、JSX の `&&` / 三項演算子 / `cx()` / `stylex.props()` が分岐になります。同じ要素が複数のクラスの組み合わせで出す検出は 1 件にまとめ、状態の表示（`[compact=false]` など）にはすべての状態に共通する条件だけを出します。
- adapter に `sourceLines: true` を渡すと、各要素に `data-veriss-src-line` が付きます。lint は検出したボックスのパスをたどってその行を報告します。行がたどれないときは、最初のクラス名が出てくる行を代わりに使います。

## 扱えるマークアップ

コンポーネントでよく使う書き方を、Chromium と照合したうえで扱う。

- inline の `<svg>` のアイコン。`width`/`height`/`viewBox` が寸法になり、`<title>` と `aria-label` が名前になり、`fill`/`stroke` がアイコンの色になる。React の `strokeWidth` などは属性名に変換する。
- アイコンとラベルを子に持つ grid / flex のボタン。
- `grid-template-areas` と `grid-area`。
- `repeat(auto-fill | auto-fit, minmax(…, 1fr))` のカードの grid。
- `<picture>` の source、`srcset`/`sizes`、`iframe`。
- grid item と flex の行の item の px margin。幅を指定した grid item の `margin: 0 auto`。
- block の子だけを持つ `display: block` の container(block flow)と、`max-width` + `margin: 0 auto` のラッパー。
- 既定の appearance のボタン(`button` と type が button / submit / reset の `input`)。UA の padding(1px 6px)、border(2px)、`display: inline-block`、`box-sizing: border-box` と、色(ライトでは #efefef の上に黒、ダークでは #6b6b6b の上に白。author が `color` / `background-color` を書かない限り親から継がない)をモデル化した。`appearance: none` と同じ箱になる(測った)。
- 日付と時刻の入力欄(date、time、datetime-local、month、week)は、テキストの入力欄と同じ箱になる(Chromium で測った)。
- 伸び縮みしない flex item のパーセントの basis(`flex: 0 0 100%` のカルーセルの slide)。1 行の flex の行で、container の内容の幅の割合になる。折り返す container では Unknown。
- `flex: 1`(0% の basis)の item の自動の最小は、中身の min-content。
- ページは上端と(ltr では)左端より前へはスクロールできない。そこより前に置かれた in-flow のテキストやフォーカスできる箱は見えないので `E_A11Y_PAGE_START_UNREACHABLE`(error)を出す。よくある原因は、`body { height: 100vh; display: flex; justify-content: center }` でビューポートより高い中身を中央に寄せること。absolute で意図的に外へ出した箱(スキップリンクなど)は対象外。Chromium で、ビューポートの大きさごとに一致を確かめた。
- 負の z-index の層は、属する重なりの文脈の背景のすぐ上、その文脈の中の箱(背景も)の下に描かれる。文脈と層の間の箱に不透明な背景があると、層の中のテキストは見えないので `E_A11Y_BEHIND_BACKGROUND`(error)を出す(html の背景は canvas。html に背景がなければ body の背景も canvas なので除く)。Chromium で、赤い文字が画面に出るかどうかと一致することを確かめた。直し方は、その箱に `isolation: isolate`(または `position: relative; z-index: 0`)を付けること。
- 何も描かない箱(opacity 0、または背景・枠・文字・画像のない箱)が、見えている操作部品の上でクリックを受けるときは `E_A11Y_INVISIBLE_BLOCKER`(error)を出し、その組は `E_A11Y_OCCLUDED` としては出さない。透明なリンクでも、fixed かページに対して張られたもの(広告のクリック乗っ取り)はこのコード。自分のカードに張られた stretched link の `::after` は `E_A11Y_OCCLUDED` のまま。透明な全面の click-catcher や opacity 0 の iframe が典型で、利用者には部品が見えているのにクリックが届かない。直し方は、その箱に `pointer-events: none` を付けるか、何も見せない間は `display: none` にすること。Chromium で、部品の中央の `elementFromPoint` が報告した箱で、その箱が何も描かないことを確かめた(`e2e/layout-accessibility.spec.mjs`)。
- ページの操作部品を覆い切る層(広告のオーバーレイ、閉じるボタンのないモーダル)に、見えて操作できる部品(フォーカスを受けるか role があり、何かを描き、`pointer-events` が none でない)が中にも上にもないときは、層に `E_A11Y_CLICK_TRAP`(error)を出す。覆われた部品と、出口の候補ごとに出口にならない理由(何も描かない、opacity 0、`cursor: pointer` だけでフォーカスも role もない、など)を示す。層が描く iframe を含むなら出口がその中にありうるので `U_A11Y_CLICK_TRAP`(検査していない)。fixed の層の下の流れの中の部品は、スクロールで層の下から抜けられるなら数えない。数えるのは、層が viewport 全体を覆う場合、ページがスクロールしない場合(html の `overflow` が両方の軸で `hidden` / `clip` で body は visible、または中身が viewport より低い)、いちばん下までスクロールしても部品が層の下に残る場合(スクロールの範囲が、部品の上端と層の上端の差より小さい)。直し方は、名前のある `<button>` の閉じるボタンを層の中か上に置くこと。出口の候補が何も描かない理由が、ブラウザーが捨てた `background-image`(`url()` のない URL など、`W_CSS_IMAGE_INVALID`)なら、それも示す。閉じるボタンの上に透明なリンク(同じ広告の全面リンク)があればクリックはリンクに届くので出口にならず、理由に「覆われている(何も描かない)」と書く。ページの部品が `inert` で、見えている層(`role="dialog"` の広告など)に出口がないときも `E_A11Y_CLICK_TRAP`。`overflow: hidden` の層(広告の枠)の中の iframe や閉じるボタンは、スクロール位置 0 の配置で判定する(hidden の箱は利用者がスクロールできない)。そこで祖先の `overflow: hidden` / `clip` に切り取られて見えない閉じるボタンは出口にならない(一部でも見えるなら、その区間は出口)。
- スクロールコンテナ(overflow が hidden・auto・scroll)の中のテキストや操作部品を、その外の箱(コンテナを抜け出る fixed の箱も含む)が覆いうるときは `U_A11Y_SCROLLED_COVER`(検査していない)を出す。overflow: clip の箱の中のテキストも同じ。
  - 操作部品は、スクロール位置 0 の配置で覆われていれば `E_A11Y_OCCLUDED`(error、「initial scroll position」と書く)を出し、ほかの位置は Unknown に残す。スクロールの止め方としてよくある `html, body { overflow: hidden }` で、body の中の操作部品に下から出るシート(fixed)が重なる場合がこれ。overflow: clip の箱の中は位置が決まるので、そのまま判定する。どちらも、祖先の箱が切り取って見えない部分は覆われたとは数えない。Chromium・Firefox・WebKit で、elementFromPoint と、ホイールと PageDown でスクロールしないことを確かめた(`e2e/layout-accessibility.spec.mjs`)。
  - そのうえで、スクロール位置 0 の配置からスクロールの範囲全体を考える。縦にスクロールすると中身は上へ動き、いちばん下までスクロールすると中身の終わり(最後の箱の下端とスクロールコンテナの padding-bottom)がスクロールポートの下端に来る。中身の最後の箱が、そこでもまだ外の不透明な箱(リストに重ねた操作バーなど)に覆われるなら、どのスクロール位置でも見えないので `E_A11Y_SCROLL_END_COVERED`(error)を出す。中身がスクロールポートより短くてスクロールしない場合は、位置 0 で覆われていれば同じ。Chromium で、いちばん下までスクロールしても最後の項目が覆われたままになる場合と一致することを確かめた(`e2e/layout-accessibility.spec.mjs`)。直し方は、覆う箱の高さ以上の padding-bottom をスクロールコンテナに付けること。 横のスクロールも同じに扱う(カルーセルの右端の矢印が、右端までスクロールしても最後のリンクを覆う場合。直し方は padding-inline-end)。どちらの軸でも、中身がもう一方の軸にはみ出す(そちらにもスクロールする)場合は、そのスクロールで覆いの下から出られるので報告しない。 一部だけ覆う場合として、最後の箱のテキストの 1 行目の書き出しが、スクロールポートの下端まで届く覆い(角の丸いボタンなど)の下に、いちばん下までスクロールしても残るなら、どのスクロール位置でも書き出しが読めないので、同じコードに `part: 'text-start'` を付けて出す(Chromium で一致を確かめた)。 最後の箱でなくても、スクロールポートの端まで届く覆いについて、スクロール位置 0 で箱の始まりが覆いの始まり以降にあり、箱の始まりから後ろの中身(すべての箱の終わりと padding)が覆いの幅(高さ)に収まるなら、いちばん下までスクロールしても、それより前の位置でも覆われたままなので、`part: 'within'` を付けて出す(最後の 2 項目が 48px のバーの下に残るなど。Chromium で項目ごとに一致を確かめた)。
  - スクロールは中身を始まりの向きへは戻せない(位置は 0 以上)。スクロール位置 0 で、スクロールコンテナの上端(ltr では左端も)より前にはみ出した中身は、どうスクロールしても見えないので `E_A11Y_SCROLL_START_UNREACHABLE`(error)を出す。よくある原因は、あふれる中身を `justify-content: center` / `flex-end` で寄せること。Chromium はあふれても同じ割合で寄せる(240px の縦並びを 200px の中で中央に寄せると、最初の項目は上端より 20px 上から始まり、scrollHeight にも入らない)。直し方は `safe center` か auto margin。中央や末尾に寄せたスクロールコンテナがあるときは、スクロール位置 0 の配置を求めて検査する。 grid の `align-content: center` / `end` と、横にスクロールする row の `justify-content: center` / `flex-end`(左端より前)も、Chromium と一致することを確かめた。
- `type="range"` のスライダー(Chromium で測った: content-box、UA の padding と border はなく margin が 2px、作者の大きさをそのまま使う、grid item で幅が auto なら伸びる)。
- 位置指定された祖先(または初期の containing block)より背の高い absolute の箱(ドロップダウン)は、block 方向の大きさを error にしない。fixed でビューポートより高い箱は error。
- 中身がテキストだけの、1 列(`minmax(0, 1fr)`)の grid の container は、block のテキストの葉として扱う(Chromium で照合した)。
- grid item の justify-self(と grid の justify-items)の start、center、end。px の幅の item と、幅が auto のテキストの葉(fit-content の幅)を、area の空きの割合だけずらす。Chromium と同じく、はみ出す場合もずらす(unsafe)。
- `rem` の margin、padding、幅、gap(既定のフォントサイズの仮定のもとで px に直す)。
- フォームの部品(button、input、select、textarea)は、ページの font-size だけでなく font-family・font-weight・line-height・letter-spacing も継承しない(Chromium では Arial、textarea は monospace)。祖先が font-family か font-size を指定しているのに部品が UA のフォントのままなら `W_LAYOUT_CONTROL_FONT` を出す。部品の中のテキストは、`font: inherit` を付けるまで測らない(1 行と仮定し、高さには計算した line-height を使う)。
- 既定の appearance のテキスト入力欄(text 系の input と textarea)。padding と border を 4 辺とも指定していれば、`appearance: none` でなくても同じ箱になる(測った)。UA の `display: inline-block`、`box-sizing: content-box`(search は border-box)、最小寸法 0 もモデル化した。 幅が auto でも、grid の項目として伸ばされるもの、flex の行の項目で `flex-basis` が px かつ `min-width` が auto でないもの(`flex: 1 1 120px; min-width: 0`)は、固有の幅を使わないので検査する(Chromium と照合した)。
- grid item の block 軸の自己整列(`align-items` / `align-self` の start、center、end と、その flex-*/self-* の別名)。item は自分の高さを保ち、area の空きのその割合だけずれる(Chromium と照合した)。baseline は Unknown。
- h1–h6 と th のテキストは、UA の `font-weight: bold`(700)として測る。strong/b は親に対する `bolder` なので、author が太さを書くまで Unknown。
- 子が 1 つの block container(`<li><a>…</a></li>`)は、子が `display: inline` のときだけテキストの葉として扱う。`nav > a { display: block }` の a は block の子になる。
- `border-collapse: collapse` の表。表、行グループ、行、セルのどこにも枠線がなければ、`border-spacing: 0` の分離モデルと同じ箱になる(Chromium と照合した)。セルの枠線がすべて同じ幅の solid の px で、表の枠線が同じく一様な solid の px か無いときは、共有する線の幅の半分ずつを両側に置く(端数も丸めない。外周の線は表とセルの太い方で、その半分が表の枠線になる。表の padding と `border-spacing` は無視、表の幅は列の和)。Chromium と Firefox で同じ。WebKit は線を整数で分け(前側が切り捨て、後ろ側が切り上げ)、表の幅を枠線込みにするので異なる(表は Chromium の配置で解析する)(#59)。行・行グループの枠線、solid 以外、セルごとに幅の違う枠線、colspan・rowspan・caption と枠線の組み合わせは Unknown。
- フォントファイルで測ったテキストは max-content の幅も持つ。表の自動の列幅と、中身で大きさの決まる flex item が解ける。
- grid item のテキスト入力欄は、幅が auto でも列の幅まで伸びる(Chromium で測った)。block flow の auto の幅は固有の幅なので Unknown。
- `minmax(Apx, Bpx)` の track(`minmax(0, 480px)` の最大幅の列など)。fr の track より先に B まで伸びる。
- `border-width: 0`(StyleX の `borderWidth: 0`)。0 でない値は border-style しだいなので Unknown。
- overflow が auto/scroll の container は、その軸で中身をスクロールさせる意図とみなす(コアのオプション `scrollIntent: 'css'`。今はコアの既定でもある。[ADR-0021](adr/0021-scroll-intent-from-css.md))。hidden/clip で切れる中身は報告する。
- StyleX の同じ entry の shorthand と longhand(`padding` と `paddingBottom`)。StyleX と同じく、順序によらず longhand が勝つ(実際の StyleX のビルドと Chromium で照合した)。
- 自動の列幅の表で、px の幅の空の block が一つだけのセル(アイコンのボタン)。
- レイアウトが Unknown でも、テキスト、画像のテキスト、名前の属性のどれもないボタンとリンクは、マークアップだけで `E_A11Y_NAME` を出す(CSS がそれを隠すことも、生成テキストを付けることもできない場合だけ。Chromium の accessibility tree と照合した)。
- sr-only(視覚的に隠したテキスト)。名前には入るが、収まるかどうか、切り取り、コントラストは判定しない。

`svelte-adapter/fixtures/Catalog.svelte` と `vue-adapter/fixtures/Article.vue` は、これらを組み合わせた例である。

## 保証の範囲

- 検査は adapter が展開した状態だけです。状態が `maxStates` を超える場合、他のコンポーネント、動的な class や style は Unknown として info に出ます。
- テキストの寸法は仮定です（`--no-assume-text` で外せます）。`--font` でフォントファイルを渡すと、その family のテキストは測った寸法になります(Chromium で同じフォントを描いた幅との差は 1px 未満)。フォントの寸法を契約として与えれば、仮定を使わずに検査できます。
- スクロールバーは overlay 幅 0 を前提にしています。classic スクロールバーを前提にした検査は、API の `scrollbars` オプションで指定します。

## API

```js
import {analyzeVue} from 'veriss-vue';
import {lint, formatText} from 'veriss-adapter-core';
const result = analyzeVue(source, {pageCSS, viewport, accessibility: true, selectors: true, assumeText: true, sourceLines: true});
console.log(formatText(lint(result, {file: 'Card.vue', source})));
```

テストは `packages/adapter-core/test/lint.test.mjs`（CLI を含む）にあります。
