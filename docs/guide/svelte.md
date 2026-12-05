# Svelte のコンポーネントを `veriss-svelte` で検査する

Svelte 5 のコンポーネント(`.svelte`)を検査する手順です。出力の読み方とオプションの全体は [README.md](README.md)、
壊れた例と直した例の組は [`examples/svelte/`](../../examples/svelte/)、子のコンポーネントでできた 1 つのアプリを検査してブラウザーで
確かめた例は [`examples/svelte-app/`](../../examples/svelte-app/)(下の「1 つのコンポーネントでなく、アプリを検査する」)にあります。

## 入れて、動かす

```sh
npm install -D veriss veriss-adapter-core veriss-svelte
npx veriss-svelte --viewport 320-1280 $(git ls-files '*.svelte')
```

この repository の例では:

```sh
pnpm install
cd examples/svelte
pnpm run check:broken   # 壊れた 7 つ。9 error(s), 3 warning(s)、終了コード 1。出力は expected.txt と同じ
pnpm run check          # 直した 7 つ。0 error(s), 0 warning(s)、終了コード 0
```

どちらの script も `--images images.json`(`/avatar.png` の大きさ)と `--font Roboto=…`(テキストを測るフォント)を渡しています。

## Svelte の何が状態になるか

`{#if}`(`{:else if}` を含む)、`class:name={x}`、`class={x ? 'a' : 'b'}`、リテラルの値の三項演算子の属性、`{#each}`(既定で 0 個と 2 個)、
`{#await}` が状態になります。同じ式は同じ選択(`{#if open}` と `class:active={open}`)で、`!x` はその否定です。
`let { status }: Props = $props()` の型が文字列リテラルの union なら値ごとに、既定値のある props はその既定値でも状態を作ります。
一覧は [veriss-svelte の README](../../packages/svelte-adapter/README.md)。

props と状態について、書き方で結果が変わるもの:

- union の props の型は `<script lang="ts">` の型注釈から読みます(インラインの型、同じ script の `type` / `interface`、
  `type Filter = 'all' | 'unread' | 'read'` のような別名も)。JSDoc の `@type` は読みません。読めないと、
  `filter === 'all'`、`filter === 'unread'`、`filter === 'read'` は 3 つの独立した真偽になり、2 つのタブが同時に選ばれた
  ありえない状態まで 8 通りを検査します。型が読めれば、比べるだけでテキストに出さない props も、値ごとの 3 状態になります。
- 真偽の props は `class:read={read}` や `{#if read}` に出てくれば、true と false の両方の状態になります。
- `aria-pressed={active}` のように真偽をそのまま属性に書くと、値が placeholder になり `U_A11Y_ARIA_VALUE`(not checked)です。
  `aria-pressed={active ? 'true' : 'false'}` と書けば、リテラルの三項演算子として両方の値で検査します。
- `{read ? 'Mark unread' : 'Mark read'}` のテキストは placeholder(長さの分からない文字列)です。`{#if read}Mark unread{:else}Mark read{/if}`
  と書くと、それぞれの文字列が状態になり、`--font` で測られます。
- `onclick={…}` などのイベントの属性は placeholder の値で描かれ、`ASSUMPTION  dynamic attribute onclick …` が出ます。
  配置には効かないので読むだけでよい info です。

子のコンポーネント、`{@html}`、`{@render}`、`<slot>`、`<svelte:element>`、リテラルの条件でない `class={…}`、`style:` と動的な
`style`、属性の spread は Unknown(not checked)です。子のコンポーネントは、そのファイルを checker に渡して検査します。

## 例: 壊れたものと直したもの

各組の出力は `pnpm run check:broken` の実物から引いています(長い行は省略)。

### コンパイルできない `<p>` の中の `<div>`(`ArticleMeta.svelte`)

```svelte
<p class="meta">
  <div class="author">Ada Lovelace</div>
  <div class="date">28 Nov 2026</div>
</p>
```

