# veriss で判定できる書き方(安全なサブセット)

veriss は、判定できない書き方に出会うと Unknown にする(成功にはしない)。このページは、自分で書くコンポーネントやページを、
veriss が判定できる形で書くための規約である。エンジンが何を計算するかは [layout-checking.md](layout-checking.md) にあり、
ここではそれを「書く側の規則」に直している。

各項目は次の 3 つを持つ。

- **書いてよい形**
- **外れたときに出る Unknown**(メッセージの先頭)
- **代わりの書き方**

自分で書き換えられない CSS(コンポーネントライブラリの CSS)の扱いは、最後の節にある。

## 1. 箱の並べ方

- 子を並べる箱は、grid か flex にする。
  - flex は `flex-direction: row | column`、`flex-wrap: nowrap`(row なら `wrap` も可)、すべての item で `order: 0`。
- grid の列は、px か `minmax(0, Nfr)` にする。
  - 素の `1fr` は、中身による最小幅を持つ。veriss がそれを判定できるのは、中身の最小幅が定数で分かる場合だけで、それ以外は Unknown になる。確実に判定させるには `minmax(0, 1fr)` と書く。
- grid の item を `justify-self: start | center | end` で寄せるなら、px の `width` を書く(`max-width` / `min-width` も書くなら px)。
  - 領域より広い item は、寄せても領域からはみ出す(`E_LAYOUT_ITEM_SIZE`。ブラウザーは unsafe に寄せるので、center なら両側に出る)。
  - center と end では、幅と終点の margin の和が領域に入る必要がある(入らないと始点が領域の外に出る。start なら終点の margin ははみ出してよい)。
  - `max-width` / `min-width` が px でない(`%` など)と Unknown になる。寄せる位置は、それで抑えたあとの幅で決まるため。
- `float` と段組(`columns`)は使わない(`Unsupported layout property: clear` / `columns`)。
- `position: absolute` / `fixed` の箱には、両方の軸に inset を書く(`top` か `bottom`、`left` か `right`)のが確実。
  - 書かない軸は静的位置(流れの中にあったときの位置)に置かれる。
  - veriss が静的位置を求められるのは次の場合。
    - grid の container の中。
    - block の container の中。
    - flex の container の中で、container が始点に揃えるとき。ltr で、`justify-content`・`align-content`・item の `align-self`(stretch は flex-start 扱い)が始点のもので、始点の margin がないとき。
  - flex で中央揃えなどにしていると、その軸は Unknown になる。
  - flex の container(row の flex の item として高さが伸ばされるもの)の中の absolute の箱で、`bottom` か `%` の `top` / `height` を
    書くと、伸ばされた高さが 0 になりうる所では Unknown になる。WebKit だけが、高さ 0 に伸ばされた flex の container の中の
    absolute の箱を、伸ばす前の中身の高さに対して置く(Chromium と Firefox は 0 に対して)。`top` と px の `height` で置くか、
    container に高さか padding を持たせる。
  - absolute の箱の containing block(`position: relative` の箱)は、スクロールする祖先や `overflow: hidden` の祖先の中にあってよい。
    箱と containing block の間に clip する祖先を挟まない(その祖先は箱を clip しないので、判定が難しくなる)。
