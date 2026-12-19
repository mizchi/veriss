# Vue のコンポーネントを `veriss-vue` で検査する

Vue 3 の単一ファイルコンポーネント(`.vue`)を検査する手順です。出力の読み方とオプションの全体は [README.md](README.md)、
例の一式は [`examples/vue/`](../../examples/vue/)、アプリ 1 つを検査して画面と照らした記録は [`examples/vue-app/`](../../examples/vue-app/) にあります。

## 入れて、動かす

```sh
npm install -D veriss veriss-adapter-core veriss-vue
git ls-files -z -co --exclude-standard '*.vue' | xargs -0 npx veriss-vue --viewport 320-1280
```

`-co --exclude-standard` は、git に追加したファイル(`-c`)に、まだ追加していない新しいファイル(`-o`、`.gitignore` のものは除く)を足します。
`git ls-files '*.vue'` だけだと、手元で作ったばかりのコンポーネントは `git add` するまで検査されません。
`-z` と `xargs -0` は、名前に空白のあるファイル(`src/My Card.vue`)も 1 つの引数のまま渡します(`$(…)` だと空白で分かれます)。

`veriss-vue` はまだ npm に出ていません。出るまでは、git の package のディレクトリに依存します(pnpm):

```json
{ "devDependencies": { "veriss-vue": "github:mizchi/veriss#<commit>&path:packages/vue-adapter" } }
```

`veriss` と `veriss-adapter-core` も同じ形で並べます(peerDependencies)。

この repository の例では:

```sh
pnpm install
cd examples/vue
pnpm run check:broken   # 壊れた 9 つ。13 error(s), 3 warning(s)、終了コード 1。出力は expected.txt と同じ
pnpm run check          # 直した 9 つ。0 error(s), 0 warning(s)、終了コード 0
```

どちらの script も `--images images.json`(`/avatar.png` の大きさ)と `--font Roboto=…`(テキストを測るフォント)を渡しています。

checker はファイルを 1 つずつ読みます。Vite の設定も `main.ts` も読まず、`.vue` のテンプレートと `<style>` だけを見ます。
コンポーネントを置くページの CSS(`index.html` や `main.css` の reset、`html` と `body`)は `--page-css` で渡します(下の「アプリで使う」)。

## Vue の何が状態になるか

| テンプレート | 状態 |
|---|---|
| `v-if` / `v-else-if` / `v-else` | 枝ごと。枝 k は、その条件が成り立ち、前の条件がどれも成り立たないとき |
| `v-show="x"` | `x` が true / false(false のとき `display: none`) |
| `:class="{ read: book.read }"`、配列、文字列、リテラルの三項演算子 | 条件ごとに true / false |
| `:attr="x ? 'a' : 'b'"`(リテラルの値) | `x` が true / false |
| `v-for` | 0 個と 2 個(`--each-counts` で変える)。どの要素も同じ選択をする |
| `defineProps<{ status: 'Active' \| 'Pending' }>()` | `{{ status }}` の文字がそれぞれの値 |
| 既定値のある props(`withDefaults`、`default:`) | 既定値の状態と、ほかの値(`…`)の状態 |

同じ式は同じ選択です(`v-if="open"` と `:class="{ active: open }"`)。`!x` はその否定です。状態の表示は式のまま出ます:
`[saved=true]`、`v-for` は `[tag in tags ×2]`(`v-for="tag in tags"` の要素が 2 個の状態)。

`{{ 式 }}` の文字は placeholder(`…`)として描かれ、大きさは box の契約(`data-text-*`、`--font`)で決まります。
`:aria-label="`${n} unread`"` のような動的な属性は、空でない placeholder の値で描かれます(名前があるものとして扱う。仮定として info に出る)。

`@click` などのイベントと `v-model` は状態を作りません。`v-model` で変わる値(入力欄の中身)は検査の対象外です。
状態にしたい分岐は、props か、テンプレートに書いた式(`v-if="filtered.length === 0"`)で表します。
`computed` や `ref` の中身は読まないので、`v-if="isEmpty"` と `v-if="items.length === 0"` は別の条件として扱われます。

Unknown(not checked)になるもの: 子のコンポーネント(`U_VUE_COMPONENT`)、`<slot>`、`v-html`、`<component :is>`、
リテラルの形でない `:class`(`:class="classes"`)、動的な `:style`、`<script setup>` の最上位の `const` 以外で `useCssModule()` を使うもの(`U_VUE_CSS_MODULE`)、
知らない directive。
子のコンポーネントは、そのファイルも checker に渡して検査します。