```
src/broken/ArticleMeta.svelte:5:1  error    E_ADAPTER_COMPILE  the component does not compile (element_invalid_closing_tag_autoclosed): `</p>` attempted to close element that was already automatically closed by `<div>` (cannot nest `<div>` inside `<p>`); nothing else in it was checked
    fix: a <p> holds phrasing content only (text, <span>, <a>, <strong>, <img>…), so the HTML parser closes it before the <div>: make the <p> a <div> container, or make the <div> inside it a <span>
```

`<p>` が持てるのは phrasing content(テキスト、`<span>`、`<a>`、`<strong>`、`<img>` など)だけです。HTML の解析器は `<div>` の前で
`<p>` を閉じるので、Svelte 5 はこのマークアップをコンパイルしません(`element_invalid_closing_tag_autoclosed`)。checker はその位置
(行:列)の error として出し、残りのファイルを検査し続けます。このファイルのほかの検査はしません。直した版は外側を `<div>` に、中を
`<span>` にします。

### はみ出しと、場所を取らない画像(`ProfileCard.svelte`)

```svelte
<article class="card">
  <img class="avatar" src="/avatar.png" alt="">
  …
.card { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; width: 480px; padding: 16px; }
.avatar { width: 64px; }
```

```
src/broken/ProfileCard.svelte:6  error    E_LAYOUT_ITEM_SIZE  .card requires 480px but receives 400px on inline axis at viewport 400px × 690px (also: 1 box inside it reaches past the viewport)
src/broken/ProfileCard.svelte:6  error    E_LAYOUT_PAGE_OVERFLOW  .card reaches past the viewport, so the page scrolls horizontally
src/broken/ProfileCard.svelte:7  error    E_LAYOUT_IMAGE_UNRESERVED  .avatar has no reserved height: it shifts the layout when /avatar.png loads; add width="128" height="128" (the file's size) or an aspect-ratio
```

- 480px の `width` は、480px より狭い viewport ではみ出します(反例として 400px の幅が出る)。`max-width: 480px` にすると、
  狭い画面では縮みます。
- `width` だけの img は、ファイルが読み込まれるまで高さが 0 で、読み込むと下を押し下げます。`width="128" height="128"`
  (ファイルの大きさ)を付け、CSS で `height: auto` にします。`height: auto` を忘れると、属性の 128px の高さのまま 64px の幅に
  描かれ、`W_LAYOUT_IMAGE_DISTORTED`(縦に引き伸ばされる)が出ます。
- `--images` を渡さないと、この img の配置は `U_LAYOUT_IMAGE`(not checked)になり、`E_LAYOUT_IMAGE_UNRESERVED` は出ません。
  画像の大きさがわからないので、確保すべき高さが決まらないからです。かわりに、高さも `aspect-ratio` も宣言していないことが
  `E_LAYOUT_IMAGE_SIZE_UNDECLARED`(error)になります。

### 1 行のはずのラベル(`PublishButton.svelte`)

```svelte
<button class="save" type="button" data-text-one-line>Publish now</button>
.save { display: block; width: 80px; … }
```

```
src/broken/PublishButton.svelte:3  error    E_LAYOUT_CONTENT  .save requires 86.72px but receives 62px on inline axis at viewport 800px × 690px
src/broken/PublishButton.svelte:3  warning  W_LAYOUT_LONG_WORD  .save wraps only between words (overflow-wrap: normal), and its longest word is wider than the box: it sticks out. …
```

`data-text-one-line` が「このラベルは 1 行」という期待で、`--font Roboto=…` のフォントファイルで「Publish now」を測った幅(86.72px)が、
padding を引いた 62px に入りません。直した版は `width` を `min-width` にし、`justify-self: start` で grid の幅いっぱいに伸びるのを止めます。
`--font` を渡さないと、テキストは測られず、この error は出ません。

### 状態の間のレイアウトシフト(`SaveStatus.svelte`)

```svelte
{#if saved}
  <p class="toast" role="status">Saved</p>
{/if}
<div class="canvas" data-noshift="canvas" data-noshift-on="saved"></div>
```

```
src/broken/SaveStatus.svelte:9  error    E_LAYOUT_NOSHIFT  [data-noshift="canvas"] moves between {saved: true} and {saved: false}: at 800px wide its top is 40px, then 0px (a layout shift its data-noshift contract rules out)
```