- flex の item には、主軸の大きさを書く(px か % の `width` / `flex-basis`、または `flex: 1` のように basis 0 で伸ばす)。
  - px か % の `width` の item は、既定の `flex-shrink: 1` と `min-width: auto` のままでよい。行が縮むときの最小幅は min(`width`, 中身の min-content 幅)(css-flexbox §4.5)。中身の min-content 幅が分かる(px 幅の箱、幅の契約のあるテキスト(`white-space: nowrap` のラベルなど)、それらを並べた flex 行)なら、veriss は縮む行も判定する。分からない中身では、行が縮まない(item の合計が container に収まる)ときだけ判定でき、縮む行は Unknown になる。中身より小さく縮ませたい item には `min-width: 0` を書く(はみ出す文字は `overflow: hidden` と `text-overflow: ellipsis` で切る)。
  - px の `flex-basis` と px の `width` を両方書いた item(`min-width: auto`)も判定できる。基準は basis、最小幅は min(`width`, 中身の min-content 幅)(`max-width` で抑える)。`width` が basis より大きいと最小幅が基準を超えうるので、縮まない item でも中身の min-content 幅が分かる必要がある。`width` が % だと Unknown。
  - 縮む % の item の重み(shrink × 内側の大きさ P·W − e)は、どの item も e / P が同じ(同じ % に同じ padding と border など)なら判定できる。違うと重みが幅で変わるので Unknown。
  - % の `width` / `flex-basis` に px の `max-width` を組み合わせた item(中央寄せの最大幅の容器 `width: 100%; max-width: 1280px; margin: 0 auto`)は判定できる。`max-width` を % にすると Unknown になる。
  - `flex-basis: auto` で幅も auto の item は、中身の大きさで決まる。veriss がそれを求められるのは、テキストの寸法が分かる葉の箱など一部だけで、それ以外は Unknown になる(`flex-basis: auto with an auto width uses the content size`)。`overflow: hidden` の item(縦横とも hidden か clip か visible)も、基準は中身の max-content 幅で、最小幅は 0。`overflow: auto` / `scroll` はスクロールバーの幅が入りうるので Unknown。
    - 中の img は、px の幅か、px の高さと比(画像ファイルの大きさか `width` / `height` 属性)を持たせる。svg は `width` 属性か px の幅を書く(幅も viewBox もない svg の 300px は、Firefox で min-content が 0 になる)。
    - 中の input・select・textarea には px の幅を書く(既定の幅はブラウザーで違うので、幅が auto だと Unknown: `has a replaced or form element … without a px width`)。
- block の中に inline-level の箱(`inline-block` / `inline-flex` のボタン)を置くなら、その block の中身をその箱 1 つにする
  (チェックリスト I22)か、そうした箱だけを空白を挟まずに並べる(I30: baseline のテキストは同じフォント。折り返すところでは、箱の baseline の高さもそろえる)。箱は中身の幅になり、`text-align`(start / left / center / right / end、ltr)のとおりに行に載る(行より広ければ行頭)。center / right / end では箱の左右の margin を 0 にする。
  - 高さまで判定させるには、箱にテキストを入れ(inline-block は自分のテキストか、上下の margin のない block のテキスト 1 つ、inline-flex はテキストを持つ子 1 つ)、
    `vertical-align: baseline`(既定)、上下の margin 0、親とテキストを同じフォントの family にし、親の `line-height` を px か数値にする。
    親の line-height は、箱の高さより十分小さくする(テキストの baseline の上下に 1〜2px の余り)か、親とテキストを同じフォント(大きさ・weight・line-height も)にする。外れると
    `… is inline-level inside the block container …` の Unknown になる。
  - 2 つ以上並べる、margin を付けて中央や右に寄せる、テキストのない箱を置く場合は、親を flex にする(`display: flex; gap; justify-content`)。
- バナー(`<div><a href><img></a></div>`)のように、block の中身を inline の画像 1 つ、またはそれを包むリンク 1 つにするなら
  (チェックリスト I28)、リンクには padding・border・margin とフォントの変更を書かない。行の高さを決めるため、次のどれかにする。
  画像に `display: block` を書く(いちばん簡単)、親に `font-size: 0`、画像に `vertical-align: top` と親に画像以下の px の `line-height`、
  親のフォントを宣言して font 契約に `ascent`・`descent` を書く(Chromium のみ)。どれでもないと、画像の下のディセンダーの隙間が
  分からず `U_LAYOUT_INLINE` になる。画像の高さは px か、比(`images` のファイルの大きさか `width` / `height` 属性)と px か % の幅で決める。
- 意図して重ねる箱は、`position: absolute` か、grid の同じ領域に置いたうえで、重なりを宣言する
  (宣言のない重なりは `E_LAYOUT_OVERLAP`)。

- 中身の幅にそろえる箱(`width: fit-content` / `min-content` / `max-content`)は、block の流れの中に置き、`min-width` / `max-width` を書くなら px にする(I18)。column の flex の item と、inset が片方だけの absolute の箱の `width: fit-content` も判定できる。left と right の両方を書いた absolute の箱、grid の item、`fit-content(<長さ>)` は Unknown になる。

## 2. 寸法

- 長さは px、%、viewport 単位、`rem` / `em`(既定のフォントサイズで解決する)、`calc()`(演算子の両側に空白)。
- `margin: 0 auto` などの auto の margin で寄せる箱の padding と border は px で書く(`%` は Unknown)。border-box で padding と border の和が
  幅より大きい箱は、その和の幅として寄せる(`E_LAYOUT_BOX_EDGES` も出る)。