## 例: 壊れたものと直したもの

各組の出力は `pnpm run check:broken` の実物から引いています(長い行は省略)。

### 閉じていない要素(`ArticleMeta.vue`)

```vue
<div class="meta">
  <span class="author">Ada Lovelace
  <span class="date">28 Nov 2026</span>
</div>
```

```
src/broken/ArticleMeta.vue:4:5  error    E_ADAPTER_COMPILE  the component does not compile: Element is missing end tag
```

Vue の SFC の解析器が拒否するので、ビルドできません。checker はその位置(行:列)の error として出し、残りのファイルを検査し続けます。
Vue の解析器は立ち直るので、立ち直ったテンプレートの検査も続けます(この例では `.author` の `U_LAYOUT_FLEX` が並んで出る。
直せば消える)。`<script setup>` の構文エラーも同じく `E_ADAPTER_COMPILE` です。

Svelte と違い、`<p>` の中の `<div>` は Vue のコンパイラが拒否しません。Vue はクライアントでは DOM の API で木を作るので
書いたとおりに描きますが、サーバーで描いた HTML(SSR、ハイドレーション)は `<div>` の前で `<p>` が閉じ、2 つの木が食い違います。
checker はこれを `E_HTML_PARAGRAPH_CONTENT`(`spec:` の warning)として出します。

### はみ出しと、場所を取らない画像(`ProfileCard.vue`)

```vue
<article class="card">
  <img class="avatar" src="/avatar.png" alt="">
  …
.card { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; width: 480px; padding: 16px; }
.avatar { width: 64px; }
```

```
src/broken/ProfileCard.vue:7  error    E_LAYOUT_ITEM_SIZE  .card requires 480px but receives 400px on inline axis at viewport 400px × 690px (also: 1 box inside it reaches past the viewport)
src/broken/ProfileCard.vue:7  error    E_LAYOUT_PAGE_OVERFLOW  .card reaches past the viewport, so the page scrolls horizontally
src/broken/ProfileCard.vue:8  error    E_LAYOUT_IMAGE_UNRESERVED  .avatar has no reserved height: it shifts the layout when /avatar.png loads; add width="128" height="128" (the file's size) or an aspect-ratio
```

480px の `width` は狭い viewport ではみ出します。`max-width: 480px` にすると縮みます。`width` だけの img は読み込むまで高さが 0 です。
`width="128" height="128"` を付け、CSS で `height: auto` にします。`--images` を渡さないと、この img の配置は `U_LAYOUT_IMAGE`(not checked)で、かわりに大きさを宣言していないことが `E_LAYOUT_IMAGE_SIZE_UNDECLARED`(error)になります。

`withDefaults(defineProps<{ name?: string }>(), { name: 'Ada Lovelace' })` の既定値は、それ自体が 1 つの状態です
(`ASSUMPTION  props with a literal default (name) are checked with that default …`)。

### 1 行のはずのラベル(`PublishButton.vue`)

```
src/broken/PublishButton.vue:4  error    E_LAYOUT_CONTENT  .save requires 86.72px but receives 62px on inline axis at viewport 800px × 690px
src/broken/PublishButton.vue:4  warning  W_LAYOUT_LONG_WORD  .save wraps only between words (overflow-wrap: normal), …
```