`saved` になると「Saved」が流れの中に入り、canvas を 40px 押し下げます。直した版は、メッセージを `position: absolute` で
canvas の上に重ね、canvas の箱を動かしません。

### label のない入力欄(`SignupForm.svelte`)

```svelte
<label class="label">Email</label>
<input class="field" type="email" name="email">
```

```
src/broken/SignupForm.svelte:4  error    E_A11Y_LABEL  .field has no label here: add a visible <label>, aria-label, aria-labelledby or title
```

隣に置いただけの `<label>` は入力欄の名前になりません。直した版は `for` と `id` で結びます。`<label>Email <input …></label>` と
中に入れても `E_A11Y_LABEL` は消えますが、文字と入力欄が inline に並ぶので、`.label` を grid か flex にしない限り、その行の配置は
`U_LAYOUT_INLINE`(not checked)になります。

### `ul` の外の `li` と、名前のないアイコンのボタン(`TagList.svelte`)

```svelte
<div class="tags">
  {#each tags as tag}
    <li class="tag">
      <span class="text">{tag}</span>
      <button class="remove" type="button"><svg …>…</svg></button>
```

```
src/broken/TagList.svelte:10  error    E_A11Y_NAME  .remove has no accessible name here: no rendered text and no aria-label, aria-labelledby or title  [tags ×2]
src/broken/TagList.svelte:8  warning  E_A11Y_LIST  spec: .tag is a list item outside ul/ol (a markup conformance error; the rendering does not show it)  [tags ×2]
```

`[tags ×2]` は、タグが 2 個の状態で出るという意味です(0 個の状態にはボタンがない)。直した版は `<ul role="list">` で `<li>` を包み
(`list-style: none` の `ul` は Safari の VoiceOver でリストでなくなるので `role="list"`)、ボタンに `aria-label="Remove tag"`、
svg に `aria-hidden="true"` を付けます。

`E_A11Y_LIST` が出るのは、その部分の配置が解けたときだけです。`.text` の幅(`width: 96px`)を消すと、文字の幅が決まらないので
`.tag` が `U_LAYOUT_FLEX`(not checked)になり、`E_A11Y_LIST` も出なくなります。

### `:global` で外のクラスに頼るテーマ(`ThemedPanel.svelte`)

```svelte
:global(.theme-dark) .panel { background: #1e1e1e; color: #eee; }
```

```
src/broken/ThemedPanel.svelte:9  error    E_SCOPE_ESCAPE  :global(.theme-dark) .panel uses :global, which reaches outside the component's own elements …
src/broken/ThemedPanel.svelte:9  warning  W_CSS_SELECTOR_RELATION  .theme-dark .panel: 1 element(s) match .panel, but none is inside an element matching .theme-dark; …
```

パネルの見た目が、ページのどこかの `.theme-dark` に左右されます。直した版はテーマを prop にします。

```svelte
<script>
  let { dark = false } = $props();
</script>
<section class="panel" class:dark={dark}>…</section>
<style>
  .panel.dark { background: #1e1e1e; color: #eee; }
</style>
```

`dark` はこのコンポーネントの状態になるので、checker は暗い状態も検査します。たとえば暗い状態の文字を `#555` にすると、
`E_A11Y_CONTRAST  .title has contrast 2.24:1, below 4.5:1  [dark=true]` が出ます(`:global` のままでは、この状態は検査されません)。

## Svelte に固有のこと

- Svelte のコンパイラが拒否するマークアップ(`<p>` の中の `<div>` など)は、`E_ADAPTER_COMPILE`(error)としてコンパイラの行と列に出ます。
  コードとメッセージは Svelte のもの(`element_invalid_closing_tag_autoclosed`、`<script>` の構文エラーなら `js_parse_error`)です。
- Svelte はセレクタのすべての部分をスコープするので、`:global` のない `.theme-dark .panel` は当たらず、
  `W_CSS_SELECTOR_RELATION`(warning)になります。
- 未使用のセレクタ(`W_CSS_SELECTOR_UNMATCHED`)は、Svelte のコンパイラの `css_unused_selector` と一致することを確かめています。
  子のコンポーネント・`{@render}`・`{@html}` の中身に向けたスコープ付きのセレクタ(`.item .title` で `.title` が子の中)も、
  コンパイラと同じく未使用として出ます(下の「スコープ付きの CSS と衝突」)。