- `box-sizing: border-box` を推奨する。content-box の `width: 100%` は、padding と border の分だけはみ出す(`W_LAYOUT_CONTENT_BOX_FULL`)。
- 画像と動画には、`max-width: 100%` と、`aspect-ratio` か `width` / `height` 属性を付ける。
- 中身で高さの決まる block の容器(開閉する区画、スクロールする一覧)の `max-height` は px で書く。高さは min(中身, max-height) で判定する。
  % と `calc()` の `max-height`、flex の item の `max-height` は Unknown になる。最後の子の下の margin が容器を突き抜ける形も Unknown
  (容器に `padding-bottom` か `overflow: auto` を付けるか、margin を padding にする)。

## 3. テキスト

- テキストと子要素を、同じ箱の中に混ぜない。
  - 混ぜたいときは、テキストを `<span>` で包む。
  - 混ざっていると、テキストは名前のない箱(anonymous box)になる。ページに `*` のセレクターがあると veriss は span で包めず、
    Unknown になる(`… mixes text with child elements …`)。
- テキストの寸法は、次のどちらかで与える。
  - テキストの契約(`boxes` オプション)
  - フォントファイル(`--font`)
  - どちらもなければ、1 行 24px と仮定するので、文字のはみ出しは判定しない。
- `line-height` は px か数値にする。
- `word-break: break-all` は、フォントファイルで測るテキストにだけ使える。測ったテキストは、break-all の改行で判定する(Chromium の改行)。
  寸法を仮定するテキストは Unknown になる。`keep-all` は、折り返すテキストでは Unknown になる。
- `line-break: strict` は、strict で改行が変わる文字のないテキストにだけ使える(そのテキストは auto と同じに配置する。Chromium と
  Firefox で実測。WebKit の折り返しは元から Unknown)。小書きかなと `ー`、測っていない文字(絵文字、`‐` など)、文字の分からない
  動的なテキストは Unknown になる。中の inline の要素と生成内容の文字も見る。
  `line-break` のほかの値(`normal`・`loose`・`anywhere`)は、折り返すテキストでは Unknown になる。
- `text-autospace` は、漢字・かなと英字・数字が隣り合わないテキストにだけ使える(初期値 `no-autospace` と同じに配置する。
  `normal` は 3 ブラウザーとも両者の間に 1/8em を足し、その幅は模していない)。`ABC日本`・`2024年` のように隣り合うテキスト、
  inline の要素・生成内容・動的なテキストの境目で隣り合いうるテキストは、1 行でも Unknown になる。`no-autospace` はいつでも使える。
  lang が中国語(`zh` など)のブロックでは、`日本!`・`東京,大阪.` のように漢字・かなと半角の約物が隣り合うテキストも Unknown になる
  (Chromium が空ける)。漢字と英数字の間の見えない文字(ZWJ・双方向制御文字など)は隣り合いを切らない。ソースの改行も、
  全角・半角の文字(漢字・かな・半角カナ・注音字母など。ハングルは除く)の間では隣り合いを切らない(Firefox は改行を消す)。
  - 言語は `lang` 属性から取り、`<html>` に `lang` がなければ `<meta http-equiv="content-language">`(最後のもの。1 つの言語タグで
    ないものがあれば分からないとみなす)から取る。HTTP の `Content-Language` ヘッダーは見えないので、`<html>` に `lang` も
    pragma もない文書は中国語でない(ヘッダーが中国語を指さない)と仮定する。中国語のページでは `<html lang>` を書く。
    `<html>` を含まない断片では文書の言語が分からないので(`hyphens: auto` と同じ)、断片の中に `lang` がなければ中国語でありうる
    とみなす(`日本!` は Unknown になる。`日本。` は変わらない)。
  - break-all の中でも、`$ % + \\` が漢字・かなの隣にある場合と、`-` の後に Latin-1 の文字が来る場合は Unknown になる(前後の文字で改行が変わる)。
- `text-box`(`text-box-trim`)は使わない(Unknown)。

## 4. border と背景

