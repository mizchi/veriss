# veriss の検査ルール一覧(役割別)

veriss の検査コード(約 420 個)を役割ごとに分け、**何が検査できて、何が検査できない(Unknown)か**を表にしたもの。
各役割の先頭の画像は、その役割の代表例を **NG(検出される書き方)と OK(直した正常系)の組**で Chromium で描き、
それぞれに veriss が返した判定を並べたもの(赤い破線 = NG で指摘された箱、緑の破線 = OK の同じ箱)。OK の側はどれも
verified で指摘なしになる。Web 版: https://mizchi.github.io/veriss/

- コードの頭文字: `E_` = 誤り(多くはブラウザーでの描画や操作の失敗。10 の「仕様のみ」の行は、描画に出ないマークアップの適合性の誤り)、`W_` = 警告(ほぼ確実に書き間違い)、`U_` = Unknown(検査しなかった。成功にはしない)
- 「判定」の欄: **検査可** = 静的に決まり、3 ブラウザー(Chromium・Firefox・WebKit)で実測して照合済み/**一部** = 条件付きで検査し、
  外れる場合は Unknown/**仕様のみ** = マークアップの適合性で、描画には出ない(ブラウザーの照合がない)/**差を報告** = ブラウザーで結果が違うので
  解析は Unknown にし、違うこと自体を警告する
- 出典: F・A〜G の番号は [static-check-checklist.md](static-check-checklist.md)、直し方の文言は `packages/adapter-core/src/lint.mjs`

## 全体の表

| # | 役割 | 何を見るか | 入力 | 主なコード | 検査できる | 検査しない(Unknown) |
|---|---|---|---|---|---|---|
| 1 | [CSS の構文](#1-css-の構文宣言ごと捨てられる値) | ブラウザーが宣言ごと捨てる値 | CSS だけ | `W_CSS_*_INVALID` など 18 | 構文が閉じた値(calc の空白、色、キーワード、grid のトラック…) | `var()` を含む値、`-webkit-` の値、システムフォント |
| 2 | [at-rule とカスケード](#2-at-rule-とカスケード) | 決して当たらない `@media`・`@supports`、層や順番で負ける規則 | CSS だけ | `W_CSS_MEDIA_*` など 16 | 範囲が空の query、不正な query・`@property`・`@font-face`、層の順 | 別ファイルの `@import`、query の並びで当たりうるもの |
| 3 | [効かない宣言](#3-文脈で効かない宣言) | 受け入れられるが何もしない宣言 | CSS + box の祖先 | `W_LAYOUT_DECLARATION_INERT` ほか 31 | 親の display・position・表の境界モデルなどで決まる 80 以上の組み合わせ | ブラウザーで効き方が違う組み合わせ(除外して記録) |
| 4 | [セレクタ × DOM](#4-セレクタ--dom) | DOM の形や状態のせいで当たらないセレクタ | CSS + DOM | `W_CSS_STATE_UNREACHABLE` ほか 7 | フォーカス・リンク・フォームの状態、HTML の解析が補う要素 | 動的な属性(tabindex・lang・dir・value)、外から渡される子 |
| 5 | [HTML の構造と属性](#5-html-の構造と属性) | 解析で組み替わる構造、効かない属性 | HTML | `W_HTML_*` 7 | `<p>` の中の `<div>`、入れ子の `<a>`、効かない `width`・`disabled` など | DOM API で組み立てた木(React など)では構造の検査をしない |
| 6 | [配置(収まり・はみ出し)](#6-配置収まりはみ出し重なり) | すべての viewport 幅で箱が収まるか | CSS + box tree | `E_LAYOUT_*` 25、`W_LAYOUT_*` 28 | grid・flex・block・絶対配置の幅と高さ、トラック、文字の改行 | float、表の自動配置、bidi の混ざった rtl、行を高くする inline |
| 7 | [画像・メディア](#7-画像とメディア) | 場所を取らない画像、歪み、srcset | HTML + CSS | `E_LAYOUT_IMAGE_*` ほか 12 | 幅・高さ属性、縦横比、`sizes` と実際の幅 | 動的な `srcset`・`media` |
| 8 | [レイアウトシフトと動き](#8-レイアウトシフトとアニメーション) | 状態の切り替え・ホバー・アニメーションで動く箱 | CSS + 状態 | `E_LAYOUT_*_SHIFT`、`E_NOSHIFT_*` ほか 17 | `:hover`・状態の間の位置の差、easing の行き過ぎ、CLS の上限 | 配置が Unknown の状態、色が読めないアニメーション |
| 9 | [a11y: 見え方と幾何](#9-アクセシビリティ見え方と幾何) | コントラスト、覆い、フォーカス、ターゲットの大きさ | CSS + box tree | `E_A11Y_*` 約 40 | 色と背景の鎖、描画順と当たり判定、フォーカスの見え方 | 回転した箱、スクロール容器の中の覆い、モデル化しない色 |
| 10 | [a11y: 意味と構造](#10-アクセシビリティ意味と構造) | 名前、label、alt、見出し、landmark、ARIA | HTML(+ 描画される/されない) | `E_A11Y_*`・`W_A11Y_*` 約 70 | 静的な属性と、幅ごとに描かれる要素 | 動的な aria-label・role・alt など(`U_A11Y_*`) |
| 11 | [ブラウザー差](#11-ブラウザーで結果が違うもの) | 一部のブラウザーだけが効かせる書き方 | CSS | `*_BROWSER_DEPENDENT` ほか 6 | 差があること自体(`browsers` 付き) | 配置そのもの(Unknown のまま) |
| 12 | [コンポーネントの境界](#12-コンポーネントの境界) | セレクタがコンポーネントの外に届くか | adapter の結果 | `E_SCOPE_*` 6 | React・Vue・Svelte の状態と子コンポーネント | 動的な class・style・spread(`U_REACT_*` など) |
| 13 | [検査しないもの](#13-検査しないものunknown) | 解析が扱わない入力 | — | `U_LAYOUT_*` 約 45 | — | 理由のコードを出し、成功にしない |

---

## 1. CSS の構文(宣言ごと捨てられる値)

ブラウザーは不正な値を宣言ごと捨て、前の値が残る。veriss もブラウザーと同じく捨てて配置する。

![calc の空白](rule-catalog/syntax.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `W_CSS_CALC_OPERATOR_SPACE` | `calc(100%-10px)`: `+`・`-` の両側に空白がない(F89) | 検査可 |
| `W_CSS_UNITLESS_LENGTH` | `width: 100` のような単位のない長さ(F93)。標準モードが前提 | 検査可 |
| `W_CSS_IMPORTANT_TYPO` | `!imporant` など `!important` の綴り違い(F86) | 検査可 |
| `W_CSS_COLOR_INVALID` | 桁数の違う 16 進、`hsl(120, 100, 50)` のような形の混ざった色(F107) | 検査可 |
| `W_CSS_KEYWORD_INVALID` | `display: flexbox`、`text-align: middle`、不正な `will-change`(F109・F116) | 一部(キーワードの集合が閉じたプロパティだけ。`var()`・`-webkit-` は見ない) |
| `W_CSS_FONT_INVALID` | 引用符のない `3D Font`、size か family のない `font`(F99・F100) | 一部(システムフォントと `var()` は見ない) |
| `W_CSS_GRID_TRACKS_INVALID` | `repeat(auto-fill, 1fr)`、`minmax(1fr, …)` など(F101) | 一部(`var()`・`subgrid` は見ない) |
| `W_CSS_GRID_AREAS_INVALID` | 行ごとに数の違う、長方形でない `grid-template-areas`(F52) | 検査可 |
| `W_CSS_TIMING_INVALID` | `transition: opacity 300`、知らない easing 名(F114) | 検査可 |
| `W_CSS_BACKGROUND_INVALID` | 最後の層以外の色、位置のない `/` など(F115) | 検査可 |
| `W_CSS_IMAGE_INVALID` | `background-image: https://…`(`url()` のない URL)、`"close.png"` のような文字列。一括指定 `background` の画像の位置にあるものも(F134)。以前は URL の `:` で PostCSS が止まり、シート全体が `U_LAYOUT_CSS` だった | 検査可 |
| `W_CSS_STRAY_COLON` | 値の中の関数・文字列の外の `:`(セミコロンの書き忘れ `color: red` + 改行 + `background: blue`)。次の `;` までが 1 つの不正な宣言として捨てられる(F134) | 検査可 |
| `W_CSS_VAR_INVALID` | 値も代わりもない `var()`(計算値の時点で無効、F3) | 検査可 |
| `W_CSS_KEYFRAME_IMPORTANT` | キーフレームの中の `!important` | 検査可 |
| `W_CSS_IMPORT_IGNORED` | 先頭にない `@import` | 検査可 |
| `W_CSS_SELECTOR_LIST_VENDOR` | 並びの中の `-moz-`・`-ms-` の擬似でリスト全体が捨てられる(F132) | 差を報告(解析は Unknown) |
| `W_CSS_STYLE_ATTRIBUTE_DROPPED` | `style` 属性の中の規則・at-rule・対のない `}`・宣言でないもの。ブラウザーと同じく捨てる(F141) | 検査可 |
| `W_CSS_DUPLICATE_DECLARATION` | 同じ規則で 2 回書いたプロパティ(F6)。古いブラウザー向けの代わりの書き方は除く | 検査可 |
| `E_CSS_SHORTHAND_CONFLICT` | 同じ規則の中の一括指定と個別指定(E2) | 検査可(その状態の配置は解析しない) |
| `W_CSS_SHORTHAND_CONFLICT` | 同じ規則の中の一括指定と個別指定(`shorthandConflicts: 'warning'`、アダプタの既定) | 検査可(後の宣言が勝つものとして配置も解析する) |

## 2. at-rule とカスケード

![@media の and(](rule-catalog/atrule.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `W_CSS_MEDIA_NEVER` | 下限が上限より上で、どの viewport にも当たらない `@media`(F5) | 検査可 |
| `W_CSS_MEDIA_GAP` | ブレークポイントの間に当たらない幅が残る | 検査可 |
| `W_CSS_MEDIA_VAR` | `@media (min-width: var(--bp))`: query の中の `var()` は置き換わらない(F78) | 検査可 |
| `W_CSS_MEDIA_FEATURE_UNKNOWN` | `(min-widht: 600px)` のような綴り違いの feature で、決して当たらない query(F139) | 検査可(知っている feature から近い名前だけ) |
| `W_CSS_MEDIA_INVALID_LENGTH` | `(min-width: 600)`、`600 px`(F79) | 検査可 |
| `W_CSS_MEDIA_AND_SPACE` | `and(`・`or(`・`not(`(F87) | 検査可 |
| `W_CSS_MEDIA_EM_ROOT` | ルートの `font-size` を変えたページの `em`・`rem` の query(F125) | 検査可(報告だけ。解析は Unknown) |
| `W_CSS_SUPPORTS_INVALID` | `@supports` の `and(` など(F110) | 検査可 |
| `W_CSS_PROPERTY_INVALID` | 不正な `@property`(引用符のない syntax など。F111) | 検査可 |
| `W_CSS_FONT_FACE_INVALID` | font-family や src のない `@font-face`(F113) | 検査可 |
| `W_CSS_LAYER_OVERRIDDEN` | 詳細度で勝つのに層の順で負ける宣言(F112) | 検査可 |
| `W_CSS_CONTAINER_QUERY_NEVER` | container のない `@container`、当たらない大きさ | 検査可 |
| `W_CSS_KEYFRAMES_MISSING` | `@keyframes` のないアニメーション名(F1) | 検査可 |
| `W_CSS_KEYFRAMES_DUPLICATE` | 同じ名前の `@keyframes` の 2 つ目が 1 つ目を丸ごと置き換える(F135) | 検査可 |
| `W_CSS_COUNTER_UNUSED` | どの `content` も読まないカウンター(F102) | 一部(解析した CSS の中だけ) |
| `W_CSS_STATE_SHADOWED` | 後の規則に負けて見えない `:hover`・`:focus`(LVHA の順、F131) | 検査可 |

## 3. 文脈で効かない宣言

親の display、position、表の境界モデル、`white-space` などの文脈で、受け入れられても何もしない宣言。

![線の種類のない border](rule-catalog/inert.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `W_LAYOUT_DECLARATION_INERT` | 文脈で何もしない宣言の総称。static の `z-index`(F7)、決まりすぎた絶対配置(F13)、画像のない `background-*`(F15)、inline の `transform`・`text-align`・`overflow`(F36・F45・F57)、表の `gap`・`padding`・`border-radius`(F59・F60・F94)、セルの min/max(F43)、flex 項目の `clear`(F54)、高さのない親の `%`(F55・F56)、`nowrap` の下の `overflow-wrap`・`word-break`(F80・F106)、`col` の効かないプロパティ(F108)、absolute の `flex`・`order`(F118)、ドロップダウンの `option`(F121) ほか 60 以上 | 検査可(ブラウザーで違う組み合わせは除いた) |
| `W_CSS_BORDER_NO_STYLE` | `border-style` のない `border-width`(F14) | 検査可 |
| `W_CSS_PSEUDO_NO_CONTENT` | `content` のない `::before`・`::after`(F9) | 検査可 |
| `W_CSS_PSEUDO_NOT_RENDERED` | img・input・select などの `::before`(F32) | 一部(壊れた img と checkbox はブラウザーで違うので除く) |
| `W_CSS_ANIMATION_NO_DURATION` / `W_CSS_TRANSITION_NO_DURATION` | 長さのないアニメーション・transition(F2・F12) | 検査可 |
| `W_CSS_TRANSITION_AUTO` | `height: auto` と長さの間の transition(F8) | 検査可 |
| `W_CSS_TRANSITION_DISPLAY` | `allow-discrete` のない `display` の transition | 検査可 |
| `W_CSS_TRANSITION_UNREGISTERED` / `W_CSS_TRANSITION_PROPERTY_UNKNOWN` / `W_CSS_DURATION_UNITLESS` | `@property` のないカスタムプロパティ、`widht` のような綴り違い、単位のない数の変数の時間: 始まらない transition・animation(F136〜F138) | 検査可(綴り違いは知っているプロパティから近い名前だけ。`CSS.registerProperty` は見えない) |
| `W_LAYOUT_MIN_ABOVE_MAX` | min より小さい max(F4) | 検査可 |
| `W_LAYOUT_AUTO_MARGIN_ABSOLUTE` | 中央に寄らない絶対配置の `margin: auto`(F38) | 検査可 |
| `W_LAYOUT_CONTENTS_REMOVED` | 置換要素・フォーム部品の `display: contents`(none になる。F30) | 検査可 |
| `W_CSS_MARKER_IGNORED` / `W_CSS_SELECTION_IGNORED` / `W_CSS_PLACEHOLDER_IGNORED` / `W_CSS_VISITED_IGNORED` | 擬似要素・`:visited` が受け付けないプロパティ(F20・F22・F46・F47) | 検査可 |
| `W_CSS_BR_STYLED` | `<br>` に書いたスタイル(F120) | 差を報告(margin は Firefox、line-height は WebKit だけ) |
| `W_CSS_ISOLATION_SELF` | 混ぜる要素自身の `isolation: isolate`(F123) | 検査可(解析は Unknown) |
| `W_CSS_OVERFLOW_PROMOTED` | 片方の軸の `hidden` で、もう片方の `visible` が `auto` になる(F126) | 検査可(`clip` の組は Chromium だけ `clip` のままなので差を報告し、解析は Unknown) |
| `W_CSS_CONTAINER_UNIT_VIEWPORT` | container のない軸の `cqw`・`cqh` は画面の大きさ(`svw`・`svh`)になる(F133) | 検査可(解析は `cq*` の長さで Unknown) |
| `W_CSS_WRAP_RESTORED` | `nowrap` の後の `text-wrap: balance` が折り返しを戻す(F119) | 検査可 |
| `W_CSS_BOX_SIZING_NOT_INHERITED` | html・body だけの `box-sizing`(F127) | 検査可 |
| `W_CSS_MARGIN_PERCENT_WIDTH` | 縦の margin の `%` は幅に対する割合(F128) | 検査可(解析は Unknown) |
| `W_CSS_DIALOG_NOT_CENTRED` | リセット CSS で中央に来ない `<dialog>`(F129) | 検査可 |
| `W_LAYOUT_NEGATIVE_Z_BEHIND` | 先祖の背景の後ろに回る負の `z-index`(F72) | 検査可 |
| `W_LAYOUT_MARGIN_COLLAPSE_THROUGH` | 背景のある親を突き抜ける子の margin(F73) | 検査可 |
| `W_LAYOUT_FIXED_TRAPPED` | transform などの祖先に閉じ込められた fixed(F117) | 検査可 |
| `W_LAYOUT_STICKY_NO_INSET` / `W_LAYOUT_STICKY_INERT` / `W_LAYOUT_STICKY_SCROLLER` | inset のない sticky、動けない sticky、html と body の overflow で止まる sticky(F51) | 検査可 |

## 4. セレクタ × DOM

![tbody を飛ばす子の結合子](rule-catalog/selector.png)

![フォーカスできない要素の :focus](rule-catalog/state.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `W_CSS_STATE_UNREACHABLE` | 当たらない状態のセレクタ: フォーカスできない要素の `:focus`(F17)・`:focus-within`(F35)、`pointer-events: none` の `:hover`(F18)、`:checked`・`::placeholder`(F19)、`:link`(F48)、`:placeholder-shown`(F49)、`:required`(F50)、`:read-write`(F61)、`:dir()`(F63)、ブロック容器でない `::first-letter`(F37)、リスト項目でない `::marker` | 一部(動的な tabindex・value・dir、外から渡される子は報告しない) |
| `W_CSS_SELECTOR_IMPLIED_PARENT` | HTML の解析が補う tbody を飛ばす `table > tr`、`table > tr > td`(F26) | 検査可(HTML の解析を通るときだけ) |
| `W_CSS_CHILD_INDEX_HIDDEN_SIBLING` | template・script が数に入る `:last-child`(F33) | 検査可 |
| `W_CSS_EMPTY_WHITESPACE` | 空白だけの要素の `:empty`(F29) | 検査可 |
| `W_CSS_LANG_CODE` | `:lang(jp)` など国の符号(F62) | 検査可 |
| `W_CSS_SELECTOR_UNMATCHED` / `W_CSS_SELECTOR_RELATION` | テンプレートのどの要素にも当たらないセレクタ、構造と合わない関係 | 検査可(adapter が木を全部出すとき) |

## 5. HTML の構造と属性

![p の中の div](rule-catalog/html.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `W_HTML_RESTRUCTURED` | `<p>` の中の `<div>`、入れ子の `<a>`、表の外へ移される要素、`<form>` の中の `<form>`(F27)、表の外の `<td>`・`<tr>`(J1)、`li` の中の `li` など同じ種類の中の終了タグを省ける要素(J2) | 検査可(ソースの位置から。adapter のテンプレートは書いたままのマークアップから) |
| `W_HTML_SUMMARY_OUTSIDE` / `W_HTML_LEGEND_OUTSIDE` | details の子でない summary、fieldset の子でない legend(J3、J4) | 検査可 |
| `W_HTML_LABEL_EXTRA_CONTROL` | 複数のコントロールを含む label の、label されないコントロール(J5) | 検査可 |
| `W_HTML_CONTENT_MODEL` | button・span などの中の div、header の中の header、select の外の option ほか(J6、lint の `strict` だけ) | 仕様のみ(ブラウザーは書いたとおり描く) |
| `E_HTML_PARAGRAPH_CONTENT` | DOM で組み立てた木の、`<p>` の中の div・ul・table・見出し(J7) | 仕様のみ(DOM の木では描画は変わらず、解析した HTML と食い違う) |
| `E_HTML_QUIRKS_MODE` | `checkDoctype: true` のとき、doctype のない文書、または `<!doctype html>` 以外の doctype の文書(I44)。ブラウザーは quirks(または limited-quirks)モードで描くが、解析は標準モードを前提にする。宣言の規則(ほかの結果は残したまま violated) | 検査可(ソースの先頭から) |
| `U_HTML_QUIRKS_LAYOUT` | `E_HTML_QUIRKS_MODE` の文書で、標準モードで計算したレイアウトの結果(`E_LAYOUT_*`・`W_LAYOUT_*`・`U_LAYOUT_*`・`W_CSS_UNITLESS_LENGTH`)を結果として出さず、`quirksLayout` に移したこと(件数)(I47)。`E_LAYOUT_IMAGE_SIZE_UNDECLARED` は宣言で判定するので残す(足りない高さが百分率で、幅が宣言済みか比率から決まるときだけ移す) | Unknown |
| `W_HTML_ATTRIBUTE_INERT` | div の `width`・`bgcolor` など当てはまらない見た目の属性(F28) | 検査可 |
| `W_HTML_ATTRIBUTE_NOT_HTML` | HTML に書いた `indeterminate`、a の `disabled`、checkbox の `readonly`、number の `maxlength` など(F64〜F67) | 検査可 |
| `W_REACT_PROP_LEAK` | React の部品で、HTML・SVG の属性でも React 自身の名前でもない prop が DOM の要素に届く(`<Fill percentage={40}>`、`<Thumb isDragging>`、`error={false}`、`tabindex`)。styled-components v6 は transient(`$x`)以外の prop をすべて渡す。React が何をするか(属性として書く、「does not recognize」「non-boolean attribute」「Did you mean」と警告する)を、JSX の属性の行に書く。`.withConfig({ shouldForwardProp })` で外した名前は報告しない(#26) | 検査可(React の振る舞いは react-dom/server で照合。値が動的なものは名前だけで判定) |

## 6. 配置(収まり・はみ出し・重なり)

指定した viewport 幅の範囲(例: 375〜1280px)の**すべての幅**で、箱が割り当てられた場所に収まるかを式で解く(SMT)。
1 つでも収まらない幅があれば、その幅の例(witness)を添えて報告する。

![固定トラックのはみ出し](rule-catalog/overflow.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `E_LAYOUT_ITEM_SIZE` / `E_LAYOUT_TRACKS` / `E_LAYOUT_CONTENT` / `E_LAYOUT_FIT` | 項目・トラック・中身が割り当てより大きい(幅と高さ)。overflow が auto / scroll の軸の溢れは、契約で `fit` としない限りスクロールとして報告しない([ADR-0021](adr/0021-scroll-intent-from-css.md))。画像だけの行で strut の空いたディセンダーだけがはみ出すときは結果で判定し、箱そのもの・囲むスクロールコンテナ・ページを新たにスクロールさせるところ(すでにスクロールする範囲を 24px より広げるところ)だけ `E_LAYOUT_TRACKS`。hidden / clip で切れるだけ、visible で描かれないだけならエラーにしない(チェックリスト I41) | 検査可(grid・flex・block、測った文字) |
| `E_LAYOUT_PAGE_OVERFLOW` | viewport の幅をはみ出す | 検査可 |
| `E_LAYOUT_PROTRUSION` / `E_LAYOUT_OVERLAP` / `E_LAYOUT_TEXT_COLLISION` | 親からの突き出し、箱・文字の重なり(文字は両方が見える所だけ: 上に描かれる文字が不透明な背景の上にあり、その背景が下の文字を覆う所は遮蔽として免除に記録し `E_A11Y_TEXT_OBSCURED` に任せる。重なりは字形のある範囲で見る: content box、1 行(`white-space: nowrap`)なら行の高さだけ) | 検査可 |
| `E_LAYOUT_ABSOLUTE_START` / `_END` / `_ALLOCATION` / `_CLIPPED` | 絶対配置の箱が包含ブロックからはみ出した結果の害: `overflow: hidden` / `clip` の包含ブロックかその祖先に切られる(`_CLIPPED`)、中身の収まる容器かページをスクロールさせる、またはスクロール範囲を 24px より広げる(`_END`、横スクロール・余分なスクロールバー)、ページかスクロールコンテナの始端より前に出て届かない(`_START`)。切る・スクロールする祖先(なければ viewport)を `container` に示す。切られず、スクロールも増やさないはみ出し(ドロップダウン、カーソル線)は報告しない(integrity では `exempted`) | 検査可 |
| `E_LAYOUT_TABLE_WIDTH` / `E_LAYOUT_WRAP` / `E_LAYOUT_OVERFLOW_POLICY` | 表の幅、契約(contract)と CSS の折り返し・overflow の食い違い | 検査可 |
| `E_LAYOUT_FLOAT` / `E_LAYOUT_CONTAINER` | float と、解析しない種類の容器 | 拒否(その中は検査しない、と報告) |
| `W_LAYOUT_FIXED_TRACKS` / `W_LAYOUT_LONG_WORD` / `W_LAYOUT_VW_SCROLLBAR` / `W_LAYOUT_FULL_WIDTH_MARGIN` / `W_LAYOUT_CONTENT_BOX_FULL` | はみ出しの原因になりやすい書き方(px だけのトラック、長い単語、`100vw`、`width: 100%` と margin) | 検査可 |
| `W_LAYOUT_CLIPPED` / `W_LAYOUT_TRUNCATED` / `W_LAYOUT_LINE_CLAMPED` | `overflow: clip`・省略記号・行数制限で切られる文字 | 検査可 |
| `W_LAYOUT_ABSOLUTE_SCROLL_GROWTH` | 絶対配置の箱が、すでにスクロールする容器かページの範囲を 24px 以内だけ広げる(行の終わりを数 px 越えるカーソル線) | 検査可 |
| `W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE` | 包含ブロックがスクロールコンテナ(overflow auto / scroll)の外にある absolute: コンテナをスクロールしても箱だけ動かない(行に `position: relative` のないツリーの [+] ボタン) | 検査可(構造だけで判定。配置は Unknown のまま。`overflow: hidden` は報告しない。見えない箱(1px で overflow hidden / 空の `clip` / `clip-path: inset(50%)` 以上の visually hidden、`visibility: hidden`、自身か祖先の `opacity: 0`)はずれても見えないので報告しない) |
| `W_LAYOUT_SCROLL_NEVER` / `W_LAYOUT_NESTED_SCROLL` / `W_LAYOUT_CONTAINER_COLLAPSE` / `W_LAYOUT_GRID_AREA_UNKNOWN` / `W_LAYOUT_ABSOLUTE_PAGE` / `W_LAYOUT_MARKER_HIDDEN` / `W_LAYOUT_INLINE_GAP` / `W_LAYOUT_IMAGE_BASELINE_GAP` | スクロールしない容器、入れ子のスクロール、幅 0 の query 容器、知らない区画名、ページに対する absolute、隠れるマーカー、inline-block の隙間、画像の下の隙間 | 検査可 |
| `W_LAYOUT_HEIGHT_FIXED_TEXT` / `W_LAYOUT_LINE_HEIGHT_FIXED` / `W_LAYOUT_ROOT_FONT_FIXED` / `W_LAYOUT_FONT_ZOOM` / `W_LAYOUT_CONTROL_FONT` | 文字の大きさを変えると壊れる書き方 | 検査可 |
| `W_LAYOUT_PHYSICAL_IN_RTL` / `W_LAYOUT_VH_TOOLBAR` / `W_LAYOUT_SAFE_AREA` / `W_LAYOUT_INPUT_ZOOM` / `W_LAYOUT_HYPHENS_NO_LANG` / `W_LAYOUT_BALANCE_LINES` / `W_TEXT_DYNAMIC_UNBOUNDED` | rtl の物理プロパティ、モバイルの `vh`、safe area、iOS のズーム、lang のない `hyphens`、6 行を超える `balance`、上限のない動的な文 | 検査可 |

## 7. 画像とメディア

| コード | 検出すること | 判定 |
|---|---|---|
| `E_SVG_BOUNDS` / `U_SVG_BOUNDS` | インラインSVGの塗り・線が指定矩形を越える。省略時は各viewBox | 一部（HTMLの `inlineSVG` オプション。複雑な描画はUnknown） |
| `E_LAYOUT_IMAGE_SIZE_UNDECLARED` | 大きさを宣言していない画像(`img`、`picture` の `img`、`video`)。幅と高さの両方、またはどちらか一方と `aspect-ratio` を宣言していれば適合。ファイルの大きさによらない宣言のルール | 検査可(`images` は不要) |
| `E_LAYOUT_IMAGE_UNRESERVED` / `E_LAYOUT_IMAGE_RATIO` | 幅・高さ(か aspect-ratio)のない画像(大きさが中身によらない箱のただ一つの中身は、読み込んでも何も動かないので除く)、ファイルと違う縦横比 | 検査可(ファイルの大きさは `images` で渡す) |
| `W_LAYOUT_IMAGE_DISTORTED` / `W_LAYOUT_IMAGE_UPSCALED` / `W_LAYOUT_MEDIA_NO_MAX` | 引き伸ばされる画像・canvas(F71)、ファイルより大きく描く画像、`max-width` のない画像 | 検査可 |
| `W_LAYOUT_SIZES_MISSING` / `W_LAYOUT_SIZES_SMALL` / `W_LAYOUT_SOURCE_SHADOWED` | `sizes` のない srcset、実際の幅より小さい `sizes`、順番で負ける `<source>` | 一部(動的な srcset・media は Unknown) |
| `W_LAYOUT_SVG_UNSIZED` / `W_LAYOUT_EMBED_NO_RATIO` / `W_LAYOUT_LAZY_IN_VIEWPORT` | 大きさのない svg、縦横比のない iframe、最初の画面の `loading="lazy"` | 検査可 |

画像の大きさの渡し方: 読み込むファイルの大きさ(自然な大きさ)は `images` option(`{src: {width, height}}`、ビルド時にファイルの header から読む。
css-lint は `--images <file.json>`)で渡す。`images` にないファイルの img の `width` / `height` 属性の比は読み込み前だけのものなので、
その比で大きさが決まる img(`height: auto`、高さから決まる幅)は既定で `U_LAYOUT_IMAGE`(#55)。属性をファイルの大きさとみなすときは
`trustImageAttributes: true`(css-lint は `--trust-image-attributes`)。読み込み前の配置を検査し、仮定として `assumptions` に書く。
幅記述子のある `srcset` と動的な `src` は読み込むファイルが決まらないので、`trustImageAttributes` だけが効く。

`E_LAYOUT_IMAGE_SIZE_UNDECLARED` の規則(`rules/image-size-declared.mjs`): 描画される `img`(`picture` の中も)と `video` は、
ファイルを読み込む前に大きさを宣言する。適合するのは (a) 幅と高さの両方を宣言する、(b) 片方の軸を確定した長さで宣言し、比も宣言する、のどちらか。

- 確定した長さ: `auto`、内容で決まるキーワード(`fit-content`・`min-content`・`max-content`・`stretch`)、全称キーワード以外の値。px・%・vw/vh・rem/em・`calc()` など、`var()` は代入した後の値で読む(`!important` と `style` 属性も cascade どおり)。
- 割合(幅も高さも)は、包含ブロックの大きさが読み込み前に決まると示せるときだけ宣言になる。中身で大きさが決まる包含ブロックに対する割合は循環し、auto と同じになる(3 ブラウザーで計測: `width: 100%; aspect-ratio: 16/9` の img は inline-block・float・auto の grid 列・縮む flex item の中で、読み込み前 0×0、読み込み後 800×450)。決まるとみなすのは、固定の長さ、確定した親に対する割合、位置指定(fixed、両側の inset がある absolute)、伸ばされる grid の item で列・行が固定か確定した grid の fr / % のもの(auto の列はすべての列が auto で `justify-content` が normal / stretch のときだけ)、伸ばされる flex item(行方向の高さ、列方向の幅)、行方向の flex item で確定した `flex-basis` のもの(`flex: 1`、`flex: 0 0 200px`、`flex-basis: 50%`。`flex-grow` によらない。割合の幅の img は min-content に寄与しない)、幅の確定した `table-layout: fixed` の表のセル、確定した幅と `aspect-ratio` で決まる高さ、block flow の幅。`flex: auto` と `flex-basis: content`(基準が中身)、自動配置の表のセル、`button` の中身は宣言にならない(3 ブラウザーで計測)。高さが確定した列方向の flex では、確定した basis と `min-height: 0` で中身に依らない item の割合の高さも宣言になる。item の自動最小サイズや、幅が auto の inline-block 内で割合幅を持つ `table-layout: fixed` の表のように、読み込み前に基準サイズが決まるか分からない場合は `U_LAYOUT_IMAGE`。3 ブラウザーで、これらの形と高さが auto の列 flex・自動レイアウトの表を読み込み前後で照合した(`e2e/layout-cls-facts.spec.mjs`)。高さが auto の block、auto や中身で決まる grid の行、`height: fit-content`、高さ auto の親に対する `height: 50%` は宣言にならない。
- 実行時に決まる値(adapter の動的な属性、動的な CSS の値、要素の動的な `style`)でしか大きさを宣言していない画像は、違反とも適合とも決めない: `U_LAYOUT_IMAGE`(`declaration: true`)の Unknown になる。adapter は、実行時に決まる `width` / `height` / `style` を予約属性 `data-veriss-dynamic="width height style"` で示す(`data-veriss-omitted` と同じく veriss 用の印。HTML に手で書けば同じ意味になる。値のない `data-veriss-dynamic` は3つすべて)。HTML に書いた `width="dynamic"` は、ブラウザーと同じく無効な値。
- HTML の `width` / `height` 属性はその軸の宣言(作者の CSS の幅・高さが上書きする)。値は HTML の寸法値の規則で読む: 先頭の空白の後の数字(`400`、`400px`、`400.5`、`300abc` は 300)、`%` が続けば割合(上の割合の規則に従う)。数字で始まらない値(`auto`、空、`x`)は無効で、宣言にも比にもならない。両方あると `aspect-ratio: auto w/h` にもなる(作者の `aspect-ratio` が、`auto` も含めて上書きする)。だから `<img width="400" height="300">` に `width: 100%; height: auto` は適合、`width` 属性だけ、`style="width:100%"` だけは違反。
- 比: `auto` 以外の `aspect-ratio`(`16/9`、`auto 4/3`)。`aspect-ratio: auto` だけは比ではない。
- 選ばれた `picture` の `source` に `width` か `height` があれば、それが `img` の大きさの属性になる(Chromium・Firefox・WebKit で計測。`img` の属性を置き換える)。`source` の `media` で選ばれる `source` が変わるときは、宣言のない区間だけを範囲つきで報告する。
- 同じ長さの `min-*` と `max-*`(`min-height: 300px; max-height: 300px`)はその軸の宣言(3 ブラウザーで計測)。画像自身の `min-*` / `max-*` が内容のキーワード(`max-content`・`min-content`・`fit-content`)なら、その軸は宣言にならない(読み込み前の自然な大きさ 0 に抑えられる。計測)。`contain: size` と `contain-intrinsic-size` も読み込み前の大きさを決めるが、`contain: size` を扱わないので宣言とみなさない。
- 宣言にならないもの: 値の違う `min-*` / `max-*`(`max-width: 100%` だけでは違反)、`srcset` / `sizes`、`contain-intrinsic-size`、`object-fit`、`video` の `poster`、位置指定の inset(`top: 0; bottom: 0` の `img` を Chromium は引き伸ばし、Firefox と WebKit は自然な大きさのままにする。計測)。
- 描画されない画像(`display: none`、`hidden` 属性、閉じた `details` の中、`video` / `audio` / `object` の代替内容)は検査しない。`canvas` の代替内容は Firefox が描くので検査する。すべてのブラウザーが扱う `type`(avif・webp・png・jpeg・gif・svg)以外の `picture` の `source` は、宣言の判定では飛ばす(飛ばすブラウザーでは `img` 自身の宣言が効く。`image/x-bogus` はどのブラウザーも、`image/jxl` は Firefox が飛ばす。計測)。`img` が宣言していなければ違反。その `source` が選ばれうる配置は Unknown のまま。インラインの `svg` はこの規則ではなく `W_LAYOUT_SVG_UNSIZED`。
- ファイルの大きさが分かり、読み込みで配置が動く画像は `E_LAYOUT_IMAGE_UNRESERVED`(加えるべき `width`/`height` を示す)だけを出し、この規則では重ねて報告しない。大きさが中身によらない箱のただ一つの中身(読み込んでも動かない)でも、宣言がなければこの規則の違反になる。
- 宣言がないことはレイアウトによらず決まった違反なので、報告の `status` は `violated` になる。その画像の高さが分からず配置が決まらないときは `U_LAYOUT_IMAGE` などの Unknown も残す(配置が決まったかは `status` でなく Unknown の診断で読む)。

## 8. レイアウトシフトとアニメーション

状態(ホバー、コンポーネントの状態、アニメーションの各時刻)ごとに配置を解き、入力なしに動く箱を報告する。CLS のスコアの上限も出す。

![ホバーで動く箱](rule-catalog/shift.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `E_LAYOUT_HOVER_SHIFT` | `:hover` で配置が変わり、ほかの箱が動く | 検査可 |
| `E_LAYOUT_ANIMATION_SHIFT` | 配置を動かすアニメーション(easing の行き過ぎ、`@starting-style`、スクロール連動を含む。A1〜A5) | 検査可 |
| `E_LAYOUT_CAROUSEL_SHIFT` | 大きさの違うスライドの切り替え | 検査可 |
| `E_LAYOUT_NOSHIFT` / `E_NOSHIFT_INLINE_START` / `_BLOCK_START` / `_INLINE_SIZE` / `_BLOCK_SIZE` / `_PRESENCE` | `data-noshift` を付けた要素が状態の間で動く・大きさが変わる・消える | 検査可 |
| `W_LAYOUT_FOCUS_SHIFT` | フォーカスで `border-width` が変わる | 検査可 |
| `W_LAYOUT_SCROLLBAR_SHIFT` | 状態によってスクロールバーが出たり消えたりする(E1) | 検査可 |
| `W_LAYOUT_FONT_SWAP` | web フォントの差し替えで大きさが変わる箱 | 検査可 |
| `W_LAYOUT_CONTENT_VISIBILITY_SIZE` / `W_LAYOUT_DIALOG_CLOSED_SHOWN` | `contain-intrinsic-size` のない `content-visibility`、閉じても描かれる dialog | 検査可 |
| `U_LAYOUT_HOVER_SHIFT` / `U_LAYOUT_ANIMATION_SHIFT` / `U_LAYOUT_CAROUSEL_SHIFT` / `U_NOSHIFT_*` | 状態の配置が決まらない、要素の対応が取れない | Unknown |

## 9. アクセシビリティ(見え方と幾何)

色は祖先の塗りの鎖をたどって合成し、覆いは描画順と当たり判定で、フォーカスは `:focus` の計算値の差で調べる。

![コントラスト](rule-catalog/contrast.png)

![覆われたボタン](rule-catalog/occluded.png)

![フォーカスの見えないボタン](rule-catalog/focus.png)

![小さいターゲット](rule-catalog/target.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `E_A11Y_CONTRAST` / `E_A11Y_STATE_CONTRAST` / `E_A11Y_PLACEHOLDER_CONTRAST` / `E_A11Y_ICON_CONTRAST` / `E_A11Y_FIELD_BOUNDARY` / `E_A11Y_LINK_IN_TEXT` | 文字・状態・placeholder・アイコン・欄の境界・文中リンクのコントラスト | 一部(読めない色・画像の背景は `U_A11Y_CONTRAST` など) |
| `E_A11Y_OCCLUDED` / `E_A11Y_TEXT_OBSCURED` / `E_A11Y_TEXT_START_OBSCURED` / `E_A11Y_TEXT_LINE_OBSCURED` / `E_A11Y_TARGET_OVERLAP` / `E_A11Y_BEHIND_BACKGROUND` | 後から描かれる箱に覆われるボタン・文字、重なるターゲット、背景の後ろに回る箱(覆われる側には、自分に `cursor: pointer` を持つ非セマンティックな箱(`W_A11Y_CLICK_LOOK` の対象。広告の×の div やクリック層)も含め、finding に `clickLook: true` を付ける。その箱の内側に収まる操作部品や別の `cursor: pointer` の箱は、面の上に置いた部品として覆いに数えない。click-trap の「ページの操作部品」には数えない。stacking context に閉じ込められた z-index は文言で示す。開いた `aria-modal` のダイアログの外は報告しない。何も描かない箱が覆う組は次の行の `E_A11Y_INVISIBLE_BLOCKER`) | 一部(回転した箱・スクロール容器の中は `U_A11Y_ROTATED_COVER`・`U_A11Y_SCROLLED_COVER`) |
| `E_A11Y_INVISIBLE_BLOCKER` | 何も描かない箱(opacity 0、または背景・枠・文字・画像・置換内容のどれもない)が、見えている操作部品の上でクリックを受ける(透明な全面の click-catcher、opacity 0 の iframe)。描く箱が上にない区間では、その組を `E_A11Y_OCCLUDED` の代わりにこのコードで報告する(二重には出さない)。覆いが部品の一部で、その部品が対象を含む箱(カード)に張られている場合(stretched link の `::after`)はクリックがカードの部品に届くので `E_A11Y_OCCLUDED` のまま。fixed の部品や、ページ全体に張られた透明なリンク(広告のクリック乗っ取り)はこのコード。何も描かない fixed の箱の下をスクロールで通る流れの中の部品も、重なるスクロール位置(`scrolled`)を付けてこのコード(ページがスクロールしないときは出さない) | 検査可(Chromium の `elementFromPoint` と、当たった要素が何も描かないことを照合) |
| `E_A11Y_CLICK_SHADOWED` | 同じ部品の、透けて見える層(背景色だけで不透明度かアルファが 0.9 未満)が操作部品の全体に重なり、タップを受ける。部品は見えているのに押せない(× の上の再生用オーバーレイ)。その対の `E_A11Y_OCCLUDED` を置き換える | 検査可(× が閉じる部品であることを click-trap に結びつけるのは未対応) |
| `U_A11Y_FRAME_OCCLUDED` / `U_A11Y_FRAME_INVISIBLE_BLOCKER` | iframe の一部に、ポインターを受ける箱が後から描かれて重なる(固定の設定ボタンがプレビューの iframe の端に乗る幅)。iframe は中でスクロール・タップ・入力する操作の対象なので、操作部品と同じ規則で覆いを探す。ただし iframe の中身は解析しない(覆われた部分が空白かもしれない)ので、click-trap が出口が iframe の中にありうるときに Unknown にするのと同じく Unknown にし、finding に `frame: true` を付ける。描く覆いは `U_A11Y_FRAME_OCCLUDED`、何も描かない覆い(透明な箱、opacity 0)は `U_A11Y_FRAME_INVISIBLE_BLOCKER`(`why` 付き)。最小の面積は設けない(操作部品と同じ)。対象にしない iframe: `pointer-events: none`、opacity 0(見える中身がない)、`visibility: hidden`、`inert`、`aria-hidden` と `tabindex=-1` の両方を持つ装飾の iframe(`aria-hidden` だけならポインターは届くので対象)。iframe の箱の内側に収まる操作部品や `cursor: pointer` の箱は、iframe と一緒に置いた部品(広告枠の×ボタン)として覆いに数えない。ただし fixed の部品は viewport に付いて動くので数える。開いた `aria-modal` のダイアログの外は報告しない。iframe は click-trap の「ページの操作部品」には数えない(層の中の出口の候補としては従来どおり Unknown の理由になる)ので二重には出ない | 一部(中身は解析しない。`overflow: hidden` の箱の中の iframe はスクロール位置 0 の配置で判定し、`U_A11Y_SCROLLED_COVER` を併せて出す) |
| `E_A11Y_CLICK_TRAP` / `U_A11Y_CLICK_TRAP` | ページの操作部品を覆い切る層(覆う箱の、部品を含まない最も外側の positioned な祖先)に、見えて操作できる部品が中にも上にもない(出口がない)。覆われた部品の数と名前、出口の候補ごとの理由(何も描かない・opacity 0・`pointer-events: none`・フォーカスも role もない・覆われている)を示す。描く iframe(など中が見えないもの)があれば出口がその中にありうるので Unknown。層そのものが iframe のとき(広告枠の上に positioned で重なる iframe)も同じ。何も描かない覆い(閉じるボタンの上の透明なリンク)も出口を塞ぐ。ページの部品が `inert` で、`inert` でない層が見えているときも、`inert` の外に出口がなければこのコード(`inert` の部品は覆われたのと同じ)。fixed の層の下の流れの中の部品は、スクロールで抜けられないときだけ数える: 層が viewport 全体を覆う区間、ページがスクロールしないとき(html が `overflow: hidden` / `clip`、または中身が viewport より低い)、いちばん下までスクロールしても部品が層の下に残る区間。`frames` option で frame の中身の要約を渡すと、描く中身に閉じる部品があれば出口、なければ出口でないとして Unknown にしない | 一部(スクロールで層の下から抜けられる組は数えない。描かない層は `E_A11Y_INVISIBLE_BLOCKER` に任せる。スクロールする箱の中の候補は位置が分からないので Unknown。`overflow: hidden` の層の中身はスクロール位置 0 の配置で判定する) |
| `E_A11Y_DEAD_FRAME` | `frames` option の要約で中身が描かない(または frame の高さの半分未満しかない)frame が、ページの操作部品に重なる。閉じた広告の中身が高さ 0 になり、ホストの iframe が残る: 部品は見えるがクリックは frame に当たる。frame に、覆う部品の名前を付けて報告する(部品の `E_A11Y_OCCLUDED` は残す) | 検査可(要約は呼び出し側が frame の文書から作る。要約のない frame は判定しない) |
| `E_A11Y_FOCUS_VISIBLE` / `E_A11Y_FOCUS_CONTRAST` / `E_A11Y_FOCUS_AREA` / `W_A11Y_FOCUS_APPEARANCE` / `W_A11Y_FOCUS_TRANSPARENT` / `W_A11Y_FOCUS_RING_CLIPPED` / `W_A11Y_FORCED_COLORS_FOCUS` | 消えたフォーカスの印、薄い・細い・切られるフォーカスリング | 検査可 |
| `E_A11Y_FOCUS_OBSCURED` / `E_A11Y_FOCUS_OFFSCREEN` / `E_A11Y_FOCUS_CLIPPED` / `E_A11Y_FOCUS_CLIPPED_AWAY` / `E_A11Y_FOCUS_SCROLLED_UNDER` / `E_A11Y_HOVER_ONLY` / `E_A11Y_CONTENTS_FOCUS` | フォーカスした要素が隠れる・画面外・固定バーの下、ホバーだけで出る中身 | 一部(`:focus` で動く位置は `U_A11Y_FOCUS_POSITION`) |
| `E_A11Y_TARGET_SIZE` / `E_LAYOUT_TARGET_SIZE` | 24×24px(AAA は 44px)に届かないターゲット | 検査可 |
| `E_A11Y_TEXT_RESIZE` / `E_A11Y_REFLOW` / `E_A11Y_PAGE_CLIPPED` / `E_A11Y_ORIENTATION` | 文字 200%、320px のリフロー、切られるページ、向きで消える本文 | 検査可 |
| `E_A11Y_TEXT_SPACING` | 字間・語間・行間の拡大(SC 1.4.12)で新たに切られる文字。1 行の固定文字列(nowrap で clip)は、通常の字間では入るが拡大後に入らない幅の区間だけを報告する。通常の字間ですでに切られている区間は `W_LAYOUT_TRUNCATED`(省略記号)・`W_LAYOUT_CLIPPED` が持つので重ねて報告しない | 検査可 |
| `E_A11Y_FIXED_HIDES` / `E_A11Y_FIXED_HIDES_PART` / `E_A11Y_PAGE_START_UNREACHABLE` / `E_A11Y_SCROLL_START_UNREACHABLE` / `E_A11Y_SCROLL_END_COVERED` / `W_A11Y_FRAGMENT_UNDER_BAR` / `W_A11Y_BAR_COVERED` / `W_A11Y_BAR_TRANSPARENT` | 固定バーに隠れる本文、スクロールで届かない先頭・末尾、#id の着地点 | 一部(viewport の scroll-padding が外にあると Unknown) |
| `E_A11Y_FLASH` / `E_A11Y_BLINK` / `W_A11Y_MOTION` / `W_A11Y_TRANSITION_MOTION` / `W_A11Y_SMOOTH_SCROLL` | 1 秒に 3 回を超える点滅、止められない動き、reduced-motion で止まらない動き | 一部(色の読めないアニメーションは `U_A11Y_FLASH`) |
| `E_A11Y_POINTER_DISABLED` / `E_A11Y_TOUCH_ZOOM` / `E_A11Y_META_VIEWPORT` / `E_A11Y_CHECKED_INDICATOR` / `E_A11Y_CONTROL_HIDDEN` | 押せないボタン、ズームを止める書き方、checked で見た目の変わらない部品、`display: none` の欄 | 検査可 |
| `W_A11Y_SCROLL_BLOCKED` / `E_A11Y_SCROLL_BLOCKED` | 縦のパンを含まない `touch-action` の、viewport の幅いっぱいで高さが半分以上の箱(その上のスワイプでページがスクロールしない)。`listeners` オプションで渡された、文書の根の passive でない `touchstart` / `touchmove` / `wheel` の listener(ページ全体か、`frame` の iframe の上)。`prevents: true` ならエラー | 検査可(listener は取得の段階が渡したときだけ) |
| `W_A11Y_SMALL_TEXT` / `W_A11Y_LINE_LENGTH` / `W_A11Y_LINE_SPACING` / `W_A11Y_JUSTIFIED` / `W_A11Y_COLOR_ONLY_STATE` / `W_A11Y_FORCED_COLORS` / `W_A11Y_CARET_HIDDEN` / `W_A11Y_IMAGE_FALLBACK_CONTRAST` / `W_A11Y_CONTRAST_UNPLACED` / `W_A11Y_PLACEHOLDER_CLIPPED` / `W_A11Y_ORDER` | 小さい文字、長い行、詰まった行間、両端揃え、色だけの状態、強制色で消える縁、見えないキャレット、配置が Unknown のときに祖先の背景で見た低いコントラスト、見た目と DOM の順の違い | 検査可(大きさのない兄弟どうしは順を比べない。その大きさが読んでいない子のコンポーネントの中身で決まるときは `U_A11Y_ORDER`) |

## 10. アクセシビリティ(意味と構造)

マークアップの属性と、その幅で**描かれるかどうか**(display: none の幅では名前がないなど)を合わせて調べる。
`仕様のみ` の行は描画に出ないので、lint では `tier: 'spec'` の警告として分けて出す。

![role だけの switch](rule-catalog/aria.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `E_A11Y_SVG_NAME` / `E_A11Y_SVG_HIDDEN_FOCUS` | 情報を伝えるSVGに名前がない、またはaria-hidden内にTabで届く要素がある | 一部（HTMLの `inlineSVG` オプション。複雑な名前や操作はUnknown） |
| `E_A11Y_NAME` / `E_A11Y_ICON_NAME` / `E_A11Y_LABEL_IN_NAME` / `W_A11Y_GENERATED_NAME` / `W_A11Y_TITLE_ONLY` | 名前のない部品、アイコンフォントだけの名前、見える文字を含まない名前 | 一部(動的な名前は `U_A11Y_NAME`) |
| `E_A11Y_LABEL` / `E_A11Y_LABEL_FOR` / `W_A11Y_PLACEHOLDER_LABEL` / `W_A11Y_LABEL_POINTER` / `W_A11Y_FIELDSET_NAME` / `W_A11Y_RADIO_GROUP` / `W_A11Y_FORM_SUBMIT` / `W_A11Y_ERROR_HIDDEN` / `W_A11Y_INVALID_NO_MESSAGE` | label のない欄、placeholder だけの label、まとまっていないラジオ、送信ボタンのないフォーム、出ないエラー | 一部(動的な for・name は Unknown) |
| `E_A11Y_IMAGE_ALT` / `E_A11Y_INPUT_IMAGE_ALT` / `W_A11Y_REDUNDANT_ALT` / `E_A11Y_VIDEO_CAPTION` / `E_A11Y_FRAME_TITLE` / `W_A11Y_AUTOPLAY_AUDIO` / `W_A11Y_ISMAP` | alt・字幕・iframe の title、音の出る自動再生 | 一部(動的な alt・track は Unknown) |
| `E_A11Y_EMPTY_HEADING` / `W_A11Y_HEADING_ORDER` / `W_A11Y_PAGE_H1` / `W_A11Y_P_AS_HEADING` / `E_A11Y_EMPTY_TH` / `W_A11Y_TABLE_HEADERS` / `E_A11Y_TABLE_HEADERS_REF` / `E_A11Y_SCOPE` | 見出しの空・飛び・見た目だけの見出し、表の見出し | 検査可 |
| `W_A11Y_NO_MAIN` / `W_A11Y_MULTIPLE_MAIN` / `W_A11Y_REGION` / `W_A11Y_BYPASS` / `W_A11Y_LANDMARK_NAME` / `W_A11Y_LANDMARK_TOP_LEVEL` / `W_A11Y_DUPLICATE_LANDMARK` | landmark の不足・重複・入れ子、スキップリンク | 検査可(ページとして検査するときだけ) |
| `W_A11Y_LINK_TEXT` / `W_A11Y_LINK_PURPOSE` / `W_A11Y_NEW_WINDOW` / `E_A11Y_FRAGMENT` | 「こちら」のようなリンク文、同じ名前で行き先の違うリンク、存在しない #id | 検査可 |
| `W_A11Y_POSITIVE_TABINDEX` / `W_A11Y_TABINDEX_REMOVED` / `W_A11Y_FOCUS_SEMANTICS` / `W_A11Y_CLICK_LOOK` / `W_A11Y_ACCESSKEY` / `W_A11Y_AUTOFOCUS_*` / `W_A11Y_MODAL_BACKGROUND` / `W_A11Y_INERT_SHOWN` / `W_A11Y_SAFE_AREA_TARGET` / `W_A11Y_HINGE_TARGET` / `E_A11Y_TARGET_OFFSCREEN` / `W_A11Y_TARGET_PARTLY_OFFSCREEN` / `E_A11Y_SCROLL_FOCUS` / `E_A11Y_ROLE_FOCUS` | フォーカスの順と届き方、モーダルの背景、フォーカスできないスクロール領域 | 検査可 |
| `W_A11Y_LIVE_HIDDEN` / `W_A11Y_STATE_MISMATCH` / `W_A11Y_HIDDEN_OVERRIDDEN` / `W_A11Y_ARIA_HIDDEN_BODY` / `W_A11Y_NATIVE_ARIA_CONFLICT` / `W_A11Y_SUMMARY_INDICATOR` / `W_A11Y_SELECT_INDICATOR` / `W_A11Y_LIST_STYLE` | 描かれない live region、aria-expanded と描画の食い違い、CSS に負ける hidden、三角形の消えた summary(G1) | 検査可 |
| `E_A11Y_HTML_LANG` / `E_A11Y_LANG_VALID` | lang のない html、不正な言語タグ | 検査可 |
| `E_A11Y_ROLE` / `E_A11Y_ROLE_ATTR` / `E_A11Y_ARIA_ATTR` / `E_A11Y_ARIA_VALUE` / `E_A11Y_REFERENCE` / `E_A11Y_DUPLICATE_ID` / `E_A11Y_ROLE_CHILDREN` / `E_A11Y_ROLE_PARENT` / `E_A11Y_NESTED_INTERACTIVE` / `E_A11Y_PRESENTATION_CONFLICT` / `E_A11Y_LIST` / `E_A11Y_DL` / `E_A11Y_AUTOCOMPLETE` / `E_A11Y_INPUT_BUTTON_NAME` / `E_A11Y_HIDDEN_FOCUSABLE` | WAI-ARIA と HTML の適合性 | 仕様のみ(動的な role・属性は `U_A11Y_*`) |

## 11. ブラウザーで結果が違うもの

解析は Unknown にし、どのブラウザーがどうするかを `browsers` に書いて警告する。

![block の justify-self](rule-catalog/browser.png)

| コード | 検出すること | 判定 |
|---|---|---|
| `W_LAYOUT_ALIGN_BROWSER_DEPENDENT` | block の `justify-self`・`justify-items`: Chromium・WebKit は寄せ、Firefox は無視(F105) | 差を報告 |
| `W_CSS_SIZE_BROWSER_DEPENDENT` | `stretch`・`-moz-available`・`intrinsic` など一部だけが受け付けるキーワード(F122) | 差を報告 |
| `W_LAYOUT_PERCENT_IMAGE_BROWSER_DEPENDENT` | 幅が中身で決まる(shrink-to-fit の絶対配置・float・`inline-flex`・`inline-grid`)flex・grid 容器の直下の img を `%` で大きさを決めたもの: grid で両方の軸に `%`(画像が最初の配置の後に届くと WebKit は 0×0 のまま)、高さの決まった横並びの flex で伸ばされた img の幅 `%`(WebKit は容器を元の幅にする)、高さの決まらない縦並びの flex で伸ばされた img の高さ `%`(WebKit は 0×0)。Chromium と Firefox は一致する。容器に幅を与えるか、img を px にする(F140)。block の容器なら 3 つとも一致するので出さない | 差を報告(配置は Unknown のまま) |
| `W_CSS_SCROLLBAR_WEBKIT_IGNORED` / `W_CSS_SCROLLBAR_FIREFOX_SHOWN` | 標準のスクロールバーのプロパティと `::-webkit-scrollbar`(F130) | 差を報告 |
| `W_LAYOUT_SELECT_INDENT` | Firefox だけが select の `text-indent` を 2 倍にする(F124) | 差を報告 |
| `W_CSS_SELECTOR_LIST_VENDOR` / `W_CSS_BR_STYLED` / `W_CSS_OVERFLOW_PROMOTED` | 上の 1・3 にも出したもの(`OVERFLOW_PROMOTED` は `clip` の組だけ) | 差を報告 |

## 12. コンポーネントの境界

React・Vue・Svelte の adapter がコンポーネントを状態ごとの箱の木にし、セレクタがコンポーネントの外へ届かないかを調べる。

| コード | 検出すること | 判定 |
|---|---|---|
| `E_SCOPE_OUTSIDE` / `E_SCOPE_REACHES` / `E_SCOPE_GLOBAL` / `E_SCOPE_ESCAPE` / `E_SCOPE_CONTRACT` | 外の文脈に頼るセレクタ、子コンポーネントの中を塗るセレクタ、ページ全体に当たるセレクタ、`:global`・`:deep`・`createGlobalStyle`、子の中の noshift | 検査可 |
| `E_ADAPTER_COMPILE` | コンパイラーが受け付けないコンポーネント(Svelte の `CompileError`、たとえば `<p><div></div></p>` の `element_invalid_closing_tag_autoclosed`、JSX・TSX の構文エラー、Vue SFC の解析エラー)。ビルドできないので error。位置はコンパイラーの行と列 | 検査可(パーサーが立ち直れないときは、そのファイルの他は検査しない) |
| `U_REACT_*` / `U_VUE_*` / `U_SVELTE_*` / `U_STYLEX_*` / `U_LINARIA_*` | 動的な class・style、spread、map の中身、読めないテンプレート | Unknown(その部分は検査しない) |

## 13. 検査しないもの(Unknown)

次の入力に出会うと、veriss は理由のコードを出して Unknown を返す。**成功(verified)には変えない**。lint では `info` の「not checked」行になる。

![::first-letter](rule-catalog/unknown.png)

| コード | 何が理由で検査しないか |
|---|---|
| `U_LAYOUT_CSS` / `U_LAYOUT_SELECTOR` / `U_LAYOUT_QUERY` / `U_LAYOUT_LAYER` / `U_LAYOUT_VARIABLE` / `U_LAYOUT_VARIABLE_CYCLE` | 扱わない CSS: 外部の `@import`、`::first-letter`・`::first-line`、配置を変える `:focus`・`:link` の規則、ブロック容器の段組み、`mix-blend-mode`、`em` の query、循環する変数。扱わない値の宣言(`contain: size` など。`contain: layout`・`paint`・`content` は扱う: 絶対配置と fixed の子孫の包含ブロック、重ね合わせの文脈、独立した整形文脈(子の margin が突き抜けない)、`paint` はさらに `overflow: clip` と同じ padding box での切り取り。fixed の子孫は `W_LAYOUT_FIXED_TRAPPED` で報告する。html・body の上では Unknown)は、それが当たって同じプロパティのカスケードに勝つ箱でだけ Unknown にする(後に書かれた・`!important` の・詳細度の高い同じプロパティの宣言に負けるものはブラウザーも使わないので理由にしない) |
| `U_LAYOUT_ATTRIBUTE` / `U_LAYOUT_STRUCTURAL` | 属性の値や兄弟の位置に頼るセレクタ(状態や結合子を含む `:nth-child(… of S)` など) |
| `U_LAYOUT_INLINE` / `U_LAYOUT_TEXT_METRICS` / `U_LAYOUT_TEXT_FONT` / `U_LAYOUT_INTRINSIC` / `U_TEXT_NOT_MEASURED` | 文字の行: 行を高くする画像・`vertical-align`、大きさや family の違う inline、bidi の混ざった rtl、測っていない文字 |
| `U_LAYOUT_TABLE` / `U_LAYOUT_LEGEND` | 表の自動配置(契約のない中身で決まる列幅、% の列が最小の幅に止まりほかの % の列が違う比で伸びる幅の範囲)、collapse の共有の線、`visibility: collapse`、fieldset の legend |
| `U_LAYOUT_ROUNDING` | 足りない幅が 1/16px 以内で、ブラウザーの配置の丸め(Firefox は 1/60px、Chromium と WebKit は 1/64px)によっては溢れが描かれない |
| `U_LAYOUT_FLEX` / `U_LAYOUT_GRID_FR` / `U_LAYOUT_GRID_SHRINK` / `U_LAYOUT_SUBGRID` / `U_LAYOUT_AXES` | 縮む項目どうしの重みが一定でない flex、中身の幅が分からない fr、subgrid の一部 |
| `U_LAYOUT_POSITIONED` / `U_LAYOUT_POSITIONED_OWNER` / `U_LAYOUT_FIXED_CONTAINED` / `U_LAYOUT_ABSOLUTE_ALLOCATION` / `U_LAYOUT_ABSOLUTE_OVERHANG` / `U_LAYOUT_DIALOG` / `U_LAYOUT_POPOVER` | `%` や rtl の relative オフセット、閉じ込められた fixed、スクロール位置 0 でも位置の決まらない、はみ出した絶対配置の箱、描かれる閉じた dialog・popover |
| `U_LAYOUT_ELEMENT` / `U_LAYOUT_IMAGE` / `U_LAYOUT_PSEUDO` / `U_LAYOUT_HTML` / `U_LAYOUT_STRUCTURE` | 大きさの adapter のない要素(`<br>` など)、動的な srcset、ファイルの大きさが分からず属性の比で大きさが決まる img(`images` か `trustImageAttributes` で渡す)、配置を変える擬似要素、文字と子要素の混在、モデルにない要素名(`<o:p>` のような接頭辞、`_`・`.` を含む名前)、直列化器が中身を省いた印(`data-veriss-omitted="shadow-root"` の shadow root の host) |
| `U_LAYOUT_SCROLLBAR` / `U_LAYOUT_BROWSER` / `U_LAYOUT_PROFILE` / `U_LAYOUT_OPTIONS` | スクロールバーの環境が宣言されていない、スクロール容器に当たる `::-webkit-scrollbar` の太さが px でない(`width`・`height` がない、`em`・`%`、擬似クラス付き。その容器だけ。px の太さは、各プロファイルに加えた `<name>+webkit-scrollbar` の場合で検査し、`-thumb` などの部品は配置に関係しない)、ブラウザーで測り方が違う文字、プラットフォームで違うフォームの部品の UA の padding(`ua: 'webkit'`)、知らない設定 |
| `U_LAYOUT_GEOMETRY` / `U_LAYOUT_ANCESTOR` / `U_LAYOUT_COVERAGE` / `U_LAYOUT_LIMIT` / `U_LAYOUT_SOLVER` / `U_LAYOUT_NOT_ANALYZED` | 扱わない長さ(`min-content` の行など)、祖先が Unknown、領域を覆いきれない、上限超過・timeout、CSS の誤りで配置を止めた状態。作業量の上限による `U_LAYOUT_LIMIT` の `work` は、同じ予算を使うプロファイルと再レイアウトを通じて加算する。`byKind` に style matching / layout states / custom properties、`styleMatchingByBox` に style 照合の多い箱の上位5件を載せる。`tools/blocker-weights.mjs` が合計を出す。 |
| `U_A11Y_*`(約 30) | 動的な aria・alt・role・label、モデル化しない色、回転・スクロールの中の覆い、決まらない `:focus` の配置 |
| `U_A11Y_CLIPPED` / `U_LAYOUT_TEXT_CLIPPED` | 一部だけを切り取る `clip-path`(`polygon()`・`inset()`・`circle()`・`url()` など)と、絶対配置の箱の `clip: rect(…)`。描画とヒットテストだけを変え、配置は変えない(CSS Masking 1 §3)ので、配置はそのまま検査する。切り取られる箱(とその子孫)が何かを覆うという判定(`E_A11Y_OCCLUDED`・`E_A11Y_FOCUS_OBSCURED`・`E_A11Y_CLICK_TRAP`・`E_A11Y_TARGET_OVERLAP` など)と、その中のターゲットの見える大きさ、文字の重なり(`E_LAYOUT_TEXT_COLLISION`)だけを、切り取りが当たるところで Unknown にする(元のコードは `was`)。切り取りは描く範囲を減らすだけなので、「覆われない」という判定はそのまま成り立つ。`clip-path: inset(50%)` 以上と空の `clip: rect()` は従来どおり視覚的に隠した箱、`clip: rect(auto, auto, auto, auto)` は切り取りなし。`clip-path` は重ね合わせの文脈を作る。例外として、覆う箱そのものの `clip-path: inset()`(px・% の負でない長さ、`round` なし、参照の箱は border-box、transform なし)はその矩形を、辺がすべて水平か垂直の `polygon()`(座標は 0・px・%・それらの `calc()`、`nonzero`・`evenodd`)はそれを成す矩形の和を覆う範囲として `E_A11Y_OCCLUDED`・`E_A11Y_INVISIBLE_BLOCKER`・`E_A11Y_FOCUS_OBSCURED` を判定する。座標の大小がビューポートで入れ替わる(`calc((100% - 200px) / 2)` と `100px` など)ときは、その幅で範囲を分ける(#49。子孫、click-trap、`E_A11Y_FIXED_HIDES`、斜めの辺を持つ多角形、ほかの形は Unknown のまま) |

配置が Unknown でも、box の style だけで決まる警告(1〜5、11 の多く)は出る(F11)。上の表の画像(セレクタ・ブラウザー差)は、
配置が Unknown のまま警告が出ている例でもある。

## 画像の作り方

- `tools/rule-catalog/examples.mjs` に例の組(共通の HTML と CSS に、NG と OK の差分。文字の契約、撮る幅、ホバー・フォーカスの状態)、
  `tools/rule-catalog/shoot.mjs` が両方を veriss の `analyzeHTML` で判定し、Chromium(deviceScaleFactor 2)で並べて描いてカードにする。
  画像の中の判定とメッセージは、その場で veriss が返したもの。`node tools/rule-catalog/run.mjs all` で判定だけを見られる
- Web 版は `node tools/rule-catalog/build-page.mjs <出力先>` がこの文書と画像から作る。main に push すると
  `.github/workflows/pages.yml` が GitHub Pages に出す
- 撮ったのは Chromium だけ。3 ブラウザーの照合は各検査の e2e(`e2e/layout-css-mistakes.spec.mjs`、`e2e/layout-accessibility.spec.mjs` ほか)が受け持つ