## 1 つのコンポーネントでなく、アプリを検査する

例: [`examples/svelte-app/`](../../examples/svelte-app/)(読書リスト。`App.svelte` と 6 つの子。`INTENT.md` が見た目の約束、
`REPORT.md` が検査とブラウザーでの確認の記録)。

### 合成は検査しない。ファイルごとに、置かれる場所で検査する

checker はファイルを 1 つずつ読み、そのコンポーネントを **ページの body に直接置いたもの** として、`--viewport` の幅の範囲で
検査します。子のコンポーネントの中身は親のファイルでは見ません(`U_SVELTE_COMPONENT  not checked: child component <BookList>:
its markup is analysed with that component, not here`)。親と子を組み合わせたページ全体を 1 回で解く機能はありません。
アプリを検査するとは、次の 3 つを揃えることです。

1. **すべての `.svelte` を渡す**。`U_SVELTE_COMPONENT` は「そのファイルを渡せば見る」という意味で、渡したなら読み流してよい
   info です。渡し忘れはこの info では分からないので、`$(git ls-files '*.svelte')` のように一覧から渡します。
2. **子を、親が与える場所で検査する**。子を単独で検査すると、body の幅(320px から)いっぱいに置いたことになります。
   実際のカードは、`App` の `padding: 16px` と一覧の grid の 1 セルの中で、320px の画面では 288px しかありません。
   `--page-css` は何度でも指定でき、指定した順につながるので、ページの reset に続けて「親が与える場所」を body に書いた
   CSS を渡します。

   ```css
   /* context/in-card-cell.css: BookList が BookCard に与える場所(App の main の中の、一覧の grid の 1 セル) */
   body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; max-width: 1080px; margin-inline: auto; padding: 16px; }
   @media (min-width: 640px) { body { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
   @media (min-width: 1024px) { body { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
   ```

   ```sh
   veriss-svelte --page-css src/page.css --font system-ui=… src/App.svelte
   veriss-svelte --page-css src/page.css --page-css context/in-app.css --font system-ui=… src/lib/AppHeader.svelte …
   veriss-svelte --page-css src/page.css --page-css context/in-card-cell.css --font system-ui=… src/lib/BookCard.svelte
   ```

   `--viewport` で子の幅の範囲を渡すのではありません。`--viewport` は画面の幅で、子の CSS の `@media` はそれで決まるからです。
   画面の幅はそのままにして、親が与える余白とセルを body に書きます。例では、カードに `min-width: 300px` を足すと、
   単独の検査は何も出さず(320px の body に収まる)、セルを渡した検査は
   `E_LAYOUT_ITEM_SIZE  .card.read requires 300px but receives 294px … at viewport 326px` を出しました(ブラウザーでも、320px で
   カードの右端がタブより 12px 外に出る)。
3. **親子にまたがる約束は、ブラウザーで確かめる**。カードのボタンが行をまたいで揃うこと、空の一覧と最初のカードが同じ高さに
   来ること、空になってもヘッダーが動かないこと(`data-noshift` は 1 つのコンポーネントの状態どうししか比べない)は、
   どのファイルの検査にも現れません。`examples/svelte-app/visual/shoot.mjs` のように描いて測ります。

### ページの CSS(`--page-css`)に何を渡すか

アプリが `import './page.css'` のように読み込む、全体に効く CSS(reset、`html` / `body` のフォントと色、
`button, input { font: inherit }`)をそのまま渡します。各コンポーネントは、その CSS の後に自分の `<style>` を置いて検査されます。

- ページの CSS は「全体に効くもの」として扱われ、スコープの検査(`E_SCOPE_*`)はしません。`.title { letter-spacing: 2px }` を
  ページの CSS に書くと、ブラウザーでは `.title` を持つすべてのコンポーネントに効き、checker もそれぞれのコンポーネントを
  その規則込みで検査しますが、「衝突している」とは言いません。全体に効かせたくない規則はコンポーネントに書きます。