- `border` / `border-top` などの一括指定は、width・style・color をどの順でも書いてよい(省略も可)。
- 角丸は `border-radius` の一括指定で書く。角ごとの longhand(`border-top-left-radius` など)は、当たる箱が Unknown になる。
- `border-image` は使わない(`border-image: none` のリセットはよい)。
- 枠のない箱には `border: none` か `border: 0` と書く。style を書かずに幅だけ書くと、border は描かれず、`W_CSS_BORDER_NO_STYLE` になる。

## 5. 状態(`:hover` / `:focus` / `:active` / `:checked` …)

- 状態のルールは、次の 2 つの範囲で書く。
  - 描画だけを変える: `color`、`background`、`border-*-color`、`border-radius`、`outline`、`box-shadow`、`text-decoration`、
    `opacity`、`visibility`、`cursor`
  - `transform` / `translate` / `scale` / `rotate` で箱を動かす
- `:hover` と `:focus` でレイアウトを変えるルールは、veriss が hover・focus した状態で配置し直して検査する。
- `:active` でレイアウトを変えるルール(押したときに中身を下げる `padding-top` など)は、veriss が押した状態(マウスとキー)で配置し直して検査する。
  押した状態だけで起きる違反は「押している間」として報告する。押したときのずれは、入力に続くずれなので報告しない。
  - hover で別の箱がずれれば `E_LAYOUT_HOVER_SHIFT`、focus でずれれば `W_LAYOUT_FOCUS_SHIFT` になる。
- それ以外の状態(`:checked`、`:target`、`:disabled` との組み合わせなど)で、レイアウトを変えない。
  - 変えると Unknown になる(`State selector rules may only change paint …`)。
- 1 つの複合セレクターに書ける状態は 1 つ(`.btn:hover:not([disabled])` は可、`.btn:hover:focus` は Unknown)。
- 状態を結合子の前に置かない(`.check:checked + span::before`、`.row:hover > td`)。
  - Unknown になる(`… a state or pseudo-element before a combinator`)。
  - 代わりに、状態を持つ要素自身か、スタイルを当てる要素に属性を付けて、属性セレクターで書く。
    例: `<span data-checked="true">` と `[data-checked="true"]::before`。属性セレクターは veriss が読める。属性の値をどう展開して検査するかは、アダプターの対応範囲([component-lint.md](component-lint.md))による。
- `:has()` の引数は、先頭の結合子(`>`、`+`、`~`、なしは子孫)のあと、`>` と子孫の結合子で下へたどれる(`.btn:has(> span:only-child > svg)`)。
  引数の中で状態を使うものと、2 つ目以降に `+` / `~` を使うものは Unknown になる。

## 6. 擬似要素

- `::before` / `::after` には `content` を書く。ないと生成されず、`W_CSS_PSEUDO_NO_CONTENT` になる。
  - `*, *::before, *::after { box-sizing: border-box }` のような全称のリセットは、報告しない。
- `::-webkit-scrollbar` で太さを変えるなら、`width`(縦のバー)と `height`(横のバー)を px で書く(`display: none` か `0` で隠す)。
  - 宣言したスクロールバーのプロファイルごとに、それを描くブラウザー(Chromium と Safari。Firefox は無視する)の場合を `<name>+webkit-scrollbar` という別の場合として、この太さでも検査する。px でない太さ(書かない・`em`・`%`・`:vertical` などの擬似クラス付き)は、その容器だけ `U_LAYOUT_SCROLLBAR`。`-thumb`・`-track` などの部品は塗るだけで、配置には関係しない。
  - スクロールバーの幅は `scrollbar-width`、場所の確保は `scrollbar-gutter: stable` でも書ける。
  - Chromium と Safari は、`scrollbar-width` / `scrollbar-color` があると `::-webkit-scrollbar` を無視する(F130)。

## 7. HTML の要素と属性

- 寸法と色は CSS で書く。
  - `width` / `height` 属性を使ってよいのは、`img`・`video`・`canvas`・`iframe` と `svg` だけ。表の `th width="320px"` は、
    当たる要素が Unknown になる(`HTML rendering attribute needs an adapter: width`)。CSS の `width` で書く。
  - それ以外の要素では、`width` / `height` / `size` / `color` / `align` などは効かない(`W_HTML_ATTRIBUTE_INERT`)。
  - iframe の `frameborder` は `"0"` か `"no"` で書く(UA の 2px の枠線が消える)。`"yes"` や `""` はエンジンで解釈が違う(Unknown)。
    `scrolling`・`marginwidth`・`marginheight` は iframe の中にだけ効くので、受け付ける。