`data-text-one-line` と `--font` の組み合わせは Svelte と同じです([svelte.md](svelte.md#1-行のはずのラベルpublishbuttonsvelte))。
直した版は `width` を `min-width` にし、`justify-self: start` を足します。

### `v-if` の間のレイアウトシフト(`SaveStatus.vue`)

```vue
<p v-if="saved" class="toast" role="status">Saved</p>
<div class="canvas" data-noshift="canvas" data-noshift-on="saved"></div>
```

```
src/broken/SaveStatus.vue:9  error    E_LAYOUT_NOSHIFT  [data-noshift="canvas"] moves between {saved: true} and {saved: false}: at 800px wide its top is 40px, then 0px (a layout shift its data-noshift contract rules out)
```

`v-if="saved"` が 2 つの状態を作り、`data-noshift-on="saved"` がその 2 つを比べさせます。直した版はメッセージを `position: absolute`
で重ねます。`v-show` でも同じです(false の状態は `display: none`)。

### label のない入力欄(`SignupForm.vue`)

```
src/broken/SignupForm.vue:5  error    E_A11Y_LABEL  .field has no label here: add a visible <label>, aria-label, aria-labelledby or title
```

隣に置いただけの `<label>` は名前になりません。`for` と `id` で結びます。

### `ul` の外の `li` と、名前のないアイコンのボタン(`TagList.vue`)

```vue
<div class="tags">
  <li v-for="tag in tags" :key="tag" class="tag">
    <span class="text">{{ tag }}</span>
    <button class="remove" type="button"><svg …>…</svg></button>
```

```
src/broken/TagList.vue:10  error    E_A11Y_NAME  .remove has no accessible name here: no rendered text and no aria-label, aria-labelledby or title  [tag in tags ×2]
src/broken/TagList.vue:8  warning  E_A11Y_LIST  spec: .tag is a list item outside ul/ol (a markup conformance error; the rendering does not show it)  [tag in tags ×2]
```

`[tag in tags ×2]` は `v-for` の要素が 2 個の状態で出るという意味です。直した版は `<ul role="list">` で包み、ボタンに `aria-label`、
svg に `aria-hidden="true"` を付けます。

### `:global` で外のクラスに頼るテーマ(`ThemedPanel.vue`)

```vue
:global(.theme-dark .panel) { background: #1e1e1e; color: #eee; }
```

```
src/broken/ThemedPanel.vue:11  error    E_SCOPE_OUTSIDE  .theme-dark .panel relies on .theme-dark, which no element of this component matches: …
src/broken/ThemedPanel.vue:11  error    E_SCOPE_ESCAPE  :global(.theme-dark .panel) uses :global, which reaches outside the component's own elements …
src/broken/ThemedPanel.vue:11  warning  W_CSS_SELECTOR_RELATION  .theme-dark .panel: 1 element(s) match .panel, but none is inside an element matching .theme-dark; …
```

`:global(…)` はセレクタ全体を包みます。Vue のコンパイラは `:global(x)` を含むセレクタを丸ごと `x` に置き換えるので、
`:global(.theme-dark) .panel` と書くと `.theme-dark` だけが残り、`.panel` ではなくテーマのクラスの要素を塗ります(checker もそう読みます)。
Svelte と違い `E_SCOPE_OUTSIDE` も出ます。Vue の scoped は、スコープの属性をセレクタの最後の部分(subject)にだけ付けるので、
`:global` がなくても `.theme-dark .panel[data-v-…]` の `.theme-dark` はページのどこにでも当たるからです(下の「scoped CSS と衝突」)。
直した版はテーマを prop にし、`:class="{ dark }"` で状態にします。checker は暗い状態も検査します。

### 子のコンポーネントの中へ届く `:deep`(`BookList.vue`)

```vue
<li v-for="book in books" :key="book.id" class="item">
  <BookCard class="card" :book="book" />
</li>
…
.card { border: 1px solid #767676; }
.list :deep(.title) { font-size: 20px; }
```

```
src/broken/BookList.vue:18  error    E_SCOPE_ESCAPE  .list :deep(.title) uses :deep, which reaches outside the component's own elements …
```

`BookCard` のタイトルの大きさが、どこに置かれるかで変わります。直した版は大きさを `BookCard` の prop(`size="large"`)にし、
`BookCard` が自分で塗ります。`.card` のルールはそのまま残せます: `class="card"` は `BookCard` の root の要素に移り、
root の要素は親のスコープの属性も持つので、親の `.card` が当たります(Vue の仕様)。checker もこれを当たりうるセレクタとして扱います。

### `scoped` のない `<style>`(`NoticeBar.vue`)

```
src/broken/NoticeBar.vue:9  error    E_SCOPE_GLOBAL  .notice applies to the whole page and has no class this component owns, …
src/broken/NoticeBar.vue:10  error    E_SCOPE_GLOBAL  .title applies to the whole page …
```

通常の `<style>` はページ全体の CSS です。`.title` はほかのコンポーネントの `.title` にも当たります。`<style scoped>` にします。

## scoped CSS と衝突

Vue の `<style scoped>` は、コンパイラが各セレクタの **最後の部分(subject)** にそのコンポーネントの属性(`data-v-xxxx`)を付け、
テンプレートの要素に同じ属性を付けることで、ほかのコンポーネントの同じクラス名と衝突しないようにします。

```css
/* Card.vue の <style scoped> */
.title { font-size: 18px; }          /* → .title[data-v-card] */
.list :deep(.title) { color: red; }   /* → .list[data-v-card] .title  (subject の属性が外れる) */
.theme-dark .panel { … }              /* → .theme-dark .panel[data-v-card]  (祖先はスコープされない) */
```

ここから次のことが決まります。checker は各ファイルを単独で、この規則のとおりに扱います。

| 書いたもの | ブラウザーでの結果 | checker |
|---|---|---|
| 2 つのコンポーネントの scoped の `.title` | それぞれ自分の要素にだけ当たる。衝突しない | 何も出さない(各ファイルの `.title` はそのファイルの要素だけ) |
| `scoped` のない `<style>` の `.title` | すべてのコンポーネントの `.title` に当たる | `E_SCOPE_GLOBAL` |
| scoped の中の `:global(.title)` | 同じくページ全体 | `E_SCOPE_ESCAPE` |
| 親の `.list :deep(.title)` | 子のコンポーネントの中の `.title` に当たる | `E_SCOPE_ESCAPE` |
| 親の `.card`、子のタグに `class="card"` | 子の root の要素にだけ当たる(root は親の属性も持つ) | 当たりうるセレクタとして扱う。子の中身は見ないので、効き目は検査しない |
| 親の `.card .title`(`.card` は子の root、`.title` は子の中) | 当たらない(子の中の要素は親の属性を持たない) | `W_CSS_SELECTOR_UNMATCHED` と `E_SCOPE_OUTSIDE`。子の中を塗りたいなら子のファイルに書く |
| `.theme-dark .panel`(祖先が外) | `.theme-dark` はページのどこにでも当たる | `E_SCOPE_OUTSIDE` |
| どの要素にも当たらない `.nothing` | 何にも当たらない | `W_CSS_SELECTOR_UNMATCHED`(近いクラス名があれば `did you mean`) |

checker は 2 つのファイルを並べて比べることはしません。scoped のセレクタはそのファイルの要素にしか当たらないので、比べる必要がありません。
衝突しうるのは、上の表で error になる書き方(通常の `<style>`、`:global`、`:deep`、外の祖先)と、次の 1 つです。
子の root の要素は親と子の両方のスコープの属性を持つので、親が子のタグに `class="title"` を書き、子の root も `title` を持つと、
親と子の両方の scoped の `.title` がその root に当たります。checker はファイルを別々に見るので、この衝突は見つけられません。
子のタグに書くクラスは、子が自分の root に使う名前と分けます。
[`examples/vue-app/`](../../examples/vue-app/) は、`.title`・`.row`・`.button` を 3 つのコンポーネントで別々に定義し、
ブラウザーの computed style で衝突しないことを確かめ、上の書き方を 1 つずつ入れて checker とブラウザーの両方で見た記録です。

## Vue に固有のこと

- 子のコンポーネントのタグに書いた `class` は、子の root の要素に移ります(属性の fallthrough)。子の root が複数の要素
  (fragment)だと移らず、Vue は警告します。子が `inheritAttrs: false` にして `$attrs` を root に渡していなければ、root が 1 つでも
  移りません。checker はどちらも知らないので、root が 1 つであることと、属性の継承を止めていないことは子の側で確かめます。
- `<style module>` は CSS Modules として読みます。テンプレートの `$style.x`(`<style module="name">` なら `name.x`)がモジュールの
  クラスになり、モジュールにないクラスを読むと `E_CSS_MODULE_CLASS` です。モジュールのセレクタは SFC の行で報告します。
  `<script setup>` の最上位で `const s = useCssModule()` と書けば、テンプレートの `s.x` も同じように読みます。それ以外の書き方の
  `useCssModule()`、`<style module scoped>`、`lang="scss"` などのモジュールは `U_VUE_CSS_MODULE`(Unknown)です。
- `<style scoped>` と通常の `<style>` が 1 つのファイルにあれば、シートごとにその種類で判定します。
- `lang="scss"` などのプリプロセッサの `<style>` は、変換せずに CSS として読み、`U_VUE_STYLE_LANG`(not checked)を出します。
  CSS としても正しい部分(クラスと宣言だけの SCSS)は検査されます。`$gap: 4px;` のような変数はルールの外の宣言として読めず、
  そのシートは `U_LAYOUT_CSS`(not checked)になります。
- `<script setup lang="ts">` の型は props のリテラルの union と既定値のためだけに読みます。ほかの型は検査しません。

## アプリで使う

[`examples/vue-app/`](../../examples/vue-app/) を作って分かったことです(経緯は [REPORT.md](../../examples/vue-app/REPORT.md))。

### ページの CSS は 1 つのファイルにし、checker にも渡す

```json
{
  "scripts": {
    "check": "git ls-files -z -co --exclude-standard 'src/*.vue' | xargs -0 veriss-vue --page-css src/page.css --font system-ui=fonts/stand-in.ttf --viewport 320-1280"
  }
}
```

- `main.js` で `import './page.css'` するファイルと同じものを `--page-css` に渡すと、検査とブラウザーで同じページの CSS になります。
  省くと既定の `*{box-sizing:border-box;margin:0}` で、ページ側の `body { display: grid }` などは見ません。
- checker のページには `#app`(マウント先)がありません。コンポーネントの root が `body` の直下に置かれます。ページの配置は
  `body` に書き(`body { display: grid; grid-template-columns: minmax(0, 1080px); justify-content: center; padding: 0 16px }`)、
  `#app` には書かないでおくと、ブラウザーでは `#app` が、checker ではコンポーネントの root が同じ列に入ります。

### テキストを測る(`--font`)

フォントファイルを渡さないと、テキストは「1 行、最小幅なし」と仮定され、はみ出し・1 行の約束・文字 200% はどれも検査されません。
`system-ui` のようにファイルのないフォントでも、`--font system-ui=<代わりのファイル>` で代わりのフォントで測れます。
計算後の font-family の先頭(`font: 1rem/1.5 system-ui, …` なら `system-ui`)の名前で渡します。代わりのフォントの幅なので、
OS の実際のフォントと数 px ずれます。余裕のない箇所は、ブラウザーでも確かめてください。例のアプリでは、これで初めて
次のものが見つかりました: 200% の文字で「Add」が 96px の列に入らない(`E_A11Y_TEXT_RESIZE`)、`justify-content` が効いていない
(`W_LAYOUT_DECLARATION_INERT`)。

測れるのは、テンプレートに書いた文字と、長さの約束のある動的な文字です。

- `{{ book.read ? 'Mark unread' : 'Mark read' }}` は placeholder(`…`)です。`<template v-if="book.read">Mark unread</template><template v-else>Mark read</template>`
  と書くと、2 つの文字がそれぞれの状態で測られます。
- `{{ unread }} unread` のような動的な文字は、`data-text-one-line data-text-max-length="10" data-text-chars="0123456789 unread"`
  で「1 行、10 文字まで、この文字だけ」と約束すると、最悪の文字列で測られます(例のバッジで 1 秒ほど)。
- 2 行で切る見出し(`-webkit-line-clamp`)や、`text-overflow: ellipsis` で切る文字は、長さの約束を付けられません(1 行の文字だけが対象)。
  切り方を CSS で決めておき、長い値はブラウザーで確かめます。
- `html` / `body` の font-size は `1rem` か `100%` にします(`16px` は `W_LAYOUT_ROOT_FONT_FIXED`)。今は `%` だと継承したテキストが
  測られないので、`font: 1rem/1.5 …` と書きます。

### checker が配置を解けない書き方と、その言い換え

| 書いたもの | 出るもの | 解ける書き方 |
|---|---|---|
| `max-width: 1080px; margin: 0 auto; width: 100%` | `U_LAYOUT_CSS`(auto margins は px の width のときだけ) | 親の grid の列で決める: `grid-template-columns: minmax(0, 1080px); justify-content: center` |
| `padding: … max(16px, calc((100% - 1080px) / 2))` | `U_LAYOUT_CSS`(px でない長さ) | 同上 |
| `justify-self: center` / `justify-items: center`(grid の item) | `U_LAYOUT_CSS` | 幅のある block を `margin-inline: auto`(`width: 160px`) |
| `height: 100%`(grid の item の中) | `U_LAYOUT_GEOMETRY` | 消す。grid の item は既定で伸びる(`align-items: stretch`) |
| `flex: 1 1 auto` の文字の item | `U_LAYOUT_FLEX`(内容の幅が分からない) | `flex: 1 1 0%`、または `--font` で文字を測る |
| `<input>` の `min-height` だけ | `U_LAYOUT_GEOMETRY` | `display: block; width: 100%; height: 44px` |

### `v-for` の要素は同じ選択をする

`v-for="o in options"` の各ボタンに `:class="{ active: model === o.value }"` を付けると、checker は「全部 active」と「どれも active でない」
の 2 つを検査します(1 つだけ active の状態は作りません)。塗りの色とコントラストは両方の状態で検査されるので、セグメントの見た目の
検査には足ります。「active は 1 つだけ」は checker では確かめられないので、ブラウザーで確かめます。

### 子のコンポーネントは別々に検査する

`App.vue` の中の `<AppHeader>` などは `U_VUE_COMPONENT`(not checked)です。子のファイルも同じコマンドに渡します。
`data-noshift` は子のタグに付けず(`E_SCOPE_CONTRACT`)、自分の要素で包んでそこに付けます(例の `App.vue` の `.controls`)。