- ページの CSS のセレクタがコンポーネントの要素に当たらなくても、未使用のセレクタとしては出ません。
- `font-family: system-ui, …` のページなら、`--font system-ui=フォントファイル` で、最初の family が `system-ui` のテキストを
  そのファイルで測ります。実際の `system-ui` は OS ごとに違うフォントなので、これは「そのファイルのフォントだったら」の検査です。
  幅に余裕のないラベル(1 行のはずのボタン)は、実際に使うフォントのファイルで測るか、ブラウザーで確かめます。

### 残る Unknown と info をどう扱うか

例のアプリで最後まで残ったものと、残してよいと判断した理由です(全文は `examples/svelte-app/REPORT.md`)。

| 出たもの | 意味 | 判断 |
|---|---|---|
| `U_SVELTE_COMPONENT`(親のファイル) | 子の中身はここでは見ていない | 子のファイルを、置かれる場所の `--page-css` で別に検査しているので、残してよい |
| `U_A11Y_ORDER  .item and .item: their visual order depends on content another component renders` | grid のセルの大きさを決める中身が子にあり、見た目の順と DOM の順が一致するかを決められない | 1 列の grid に DOM の順で並べるだけで、`order` も `grid-row` もないので残してよい。並べ替えを足したらブラウザーで確かめる |
| `ASSUMPTION  {expression} text is rendered as placeholder text` / `N text box(es) sized by assumption` | 動的なテキスト(題名、著者)は長さが分からない | 題名は 2 行で切り、著者は 1 行で省略する CSS にした上で、ブラウザーで長い URL の題名を確かめた。1 行のテキスト(タグ)は `data-text-max-length` と `data-text-one-line` で長さを約束すると測られる |
| `ASSUMPTION  dynamic attribute onclick …` | イベントの属性を placeholder の値で描いた | 配置にもアクセシビリティにも効かない。残してよい |
| `ASSUMPTION  text of props typed as literal unions (filter) …` | union の値ごとに検査した | 残してよい(これが欲しい動き) |
| 「outside the recommended rules」の info(例: `W_A11Y_FORCED_COLORS`、`E_A11Y_FOCUS_CONTRAST`、`W_A11Y_P_AS_HEADING`) | ブラウザーと照合していないルールの指摘 | 合格ではないので読む。例のアプリでは 3 つとも本当の問題だった(タブのフォーカス枠のコントラスト 2.16:1、枠のない塗りのボタン、太字の `<p>` を見出しに)ので直した |

`U_*` の直し方のメッセージが「give it a maxInlineSize contract」と言うことがあります。これは API(`analyzeHTML` の `boxes`)の
名前で、CLI やテンプレートからは渡せません。Svelte では次のどれかです。

- 静的なテキスト: `--font` でフォントファイルを渡すと測られる(例: `.title` の「Reading list」、ボタンの「Mark read」)。
- 1 行の動的なテキスト: `data-text-max-length="20"` と `data-text-one-line`(または `white-space: nowrap`)を付ける。
  `data-text-max-length` は 1 行のテキストにしか効かない(複数行で折り返す題名の「切れ目のない長い語」は書けない。
  `docs/issues-drafts/07-dynamic-multiline-long-word.md`)。
- 箱に px の幅を与える。

### 直すときに効いた書き方

例のアプリで出た指摘と、直した書き方です。

- `.tab:focus-visible { position: relative; z-index: 1; … }` で、以前は `W_LINT_ANALYSIS_FAILED  Ambiguous layout contracts`
  (checker の不具合)が出ていました。直したので、今は普通に検査されます。
- `grid-template-columns: auto minmax(160px, 1fr)` の grid で、狭い幅だけボタンを `grid-column: 1 / -1` で 2 列にまたがらせると、
  `U_LAYOUT_GRID_FR`(auto の列にまたがる item の最小の幅は解かない)になりました。ラベルと入力欄を内側の grid にまとめ、
  ボタンを外側の grid の別の行(480px からは別の列)に置くと、またがる item がなくなり検査されます。
- `display: grid; justify-items: center` の空の状態は `U_LAYOUT_GEOMETRY`(列のない grid の子)でした。
  `grid-template-columns: minmax(0, 1fr)` と `text-align: center` にしました。