- コンポーネントの props を DOM に漏らさない。
  - styled-components では transient props(`$size`)にする。
  - 漏れても描画には効かないので、veriss は止まらない。ただし `size` などの HTML の属性名は警告になる。
- `<hr>`、`<br>`、`<col>` / `<colgroup>` は、今は大きさを持つ箱として扱えない(`Native or foreign element needs a size adapter`)。
  - 区切り線は、`border-top` を持つ `<div role="separator">` か、`border-bottom` で書く。
  - 改行は、ブロックを分けて書く。
  - 表の列幅は、`th` / `td` の CSS で書く。
- `contenteditable` は Unknown になる(フォーカスと編集の挙動を持つため)。

## 8. 使えない CSS(Unknown になるもの)

| 書き方 | 代わり |
|---|---|
| `float`、`columns` | grid / flex |
| `mix-blend-mode` | なし(描画の合成は判定しない) |
| `text-box` | `line-height` と padding で揃える |
| `border-image` | `border` と `background` |
| 角ごとの `border-*-radius` | `border-radius` の一括指定 |
| SVG の `stroke-*` を CSS で書く | svg の属性で書く(`stroke-width="2"`) |
| `pointer-events` の SVG 用の値(`all`、`visiblePainted` など)が inline の svg に届く | `auto` か `none`(SVG でない要素では、これらの値は `auto` として判定する) |

当たる要素がページにない場合、これらのルールは何もしないので、Unknown にはならない。

## 9. コンポーネントの書き方

[examples/safe-subset/svelte](../examples/safe-subset/svelte) に、この規約で書いた Svelte のコンポーネントがある
(`tests/safe-subset-examples.test.mjs` が lint の結果を、`e2e/layout-safe-subset.spec.mjs` が 3 ブラウザーでの箱を確かめる)。
書いていて Unknown や違反になったものと、その直し方:

- 根に置かれ方を書く([component-lint.md](component-lint.md) の `host`)。幅を埋めるもの(ヘッダー、カード、フォームの項目、レイアウト)は
  `fill`(列に置くなら `fill 280px 640px`)、中身の幅になるもの(ボタン、タグ)は `fit`。同じコンポーネントでも、置かれ方を取り違えると
  Unknown になる(中身の幅になった `width: 100%` の img は、大きさが確保されない error にもなる)。
- 一覧には件数の範囲を書く(`<ul data-veriss="items: 0..8">{#each …}`)。書かないと 0〜2 件しか調べず、3 件目から折り返す・はみ出す形を
  見逃す(TagList は 0〜8 件で 3 ブラウザーと照合)。
- flex / inline-flex の箱にテキストを直接入れない(`<a class="action"><span>Sign in</span></a>`)。
- 狭い列(畳んだサイドバー)のテキストは、はみ出す(`E_LAYOUT_CONTENT`)。省略するなら `overflow: hidden; text-overflow: ellipsis` と書く。
- コンポーネントの中の `<button>` には `font: inherit`(UA のフォントのままになる)。
- svg のアイコンの path には `fill`(`fill="none"` と `stroke="currentColor"`)を書く。色が決まらないとコントラストが Unknown。
- `aria-*` に真偽値を直接渡さない(`aria-busy={busy ? "true" : "false"}`)。値が不正かもしれず Unknown。
- 入力欄の枠は背景と 3:1(`#a1a1aa` は白の上で 2.56:1、`#71717a` なら足りる)。
- `list-style: none` の一覧には `role="list"`(Safari / VoiceOver が一覧として読まなくなる)。

- 折り返す動的なテキストには、`max-length` と `lines: N` を書き、`min-height` で N 行分を確保する(`overflow-wrap: anywhere`)。
  最悪の文字列が N 行に収まらない幅は違反になるので、列の最小幅か `max-length` を合わせる(MediaCard)。

- 箱の幅をテキストに決めさせない(AppHeader)。ブラウザーはテキストの幅を解析の上界より狭く取ることがあり(intrinsicLow)、
  その幅で決まる箱と、その後ろの箱は Unknown(`U_LAYOUT_INTRINSIC`)になる。
  - grid の列は `auto` ではなく px か `minmax(0, 1fr)`。ロゴは px 幅の svg か img。
  - 右に寄せる操作は、`justify-content: flex-end` で中身の幅の箱を寄せるのではなく、ラベルを伸ばして(`flex: 1 1 0`)
    `text-align: end` で寄せる。
  - 中身の幅の項目(`flex: none` のリンク)は、範囲の最小幅でも列に収める。`overflow-x: auto` の列で、はみ出しの始まる幅が範囲の
    中にあると、その幅がテキストとともに動いて、区間の境目ごと決まらない。

- 一覧の項目の中で値が決まっている文字列(役割、状態)は、`{#if}` で書き分ける(DataTable)。each の項目の型(`'Owner' | …`)は
  読まれず、大きさを仮定したテキストになる。
- `lines: N` の高さが決まらない箱は、その後ろと親を止める。flex の行や表の行に置くなら `min-height` で N 行分を確保する。
  N 行を確保したくない短い文字列は、`max-length` を 1 行に収まる長さにして `lines: 1`(Breadcrumbs)。
- 省略記号(`text-overflow: ellipsis`)は推奨の規則の外として報告される。読めなくなる文字を作るので、折り返し(`overflow-wrap:
  anywhere` と `lines: N`)を先に考える。
- 状態で高さが変わる一覧(CardGrid)は、ページの `html { scrollbar-gutter: stable }` がないと `W_LAYOUT_SCROLLBAR_SHIFT` になる。
  例は `examples/safe-subset/page.css` のページに置いて検査する。
- `position: fixed` の箱は、アクセシビリティと重なりの検査にだけ使われ、配置の大きさは出ない。ダイアログはパネルを
  コンポーネントにし、置き場の幅を `host: fill 288px 400px` で書く(Dialog)。ページ側は名前を付けた `<dialog>` を
  `showModal()` で開いてフォーカスをパネルに移し、閉じると元の要素に戻す。
- 表は `table-layout: fixed` と `%` か px の列幅(DataTable)。px の列では、すべての列と `border-spacing` が
  最小の表幅に収まることを確認してから `overflow-x: auto` の包みを外す。

テキストの幅で決まる箱を健全に解析するには、テキストの幅を viewport と並ぶ変数として領域に入れる必要がある(`TODO.md` の保留)。

## 10. 書き換えられない CSS(コンポーネントライブラリ)

- ライブラリの CSS がサブセットの外にあっても、Unknown になるのは、そのルールが当たりうる箱だけである。
  - 宣言を読めないルールは、当たる箱だけが Unknown になる。
  - セレクターを読めないルールは、擬似クラスと擬似要素を外したセレクターに当たる箱だけが Unknown になる(どの状態で当たる箱も含む、上位集合)。描画だけを変えるルールなら、配置は判定され、その箱の色(コントラスト)だけを判定しない。
  - 要素や属性を読めない場合(大きさを持たない要素、効く属性、テキストと子要素の混在)も、その箱だけが Unknown になる。隠れている箱なら何も変わらない。
  - ページにないコンポーネントのルールは、何もしない。
- Unknown の箱の大きさに依存する箱(同じ container の後ろの兄弟、親)は、判定されない。そこから先は止まる。
- 結果の status は、Unknown の箱が 1 つでもあれば `unknown` になる。
  - ほかの箱の違反(`E_*`)は報告されるので、違反を探す目的には使える。
  - 「ページ全体が正しい」と言うには、Unknown の箱をなくす必要がある。ライブラリのコンポーネントを包むか、テーマで上書きする。

## このページの更新

veriss が新しい書き方を判定できるようになったら、その項目を「書いてよい形」へ移す。そのとき、次も合わせて更新する。

- [static-check-checklist.md](static-check-checklist.md) の対応する項目
- Unknown のメッセージ

3 ブラウザーでの実測が前提である。§1〜§3 の書き方は、seed つきの生成器が作るページで 3 ブラウザーと照合し続けている
(`e2e/layout-fuzz-safe-subset.spec.mjs`、[チェックリスト I27](static-check-checklist.md))。

実ページの CSS がこのサブセットにどれだけ収まるかの測定: [evals/reports/2026-11-28-safe-subset-coverage.md](../evals/reports/2026-11-28-safe-subset-coverage.md)。