- `E_A11Y_TEXT_RESIZE  at 200% text size … .tab requires 101.41px but receives 95.54px`: 文字を 200% にすると、3 等分のタブに
  「Unread」が収まりません。`overflow-wrap: anywhere` で語の途中で折れるようにしました。
- バッジの `{unread}` に `white-space: nowrap` を付けると `W_TEXT_DYNAMIC_UNBOUNDED` です。`data-text-max-length="3"
  data-text-chars="0123456789"` で 3 桁までと約束すると、その最悪の幅で検査されます。

## スコープ付きの CSS と衝突

### checker は Svelte のスコープをどう扱うか

Svelte は、コンポーネントの `<style>` のセレクタの **すべての部分** に、そのコンポーネントのハッシュのクラス(`.svelte-xxxx`)を
付けます。`BookCard` の `.title` は `.title.svelte-4i4q1s` になり、`AppHeader` の `.title`(`.title.svelte-ph10hp`)には当たりません。

checker はハッシュを付けずに、**コンポーネントごとに、そのコンポーネントの要素だけ** を相手に CSS を解きます(ファイルを 1 つずつ、
ページの CSS と自分の `<style>` だけで検査する)。したがって:

- 別々のコンポーネントの同じクラス名(`.title`、`.button`)が互いに当たることは、モデルの上でも起きません。
  これは Svelte の動きと同じです(例のアプリで、Chromium が各要素に当てた規則を DevTools protocol で取り出し、`.title` と
  `.button` の規則がすべてその要素自身のハッシュを持つことを確かめた: `examples/svelte-app/REPORT.md`)。
- 自分の要素に当たらないセレクタは、子のコンポーネントの要素に向けたものでも未使用(`W_CSS_SELECTOR_UNMATCHED` /
  `W_CSS_SELECTOR_RELATION`)です。Svelte のコンパイラもそれを `css_unused_selector` として削除し、ブラウザーでは何も起きません。
- コンポーネントの外に届くのは `:global(…)` だけで、それは `E_SCOPE_ESCAPE`(error)です。checker は `:global` を外して
  ほかの規則と同じに解くので、その規則が自分の要素に当てる効果は検査されますが、**ほかのコンポーネントに漏れた効果は検査されません**
  (漏れる先のファイルの検査には、その規則が入っていない)。漏れは「`:global` を書いたこと」として止めます。

### 例のアプリで確かめた衝突(mutant)

| 書いたもの | veriss-svelte | ブラウザー(Chromium) |
|---|---|---|
| `BookCard` の `.title` を `:global(.title)` にする | `E_SCOPE_ESCAPE` | ヘッダーの `.title` にも `-webkit-line-clamp: 2`・`overflow: hidden`・`overflow-wrap: anywhere` が当たる(フォントの大きさと色は、ヘッダー自身の規則が詳細度で勝つので変わらない)。空の状態の `.title` にも同じ規則が当たる |
| `App` から `.app :global(.card .title) { color: #b00020 }` | `E_SCOPE_ESCAPE` | カードの題名がすべて赤になり、既読のカードの灰色も上書きされる |
| `EmptyState` に `.card .title { … }`(自分の中に `.card` はない) | `W_CSS_SELECTOR_RELATION` | 何も起きない(Svelte が削除する) |
| `BookList` に `.item .title { … }`(`.title` は子の `BookCard` の中) | `W_CSS_SELECTOR_UNMATCHED`(以前は何も出なかった。直した) | 何も起きない(Svelte が削除する) |
| ページの CSS に `.title { letter-spacing: 2px }` | スコープの指摘はなし(ページの CSS は全体に効くもの)。文字の幅が測れなくなり、`U_LAYOUT_FLEX` などの Unknown が増える | すべてのコンポーネントの `.title` に効く |

直し方は `:global` を使わないことです。親が子の見た目を変えたいときは、子に prop を足して(`class:read={read}` のように)子の
`<style>` に書きます。ヘッダーの下線を `App` から `.app :global(.header)` で引いていたのを、`AppHeader` 自身の
`.header { border-bottom: … }` に移したのが、例のアプリで直した `E_SCOPE_ESCAPE` です。
