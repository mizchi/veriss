# CSS × DOM 静的検査の実装チェックリスト

`docs/layout-checking.md` に書いた検査の、次に足すものの一覧。上から順に進め、1 項目ごとに TDD(ユニットテストを先に書く)、
3 つのブラウザー(Chromium・Firefox・WebKit)での照合、Chromium の layout e2e と component-lint 評価の確認をしてから push する。
どの項目も、決められないところは Unknown に残す(成功にしない)。

印: `[ ]` 未着手、`[~]` 一部済み、`[x]` 済み。

## A. アニメーションと CLS

- [x] **A1. `@starting-style` の配置の開始値と、現れるときのトランジション**: いまは Unknown。開始値から落ち着いた値への
  トランジションを、キーフレーム 2 つのアニメーションとして既存のシフト検査(easing の極値を含む)に通す。
  照合: 毎フレームの位置と報告の一致(3 ブラウザー)。
- [x] **A2. `animation-delay` と `animation-fill-mode`**: いまは読み捨てている。`forwards`/`both` は終わりの戻り(endJump)を
  消し、`backwards`/`both` と遅延は始まりの飛びの時刻を変える。スコア上限を正確にする(いまは大きめ)。
- [x] **A3. `animation-timeline: scroll()` / `view()`(スクロール連動)**: いまは Unknown。スクロールは CLS の「直前の入力」に
  入らないので、配置を変えるならシフトになる。進み具合 0〜1 の全体を通るアニメーションとして調べる(時間の上限は使わない)。
- [x] **A4. 区間や easing の違う複数プロパティの行き過ぎ**: いまは Unknown。各プロパティの極値の時刻 t を求め(x(s) を
  解く)、その時刻のほかのプロパティの値を外側に丸めて組み合わせる。
- [x] **A5. 単位の混ざる行き過ぎ(px ↔ %)**: `calc()` で補間できる配置に限って扱う。px と %・vw・vh の間は、単位ごとの量を別々に
  補間した `calc()`(負になれないプロパティで量が負なら `max(0px, …)`)を極値のフレームに置く。D2 で block flow の `%` の高さが
  解けるようになったので、高さの行き過ぎで下の箱が動くのを報告できる。3 つのブラウザーで、1ms ごとの高さが極値の範囲に入り、
  0.25px 以内で届くことを確かめた。flex の項目の幅の `max(0px, calc(…))` も D2 で解けるようになった。

## B. transform

- [x] **B1. 奥行きのない 3D の書き方**: `translateZ(0)`・`translate3d(x, y, 0)`・`scale3d(x, y, 1)`・`rotateZ()`・
  `rotate: z 90deg` は、`perspective` がなければ 2D と同じ。GPU 合成のための `translateZ(0)` はよく使われるのに Unknown になる。
- [x] **B2. 90° 単位でない回転とほかの transform の組み合わせ**: 合成した写像の外接矩形で、accessibility の検査だけで扱う
  (単独の任意角と同じ扱い)。
- [x] **B3. `transform-origin`(中心以外)**: いまは Unknown。原点を移した合成として扱う。
- [x] **B4. `scale(0)`(#60)**: 描く前のリップルやツールチップを畳む書き方。倍率 0 は以前 Unknown だった。箱はレイアウトの位置を
  保ったまま何も描かず、クリックも受けない: 描く箱は中心の 1 点(中心まわりの写像で倍率 0)なので、何も覆わない。3 ブラウザーで、下の
  ボタンが `elementFromPoint` で当たり、箱の矩形の幅か高さが 0(e2e `a cover at scale(0) takes no clicks …`、対照の scale(1) は覆う)。
  `scaleX(0)`・`scale(0, 1)`・`scale: 0`・`scale3d(0, 0, 1)` も同じ。フォーカスできる箱が scale(0) なら `E_A11Y_FOCUS_AREA`。
  色は倍率で変わらないので、中の文字のコントラストは書かれた色で判定する。負の倍率は Unknown のまま。

## C. カスケードと at-rule

- [x] **C1. `@supports` の判定表を広げる**: よく使う機能(`aspect-ratio`、`inset`、`color-mix()`、`:has()` 以外のセレクター、
  `text-wrap: pretty`、`field-sizing` など)を、3 ブラウザーの `CSS.supports()` で確かめて足す。
- [x] **C2. `@scope` の中の `:scope` と `&`**: `:scope` は根そのもの、`&` は `:where(:scope)`(詳細度 0。最初は根のセレクターの詳細度と読み違えていた。3 つのブラウザーで測って直した)。
- [x] **C3. 入れ子の `&` で、結合子を含む親が先頭以外にある場合**: セレクターの `:is()` に結合子を許す(いまは不可)。
- [x] **C4. `revert-layer`**: ひとつ前のレイヤーまでの値に戻す(層に入っていない規則では明示した層に戻る)。
- [x] **C5. reset のスタイルシートを読む**([UA × reset の行列](reset-matrix.md)): normalize.css 8.0.1、modern-normalize 3.0.1、
  sanitize.css 13.0.0、Josh Comeau の reset、Tailwind Preflight 4.3.5、destyle.css 4.0.1 は、どれも最初はページ全体を Unknown にした。
  効果が及ぶ箱だけ Unknown にするよう直した: `tab-size` / `-moz-tab-size` は継承してタブを残す箱でだけ、コントロールの部品の疑似要素・
  `::backdrop`・`:-moz-ui-invalid` はそれを持つ要素だけ、`:is()` / `:where()` の読める条件は残す、`:host` は何にも当たらない、
  `::-moz-focus-inner` は何にも当たらない(Firefox 157 で大きな padding・border・margin でもボタンの箱が変わらないことを 3 ブラウザーで測った)、
  疑似要素の下の `@supports` の宣言、`interpolate-size`、`@supports (contain-intrinsic-size: 1px)`(3 ブラウザーの `CSS.supports` と照合)、
  `-webkit-appearance` は別名、`-moz-appearance` は Firefox だけ、reset の中の一括指定の衝突は警告、`ua` があるときの body(8px)と
  p(1em)の margin。`analyzeResetMatrix` で 21 の枝を解析し、`e2e/layout-reset-matrix.spec.mjs` で 9 つの部品 × 7 つの reset を
  3 ブラウザーで描いて、決まった枝の箱がすべて一致することを確かめた。残り(Unknown): 見出し・リスト・dl の UA の margin、
  spin button、`overflow: auto` の textarea のスクロールバー、reset のないチェックボックスの大きさ。
- [x] **C7. 入力欄の自動最小幅**: 文字の入力欄・textarea・range の UA の `min-width` は `auto`。block の中では 0 だが、flex の行と、最小が自動の
  grid の列(`1fr`、`auto`、`grid-template-columns` なし)では既定の幅(`size` / `cols` とフォントで決まる)より縮まない。`0` として扱い、
  はみ出す配置を `verified` にしていた(幅 60px の `display: grid` の入力欄は Chromium 176px、Firefox 202px、WebKit 188px)。
  4 種類の欄 × 8 つの配置 × 11 の指定 × 2 つの幅の 704 通りを 3 ブラウザーと比べ、誤った `verified` は 64 件から 0 件になった。
  既定の幅は求めないので Unknown(実際には収まる 64 通りも含む)。`min-width: 0` を書けば決まる。
  textarea は Chromium と WebKit ではスクロールする箱なので縮み、Firefox では縮まない。`e2e/layout-field-automatic-minimum.spec.mjs`
- [x] **C6. UA profile のプラットフォーム**([CSS ベースライン](css-baseline.md)の「プラットフォームの違い」): `webkit` の profile は Linux
  (WebKitGTK)で測った値で、macOS の WebKit は違う(入力欄 2px 5px、textarea 2px 5px、数値 2px 2px 2px 5px、ボタン 0 6px 1px、
  system-ui 11px)。107px の列の textarea を `webkit` で「収まる」と決めたが、macOS では 5px はみ出した(vlmkit の `check reset`)。
  `webkit-linux`(これまでの値)と `webkit-macos`(macOS 26、WebKit 27.2、Playwright 1.64.1 で測った)を足し、`webkit` は両方が同じ値だけを
  持つ(違う値は `'ua'`、配置は `U_LAYOUT_BROWSER` で両方の値を名指す)。macOS の入力欄と textarea の padding はフォントの大きさで変わり
  (11-30px で `floor(大きさ / 4)` `floor(大きさ / 2)`)、`appearance: none` で Linux の値になる(ボタンも)ので、`webkit-macos` は作者が
  フォントの大きさか `appearance: none` を書いた欄の、書いていない側の padding を不明にする(ほかの `appearance` では変わらないことも測った)。
  Firefox はコントロールのフォントだけが違う(`firefox-linux` / `firefox-macos`)。Chromium は macOS でも profile の値がすべて同じ
  (11-30px、`appearance: none` でも padding は変わらない)。`e2e/layout-ua-profiles.spec.mjs` と `e2e/layout-reset-matrix.spec.mjs` は
  `process.platform` の profile で照合し、プラットフォームに依らない profile がどちらかの profile と食い違う配置を決めないことを確かめる
  (macOS で 3 ブラウザー 84 件。Linux の値は CI で照合する)。
- [x] **C7. 入力の機器のメディアクエリ(#60)**: `hover`・`any-hover`・`pointer`・`any-pointer` は以前 Unknown だった。利用者の設定
  (`prefers-*`)と同じく描画だけを変える状態として扱い、レイアウトはマウス(`hover: hover`・`pointer: fine`。3 ブラウザーの desktop の
  context がこれ)で証明する。タッチ向けの規則があればコントラストの規則をタッチの画面(`hover: none`・`pointer: coarse`。Chromium と
  WebKit の mobile の context がこれ)でも走らせる(e2e `layout-input-media.spec.mjs`)。レイアウトを変える規則、値のない `(hover)`、
  幅と混ぜた条件は Unknown のまま。

## D. 配置のモデル

- [x] **D1. 0 以外のオフセットを持つ `position: relative`**(px。`%` と rtl の横のオフセットは残り): いまは Unknown(「Relative positioning spaces require zero
  offsets」)。箱だけが動くので、配置はそのままで、描画の位置をずらす。
- [x] **D2. flex の項目の `%` 幅と、`vw`・`em` の長さ**: `em` の長さと、縮まない(か min-width のある)flex の項目の `%` の幅は済み。
  block flow の中の `%` の高さ(親が高さを宣言しているとき。px でも vh でもよく、min/max で詰めたあとの内容の高さに対して)と、
  その高さでの px と % を混ぜた `calc()` も済み(3 つのブラウザーで、2 つの viewport の高さで位置と高さが一致)。
  flex の項目の `vw` の幅と `calc()`(px・%・vw・vh の和)の幅や basis も済み: `%` の basis と同じく、容器の内容の幅に対する
  viewport の式として解く(縮まないか、伸びるだけの場合。縮む項目どうしの重みが 1 つの幅の割合にならない場合は Unknown)。
  3 つのブラウザーで、2 つの viewport の幅で一致。grid の `%` の列・行と `%` の gap も、その軸の容器の大きさが 1 つの定数のとき
  (px の幅、宣言した px の高さ)は px に書き換えて解く。flex の column の項目の `%` の高さ・basis・min-height も、column の
  宣言した高さが定数なら同じく解く。viewport で変わる容器の `%` のトラック、
  高さが決まる flex・grid の項目(高さを宣言した 1 行の row で伸ばされる、高さを宣言した column で伸び縮みする、grid の領域に
  伸ばされる)の中の `%` の高さも、その高さに対して解く(3 つのブラウザーで一致。標準モードで測る。quirks モードの WebKit は auto に
  した)。flex の項目の `min()`・`max()`・`clamp()` の幅と basis も、区間ごとに分けて解く(A5 の `max(0px, calc(…))` の行き過ぎも
  これで解ける)。伸ばされない(align-self: start などの)grid・row の flex の項目の中の `%` の高さは auto になる(3 つのブラウザーで
  測った)ので、block の中の block と同じく `W_LAYOUT_DECLARATION_INERT` を出して auto として解く。
- [x] **D3. inline の中の行の配置**: 文字の行と inline の箱の位置。大きい。
  最初の一歩として、測った文字の中の inline の箱(`inlineBounds`)を `text-align: center`・`right`・`end` でも出す(以前は start と
  left だけ)。行の幅の区間で外接・内接をずらし、改行が揺れる幅は除く(ADR-0013)。3 つのブラウザーで一致。
  **誤りの修正**: inline の箱の上下の padding は行を動かさないが箱(描画と hit test)を上下に広げる(19px のリンクが 27px になる)のに、
  矩形に入れていなかった(覆いや focus の隠れの判定が甘くなる)。上下の padding だけ矩形を広げる。`vertical-align` が baseline・top・
  bottom 以外(super、sub、middle、text-top、長さ、%)の inline の箱は、行を高くする(24px → 29px など、ブラウザーで量が違う)のに、
  測った文字の高さのまま Verified にしていた。Unknown にする。`text-align: justify` は最後の行(1 行の文字列ではその行)が start に
  揃うので、そこに載る inline の箱の矩形を出す(前の行は単語の間が伸びるので出さない。Chromium で確認。折り返しの位置は
  ADR-0010 のとおり Chromium に合わせてあり、Firefox はこの文で別の幅で改行した)。inline の箱の左右の padding・border・margin は、
  一行の文字列で text 契約に `inline: {'.u': {text, edges: [margin-left, border+padding-left, border+padding-right, margin-right]}}`
  と測らせれば、行の幅に足し、後ろの箱をずらす(engine は CSS の値が契約と一致するときだけ受け入れる。Chromium・WebKit で一致、
  Firefox は 1/60px の丸めで 3/1000px ずれる)。同じ family・大きさで太さだけ違う inline の箱(`<strong>` など)は、一行の文字列で
  `inline: {'.u': {text, weight}}` と測らせれば、行を太さごとの run の和として測る(Chromium で日本語・Latin、Firefox・WebKit で
  Latin が一致)。大きさや family の違う inline は Unknown のまま(行が高くなりうる)。**誤りの修正**: 文字の中の画像・svg・
  フォーム部品などの置換要素(atomic inline)は、自分の幅だけ行を広げ、文字の ascent より高ければ行を高くする(24px の行に 40px の
  画像で Chromium 47px、Firefox・WebKit 46.5px)のに、文字の大きさのまま Verified にしていた。U_LAYOUT_INLINE にする(横に並べるなら flex・grid の項目にする)。
  一行の文字列で `inline: {'.i': {atomic: [幅, 高さ], at: 前の文字数}}` と測らせた画像・アイコンは、行の幅に足し、後ろの文字と箱を
  ずらし、baseline に置いた矩形を出す。行を高くしない高さ(baseline までの高さ以下。Chromium は 17px、Firefox・WebKit は 17.5px:
  ブラウザーで丸めが違うので小さい方)に限る(それより高いと行の高さがブラウザーごとに違う: 40px で Chromium 47px、ほか 46.5px)。
  engine は CSS の大きさが契約と同じで、端がなく、baseline に置かれるときだけ受け入れる。3 つのブラウザーで一致。
  - **入れ子の inline と本文のアイコン (#166)**: テキスト契約を持つ本文で、リンクの中の span などにも同じ書体・端・行分割の
    条件を適用する。中身のない固定寸法の `inline-block` の span は、`inline: {selector: {atomic: [幅, 高さ], at}}`
    の寸法・位置が実際の CSS とテキストの順序に一致し、baseline に収まるときに組む。アイコンの前後は別々にシェーピングし、
    Roboto の `A` と `V` の間に 12px のアイコンが入ると 32px 幅からはみ出すことを 3 ブラウザーで照合した。
    行をまたぐ inline 要素については
    行の高さを判定できる範囲でも、分割された矩形は出さない。Chromium・Firefox・WebKit で、入れ子のリンクと 12 × 10px の
    アイコンの矩形・後続ブロックの位置を、本文が 1 行の場合と折り返す場合に照合した
    (`e2e/layout-inline-align.spec.mjs`)。アイコンの両側に残る空白など、測定した文字列と一致しない内容は Unknown。
    自分の文字を持たず、子がすべて inline の phrasing 要素の block(`<a>owner</a> <span>/</span> <a><strong>repo</strong></a>`、
    `<p><a><strong>…</strong></a></p>`)も、子が入れ子でも、どの要素も inline・static・float なしなら 1 つの本文として親の
    テキスト契約で組む(子が 1 つで自分の契約を持つときは、これまでどおり子の契約)。入れ子の要素の太さは同じく `inline {text, weight}`
    で測ったときだけ組み、`<strong>` の UA の `font-weight: bolder` は数値に解決しないので Unknown のまま。入れ子の要素そのものの
    矩形(inlineBounds)は出さず、外側の要素の矩形を出す。Chromium・Firefox・WebKit で、リンクだけの行(入れ子の span、太字の
    入れ子の strong)と、子が 1 つのリンクの行(入れ子の span、strong だけ)の 4 通りの矩形と後続ブロックの位置を照合した
    (`e2e/layout-inline-align.spec.mjs` の links only と sized by the paragraph、単体は `inline-run-nested.test.mjs`)。
    adapter の assumeText では、まとめた箱は子の文字を測っても 1 つの本文としては測っていないので、「仮定で大きさを決めた文字」に
    数える(まとめる前の箱を報告していたため、子を測った数だけが出て、行の箱の仮定が coverage から抜けていた)。
    公開コーパスのリポジトリ名の行は、後ろの `vertical-align: middle` のバッジ(#165)で止まる。バッジを外した行は verified。
  rtl: ヘブライ文字と空白だけの文字列(見た目の順が論理順の逆になるだけで、bidi の並べ替えがない)は、`direction: rtl` で行の右端から
  鏡に映した矩形を出す(start = 右、center、end = 左。一行と折り返し。Chromium で確認。右から左の単語ごとの丸めを inline の端の
  誤差にも足した)。ラテン文字・数字・句読点を混ぜた rtl の文字列は矩形を出さない(bidi の並べ替えは測らない)。
  折り返す文字列の inline の箱の左右の端も、端を箱の最初と最後の文字に足して改行を求める(行数の profile、min-content、改行の位置、
  行の幅のすべてに入る)。Chromium・WebKit で 120〜900px の行数と矩形が一致。
  折り返す文字列の太さの違う inline の箱も、太さの run を shaping の run として分けて改行を求め、行ごとに run の和で位置を出す
  (行が太さの run を切る行には矩形を出さない)。Chromium・WebKit で行数と矩形が一致。
  折り返す文字列の画像・アイコンも、U+FFFC の置き場所として改行を求める(3 つのブラウザーとも、空白がなくても画像の前後で改行できた:
  前後を改行の機会にし、幅は追加の advance、shaping からは除く)。Chromium・WebKit で行数と矩形が一致。
  意図して Unknown のまま残すもの: 行を高くする画像(行の高さがブラウザーごとに違う)、bidi の混ざった rtl の文字列(並べ替えを
  測らない)、大きさや family の違う inline。
  **誤りの修正(文字の中の要素の style 属性)**: style 属性を規則にするとき、箱(`boxes`)だけを見ていて、文字の中の inline の
  要素(段落の中の span、リンク)の属性を読んでいなかった。`<span style="padding-left:2px">` も `font-size:30px` も
  `font-family` も `display:block` も無かったことになり、同じ宣言をクラスで書けば U_LAYOUT_INLINE になるのに、属性で書くと
  飾りのない文字の高さで Verified にしていた(NotoJP 16px/24px、33px 幅で 72px と出し、Chromium は 96px)。文字の中の要素も
  要素として集め、style 属性・動的な属性を試す selector・`:disabled` の動的な状態などの検査に入れる。React の `style={{}}`、
  Vue・Svelte の静的な `style="…"` もこの経路を通る(`:style` と `style:` は今までどおり adapter の Unknown)。
  **誤りの修正(改行と shaping を変える inline)**: inline の要素の `white-space`(nowrap・pre・pre-wrap・break-spaces)・
  `text-wrap-mode`・`word-break`・`overflow-wrap`・`hyphens`・`writing-mode`・`font-variant`・`font-stretch`・`font-kerning`・
  `text-rendering`・`tab-size` が段落と違うと、行の切れ目が変わる(段落の高さが 48px → 72px など、3 つのブラウザーで測った)のに、
  段落の値で一続きに測った文字の大きさのまま Verified にしていた(クラスでも属性でも)。段落と違えば U_LAYOUT_INLINE にする
  (`line-break: strict` は今までどおり文字で判定)。e2e `layout-inline-style-attribute.spec.mjs` で、各宣言がブラウザーで段落の
  高さを変えること(対照との比較)と、解析が属性でもクラスでも Unknown になること、行に効かない宣言と契約で測った端は Verified で
  ブラウザーの高さと一致することを確かめる。
  **誤りの修正(adapter の測らない文字)**: フォントファイルを渡した adapter は、文字の中に inline の要素がある段落や、幅でフォントが
  変わる文字を測らず(測れない)、1 行と仮定するのに、その数を「仮定した文字」に数えていなかった(仮定を書かずに Verified にした)。
  engine の `reportTextFonts` がそれらを `{varied: true, classes}` として返し、adapter が仮定した文字に数える。
  **誤りの修正(文字の中の隠れた要素)**: `display: none` の inline の要素(`hidden` 属性、クラス、style 属性)は文字を行から外すのに、
  text 契約の文字に隠れた文字が入っていても、その文字の高さで Verified にしていた(81px 幅に 6 文字、1 文字が隠れる: 48px と出し、
  3 つのブラウザーは 1 行の 24px)。隠れた要素があるときは、契約の文字が描かれる文字(DOM の順の文字から隠れた要素を除き、空白を
  行と同じに詰めたもの)と同じときだけ受け入れ、違えば・分からなければ(動的な文字、置換要素)・幅によって隠れたり出たりすれば
  U_LAYOUT_INLINE にする(HTML の runs は端の空白と要素の間の空白を保つようにした)。`visibility: hidden` は場所を残すので全体の
  文字で Verified(ブラウザーと一致)、`display: contents` の span は今までどおり Unknown。

- [x] **D4. px と数だけの `calc()`(#60)**: `calc(8px * -1)` のような、px と数の四則の calc は、margin・padding・gap・border の幅・
  min-width・`left`/`top`・`translate()`・letter-spacing・text-indent・scroll-margin で Unknown だった(px の値しか読まなかった)。
  宣言を読むときに px の定数に畳む(`packages/veriss/src/layout/calc-px.ts`)。負の長さを取らない property(padding・gap・border の
  幅・outline-width・幅と高さ・scroll-padding など)では、負の結果を 0 にする(CSS Values 4 §10.12)。3 ブラウザーの `getComputedStyle`
  と 19 通りで一致(e2e `layout-calc-px.spec.mjs`)。% や vw・em の項、var()、長さどうしの積、長さと数の和、0 での割り算、有限小数に
  ならない結果(`10px / 3`)は畳まず、今までどおりそれを読む側が判定する。
  **修正**: 数学関数の中の負の `calc()` まで 0 にしていて、`width: calc(100% + calc(8px * -1))` を 100% の幅で verified にしていた。
  0 にするのは一番外側の結果だけにする。負の値の扱いは property ごと: 有効なもの(margin・inset・translate など)は残し、負を取らない
  もの(`flex`・`font`・`columns`・`grid-template-columns` の `minmax()` なども)は 0 にし、それ以外は書かれたまま残す。
  property・省略形・関数 67 通り × 値 3 通りと、生成した `calc()` 5000 個を `getComputedStyle` と比べる(e2e `layout-calc-negative.spec.mjs`)。

## E. 新しい警告のパターン

- [x] **E1. スクロールバーの出現によるシフト**(`W_LAYOUT_SCROLLBAR_SHIFT`): 内容の高さが viewport を超えうるのに
  `scrollbar-gutter: stable` も `overflow-y: scroll` もないページは、通常のスクロールバーの環境で、超えた瞬間に幅が変わる。
  解析の報告に `pageScroll`(viewport に収まる場合があるか、超える場合があるか、html が溝を保つか)を出し、
  adapter-core が状態の間で比べる。ある状態では収まり別の状態では超えるとき警告する(viewport の大きさを変えたときの変化は、
  利用者の操作なので報告しない)。`overflow: hidden` はスクロールバーを出さないので対象外。Chromium の通常のスクロールバーで、
  body の幅が変わるところと警告が一致することを確かめた(`html` の `clientWidth` は stable でもスクロールバーが出るまで溝を含むので、
  箱の幅で比べる)。
- [x] **E2. 同じ規則の中で、一括指定が先に書いた個別指定を上書きする**(`padding-top: 10px; padding: 0`)ので、個別指定が効かない。**既存の `E_CSS_SHORTHAND_CONFLICT` が、同じ規則の中の一括指定と個別指定を順番によらず報告していた**(新しく作る必要はなかった)。
- [x] **E3. `text-wrap: balance` の行数の上限**: Chromium と Firefox は 6 行を超える段落では揃えない(WebKit は長くても揃える)。長さの上限のない動的な文に付けた場合を `W_LAYOUT_BALANCE_LINES` で警告する。
- [x] **E4. `transition` が `prefers-reduced-motion: reduce` で止まらない長い動き**: アニメーションと同じく 5 秒を超える場合。
  `W_A11Y_TRANSITION_MOTION`。箱を動かすプロパティ(位置・大きさ・余白・transform、`all`)の transition だけを数え、色と opacity の
  変化は動きではないので除く。reduce の下で `transition: none` か 5 秒以下になれば報告しない。
- [x] **E5. レイアウトが Unknown でも文字のコントラストを見る**(`W_A11Y_CONTRAST_UNPLACED`、ADR-0016 M7): 今までは配置が Unknown だと
  a11y の規則が一つも走らなかった。style の段の行(箱と state ごとの、祖先の塗りの鎖)で `rules/contrast.ts` を走らせ、基準を下回る
  文字を警告にする(幾何がないので、祖先でない箱が後ろにないことは示せない。error にはしない)。決められないもの(画像やフィルター、
  不透明な背景の上の positioned)は報告しない。閉じた details の中身と content-visibility: hidden の中は描かれないので除く。
  3 ブラウザーで、文字の横(padding)の背景の画素と計算値の色から比を出し、警告の箱と一致することを確かめた
  (`e2e/layout-accessibility.spec.mjs` の M7 の検査)。


## F. ブラウザーが受け入れるのに何もしない CSS

ブラウザーは文法として受け入れるが、効果のない書き方。打ち間違いや値の入れ違いで起きやすい。3 つのブラウザーで、警告が出るところで
宣言の効果がないことを確かめた(`e2e/layout-css-mistakes.spec.mjs`)。

- [x] **F1. `@keyframes` のないアニメーション名**(`W_CSS_KEYFRAMES_MISSING`): 名前は大文字小文字を区別する。並びの中の 1 つだけでも報告する。
- [x] **F2. 長さのないアニメーション**(`W_CSS_ANIMATION_NO_DURATION`): `animation: spin infinite` は 0s で、何も見えない。
  `fill-mode: forwards`・`both` の 0s(終わりの状態を当てる書き方)とスクロール連動は除く。
- [x] **F3. 値も代わりもない `var()`**(`W_CSS_VAR_INVALID`): 計算値の時点で無効になり、その宣言は unset(継承か初期値)になる。
  解析は以前から unset として扱っていた(`invalidSubstitutions`)が、警告にしていなかった。
- [x] **F4. min より小さい max**(`W_LAYOUT_MIN_ABOVE_MAX`): 大きさは max で詰めてから min に広げるので、いつも min になる(width や
  内容が効かない)。「max が効かない」のではない(width: 80px は max で詰められてから min の 50px になる。max がなければ 80px):
  最初にそう書いて測り、誤りに気付いた。
- [x] **F5. どの viewport にも当たらない `@media`**(`W_CSS_MEDIA_NEVER`): 下限が上限より上(`min-width: 900px` と
  `max-width: 600px`、`width > 600px` と `width < 600px`)。並びのどれかが当たりうるなら報告しない(`print` を含む)。
- [x] **F6. 同じ規則で 2 回書いたプロパティ**(`W_CSS_DUPLICATE_DECLARATION`): 前の宣言は効かない(後が勝つ。`!important` なら前が
  勝ち、後が効かない)。後の値が新しい関数・単位・キーワードやベンダー接頭辞(`100vh` のあとの `100dvh` など)なら、古い
  ブラウザーのための代わりの書き方なので報告しない。
- [x] **F7. 重ならない `z-index`**(`W_LAYOUT_DECLARATION_INERT`): position: static で flex・grid の項目でもない箱の `z-index` は
  重なりの順を変えない。3 つのブラウザーで、hit test の一番上の箱が警告と一致した(relative にするか、flex・grid の項目なら効く)。
- [x] **F8. auto(や none)と長さの間の transition**(`W_CSS_TRANSITION_AUTO`): `height: auto` から `:hover` の `100px` などは
  補間されず、箱は跳ぶ(3 つのブラウザーで測った。`interpolate-size: allow-keywords` で動くのは Chromium だけ)。`:hover`・`:focus`
  の値と比べ、コンポーネントの状態の間(クラスの切り替え)は adapter-core が状態ごとの値(`transitionSizes`)を比べる。
  状態のない素の HTML でも、スタイルシートが名指すクラスの切り替え(`.panel` の要素に `.panel.open` の規則)は、そのクラスを
  足した計算値と比べる(その要素がすでに持つクラスを含む規則に限る)。
- [x] **F9. content のない `::before`・`::after`**(`W_CSS_PSEUDO_NO_CONTENT`): ほかのプロパティを書いても、content がなければ
  作られない。grid や flex の container(body を含む)の擬似要素も同じ(M6 まで、配置が検証できたときは葉と inline の擬似要素だけを見ていた。3 ブラウザーで、content のない body::before は作られず、.a の位置が変わらないことを測った: `e2e/layout-css-mistakes.spec.mjs`)。
- [x] **F11. 配置が Unknown でも報告する**: 配置の前に Unknown になる入力(配置を変える `:focus` の規則など)では、box ごとの警告(F2〜F4・
  F7・F8)が出なかった。style の検査は配置とは別の 1 本の walk(全 box・全 state)で行うので、配置が Unknown でも検証できても同じ警告が出る(ADR-0016 M6)。
- [x] **F12. 長さのない transition**(`W_CSS_TRANSITION_NO_DURATION`): `transition: opacity` は 0s で、変化は一度に起きる。
  一括指定の各項目に時間がない場合と、`transition-property` だけで長さがない場合。明示した `0s` は意図とみなして報告しない。
- [x] **F13. 決まりすぎた絶対配置**(`W_LAYOUT_DECLARATION_INERT`): 両側の inset と大きさを全部書いた absolute・fixed の箱は、
  終わりの側(ltr では right、rtl では left、縦は bottom)が無視される(auto の margin があれば中央寄せに使われるので除く)。
  3 つのブラウザーで、無視される側を外しても位置が変わらないことを確かめた。
- [x] **F14. 線の種類のない border の幅**(`W_CSS_BORDER_NO_STYLE`): `border-style` は初期値 none なので、`border-width: 2px`
  - 健全性の修正(vlmkit から実ページに当てて発見): `var()` を含む `border` の一括指定(`border: 5px solid var(--c)`)の後の `border-width` で、style を none と読んで幅を 0 にしていた(verified で 20px、3 ブラウザーは 25px)。`var()` の一括指定は書く個別プロパティを `initial` で展開して決めるが、`initial` / `unset` の `border` が幅と style の内部の値を書いていなかった
  - 誤検出の修正: 素の `:focus-visible { outline }`(主語が何でもよい状態のセレクタ)を、フォーカスできない要素ごとに `W_CSS_STATE_UNREACHABLE` と報告していた(kanban のデモで 350 件)
  だけでは線は描かれず幅も 0(解析もそう配置する)。幅を書いた辺のうち、使われる幅が 0 の辺を報告する。
- [x] **F15. 画像のない背景の大きさ・位置**(`W_LAYOUT_DECLARATION_INERT`): `background-size`・`-position`・`-repeat`・
  `-attachment`・`-origin` は `background-image` がなければ何もしない。`:hover` などの状態や media 条件で画像を当てる規則が
  その要素にあれば報告しない。
- [x] **F16. 線のない装飾の色・種類・太さ**(`W_LAYOUT_DECLARATION_INERT`): `text-decoration-color`・`-style`・`-thickness`
  は継承せず、その要素自身の装飾の線にだけ効くので、`text-decoration-line` が none なら何もしない。3 つのブラウザーで、
  これらの宣言を外しても描画が同じことを確かめた。
- [x] **F17. フォーカスできない要素の `:focus`**(`W_CSS_STATE_UNREACHABLE`): tabindex がなく、リンク・ボタン・フォーム部品・
  - 誤検出の修正: `overflow: auto` / `scroll` の箱の `:focus`。スクロールしてフォーカスできる子がなければ Chromium と Firefox は Tab でフォーカスを移す(実測。WebKit は既定で Tab がボタンにも移らず判定できない)。スクロールするかは配置で決まるので報告しない。`:focus-within` も同じで、要素自身か中にスクロールする箱があれば報告しない(`overflow-y: hidden` だけでは `overflow-x` が auto に計算され、スクロールしうる箱になる。e2e で 3 ブラウザー)
  summary でもない要素の `:focus`・`:focus-visible` は当たらない(href のない `a` も)。動的な tabindex、iframe・動画などの
  フォーカスを記録していない要素は除く。3 つのブラウザーで、クリック・Tab・focus() のどれでもフォーカスされなかった。
- [x] **F18. `pointer-events: none` の要素の `:hover`**(`W_CSS_STATE_UNREACHABLE`): 子のない要素ではポインターが当たらず、
  `:hover` は当たらない(子があれば、子の hover が親に伝わりうるので除く)。
- [x] **F19. 当たらない `:checked`・`::placeholder`**(`W_CSS_STATE_UNREACHABLE`): `:checked` はチェックボックス・ラジオ・
  option にしか当たらない(role="checkbox" の div でも)。`::placeholder` は placeholder 属性のある文字欄・textarea にしかない。
  `:active` も `:hover` と同じく `pointer-events: none` の子のない要素には当たらない。
- [x] **F20. `:visited` の色でない宣言**(`W_CSS_VISITED_IGNORED`): 訪れたリンクを読み取られないよう、ブラウザーは `:visited`
  の規則のうち色(color、background-color、border・outline の色など)しか当てない。ほかの宣言を報告し、ブラウザーと同じく
  捨てる(以前は `:visited` を読めず Unknown)。3 つのブラウザーで、実際に訪れたリンクの色は変わり、幅(太さ・字間)は
  変わらないことを確かめた。
- [x] **F21. `:disabled`・`:enabled` を読む**(以前は Unknown): フォーム部品の disabled 属性と、disabled な fieldset の中
  (最初の legend の中は除く)、disabled な optgroup の中の option。disabled な select の中の option・optgroup は Chromium・WebKit
  が `:disabled` にし Firefox はしない(測った)ので、そこに頼る規則は Unknown。アダプターの式の disabled も Unknown。
  3 つのブラウザーの `matches()` と 11 の要素で一致。
- [x] **F22. `::marker` を読む・効かない宣言**(`W_CSS_MARKER_IGNORED`、以前は Unknown): `::marker` は色・content・font・
  white-space・アニメーションなどしか取らない。margin・padding・背景・大きさ・display は描画を変えない(3 つのブラウザーで
  測った)ので報告して捨てる。font-size や line-height など marker を大きくする宣言は、行の高さを変え(量はブラウザーで違う)、
  marker の箱は配置しないので Unknown。リスト項目でない要素の `::marker` は当たらない(`W_CSS_STATE_UNREACHABLE`)。
- [x] **`:target` を読む**(以前は Unknown): URL に fragment がないとして扱う状態(`:hover` と同じく、色だけの規則は描画の
  状態として受け、配置を変える規則は Unknown)。
- [x] **F23. 文字欄の `user-select: none`**(`W_LAYOUT_DECLARATION_INERT`): 文字欄・textarea の文字は選択も編集もできる
  ままで、何もしない(3 つのブラウザーで、3 回のクリックで 11 文字が選ばれた)。
- [x] **F24. 幅のない表の `table-layout: fixed`**(`W_LAYOUT_DECLARATION_INERT`): 固定の配置は表の幅が要る(CSS 2.2 §17.5.2)。
  width: auto の表では列は中身で決まる(3 つのブラウザーで、fixed を外したときと同じ列幅)。
- [x] **F25. 線を重ねた表の `border-spacing`**(`W_LAYOUT_DECLARATION_INERT`): `border-collapse: collapse` ではセルが線を
  共有し、間隔は何もしない(3 つのブラウザーで同じ位置)。
- [x] **F26. HTML の解析が補う tbody を飛ばす子の結合子**(`W_CSS_SELECTOR_IMPLIED_PARENT`): 行を table の直下に書いた
  HTML でも、解析は tbody を挟むので `table > tr`(や `.t > .r`)は当たらない。ソースに開始タグのない tbody・tr・colgroup を
  補われた要素として記録し、それを飛ばせば当たる選択子を報告する(3 つのブラウザーの `querySelector` と一致)。DOM の API で
  組み立てる UI ライブラリ(React など)は tbody を挟まないので、アダプターの木には印を付けない(HTML の解析を通るときだけ)。
  **見逃しの修正**: 以前は tbody の直下の子(行)を主語にするセレクタしか調べず、`.t > .r > td` や `table > tr .x` のように
  飛ばす結合子がセレクタの途中にあるものを報告しなかった。補われた要素を祖先に持つすべての箱を、補われた要素を抜いた
  ソースどおりの祖先の鎖で照合する。Chromium の `querySelector` と、主語がセルとその中の要素の 9 通り(対照 4 つ)で一致
- [x] **F27. HTML の解析が書いた構造を変える**(`W_HTML_RESTRUCTURED`): `<p>` の中の `<div>` は段落を閉じ、`</p>` は空の
  `<p>` になる。入れ子の `<a>` は外の `a` が早く閉じる。ソース上の位置のない要素と、終了タグの要る要素で解析が早く閉じたものを
  報告する(終了タグを省ける要素・空要素・SVG は除く)。表の中でセルの外に書いた要素は表の前へ移され(foster parenting)、
  form の中の `<form>` 開始タグは捨てられる(内側の action などが失われる):ソースの位置から見つける。解析も、ブラウザーと
  同じく解析後の木を配置する。3 つのブラウザーの DOM と一致。
- [x] **F28. 当てはまらない要素の見た目の属性**(`W_HTML_ATTRIBUTE_INERT`、以前は Unknown): `width`・`height` は画像・表・
  セル・埋め込みなどにしか、`bgcolor` は body と表の要素にしか、`border` は画像・表などにしか効かない(HTML rendering §15)。
  div などのそれは何もしないので、Unknown にせず報告する(当てはまる要素では今までどおり Unknown)。3 つのブラウザーで描画が
  属性のないときと同じ。
- [x] **F29. 空白だけの要素に `:empty`**(`W_CSS_EMPTY_WHITESPACE`): `:empty` は空白(スペースや改行)を中身として数えるので、
  `<div class="x"> </div>` には当たらない。コメントだけなら当たる。3 つのブラウザーで同じ結果を測った。
- [x] **F30. 置き換え要素・フォーム部品の `display: contents`**(`W_LAYOUT_CONTENTS_REMOVED`): img・input・textarea・select・
  video・iframe・canvas・progress・meter・br・audio・object・embed などは、子を代わりに出せないので `display: none` になる
  (CSS Display 付録 B)。解析もそのとおり none として配置する。3 つのブラウザーで 0×0 を測った(button・fieldset・ul・li・
  details・table は子が出るので報告しない)。
- [x] **F31. 表の `overflow: auto`・`scroll`**(`W_LAYOUT_DECLARATION_INERT`): 表は中身に合わせて広がる(幅は最小値)ので、
  スクロールしない。3 つのブラウザーで visible と同じ(はみ出しも切られない。hidden・clip は切る)。解析も visible として扱う。
  スクロールさせるには、表を `overflow-x: auto` の div で包む。片方の軸が hidden・clip の組み合わせは測っていないので今までどおり。
- [x] **F32. 擬似要素を描かない要素の `::before`・`::after`**(`W_CSS_PSEUDO_NOT_RENDERED`、以前は Unknown): 読み込んだ img、
  文字欄の input(text・email・password・search・tel・url・number)、select・textarea・iframe・video・br・canvas は、content が
  あっても `::before`・`::after` を描かない(3 つのブラウザーで、規則のあるときとないときの描画が同じ)。解析も生成しない。
  読み込めなかった img(Chromium・Firefox は描く)と、appearance: auto の checkbox・radio(Chromium・WebKit は描く)は
  ブラウザーで違うので今までどおり。
- [x] **F33. 描かれない兄弟で外れる `:last-child`・`:nth-child`**(`W_CSS_CHILD_INDEX_HIDDEN_SIBLING`): template・script・style・
  link・meta は描かれない(display: none)が、`:first-child`・`:last-child`・`:only-child`・`:nth-child` の数には入る。それらが
  なければ当たる規則を報告する(`-of-type` は別の要素名なので影響しない)。また `template`(shadowrootmode のないもの)を
  UA の display: none として扱い、Unknown にしない(author の display は今までどおり Unknown)。3 つのブラウザーで測った。
- [x] **F34. flex・grid の容器の `columns`**(`W_LAYOUT_DECLARATION_INERT`、以前は Unknown): 段組みはブロック容器にしか
  効かない。flex・grid の容器の `columns`・`column-count`・`column-width` は、3 つのブラウザーで項目の位置がないときと同じ。
  解析はそれを捨てて配置する(ブロック容器の段組みは今までどおり Unknown)。
- [x] **F35. フォーカスできるもののない要素の `:focus-within`**(`W_CSS_STATE_UNREACHABLE`): その要素にも中にも、href のある
  リンク・フォーム部品・tabindex がなければ、何もフォーカスを持たないので当たらない(外から渡される slot・children が
  あれば報告しない)。あわせて F17 を直した: `tabindex="-1"` の要素はクリックや focus() でフォーカスを持つ(3 つのブラウザーで
  測った)ので、その `:focus` は報告しない。
- [x] **F36. inline の要素の `:hover`・`:focus` の transform**(`W_LAYOUT_DECLARATION_INERT`、state 付き): 文の中のリンクや
  span(display: inline)には transform・translate・rotate・scale が効かないので、`a:hover { transform: translateY(-2px) }` の
  持ち上げは見えない(3 つのブラウザーで、hover しても位置が同じ)。同じ規則で display を変えるもの、inline-block・置き換え
  要素は報告しない。配置が Unknown でも、文の中の要素まで見て報告する。
- [x] **F37. ブロック容器でない要素の `::first-letter`・`::first-line`**(`W_CSS_STATE_UNREACHABLE`、以前は Unknown): この 2 つは
  ブロック容器(block・inline-block・list-item・表のセルなど)にしかない。display: inline・flex・grid の要素では何も変わらない
  (3 つのブラウザーで、規則のあるときとないときの描画が同じ)。その要素だけなら報告して配置を続ける。ブロック容器に当たる
  ときは、変わる最初の文字・行を解析しないので今までどおり Unknown。
- [x] **F38. 中央に寄らない絶対配置の `margin: auto`**(`W_LAYOUT_AUTO_MARGIN_ABSOLUTE`): 絶対配置・固定配置の箱の auto の
  margin は、その軸の両方の inset(left と right、top と bottom)と大きさが決まっているときにだけ中央に寄せる。どれかが auto なら
  margin は 0 で、箱は流れの中にいたはずの位置に残る(CSS 2.2 §10.3.7・§10.6.4、3 つのブラウザーで測った)。寄らない軸を報告する。
- [x] **F39. `object-fit: fill` の `object-position`**(`W_LAYOUT_DECLARATION_INERT`): fill(初期値)は画像を箱いっぱいに
  引き伸ばすので、置く場所がない。contain・cover・none・scale-down では効く(3 つのブラウザーで、fill のときだけ描画が同じ)。
- [x] **F40. `place-items`・`place-content`・`place-self` を読む**(以前は Unknown): `<align> [<justify>]` の一括指定を
  align-*・justify-* に分けて読む(CSS Box Alignment 3 §5.3。place-content の baseline 1 つは justify が start)。
  分けたあとは今までの検査がそのまま効く(ブロック容器の place-items は align-items が効かないと報告する)。3 つのブラウザーで、
  一括指定と個別指定の配置が同じことを確かめた。
- [x] **F41. 図形が自分の属性を持つ svg の `fill`・`stroke`**(`W_LAYOUT_DECLARATION_INERT`): svg に書いた fill・stroke は継承で
  図形に届くだけなので、すべての図形(か、それを囲む g)が fill・stroke 属性を持つと何も変わらない(3 つのブラウザーで測った。
  属性が inherit のとき、属性のない図形があるとき、図形を直接選ぶ規則があるときは報告しない)。
- [x] **F42. ブラウザーが描く checkbox・radio の背景・色・線・内側の余白**(`W_LAYOUT_DECLARATION_INERT`): appearance: auto の
  checkbox・radio は、background-color・color・border・padding で描画も大きさも変わらない(3 つのブラウザーで、画素も
  大きさも後ろの要素の位置も同じ)。accent-color か appearance: none を勧める。あわせて、ブラウザーの checkbox の配置
  (accessibility の検査)が padding・border のある書き方でも働くようにした。(box-shadow は WebKit だけ描かないので除いた。)
- [x] **F43. 表のセルの最小・最大の大きさ**(`W_LAYOUT_DECLARATION_INERT`、高さは以前 Unknown): セルの min-height・max-height は
  何もしない(行の高さで決まる)。table-layout: fixed(幅のある表)では min-width・max-width も何もしない。3 つのブラウザーで、
  auto・fixed の両方の表で測った(auto の表の min-width・max-width は効くので報告しない)。高さの上下限は捨てて配置する。
- [x] **F44. `pointer-events: none` の要素の `cursor`**(`W_LAYOUT_DECLARATION_INERT`): 出るカーソルはポインターの下の要素の
  もので、pointer-events: none(継承も)の要素はポインターに当たらないので、その cursor は出ない(子の要素がなく、
  pointer-events を取り戻せないとき)。3 つのブラウザーで、その要素の中心の当たり判定が下の要素になることを測った。
- [x] **F45. inline の要素の `text-align`・`text-indent`・`text-align-last`**(`W_LAYOUT_DECLARATION_INERT`、後ろの 2 つは以前
  Unknown): これらはブロック容器の行を揃え・字下げするので、子の要素のない display: inline の要素(span・a)では何も
  変わらない(3 つのブラウザーで描画が同じ)。text-indent・text-align-last はそのときだけ捨てて配置し、ブロックでは今までどおり
  Unknown。 flex・grid の item、float、絶対配置の要素は display: inline と書かれていてもブロック容器になるので捨てない(#257。
  `text-indent: 40px` で item の幅が 3 つのブラウザーとも 40px 広がる)。display: contents の親の中も、外側の item になりうるので捨てない。
- [x] **F46. `::selection` を読む・効かない宣言**(`W_CSS_SELECTION_IGNORED`、以前は Unknown): ::selection は選んだ文字に色を
  塗るだけで、配置を変えない(利用者の操作で、解析する状態ではない)ので、カスケードから外して読む。その中の font-size・
  font-weight・letter-spacing・opacity・padding・border・margin・outline は 3 つのブラウザーで何も変えないので報告する
  (測るとき、WebKit は ::selection の規則があるだけで選択の塗りが変わるので、性質のない ::selection の規則と比べた)。
- [x] **F47. `::placeholder` の効かない宣言**(`W_CSS_PLACEHOLDER_IGNORED`): 入力欄の中に描く placeholder には margin・height・
  display・position が効かない(3 つのブラウザーで、性質のない ::placeholder の規則と比べて画素も欄の大きさも同じ)。
  padding・border・width はブラウザーで違う(Chromium・WebKit は padding を描く)ので報告しない。
- [x] **F48. `:link`・`:any-link` を読む・リンクでない要素**(`W_CSS_STATE_UNREACHABLE`、以前は Unknown): この 2 つは href の
  ある a・area にだけ当たる(空の href も。3 つのブラウザーで測った)。href のない a や button に書くと当たらないので報告する。
  解析はリンクを未訪問とみなすので :link は :any-link と同じに読むが、配置を変える :link の規則は訪問の履歴で変わるので Unknown。
- [x] **F49. `:placeholder-shown` を読む・placeholder 属性のない欄**(`W_CSS_STATE_UNREACHABLE`、以前は Unknown): 文字の欄
  (text・search・url・tel・email・password・number)と textarea で、placeholder 属性があり(空でも)、値が空のときに当たる
  (3 つのブラウザーで測った)。属性のない欄では当たらない(浮く label の作り方で placeholder=" " を忘れる)ので報告する。
  入力すると外れるので、配置を変える規則は Unknown。値が分からないとき(動的な value、空白だけの textarea)も Unknown。
  Unknown にするのはその規則が当たりうる box だけで、ページ全体ではない。`display: none` で隠すだけの規則(入力したら消える
  キーボードのヒント)は、絶対配置・fixed の box で、初期状態で表示されているものに限り、他の box を動かさないので Unknown に
  しない(初期状態の当たり方は cascade でそのまま読む)。初期状態で隠れ、入力後に現れる box(クリアボタン)は Unknown。`.field:focus ~ .hint` のように操作の状態(hover・focus・active)が結合子の前にある隠すだけの規則も同じ。
- [x] **F50. `:required`・`:optional` を読む・フォームの欄でない要素**(`W_CSS_STATE_UNREACHABLE`、以前は Unknown): :required は
  required 属性のある select・textarea・input(required を取る型。readonly・disabled でも)に、:optional はそれ以外の
  input・select・textarea に当たる(3 つのブラウザーで測った)。label や div、required を無視する型(range・color・hidden・
  ボタン)に書くと当たらないので報告する(`label:required::after { content: "*" }` の書き間違い)。required を取らない型の
  input と button の :optional は Firefox だけ当たらないので Unknown。
- [x] **F51. html と body の両方の overflow で止まる sticky**(`W_LAYOUT_STICKY_SCROLLER`): body の overflow は html の overflow が
  visible のときだけ viewport に移る。`html, body { overflow-x: hidden }` のように両方に書くと、body が内容と同じ高さの
  スクロール容器になり、sticky の見出しは body に貼り付いてページと一緒に流れる(3 つのブラウザーで、500px 送ると見出しが
  上に消える。clip はスクロール容器を作らないので貼り付く)。配置が Unknown でも報告する。
- [x] **F52. 無効な `grid-template-areas`**(`W_CSS_GRID_AREAS_INVALID`、以前は Unknown): 行ごとに区画の数が違う、または同じ名前が
  1 つの長方形にならない値は、宣言ごと捨てられる(3 つのブラウザーで CSS.supports が false、配置が宣言のないときと同じ)。
  解析も読むときに捨て、そこで名付けた grid-area は分からなくなる(自動で並ぶ)と報告する。
- [x] **F53. ブロックの流れの中の縦の `margin: auto`**(`W_LAYOUT_DECLARATION_INERT`、以前は Unknown): 流れの中のブロックの
  margin-top・margin-bottom の auto は 0 で、縦に中央へ寄せない(CSS 2.2 §10.6.3。3 つのブラウザーで、flow-root・
  overflow: hidden の親でも同じ。flex・grid では寄る)。解析も 0 として配置し、位置がブラウザーと同じことを確かめた。
- [x] **F54. flex・grid の項目の `clear`**(`W_LAYOUT_DECLARATION_INERT`、以前は Unknown): 項目には float が効かないので、
  clear で避けるものがない(3 つのブラウザーで、横に float があってもなくても配置が同じ)。捨てて配置する。ブロックの流れの
  clear は float を解析しないので今までどおり Unknown。
- [x] **F55. 高さのない親の中の relative の `top`・`bottom` の %**(`W_LAYOUT_DECLARATION_INERT`、以前は Unknown): % は包含ブロックの
  高さに対する値で、ブロックの流れの中の高さ auto の親では決まらないので auto になり、箱は動かない(3 つのブラウザーで同じ)。
  解析も auto として配置し、位置がブラウザーと同じことを確かめた。親が伸びる grid・flex の項目なら高さが決まり、Chromium・
  Firefox は % を解く(WebKit は解かない)ので、親自身がブロックの流れの中にあるときだけ扱う。
- [x] **F56. 高さのない親の中の `height` の %**(`W_LAYOUT_DECLARATION_INERT`、以前は Unknown): height・min-height・max-height の %
  は親の高さに対する値で、ブロックの流れの中の高さ auto の親(min-height があっても)では決まらないので、height は auto、
  min-height は 0、max-height は none になる(CSS 2.2 §10.5。3 つのブラウザーで、大きさと後ろの要素の位置が解析と同じ)。
  F55 と同じく、親自身がブロックの流れの中にあるときだけ扱う(grid の中では親の高さが決まって % が効く)。
- [x] **F57. inline の要素の `overflow`・`text-overflow`・`resize`**(`W_LAYOUT_DECLARATION_INERT`): これらはブロック容器(と置き換え
  要素)にしか効かないので、display: inline の span・a では切り取りも省略記号もスクロールも起きない(3 つのブラウザーで描画が
  同じ。inline-block では効く)。解析も初期値として扱う。絶対配置・float・flex や grid の項目は block になるので除く。
- [x] **F58. 先祖の線を消せない `text-decoration: none`**(`W_LAYOUT_DECLARATION_INERT`): text-decoration: none は自分の線だけを
  消すので、自分に線がなく(リンクの UA の下線や、ほかの規則を上書きしていない)、先祖が線を引いているとき(`a span {
  text-decoration: none }` など)は何も変わらない(3 つのブラウザーで、inline・inline-block・block の子のどれでも描画が同じ)。
- [x] **F59. 線を重ねた表の `border-radius`**(`W_LAYOUT_DECLARATION_INERT`): border-collapse: collapse の表では、border-radius で
  表の線は丸くならない(3 つのブラウザーで、背景のない表の描画が同じ。背景だけは丸く切られる)。separate と border-spacing: 0
  にするか、丸い div で包むことを勧める。同じ表に radius 0 の規則があれば報告しない。
- F9 を直した: 解析が読めない content(`attr(data-tip)` など)を書いた ::before・::after を「content がない」と報告していた。
  content を書いた規則に当たる擬似要素は報告しない(その配置は今までどおり Unknown)。
- [x] **F60. 表の `gap`、線を重ねた表の `padding`**(`W_LAYOUT_DECLARATION_INERT`、padding は以前 Unknown): 表のセルの間は gap では
  空かず(border-spacing を使う)、border-collapse: collapse の表には padding がない(3 つのブラウザーで配置が同じ。separate の表の
  padding は効く)。collapse の表の padding は 0 として配置する。(表の aspect-ratio は WebKit だけ効くので除いた。)
- [x] **F61. `:read-write`・`:read-only` を読む・書けない要素の `:read-write`**(`W_CSS_STATE_UNREACHABLE`、以前は Unknown):
  :read-write は readonly でも disabled(fieldset から受けるものも)でもない textarea と文字の input(text・search・url・tel・
  email・password・number・date)に当たり、ほかはすべて :read-only(3 つのブラウザーで測った)。div・button・checkbox・range に
  :read-write を書くと当たらないので報告する。contenteditable、動的な disabled、測っていない型(time など)は Unknown。
- [x] **F62. `:lang()` を読む・国の符号を書いた `:lang`**(`W_CSS_LANG_CODE`、以前は Unknown): :lang(ja) は、いちばん近い lang
  属性が ja か ja- で始まる要素に当たる(大文字小文字を区別しない。3 つのブラウザーで測った)。:lang(zh-TW) と lang="zh-Hant-TW"
  のような拡張の一致は Chromium だけ違うので Unknown、動的な lang やコンポーネントで lang が木にないときも Unknown。
  :lang(jp)・cn・cz・gr・dk・ua は国の符号で言語の符号でない(日本語は ja)ので報告する。
- [x] **F63. `:dir()` を読む・CSS の direction だけの rtl**(`W_CSS_STATE_UNREACHABLE`、以前は Unknown): :dir() は dir 属性
  (継承、大文字小文字を区別しない)で決まり、CSS の direction では変わらない(3 つのブラウザーで測った)。direction: rtl だけで
  dir="rtl" のない要素の :dir(rtl) は当たらないので報告する。dir=auto(文字で決まる)やコンポーネントで dir が木にないときは Unknown。
- [x] **F64. HTML の属性にした DOM の性質**(`W_HTML_ATTRIBUTE_NOT_HTML`、indeterminate は以前 Unknown): checkbox の indeterminate、
  textarea・select の value、React の defaultValue・defaultChecked は、HTML に書いても何もしない(3 つのブラウザーで、
  indeterminate は false、textarea は空、select は最初の option)。script で性質を設定するか、HTML の書き方(textarea の中身、
  option の selected、value、checked)を勧める。
- [x] **F65. 取らない要素の `disabled`・`checked`・`selected`**(`W_HTML_ATTRIBUTE_NOT_HTML`、selected は以前 Unknown): disabled は
  button・input・select・textarea・option・optgroup・fieldset にしか効かず、a や div に書いてもフォーカスでき押せる(:disabled にも
  ならない)。checked は checkbox・radio に、selected は option にしか効かない(3 つのブラウザーで測った)。
- [x] **F66. 文字を入れない部品の `readonly`**(`W_HTML_ATTRIBUTE_NOT_HTML`): readonly は文字の編集を止めるだけで、checkbox・
  radio・select はクリックや選択で変わる(3 つのブラウザーで測った。文字の input・textarea では止まる)。disabled を勧める。
- [x] **F67. 出ない `placeholder`、数の欄の `maxlength`**(`W_HTML_ATTRIBUTE_NOT_HTML`、maxlength は以前 Unknown): placeholder は
  文字の欄・number・textarea にしか出ず、select・checkbox・date・range では何も出ない。maxlength は文字の欄にしか効かず、
  number の欄には何桁でも入る(3 つのブラウザーで測った)。label・最初の option、number には max を勧める。
- [x] **F68. `input type=hidden` を読む・その display**(`W_LAYOUT_DECLARATION_INERT`、以前はページごと Unknown): hidden の input
  は UA の display: none !important で、author の display(!important でも)では出ない(3 つのブラウザーで測った)。解析も常に
  display: none として扱い(フォームの CSRF トークンなどでページが Unknown にならない)、display を書いたら報告する。
- [x] **F69. `datalist` を読む**(以前はページごと Unknown): datalist は UA の display: none で、option は欄の候補にだけ出る
  (3 つのブラウザーで、後ろの要素の位置が datalist のないときと同じ)。解析も描かない箱として扱い、`list` 属性も受け付ける。
  author が display を書いたときは今までどおり Unknown。
- [x] **F70. `:nth-child(An+B of S)` を読む**(以前は Unknown): of S のある :nth-child・:nth-last-child は、S に当たる兄弟だけを
  数える(3 つのブラウザーで測った)。詳細度は S のいちばん強いものを足す。S が状態や結合子を含むときは今までどおり Unknown。
  解析した高さがブラウザーと同じことを確かめた。
- 健全さを直した: 表の行・行のまとまり・列の `visibility: collapse` を hidden(場所を取る)として配置していたが、3 つのブラウザーで
  行はなくなる(次の行が上がる)。flex の項目の collapse は Firefox だけ詰める。どちらも Unknown にした(ほかの箱では hidden)。
- [x] **F71. `canvas` を読む・引き伸ばされる canvas**(`W_LAYOUT_IMAGE_DISTORTED`、以前は Unknown): CSS で幅と高さを決めた
  canvas を配置する。canvas は width・height 属性(ない・不正なら 300×150)の bitmap を object-fit(初期値 fill)で箱に描くので、
  箱の形が bitmap と違うと絵が伸びる(3 つのブラウザーで、contain と描画が違うのは形が違うときだけ)。測るとき、setContent は
  ページの大域を残すので、script の const はブロックに入れた。
- [x] **F72. 先祖の後ろに回る負の `z-index`**(`W_LAYOUT_NEGATIVE_Z_BEHIND`): 位置指定の箱の z-index: -1 は、親が重なりの文脈
  (stacking context)を作らないと、いちばん近い文脈までの先祖の下に描かれ(背景に隠れる)、クリックもその先祖に当たる(3 つの
  ブラウザーで、中心の当たり判定が先祖になる。親が isolation: isolate・position と z-index・opacity を持つと当たる。祖父母の
  opacity では親の下に回る)。filter など文脈を作り
  うる宣言を解析が捨てたときは報告しない。
- [x] **F73. 背景のある親を突き抜ける子の margin**(`W_LAYOUT_MARGIN_COLLAPSE_THROUGH`): padding・border のない親の、最初
  (最後)の子の margin-top(bottom)は親の外へ相殺されて出るので、親に背景があると、余白が背景の内側でなく外側に出る(CSS 2.2
  §8.3.1。3 つのブラウザーで、親の上端と子の上端が同じ)。padding か display: flow-root を勧める。
- [x] **F74. 両側の inset を書いた relative**(`W_LAYOUT_DECLARATION_INERT`): position: relative の箱は、left と right の両方が
  あると left(rtl では right)だけ、top と bottom の両方があると top だけで動く(CSS 2.2 §9.4.3。3 つのブラウザーで、使われない側を
  変えても位置が同じ)。使われない側を報告する。sticky は両側が意味を持つので除く。
- [x] **F75. ブラウザーが描く select の `line-height`**(`W_LAYOUT_DECLARATION_INERT`): appearance: auto の select は自分の高さで
  描かれ、line-height で大きさも画素も変わらない(3 つのブラウザーで測った。文字の input・button では高さが変わり、select も
  appearance: none なら変わる)。height・padding か appearance: none を勧める。
- [x] **F76. inline の要素の flex・grid の容器の性質**(`W_LAYOUT_DECLARATION_INERT`): gap・grid-template-*・grid-auto-*・
  flex-direction・flex-wrap・justify-content・align-items・align-content・justify-items は flex・grid の容器の子を並べる性質で、
  display: inline の span では子の要素があっても何も変わらない(3 つのブラウザーで描画が同じ)。display: flex などを勧める。
- [x] **F77. 絶対配置の箱の `float`**(`W_LAYOUT_DECLARATION_INERT`、以前は誤って「float は使えない」というエラー): absolute・fixed
  の箱の float は none に計算される(CSS 2.2 §9.7。3 つのブラウザーで計算値が none、位置も同じ)。解析も none として扱い、
  書いた float が何もしないと報告する。
- [x] **F78. media query の `var()`**(`W_CSS_MEDIA_VAR`、以前は Unknown): custom property は media query の中では置き換わらない
- [x] **F79. media query の単位なし長さ・単位前の空白**(`W_CSS_MEDIA_INVALID_LENGTH`、以前は Unknown): `(min-width: 600)` や `(min-width: 600 px)` は不正な query で決して一致しない。`0` だけは単位なしで有効
- [x] **F80. `white-space: nowrap` / `pre` の下の `overflow-wrap`**(`W_LAYOUT_DECLARATION_INERT`): 折り返さない行には折る場所がないので効かない。中に折り返しを戻す要素があるときは継承先で効くので警告しない
- [x] **F81. multi-column の外の `column-span`**(`W_LAYOUT_DECLARATION_INERT`、以前は Unknown): 段組の祖先がなければ跨ぐ段がない。`initial` / `unset` は `none` として扱い、`inherit` は Unknown のまま
- [x] **F82. `border-collapse: collapse` の表の `empty-cells: hide`**(`W_LAYOUT_DECLARATION_INERT`): 空のセルを隠すのは分離境界モデルだけで、collapse では背景も枠も描かれる(3 ブラウザでスクリーンショット比較)
- [x] **F83. transform のない `transform-origin`**(`W_LAYOUT_DECLARATION_INERT`): どの状態でも transform / translate / rotate / scale が付かず、animation もなければ原点は使われない。状態の疑似クラスを外したセレクタで照合し、読めないセレクタ(`:not(:hover)` など)は「付くかもしれない」とみなす。SVG 要素は transform 属性があるので見ない
- [x] **F86. `!important` の綴り間違い**(`W_CSS_IMPORTANT_TYPO`、以前は Unknown): `!imporant` など `!important` 以外の `!語` は宣言ごと捨てられる。`!IMPORTANT` と `! important` は有効(3 ブラウザで実測)
- [x] **F87. media query の `and(`**(`W_CSS_MEDIA_AND_SPACE`、以前は Unknown): 関数トークンになり query は不正で決して一致しない。`)and (` は有効。`or(`・`not(` も同じ(3 ブラウザで実測、F110 の調査で追加)
- [x] **F88. list-item でない要素の `list-style-position`**(`W_LAYOUT_DECLARATION_INERT`): マーカーがなく、中に継承先もなければ効かない
- [x] **F89. calc の `+` / `-` の両側の空白**(`W_CSS_CALC_OPERATOR_SPACE`、健全性の修正: 以前は `calc(100%-10px)` を 100% − 10px として verified にしていた): 空白がないと符号付きの数として読まれて値が不正になり、宣言ごと捨てられる。`min()` / `max()` / `clamp()` と入れ子も同じ。`*` と `/` は空白なしで有効(3 ブラウザで 16 通り実測)。前にだけ空白があり、後ろが数でないもの(`100% +calc(2px)`、`100% -(2px)`)は、Chromium は捨てるが Firefox は受け付けるので、報告せず Unknown にする。カスタムプロパティから入る演算子(`--x: calc(100%+var(--y))`)も、空白がなければ計算しない。空白は `var()` を置き換えた後で見る(`calc(10px var(--op,+) 2px)` は 12px)(e2e `layout-calc-negative.spec.mjs`)
- [x] **F92. block コンテナの `gap`**(`W_LAYOUT_DECLARATION_INERT`): 子のある block は以前から検出していた。子のない block と inline-block にも広げた
- [x] **F93. 単位のない長さ**(`W_CSS_UNITLESS_LENGTH`、以前は Unknown): `width: 100` など長さしか取らないプロパティの 0 以外の素の数は不正で、宣言ごと捨てられる。解析は標準モード(`<!doctype html>`)を前提にする(quirks モードの WebKit は px として受け付ける)。`line-height` や `flex` のように数を取るプロパティは対象外
- [x] **F84. 空白を詰める `white-space` の下の `tab-size`**(`W_LAYOUT_DECLARATION_INERT`、以前は Unknown): normal / nowrap / pre-line ではタブが空白になって潰れるので効かない。継承されるので、中に要素のない箱だけを判定し、pre / pre-wrap や子のある箱は Unknown のまま
- [x] **F94. 表の行・行グループの `border-radius`**(`W_LAYOUT_DECLARATION_INERT`): 分離・collapse どちらの境界モデルでも、行の背景も枠も丸まらない(3 ブラウザでスクリーンショット比較)。角のセルを丸める
- [x] **F96. 固定レイアウトの表で 1 行目以外のセルの `width`**(`W_LAYOUT_DECLARATION_INERT`): 列幅は 1 行目のセル(か col)だけで決まる。2 つ目の tbody の行も 1 行目ではない。thead / tfoot のある表は描かれる順がソース順と違いうるので判定しない
- [x] **F98. 表のセル・行・列と inline 要素の `aspect-ratio`**(`W_LAYOUT_DECLARATION_INERT`、以前は Unknown): inline ボックスと表の内部ボックスには適用されない(3 ブラウザで、中身がテキスト・箱・空、自動・固定レイアウトの 18 通りを実測)。img など置換要素は inline でも効くので除く
- [x] **F99. 引用符のない `font-family` の不正な名前**(`W_CSS_FONT_INVALID`、**健全性の修正**: 以前は適用していて、`font: 16px Font Awesome 5 Free` の font-size を 16px として計算していた): 数字(や `-` と数字)で始まる語や `.` を含む名前は識別子にならず、宣言ごと捨てられる。リストの 1 項目だけでも同じ。`font-family` と `font` の両方(3 ブラウザで 14 通り実測)
- [x] **F100. size か family のない `font` ショートハンド**(`W_CSS_FONT_INVALID`、以前は Unknown): `font: 16px`、`font: bold Arial`、`font: italic 16px` は宣言ごと捨てられる。`caption` などのシステムフォントと `var()` は判定しない
- [x] **F104. list-item でない要素の `list-style-image`**(`W_LAYOUT_DECLARATION_INERT`): F88 と同じく、マーカーがなく中に継承先もなければ効かない
- [x] **F101. grid の不正なトラック**(`W_CSS_GRID_TRACKS_INVALID`、以前は Unknown): `repeat(auto-fill / auto-fit)` に固定でない大きさ(`1fr`、`auto`、`min-content`、`fit-content()`)がある、その外に固定でないトラックがある、auto の repeat が 2 つ、`minmax()` の最小が fr、repeat の回数が正の整数でない、負の値、`fit-content()` に長さ以外。どれも宣言ごと捨てられる(3 ブラウザで 23 通り実測)。`var()` と `subgrid` は判定しない
- [x] **F102. どこからも読まれない CSS カウンター**(`W_CSS_COUNTER_UNUSED`): `counter-reset` / `-increment` / `-set` の名前を、解析した CSS のどの `content` の `counter()` / `counters()` も読まなければ見た目は変わらない。`list-item`(リストのマーカーが読む)は除く。別のスタイルシートで読む場合は誤検知になるので、メッセージに「解析した CSS の中で」と書く
- [x] **F103. inline 系の箱の左右の `margin: auto`**(`W_LAYOUT_DECLARATION_INERT`): 親が block のとき、inline / inline-block / inline-flex / inline-grid / inline-table の左右の auto は 0 で、中央に寄らない(3 ブラウザで実測)。親が flex / grid なら block 化されて効くので警告しない
- [x] **F105. block レイアウトの `justify-self` / `justify-items`**(`W_LAYOUT_ALIGN_BROWSER_DEPENDENT`、解析は Unknown のまま): Chromium と WebKit は寄せる(幅が auto なら中身まで縮める)が、Firefox は無視する(実測、normal / stretch / auto 以外のすべての値)。ブラウザで見た目が違うことを知らせる
- [x] **F106. 1 行のままの `white-space` の下の `word-break` / `line-break` / `hyphens` / `text-wrap-style`**(`W_LAYOUT_DECLARATION_INERT`、`word-break` と `line-break` は以前は Unknown): nowrap / pre の文字には折り返す場所がないので効かない(3 ブラウザで、英語・日本語・ハイフン区切りの文で実測)。継承されるので、中に要素のない箱だけを判定する。`text-wrap: balance`(ショートハンド)は `text-wrap-mode` を wrap に戻して折り返しを復活させるので対象外
- [x] **F107. 不正な色**(`W_CSS_COLOR_INVALID`、**健全性の修正**: 色の解析が `hsl(120, 100, 50)`・`rgb(10%, 20, 30)`・`rgb(255 0 0 0.5)` を色として読み、正しい `hsl(120 100 50)` は値を取り違えていた): 16 進は 3・4・6・8 桁、カンマの形は 3 つ(透明度つきで 4 つ)で `/` と `none` を使わず、rgb は数か % にそろえ、hsl の彩度と明度は %。空白の形は 3 つの成分の後に `/` と透明度。外れると宣言ごと捨てられ、前の色が残る(3 ブラウザで 22 通り実測)。色を取るプロパティ(ショートハンドの中も)で読み、`url()` と文字列の中は見ない
- [x] **F108. 表の列(`col` / `colgroup`)に効かないプロパティ**(`W_LAYOUT_DECLARATION_INERT`): 列はセルの祖先でなく(何も継承されない)、詰めたり大きさを決めたりする箱もない。効くのは width・background・visibility と、collapse の border だけ。padding・margin・height・color・font-size・text-align・vertical-align・overflow・max-width と、分離境界モデルの border は何もしない(3 ブラウザで実測)。min-width は Chromium と Firefox が効かせ WebKit が無視するので報告しない
- [x] **F109. プロパティが受け付けないキーワード**(`W_CSS_KEYWORD_INVALID`、以前は多くが Unknown): `position: center`、`display: flexbox`、`text-align: middle`、`white-space: no-wrap`、`overflow: none`、`box-sizing: border`、`cursor: hand`、`letter-spacing: auto` などは宣言ごと捨てられ、前の値が残る(3 ブラウザで 25 通り実測)。キーワードの集合が閉じていて値が単純なとき(キーワード 1 つ、overflow は 2 つ、枠の線種は 4 つまで)だけ判定し、よくある書き間違いには直し方を添える。`-webkit-` の値、`var()`、数や長さは判定しない。`vertical-align: center` は Firefox が受けるので外す
- [x] **F110. `@supports` の `and(` / `or(` / `not(`**(`W_CSS_SUPPORTS_INVALID`、**健全性の修正**: `supports.ts` はキーワードの直後の `(` も受け付けていて、`(display: grid) and(gap:1px)` の規則を当てていた): 空白のないキーワードは関数トークンになり、条件全体が不正で、規則は決して当たらない(3 ブラウザで 25 通り実測)。大文字小文字は問わない(`NOT`、`AND` は有効)。`selector()` などの引数の中(`:not(`)は読まない
- [x] **F111. 不正な `@property`**(`W_CSS_PROPERTY_INVALID`、**健全性の修正**: 引用符のない `syntax: <length>` を登録していて、`inherits: false` として子へ値が届かない計算をしていた): syntax が文字列でない、知らない構文名、inherits がないか true / false でない、`*` 以外で initial-value がない、`<length>` の initial-value が絶対長さでない(単位のない数、em、%)ときは規則ごと無視され、カスタムプロパティは登録されないまま継承する(3 ブラウザで実測)。ブラウザーと同じく無視する(以前は多くが Unknown)
- [x] **F112. 層の順番だけで負ける宣言**(`W_CSS_LAYER_OVERRIDDEN`): 詳細度では勝つ宣言(`@layer base { #x.a {…} }`)が、後の層か層の外の宣言(`.a {…}`)に負ける。カスケードは層の順を詳細度より先に見る(CSS Cascade 5 §6.4、3 ブラウザで実測)。値が同じ組、同じ層の中、勝つ側の詳細度も高い組、!important と style 属性は報告しない。宣言の組ごとに一度
- [x] **F113. 不正な `@font-face`**(`W_CSS_FONT_FACE_INVALID`): font-family がない、名前が不正(`3D Font`)、src がない、src の項目が url() でも local() でもない(`src: Arial`)ときは規則ごと無視され、フォントは読み込まれない(3 ブラウザで `document.fonts` を実測)。以前はこれを字形の入れ替え(CLS)の判定に使っていた(font-family がないものは Unknown)。不正な font-display は記述だけが捨てられ auto になる
- [x] **F114. 不正な `transition` / `animation`**(`W_CSS_TIMING_INVALID`): 単位のない時間(`transition: opacity 300`、`transition-duration: 300`、`animation-duration: 2`)、1 項目に 3 つの時間、知らないイージング名(`easeInOut` は 2 つ目のプロパティ名として読まれる)、4 つの数でない `cubic-bezier()`、ほかと並べた `none`、空の項目は宣言ごと捨てられる(3 ブラウザで 16 通り実測)。以前は `transition: opacity 300` を「時間のないトランジション」(F12)と誤って説明していた。捨てられた `transition-duration` の後に残る 0s のトランジションは F12 のまま報告する
- [x] **F115. 不正な `background` ショートハンド**(`W_CSS_BACKGROUND_INVALID`、以前はコントラストが Unknown): 最後の層以外の色(`red url(x.png), blue`)、引用符のない空白入りの url()、位置のない `/`(`url(x.png) / cover center`)、`/` のない cover / contain は宣言ごと捨てられ、画像も色も付かない(3 ブラウザで 11 通り実測)。捨てることで、文字の下の背景がブラウザーと同じになる
- [x] **F116. 不正な `will-change`**(`W_CSS_KEYWORD_INVALID`、以前は宣言を適用して fixed の子を閉じ込めたと判定): `auto`・`none`・`all`・`will-change`・CSS 全体のキーワードをリストに入れる、名前をカンマなしで並べる(`transform opacity`)、空の項目。ブラウザーは宣言ごと捨て、前の値が残る(Chromium・Firefox・WebKit で実測)。知らない名前(`transfrom`)は有効な値で、効かないだけなので判定しない
- [x] **F117. `transform-style: preserve-3d` が効かない書き方と、fixed の子の閉じ込め**(`W_LAYOUT_DECLARATION_INERT`、`W_LAYOUT_FIXED_TRAPPED`、以前は宣言ごと Unknown): 同じ要素の grouping property(`overflow` が visible 以外、`clip` も含む、`opacity` < 1、`filter`、`isolation: isolate`、`mix-blend-mode`、`clip-path`、`mask`)で平らになる。ブロックの流れの中の inline の箱では効かない。preserve-3d は、平らにされても fixed の子の包含ブロックになり、重なりの文脈を作る(Chromium・Firefox・WebKit で実測)。`contain: paint` で平らになるのは Firefox だけなので判定しない。`backface-visibility` も受け付ける
- [x] **F118. absolute / fixed の箱の `flex-grow`・`flex-shrink`・`flex-basis`(`flex`)・`order`**(`W_LAYOUT_DECLARATION_INERT`、以前は報告なし。flex の親では解析が Unknown のまま): flex 項目ではないので、親が flex・grid・block のどれでも大きさも位置も変わらない(Chromium・Firefox・WebKit で実測)。`align-self` は flex と grid で動かし、grid の配置(`grid-column`)は grid で効くので報告しない
- [x] **F119. `white-space: nowrap` の後の `text-wrap: balance`**(`W_CSS_WRAP_RESTORED`): 一括指定の `text-wrap` は `text-wrap-mode: wrap` も書くので、同じ要素の `white-space: nowrap` / `pre` を打ち消して折り返しが戻る(Chromium・Firefox・WebKit で実測)。`balance`・`pretty`・`stable` のときだけ報告する(`text-wrap: wrap` と `text-wrap-mode: wrap` は意図して書くもの)。`text-wrap: pretty` は Firefox(157 で実測)が受け付けずに捨てるので、そこでは 1 行のまま(`browsers` 付き)
- [x] **F120. `<br>` に書いたスタイル**(`W_CSS_BR_STYLED`、解析は `<br>` で Unknown のまま): `<br>` は箱ではなく改行。`margin-top` / `margin-bottom` は Firefox だけ、`line-height` は WebKit だけで行の間隔を変え、`padding`・`width`・`height`・左右の `margin`・`display: block` はどのブラウザーでも何もしない(Chromium・Firefox・WebKit で実測)。`display: none` は改行を消すので報告しない
- [x] **F121. ドロップダウンの `<option>` の大きさ・余白**(`W_LAYOUT_DECLARATION_INERT`、`select` 付き): `multiple` も `size` > 1 もない `select` では、`option` の `font-size`・`padding`・`margin`・`width`・`height`・`line-height` は select の大きさを変えない(Chromium・Firefox・WebKit で実測)。開いたメニューはブラウザーが描く(どれを使うかはブラウザーごとに違い、測っていない)。リストボックスと `appearance: base-select` は対象外。色は判定しない
- [x] **F122. 一部のブラウザーしか受け付けない大きさのキーワード**(`W_CSS_SIZE_BROWSER_DEPENDENT`、解析はこれらのキーワードで Unknown のまま): `stretch` は Chromium と WebKit だけ、`-moz-available` と `-moz-fit-content` は Firefox だけ、`-webkit-fit-content` は Chromium と WebKit だけ、`intrinsic` は WebKit だけ(Firefox 157 ほかで実測)。同じ規則の中で、各ブラウザーが最後に受け付ける値の種類が違うと報告する(`-webkit-fill-available; stretch` のように前置きを並べたものは報告しない)
- [x] **F123. `mix-blend-mode` と同じ要素の `isolation: isolate`**(`W_CSS_ISOLATION_SELF`、解析は normal 以外の `mix-blend-mode` で Unknown のまま): `isolation` は子孫の混合を閉じ込めるもので、その要素自身は後ろのページと混ざり続ける。親に付ければ親の中だけで混ざる(親の `opacity`・`transform`・`z-index` で重なりの文脈を作っても同じ。Chromium・Firefox・WebKit で画素を読んで実測)。同じ規則の中の組み合わせだけを判定する
- [x] **F124. `select` の `text-indent`**(`W_LAYOUT_SELECT_INDENT`、以前は select ごと Unknown): Firefox だけが表示中の選択肢を 2 倍字下げする(10px で 22、Chromium 16、WebKit 17。`appearance: none` でも同じ)。select の大きさは変わらないので、解析は select では `text-indent` を外して進める。`input` は 3 ブラウザーで揃う。`text-align` と `padding` は select でも揃った(実測)
- [x] **F125. メディアクエリの `em` / `rem` とページのルートの `font-size`**(`W_CSS_MEDIA_EM_ROOT`。解析はこの長さを `defaultFontSize` の前提で解く。前提がなければ Unknown): メディアクエリの em と rem はブラウザーの既定の文字サイズ(利用者が変えなければ 16px)で、`html { font-size: 62.5% }` などを見ない(Chromium・Firefox・WebKit で実測: 50rem は 800px のまま)。ルートに 16px 以外の `font-size`(または `font`)があるときだけ報告する
- [x] **F126. 片方の軸だけの `overflow: hidden`**(`W_CSS_OVERFLOW_PROMOTED`): もう片方の軸に書いた `visible` は `auto` に、`clip` は `hidden` になり、両方の軸でスクロール(切り取り)する(Chromium・Firefox・WebKit で実測)。片方だけ切るなら `clip`。著者が書いた軸だけ報告する(`overflow-x: hidden` だけのときは報告しない)。**健全性の修正(2026-11-20)**: `clip` が `hidden` になるのは Firefox 157 と WebKit 27.2 だけで、Chromium 156 は `clip` のまま残す(`getComputedStyle` で 25 通りの組を実測。`visible` が `auto` になるのは 3 つとも同じ)。以前は 3 つとも `hidden` として解析していた(古い Chromium で測った)。`clip` の組は `browsers` を付けて報告し、解析は `U_LAYOUT_BROWSER` で Unknown にする
- [x] **F127. html や body だけの `box-sizing: border-box`**(`W_CSS_BOX_SIZING_NOT_INHERITED`): `box-sizing` は継承されないので、ほかの要素は content-box のまま(Chromium・Firefox・WebKit で実測: 幅 100px と padding 10px で 120px)。ほかの要素に `box-sizing` を書く規則がなく、大きさと padding か border を書いた規則があるときだけ報告する
- [x] **F128. 縦の `margin` の %**(`W_CSS_MARGIN_PERCENT_WIDTH`、解析は % の margin で Unknown のまま): 包含ブロックの幅に対する割合で、高さではない(Chromium・Firefox・WebKit で実測: 400×100 で 10% は 40px)。縦の `padding` の % は縦横比の定番の書き方なので報告しない
- [x] **F129. リセット CSS で中央に来なくなる `<dialog>`**(`W_CSS_DIALOG_NOT_CENTRED`): dialog は UA の `margin: auto`(モーダルでは inset 0 も)で中央に置かれる。`* { margin: 0 }` のようなリセットが届くと左上に出る(Chromium・Firefox・WebKit で実測、`open` でも `showModal()` でも)。dialog の要素名・class・id を書いた規則は意図した配置なので報告しない。閉じた dialog も、スクリプトで開くので対象
- [x] **F130. `::-webkit-scrollbar` と標準の `scrollbar-width` / `scrollbar-color`**(`W_CSS_SCROLLBAR_WEBKIT_IGNORED`、`W_CSS_SCROLLBAR_FIREFOX_SHOWN`、解析は `::-webkit-scrollbar` の px の太さを、各プロファイルに加えた `<name>+webkit-scrollbar` の場合で検査し、px でない太さはそのスクロール容器だけ `U_LAYOUT_SCROLLBAR`): 標準のプロパティを書いた要素では Chromium と WebKit が `::-webkit-scrollbar` を無視し(Chromium は `--hide-scrollbars` を外した従来型のスクロールバーで、WebKit はそのまま実測)、Firefox は `::-webkit-scrollbar` を受け付けない(`CSS.supports` で実測)。前者は効かない規則として、`::-webkit-scrollbar` だけで隠したものは Firefox で出たままとして報告する。`scrollbar-width: none` と並べて隠す定番の組み合わせは報告しない
- [x] **F131. 後の規則に負けて見えない `:hover` / `:focus` / `:active`**(`W_CSS_STATE_SHADOWED`): `a:hover { color }` を `a:link { color }` の前に書くと、ホバーしても色が変わらない(Chromium・Firefox・WebKit でホバーして実測。LVHA の順)。状態を有効にして計算した値の勝者が、状態のいらない規則で、値が違うときに報告する(後に書いたものも、詳細度が高いものも)。`var()` を含む shorthand(`background: var(--s)`)は書いたとおりの名前と値で 1 件にまとめ、比べるのも書いた値(以前は longhand ごとに `initial` と出て、両側が同じ `var()` でも報告していた。vlmkit の dashboard で見つかった)
- [x] **F132. セレクタリストの中の `-moz-` / `-ms-` の擬似**(`W_CSS_SELECTOR_LIST_VENDOR`、解析はこの規則で Unknown のまま): 1 つでも無効なセレクタがあるとリスト全体が捨てられる。`-moz-` は Chromium と WebKit で、`-ms-` と `-o-` はどこでも無効(実測)。`-webkit-` は 3 ブラウザーとも受け付け、`:is()` / `:where()` の中は許される(実測)ので報告しない
- [x] **F133. container のない軸の container query の単位**(`W_CSS_CONTAINER_UNIT_VIEWPORT`、解析は `cq*` の長さで Unknown のまま): `cqw`・`cqi` は祖先に `container-type: inline-size` か `size` がなければ、`cqh`・`cqb` は `size` がなければ small viewport の単位(`svw`・`svi`・`svh`・`svb`)になる(Chromium・Firefox・WebKit で、10 通りの組で `sv` の単位と同じ箱になることを実測: container のない要素、`inline-size` の container の中の `cqh`、`container-name` だけの祖先、自分自身の `container-type`、`calc()` の中、`font-size`。対照として `inline-size` の container・一括指定 `container: card / inline-size`・祖父母の container では箱が変わる)。ほかの状態や media query で祖先を container にする規則があれば報告しない。解析が読めないセレクタ(`.g:hover .p`)で container を作る規則があるときも報告しない。縦書きは対象外
- [x] **F134. `<image>` でない `background-image` と、値の中の `:`**(`W_CSS_IMAGE_INVALID`、`W_CSS_STRAY_COLON`、以前はシート全体が `U_LAYOUT_CSS: Missed semicolon`): `url()` のない URL(`background-image: https://example.com/close.png`)や引用符の文字列(`"close.png"`)は `<image>` でないので宣言ごと捨てられ、前の `background-image` が残る(Chromium・Firefox・WebKit で `getComputedStyle` を実測)。一括指定 `background` の画像の位置にある同じものも、一括指定ごと捨てられる(色も付かない)。PostCSS は値の中の `:` で「Missed semicolon」を投げてシート全体を読まないが、ブラウザーはその宣言だけを次の `;` まで捨てて続きを読む(セミコロンの書き忘れも同じ)。解析は `:` を同じ長さの印に置き換えて読み、その宣言を捨てて報告する。`url()`・`image-set()`・グラデーション・`none`・`var()` はそのまま。一括指定の大きさ(`/` の後)や位置に書いた `min()`・`max()`・`clamp()` は画像ではない(3 ブラウザーで `CSS.supports` が true)。捨てられる宣言は前の宣言を上書きしないので、`W_CSS_DUPLICATE_DECLARATION` にもしない。e2e は `layout-css-mistakes.spec.mjs` の F134(捨てられる宣言を外したときと computed style が同じこと、効く値の対照つき)
- [x] **F135. 同じ名前の `@keyframes` を 2 回書く**(`W_CSS_KEYFRAMES_DUPLICATE`、vlmkit `check animation` の `duplicate-keyframes` の静的な版): 後の規則が前の規則を丸ごと置き換え、キーフレームは合わさらない(Chromium・Firefox・WebKit で実測: `opacity` の `@keyframes k` の後に `transform` の `@keyframes k` を書くと、途中で止めた時点の `opacity` は 1 のまま。対照として名前を変えると 0.5)。前の規則だけが動かすプロパティを `lost` に出す。条件(`@media` など)の中の規則・`-webkit-keyframes`・層の違う規則は報告しない。1 つの `@layer` の中の 2 つも同じ(3 ブラウザーで実測、後の規則が置き換える)
- [x] **F136. `@property` のないカスタムプロパティの transition**(`W_CSS_TRANSITION_UNREGISTERED`、vlmkit の `unregistered-property-transition`): 型のないカスタムプロパティは一度に変わり、transition が始まらない(3 ブラウザーで `getAnimations()` が 0。対照として `@property --x { syntax: "<number>"; inherits: false; initial-value: 0 }` では 1)。解析が型を扱わない構文の `@property`(`<color>` など)も登録とみなす。スクリプトの `CSS.registerProperty` は見えないので、文言で断る。`allow-discrete`(項目の中か、規則の `transition-behavior`)のあるものは離散的に遷移する(3 ブラウザーで `getAnimations()` が 1)ので報告しない
- [x] **F137. transition の綴り違いのプロパティ**(`W_CSS_TRANSITION_PROPERTY_UNKNOWN`、vlmkit の `unknown-transition-property`): `transition: widht 1s` は受け入れられ(計算値の `transition-property` は `widht`)、何も遷移しない(3 ブラウザーで実測。対照の `width` では 1)。css-tree の定義にあるプロパティから編集距離 2 以内(隣どうしの入れ替えは 1)のものがあるときだけ報告し、`suggestion` に出す。遠い名前は新しいプロパティかもしれないので報告しない。`-webkit-` などの接頭辞と `var()` は見ない
- [x] **F138. 単位のない数の変数を時間に使う**(`W_CSS_DURATION_UNITLESS`、vlmkit の `unitless-duration-var`): `--d: 300` を `transition: opacity var(--d)` に使うと、計算値の時点で宣言が無効になり transition も animation も始まらない(3 ブラウザーで実測。対照として `calc(var(--d) * 1ms)` と `--d: 300ms` は始まる)。`calc()` の中は掛ける数なので報告しない。変数の定義のどれかに単位があれば、要素によって違うので報告しない。delay の一括指定でない宣言(`animation-delay: var(--d)`)は初期値の 0s になり、動きは遅れずに始まる(3 ブラウザーで実測)ので、文言はそう言う。`animation` の一括指定の単位のない数は繰り返しの回数になりうる(`animation: k 1s var(--n)` は `--n: 2` で 2 回、実測)ので、その項目にほかの回数(数か `infinite`)がないときは報告しない。`var(--a, var(--b))` の代わりの値は `--a` に値がある間は使われない(実測)ので見ない。代わりの値のある `var(--d, .2s)` は、定義が届かない要素では代わりの値になる(`.other { --d: 300 }` のとき 3 ブラウザーで 0.2s)ので、`:root`・`html`・`*` に at-rule の外で単位のない定義があるときだけ報告する
- [x] **F139. 綴り違いの media feature**(`W_CSS_MEDIA_FEATURE_UNKNOWN`、vlmkit の `unknown-media-feature`。以前は `U_LAYOUT_QUERY`): ブラウザーの知らない feature の query は当たらず、`not (…)` でも当たらない(3 ブラウザーで `(min-widht: 1px)`・`(widht > 1px)`・`screen and (hovr: hover)`・`not (prefers-reduced-motoin: reduce)` を実測。対照の `(min-width: 1px)`・`(scripting: enabled)`・`(update: fast)`・`(-webkit-min-device-pixel-ratio: 1)` は当たる)。仕様の feature から編集距離 2 以内のときだけ報告し、規則は当たらないものとして解析する(Unknown にしない)。仕様にあるがどのブラウザーも実装しない `prefers-reduced-data` は綴り違いではないので今までどおり。query を並べたものは、ほかの query が当たりうるので対象外。知らない feature は「偽」ではなく「不明」なので、`(min-widht: 1px) or (min-width: 1px)` と `not ((min-widht: 1px) and (max-width: 0px))` は当たる(3 ブラウザーで実測。対照の `(min-widht: 1px) and (min-width: 1px)`・`not screen and (min-widht: 1px)` は当たらない)。`or` か、組を囲む `not` のある query は報告せず、今までどおり Unknown にする
  ので、`@media (min-width: var(--bp))` は無効な query になり、その規則は決して当たらない(3 つのブラウザーで 800px でも当たらない)。
  解析も当たらない規則として扱う。query を並べたもの(`print, (…var…)`)は、ほかの query が当たりうるので今までどおり。
- [x] **F141. `style` 属性の中の規則・at-rule・`}`**(`W_CSS_STYLE_ATTRIBUTE_DROPPED`。以前は HTML adapter が属性の値を `* { … }` の中にそのまま入れたので、`style="height:10px}.b{height:99px"` の `.b{…}` や `@media` の中の宣言がその要素に当たっていた): `style` 属性は宣言の並びで、at-rule は `;` かそのブロックの終わりまで、`&:hover{…}` のような規則と宣言でないものは次の `;` まで、対のない `}` を含む宣言は丸ごと捨てられる(Chromium・Firefox・WebKit で `el.style` と矩形を実測、`e2e/layout-style-attribute.spec.mjs`)。宣言 1 つで決まる CSS の誤り(F86・F93 など)は属性の中でもシートと同じ警告を出す
- 試して当てはまらなかったもの: `progress`・`input[type=range]` の `appearance: none` は、3 つのブラウザーとも何かを描く
  (消えない)ので報告しない。

## G. HTML の要素が持つ働きを CSS が消す書き方

- [x] **G1. 開閉の三角形を失った summary**(`W_A11Y_SUMMARY_INDICATOR`): `summary` の display を list-item 以外にするか
  `list-style: none` にすると、開閉の三角形が消える(3 つのブラウザーで、display: block の描画が list-style: none と同じ)。
  `::before`・`::after` の content や子の要素(アイコン)がなければ、開いているかどうかを示すものがない。
- [x] **F10. 要素(擬似要素でない)の `content`**: 文字列は何もしない(既存の `W_LAYOUT_DECLARATION_INERT` が出していた)。
  `url()` は要素を画像で置き換えるので効く(3 つのブラウザーで測った)。
## H. ダイアログの閉じるボタンを覆うもの

- [x] **H1. 閉じるボタンを覆う層と、その理由**(`E_A11Y_OCCLUDED` の文言): 覆う箱が opacity 0(自身か祖先)なら「見えないがクリックを受ける」と書き、
  `pointer-events: none` か `display: none` を勧める。ボタン(か、比べる文脈より内側の文脈)の z-index が、外側の stacking context
  (z-index・`position: fixed`・`transform` など)の中でしか効かないときは、その z-index と文脈の箱と理由を書く。
  e2e(`what covers a dialog close button`)で、Chromium・Firefox・WebKit の `elementFromPoint` と 11 通りを照合した:
  背景の暗幕がダイアログより上、ボタンの z-index 2147483647 がダイアログの文脈(`fixed` + z-index 5)に閉じ込められる、
  上の層・opacity 0 の層(覆う)、`pointer-events: none` か `visibility: hidden` の層(覆わない)、最大の z-index が同じなら DOM の後ろが勝つ、
  `transform` の文脈の中の z-index 99。対照として、ダイアログが暗幕より上・z-index が 1 つ小さい層では覆われない
- [x] **H2. 開いた `aria-modal` のダイアログの外**: ダイアログが描かれる範囲(viewport の幅と高さの領域)では、その外の要素が覆われる・隠れることを
  `E_A11Y_OCCLUDED`・`E_A11Y_FOCUS_OBSCURED`・`E_A11Y_FOCUS_SCROLLED_UNDER`・`E_A11Y_FIXED_HIDES(_PART)` として報告しない
  (背面に届かないのが意図。3 つのブラウザーとも背面のボタンは暗幕に覆われることを e2e で確かめた)。フォーカスが外へ出るのは
  従来どおり `W_A11Y_MODAL_BACKGROUND`。`aria-modal` のない箱は従来どおり報告する
- [x] **H3. opacity 0 の層は見た目を隠さない**: 自身か祖先が opacity 0 の箱は、`E_A11Y_FOCUS_OBSCURED`・固定・sticky のバーの規則・文字の被りの覆いにしない
  (何も描かない)。ヒットテストは受けるので `E_A11Y_OCCLUDED` には残す
- [x] **H4. 幅だけの `border`**: `border: 5px`・`medium`・`0px` は style が初期値の none に戻り、使われる幅は 0(`border: 0` と同じ。
  Chromium・Firefox・WebKit で button と inline-block の箱が `border: 0` と同じ形・同じ描画になることを実測。対照の `5px solid` は箱が変わる)。
  解析は今まで `0` と `none` だけを受けて、ほかを Unknown にしていた。`%` と負の長さは幅ではない(宣言ごと捨てられる)ので Unknown のまま
- [x] **H5. 覆いを全部並べる**: 同じ viewport の範囲で同じ要素に重なる、ほかの覆いを `alsoCoveredBy` と文言に並べる(1 つ目の覆いだけ直しても押せないことが分かる)。
  報告の件数は今までどおり範囲ごとに 1 つ
- [x] **H6. 横の inset のない絶対配置(静的位置)**: 包含ブロックが親そのものの block コンテナなら、内容の端(ltr は `padding-left`、rtl は `padding-right`)。
  grid コンテナが包含ブロックなら padding の端(既存)。Chromium・Firefox・WebKit で 2 つの幅と 6 通りを照合(e2e `absolute boxes with auto inline insets`)。
  もとの display が inline 系の箱(`text-align` で動く。inline-block で 206px)、% の padding、flex の親、`margin-left` のある箱は Unknown のまま
- [x] **H7. 高さが auto の絶対配置**: 包含ブロックに伸ばさず、中身の高さ(CSS 2 §10.6.4)。`top` で置く箱は、高さが決まる前でも中身に位置が出る
  (`bottom` で置く箱の中身は、高さが決まるまで位置なし)。`min-height` / `max-height` との組は Unknown。3 ブラウザーで 10 通り、子と孫を含めて 22 の矩形を照合
- [x] **H8. スクロールロックの body**(`body { position: fixed; left: 0; right: 0 }`、`top` は auto): html の内容の端(html の `padding-top`)に置く。
  包含ブロックが grid 自身でないときの静的位置は grid の内容の端(grid の html に padding があると body は padding の分下がる。3 ブラウザーで実測)。
  html に margin か border がある、rtl、px でない padding は Unknown
- [x] **H9. 決して効かない `vw` / `vh` の上限**: 幅が中身で決まり伸びない flex アイテムの `max-width: Nvw` は、中身の max-content 幅が最小の viewport 幅 × N% 以下なら効かない
  (中身 300px・`100vw`・幅 320〜:3 ブラウザーで 300px。360px か `50vw` なら効くので Unknown)。高さが auto の箱の `max-height: Nvh` は、決まった高さが
  viewport の高さ × N% を超えうる範囲があれば Unknown、なければ効かない
- [x] **H10. 中身の高さで寄せる flex アイテムの子の位置**: `align-items: center` などで寄せる箱の高さが中身で決まるとき、子は上端から並べ、高さが決まったら子孫を
  寄せの量だけずらす(高さが決まらなければ子孫の位置を出さない)。中央寄せのダイアログの中の閉じるボタンが覆われるかを判定できる。3 ブラウザーで 3 つの大きさで照合。
  `:focus` で動く子孫のフォーカス時の位置も同じだけずらす(高さが決まらなければ Unknown)。以前は寄せる前の位置のままで、200px の viewport の中央の
  100px の箱で `top: -30px` に出るスキップリンク(実際は 20px)を `E_A11Y_FOCUS_OFFSCREEN` と誤っていた。3 ブラウザーで 6 通り × 2 つの高さを照合
- [x] **H11. 小数の桁**: px の値は小数点以下 20 桁まで正確な有理数として読む(スクリプトが書く `26.666666666666668px`)。今までは 6 桁を超えると Unknown。
  解析器が計算して px として書き戻す値(rem・em の px への換算、表の列幅、相殺した margin など)は、正確な小数(20 桁まで)のときだけ書く。
  `String(number(v))` は double に丸めた別の値になる(`26.666666666666668px` の `1.1em` は 29.3333333333333348px で、double の
  29.333333333333336 ではない)。有限の小数にならない値は rem・em のまま残すか Unknown
- [x] **H12. `filter`**: `none` 以外は、スタッキングコンテキスト(中の z-index 99 の子が外の z-index 2 の兄弟の下になる)と、fixed の子孫の包含ブロック
  (`brightness(1)` でも)を作る。ヒットテストの範囲と配置は変えない(`drop-shadow` の影はクリックを受けない)。Chromium・Firefox・WebKit で実測し、
  e2e `filter traps a z-index` で 5 通りをヒットテストと照合。色は変わるので、filter の下のコントラストは Unknown。`url()` の filter は Unknown のまま
- [x] **H13. 幅が auto の絶対配置・fixed の箱(shrink-to-fit)**: 横の inset が片方だけのとき、中身の max-content 幅を `max-width` / `min-width` で挟んだ値
  (CSS 2 §10.3.7)。max-content 幅が inset の残す幅を超えうる範囲があれば Unknown。3 ブラウザーで 2 つの幅と 6 通りを照合
  (中身が絶対配置の子だけで `min-width: 180px` → 180、`content-box` の padding を含めて 60 など)。決めた幅は border-box の値だが、`box-sizing` は
  宣言のまま残す(`content-box` なら padding と border を引いた幅にする)。縦の `height` / `min-height` / `max-height` は宣言どおりの box-sizing で読む
  (`height: 20px; padding: 10px; box-sizing: content-box` は 40px。以前は border-box に変えて 20px と誤っていた)。高さも含めて 4 通りを足して照合
- [x] **H14. 高さが auto の絶対配置の箱の `min-height` / `max-height`**: 中身の高さで一度解き、範囲を分けて、下回るところは最小、上回るところは最大の高さで
  解き直す(最小が勝つ。`min-height: 100px; max-height: 50px` は 100px で、最大で詰め直さない。以前は 50px と誤っていた)。H7 で Unknown にしていた組。
  e2e `absolute boxes with an auto height` に最小が最大より大きい組と、最大の内側の組を足して 3 ブラウザーで照合
- [x] **H15. `inert` とヒットテスト**(`W_A11Y_INERT_SHOWN`): `inert` の部分木はヒットテストで透明(クリックと `elementFromPoint` は下の要素に届く)で、中の
  操作部品はクリックを受けない(Chromium・Firefox・WebKit で、`inert` のある層とない層を対照に実測)。`inert` の箱は覆いにならない(`E_A11Y_OCCLUDED`)。
  `inert` の操作部品の上に何も描かれていない(見えている)範囲は、押せるように見えて押せないので警告する。モーダルのライブラリが広告や通知を含む兄弟要素を
  `inert` にしたまま、それが最前面に見えているときに起きる。暗幕の後ろの `inert` な背面(意図した使い方)は覆われているので報告しない。
  e2e `inert layers and controls match hit testing` で 4 通り
- [x] **H16. 端末の safe area に入る操作部品**(`W_A11Y_SAFE_AREA_TARGET`、オプション `safeArea`): `viewport-fit=cover` のページで、fixed / sticky の箱の中の
  操作部品が safe area の帯(上: ノッチ・Dynamic Island・ステータスバー、下: ホームインジケーター、横向きの左右: 切り欠き)に入る範囲。流れの中の
  要素はスクロールで帯から出るので報告しない。`viewport-fit=cover` のないページはブラウザーが safe area の内側に収めるので出ない。端末の形はどの
  ブラウザーにもないので、Chromium の `Emulation.setSafeAreaInsetsOverride` で `env()` と位置を照合した(e2e `layout-devices`、7 通り。
  角の部品は上と左の両方の帯で 1 件ずつ)。Firefox・WebKit は照合できない。直し方の `calc(env(safe-area-inset-top) + 4px)` の inset も読む
  (今までは Unknown)。fixed / sticky かは幅の範囲ごとに見る(ブレークポイントの片側だけ fixed なら、その側だけで報告する。H19 も同じ)
- [x] **H17. 2 画面の端末のヒンジの下の操作部品**(`W_A11Y_HINGE_TARGET`、オプション `hinge`): ヒンジの帯は表示されずタップも届かない。Chromium の
  `Emulation.setDeviceMetricsOverride` の `displayFeature`(viewport segments)で 5 通り照合した。Firefox・WebKit は照合できない
- [x] **H18. 端末のプロファイル**([devices.md](devices.md)): StatCounter の普及率(日本・世界)、Playwright の端末定義、safe area とヒンジ(手で書いた値、
  iOS Simulator の実測スクリプト付き)から、端末 × 向きの検査を作る `deviceChecks` / `analyzeDevices`
- [x] **H19. viewport の外に出る固定された操作部品**(`E_A11Y_TARGET_OFFSCREEN` / `W_A11Y_TARGET_PARTLY_OFFSCREEN`): fixed の箱の中の操作部品は
  スクロールで画面に入らないので、viewport の外の部分は二度と見えない。全部が外ならエラー、一部ならどの辺かを付けて警告(高さの範囲で分かれる)。
  流れの中の要素はスクロールで届くので出ない。`:focus` の規則で位置が動く部品(フォーカスで出てくるスキップリンク)は、意図した隠し方なので出さない
  (フォーカスしても見えないときは `focus-offscreen`)。Chromium・Firefox・WebKit で 9 通り × 2 つの高さを、部品の矩形と viewport で照合
  (e2e `layout-devices`)。部品か祖先がブレークポイントの片側だけ fixed のときは、fixed の幅だけで報告する(4 通り × 2 つの幅を、
  スクロールの先頭と末尾の両方で外にあるかで 3 ブラウザーと照合)
- [x] **H20. フォーカス時の位置を、箱を動かす処理と一緒に動かす**: `:focus` で inset を変える絶対配置の箱(スキップリンク)のフォーカス時の位置は、
  rtl のコンテナの鏡映(包含ブロックが一緒に動くとき)と、祖先の拡大縮小でも同じだけ動かす。任意の角度の回転では、箱の位置と同じく不明にする。
  今までは動かしておらず、rtl で右端に置いた箱の中のスキップリンク(3 ブラウザーで x = 290、画面内)や、`scale(0.5)` の中のもの(x = −5〜15)を、
  フォーカスしても画面外(`E_A11Y_FOCUS_OFFSCREEN`)と誤って報告していた。e2e `focused positions follow rtl mirroring and scales` で 5 通り
- [x] **H21. クリックの乗っ取りと出口を塞ぐ透明な覆い**(`E_A11Y_INVISIBLE_BLOCKER`・`E_A11Y_CLICK_TRAP`): viewport 全体に fixed で張った透明な
  `<a>`(広告のリンク)は、部品であっても見えない覆い。部品の一部が覆う組を `E_A11Y_OCCLUDED` に残すのは、覆いを張る箱の包含ブロック(html・body 以外)が
  対象を含むとき(stretched link の `::after` が自分のカードのボタンを覆う)だけ。閉じるボタンの上に同じ層の透明な全面リンクがあると、ボタンは
  見えてフォーカスも受けるがクリックはリンクに届く: 出口にならず、理由に「何も描かない覆いに覆われている」と書く。ページの部品が `inert` で、
  `inert` でない層(`role="dialog"` の広告)に出口がないときも trap(`inert` の部品はクリックもフォーカスも受けない)。出口の候補の子孫が描くのが
  一部の幅だけなら、その幅だけ出口にする。Chromium・Firefox・WebKit で `elementFromPoint` と `focus()` を照合(e2e `click traps and invisible blockers`
  に 4 通り、stretched link は `OCCLUDED` のままで `INVISIBLE_BLOCKER` にならないことを確かめる)
- [x] **H22. スクロールと fixed の覆い**(`E_A11Y_INVISIBLE_BLOCKER` の `scrolled`、`E_A11Y_CLICK_TRAP`): 何も描かない fixed の箱(opacity 0 のまま
  残った広告)は、ページをスクロールすると流れの中のリンクがその下を通り、そのあいだクリックは見えない箱に届く(375×667 で 3 ブラウザーとも、
  スクロール位置 0 では当たらず 300 で当たる。`pointer-events: none` の対照では当たらない)。位置 0 で箱より下にあり、スクロールの範囲
  (0〜ページの高さ − viewport の高さ)の中で箱に重なる部品を報告し、重なり始めと終わりのスクロール位置を `scrolled` に書く。描く fixed の箱は
  見えているので、スクロールを続ければ抜けられる(報告しない)。ページがスクロールしないとき: html と body の overflow の 16 通りを、ホイールと
  PageDown で 3 ブラウザーで測った。html が hidden / clip ならスクロールしない(body が visible・hidden・clip のとき。body が auto だと body が
  スクロールする箱になる)。html が visible で body が hidden / clip でもしない(body の値が viewport に移る)。html が auto ならいつもする。
  html の overflow が両方の軸で hidden / clip のとき、fixed の層の下の流れの中の部品はスクロールで抜けられないので trap に数え、
  `E_A11Y_OCCLUDED` の文言に「スクロールでは抜けられない」と書く。あわせて、html の hidden / clip は viewport に移るので fixed の箱を
  閉じ込めない(以前は Unknown)。body の hidden / clip(html が visible のとき、または html も hidden のとき)は解析が Unknown のまま。
  e2e `fixed covers and scrolling` で 3 ブラウザー
- [x] **H23. frame の中身の要約**(`frames` option、`E_A11Y_DEAD_FRAME`、`E_A11Y_CLICK_TRAP`)(#50): frame の中身は入力にないので、
  開いた広告と閉じた(空の)広告を区別できず、どちらも `U_A11Y_CLICK_TRAP` だった。呼び出し側が frame の文書を別に解析した要約
  (`{selector, paintsContent, contentBlockSize?, controls, dismiss}`)を渡すと、閉じる部品のない frame の層は trap(error)、ある frame は出口になる。
  中身が描かない frame がページのリンクに重なれば、frame に `E_A11Y_DEAD_FRAME`。e2e `layout-frame-summaries` で 3 ブラウザー: 中身を高さ 0 に
  畳んだ frame の下のリンクは画素が frame のない場合と同じで `elementFromPoint` は frame を返す。閉じるボタンが `display: none` の広告の層は
  リンクのクリックを取る。要約はブラウザーで frame の文書から作り(overflow で切られる部分を除く)、それを渡した解析と照合する
- 未対応(Unknown のまま): `<dialog open>`・`showModal()`・`popover` の top layer と `::backdrop`、
  `onclick` などのイベント属性(クリックできることは DOM に出ないので、利用者が `role="button"` などで示す)。flex アイテムの中の、文字の幅で決まる flex アイテム

## I. 実際のページで見つかった誤報と Unknown

CSS-in-JS(styled-components)とコンポーネントライブラリを使う管理画面の 40 ページを、描画した DOM と CSSOM で解析し、
各警告を Chromium で確かめた(宣言や属性を外して箱と画素を比べる、計算値、描かれた背景の画素)。

- [x] **I1. keyframes の名前の大文字・小文字**: animation と animation-name の名前を小文字にしていたので、生成された名前
  (cqkDSr)の @keyframes を「ない」と報告していた(`W_CSS_KEYFRAMES_MISSING`)。名前は書いたまま比べる。3 ブラウザーで、
  大文字を含む名前の animation が動き、Spin は @keyframes spin を動かさないことを測った(e2e F1)。
- [x] **I2. 辺ごとの border の一括指定**: border-top などを読まず(Unknown)、その辺の style を見落として「border が描かれない」
  と報告していた。border / border-inline / border-block / border-top 〜 left を、width・style・color の順不同・省略可で読む。
  style を none か hidden と書いた辺は報告しない(border: none をブラウザーが border-width: medium; border-style: none と書き出す)。
  3 ブラウザーで測った(e2e F14 の 2 つ目)。
- [x] **I3. 全称のリセットの擬似要素**: `*, *::before, *::after { box-sizing: border-box }` で、すべての ::before・::after を
  「content がない」と報告していた(ページの警告のほとんど)。擬似要素だけのセレクター(* の有無は問わない)の宣言は数えない。
- [x] **I4. 見えない欄の caret**: select の部品が持つ、opacity 0 でキー入力だけを受ける input に `W_A11Y_CARET_HIDDEN` を出していた。
  opacity 0(祖先を含む)か視覚的に隠した欄は見ない。
- [x] **I5. HTML の属性でない名前**: モデルにない属性はすべて Unknown にしていたので、DOM に漏れたコンポーネントの props
  (placement、variant)でページ全体が止まっていた。どこかの要素で描画に効く属性だけを Unknown にし、それ以外は何もしない
  (属性セレクターからは見える)。size・color・align は、効かない要素では F28 の警告にする。3 ブラウザーで測った(e2e F28)。
- [x] **I6. どの要素にも当たらないルールの、モデルにない宣言**: 読んだ時点で全体を Unknown にしていた(サイト全体の
  スタイルシートには、そのページにない要素のルールがある)。宣言をルールに残し、当たった箱の配置だけを Unknown にする。
  スタイルの検査はその箱でも走る。
- [x] **I7. 複合セレクターの途中の状態**: `.btn:hover:not([disabled])` を読めなかった。状態は複合の中のどこにあってもよい
  (一つだけ)。3 ブラウザーで、hover で下の箱が動く・動かないことが解析と一致した(e2e の hover の CLS)。
- [x] **I8. 読めないセレクターは当たりうる箱だけ**: 結合子の前の状態、:not() の中の状態、`::-webkit-scrollbar`、解析しない状態(:active、:checked)
  でレイアウトを変える状態ルールは、ページ全体を Unknown にしていた。擬似クラスと擬似要素を外したセレクター(どの状態で当たる箱も
  含む上位集合)の当たる箱だけを Unknown にする。描画だけのルールは、配置を止めず、その箱のコントラストだけを判定しない。
- [x] **I9. 入力の段の Unknown を箱に**: 大きさを持たない要素(hr、br、col)、その要素で効く属性、テキストと子要素の混在は、入力全体の
  diagnostic で、入力に diagnostic があると配置がまったく走らなかった。箱に付けて、配置がその箱に来たところで Unknown にする。
  select の option は箱として配置しないが select の大きさを決めるので、option の Unknown は select のものにする。
- [x] **I10. flex の container の absolute / fixed の子**: container ごと Unknown にしていた。flex の item ではないので、container の大きさが
  決まった後に containing block に対して配置する(grid と同じ `solveOutOfFlow`)。inset が両方 auto の軸は、始点に揃える container なら内容の
  始点に置く(Flexbox §4.1、stretch は flex-start 扱い)。3 ブラウザーで、in-flow の item と absolute / fixed の子の位置が解析と一致した
  (`e2e/layout-flex.spec.mjs`)。
- [x] **I11. % の幅の flex item(既定の shrink と min-width)**: 中身で決まる自動の最小幅を理由に Unknown にしていた。最小幅は
  min(min-content, 指定の幅) で基準の大きさ以下なので、縮まない行では判定する(縮む行は Unknown)。縮む側でも空きがちょうど 0 の行は何も
  縮まない。3 ブラウザーで 400px と 700px の位置と幅が解析と一致した(`e2e/layout-flex.spec.mjs`)。
- [x] **I12. % の幅と px の max-width の flex item(中央寄せの最大幅の容器)**: % の basis は max-width が none のときだけ受けていた。
  share は viewport に対して一次なので、share と max-width の大小で行を分け、超える側では仮の大きさを max-width にする(§9.7。縮む行では
  share から縮み、伸びる行では max-width で止まる)。スクロールコンテナや空の箱のように自動の最小幅を持たない item も、% の basis で受ける。
  3 ブラウザーで、340px・450px・700px の位置と幅が解析と一致した(中央寄せ、伸びる item、縮む行、`flex: 1 1 30%`、auto の margin。
  `e2e/layout-flex.spec.mjs`)。
- [x] **I13. clip する祖先の中の containing block**: absolute の箱は、祖先のどこかが clip かスクロールをすると Unknown にしていた
  (アイコンの `overflow: hidden` の span の中の svg が、横スクロールのナビの中にあるだけで止まる)。containing block より上の clip する
  祖先は、containing block のほかの中身と同じように箱を clip するだけなので(CSS Overflow 3 §3)、containing block とその内側の clip だけを
  判定する。3 ブラウザーで、スクロールする祖先と `overflow: hidden` の祖先の中で、containing block の外に出た箱の
  `E_LAYOUT_ABSOLUTE_CLIPPED` が実際の clip と一致した(`e2e/layout-accessibility.spec.mjs`)。
- [x] **I14. 折り返すテキストの `word-break: break-all`**: Unknown にしていた(CSS-in-JS の管理画面で、本文のスタイルに付いていた)。
  改行の位置を Chromium で組ごとに測り(`tools/measure-break-all.mjs`、145 文字の全組、lang en と ja で同じ)、組の表として持つ
  (`src/text-break-all.ts`)。break-all の改行は一つのクラスの規則にならない(`+` と `\\`、`!` と `)` が違う)。測っていない文字は、
  どの文字と組んでも同じ結果になるグループの代表で引く(Latin-1、漢字・かな、小書きかな、踊り字)。3 文字の組で、組の表から外れる
  文脈は 2 つだけだった(`$ % + \\` と漢字・かなの隣、`-` と Latin-1)。どちらも Unknown にする。ランダムな 1 万件超の文字列で一致した。
  break-all は継承し、break-all で測ったテキストだけを配置する(仮定の寸法のテキストは Unknown)。e2e(`e2e/layout-word-break.spec.mjs`)で、
  英語と日本語の行数が Chromium 以上で、9 割以上の幅で一致した。Firefox は Chromium が切る 1,034 組で切らず、
  WebKit は約物の前後を中心に 3,068 組で余分に切り、83 組で切らない(21,025 組中。Firefox は baseline に載せた。docs/css-baseline.md)。
- [x] **I15. 配置を変える `:active` のルール**: 押したときに中身を下げるボタン(`:active:not([disabled]) { padding-top: 2px }`)で、
  当たる箱を Unknown にしていた。`:hover` と同じく、当たる箱ごとに押した状態で配置し直す。マウスで押す状態(`:active` と `:hover`)と
  キーで押す状態(`:active` だけ)を、箱と祖先に付ける。押した配置の違反のうち元の配置にないものを、押している間のものとして報告し
  (`pressed`)、決まらなければ Unknown にする。ずれは、押す入力に続くので報告しない。3 ブラウザーでボタンをマウスと Space キーで押し、
  中身のはみ出しが報告と一致した(Firefox は Space キーでボタンに `:active` を付けないので、キーの側は安全側。`e2e/layout-active.spec.mjs`)。
- [x] **I16. `:has()` の引数の中の結合子**: 引数は先頭に結合子を 1 つ付けた複合セレクター 1 つに限っていた(アイコンだけのボタン
  `.btn:has(> span:only-child > svg)` で止まる)。`>` と子孫の結合子で下へたどる引数を受け、1 段ずつ前の段の子か子孫で照合する。
  詳細度は引数全体のもの。引数の中の状態と、2 つ目以降の `+` / `~` は Unknown のまま。3 ブラウザーで、どのルールが当たるかが一致した
  (`e2e/layout-flex.spec.mjs`)。
- [x] **I17. `border-image: none`**: 初期値のリセット(hr に当てるもの)も Unknown にしていた。`none` と CSS 全体のキーワードは何も変えない
  宣言として捨てる。捨てるので前の宣言を上書きせず、前に画像があればそれが cascade の結果のまま Unknown になる(安全側)。
- [x] **I18. `width: fit-content` / `min-content` / `max-content`**: ボタンを中身の幅にそろえる書き方で、どの幅も Unknown にしていた。
  block の流れの中の block は、min-content と max-content がその幅、fit-content が min(max-content, max(min-content, 使える幅))
  (CSS Sizing 3 §3.2)。中身で大きさの決まる親(flex の item)へは、auto の幅と同じく min-content と max-content を渡す。
  3 ブラウザーで 500 / 150 / 50px を実測して一致(content-box も同じ)。
  追記: 自分の px の min-width / max-width も扱う(以前は Unknown)。幅のキーワードの値に max-width、次に min-width を掛ける
  (min が勝つ)。fit-content は H = min(max-content, max-width) として、使える幅を [min(min-content, H), H] に clamp したもの、
  min-width はその両端を下から持ち上げる。column の flex の item の `width: fit-content`(伸長しない。stretch は flex-start になる)と、
  inset が片方だけの absolute の箱の `width: fit-content`(auto の shrink-to-fit と同じ幅)も配置する。3 ブラウザーで矩形を比べて一致
  (`e2e/layout-fit-content.spec.mjs`)。% の min-width / max-width、bounds と auto margins の組(I19 は bounds なしに限る)、
  left と right の両方がある absolute の fit-content、`fit-content(<長さ>)` の幅、`max-width: fit-content`、grid の item の
  fit-content は Unknown のまま。
- [x] **I19. `width: fit-content` を auto margins で寄せる**: `.f { width: fit-content; margin: 0 auto }` で中央に寄せる書き方を、
  auto margins は px か % の幅に限っていたので Unknown にしていた。I18 の block の流れの中の block では、auto margins が使った幅の
  残り(fit-content と max-content は max-content の幅、min-content は min-content の幅を引いたもの)を取り、両方 auto なら半分ずつ、
  片方なら全部。残りが負(箱が親より広い)ならどちらの margin も 0 で、箱は終わりの側へはみ出す。3 ブラウザーで、fit-content /
  min-content / max-content を `margin: 0 auto`・`margin-left: auto`・`margin-right: auto` で、800 / 500 / 300 / 209 / 208 / 207 /
  190 / 150 / 79 / 78 / 77 / 60 / 50 / 30px を実測して一致(content-box も同じ。中身の min 60 / max 190px、padding 0 8px、border 1px
  で、fit-content の中央寄せは 500px で幅 208・left 146、150px で 150・0、50px で 78・0。min-content は 500px で left 211、
  max-content は 150px でも幅 208・left 0)。反対側の margin が 0 でも auto でもない場合(`margin-left: auto; margin-right: 10px` は
  79px で WebKit が left -9、Chromium と Firefox が 0 と分かれる)と rtl は Unknown のまま。I18 と I19 とも、`container-type:
  inline-size` / `size` の箱は中身を幅に数えない(CSS Containment 3 §3.1)ので Unknown のまま。
- [x] **I20. 中身で大きさの決まる flex の item の中の img・svg・フォーム部品**(#40): px の幅のない置換要素・フォーム部品があると、
  item の幅を Unknown にしていた。実ページで当たっていたのは、高さを決めて幅を auto にしたロゴの img(幅は画像ファイルの比で決まる)と、
  幅 auto の text input だった。3 ブラウザーで、行の幅 2000px(max-content)と 0px(min-content)の item の幅を測った
  (`packages/veriss/test/replaced-content-size.test.mjs` に同じ形)。
  - 一致したので判定する: 幅 auto の img は、高さ × 比(画像ファイルの大きさ、なければ width / height 属性の `aspect-ratio: auto w / h`)を
    content box の幅にする。120×30 の画像で高さ 24px → 96px(min も max も)。border-box で padding 0 4px・border 1px → 98px、
    content-box で padding 2px → 100px、max-width 50px → 50px(高さは 24px のまま。max-width 48px で 48×24 になり、object-fit: fill で絵がつぶれるので
    `W_LAYOUT_IMAGE_DISTORTED` を出す)、min-width 150px → 150px、高さ 24px の親の `height: 100%` → 96px、
    高さも auto でファイルの大きさが分かれば 120px。幅 300px の block の親の中でも 96px(block の置換要素は伸びない)
  - Unknown のまま: 比が分からない img(属性もファイルの大きさもない。読み込んだファイルが幅を決める)。属性とファイルで比が違う img
    (属性 120×30 で正方形のファイル: 読み込み前 96px、読み込み後 24px)。min-height / max-height のある img(max-height 12px → 48px で
    3 ブラウザー一致したが、モデルにしていない)。明示の `aspect-ratio`。px の高さのない親に対する % の高さ。min-height / max-height で高さが変わる親に対する % の高さ(24px で min-height 48px の親 →
    192px、max-height 12px → 48px。3 ブラウザー一致したが、使われた高さは求めていない)。srcset のある img の自然な幅(1 つだけの
    2x の候補で 120×30 のファイルは 60px。候補が複数なら読み込むものが決まらない。px の高さからの幅は 2x でも 96px で、判定する)。block の流れの外
    (縦の flex の container と `justify-items: stretch` の grid では、伸びて 300px になる)
  - フォーム部品はブラウザーで違うので Unknown のまま: text input は Chromium 153px / Firefox 189px / WebKit 155.875px
    (`appearance: none`・padding 0・border 0 でも 145 / 181 / 141.875px、`size="10"` で 83 / 105 / 85.938px、14px・padding 0 10px・
    border 1px の実ページの形で 168 / 190 / 172px)、select は 53 / 65.2 / 63px、textarea は 182 / 164.667 / 152px、
    checkbox は 13 / 14 / 12px。幅 100% の input の min-content も 8 / 8 / 14px で違う
  - 健全性の修正: 幅も viewBox の比もない svg(既定の 300px 幅)は、Chromium・WebKit の min-content が 300px、Firefox は 0。
    これまで 300px として判定していた。min-content を使うところ(中身で大きさの決まる item、grid の fr の列の最小)では Unknown にする
    (max-content は 3 ブラウザーとも 300px。幅 100px の `1fr 1fr` の grid で、Chromium・WebKit は列が 300 / 0px、Firefox は 50 / 50px)。
    width 属性だけの svg(100px)は一致するので判定する
  - 実ページの重み: 16.7% と見えていたのは `tools/blocker-weights.mjs` の数え方の誤り(アダプターのクラス `__ph0` で箱を見つけられず、
    ページの残りを数えていた)。直すと 0.7%(ロゴの img 41 か所と text input 14 か所)。どちらも上の理由で Unknown のまま
- [x] **I21. 中身で高さの決まる block の容器の px の `max-height`**: 開閉するナビゲーションの区画(`max-height: 168.75px` のように
  開いたときの高さを書いたもの)で、子のある auto の高さの block の `max-height` を Unknown にしていた(引き伸ばされる箱と葉だけを扱っていた)。
  block の流れの中の block(と、引き伸ばさずに揃える grid の item)は、高さが min(中身の高さ, max-height)、min-height はその後に掛かる
  (CSS 2 §10.7)。中身は上に詰めたまま、はみ出しは overflow のとおり(visible なら報告、auto ならスクロール)。行の高さと後ろの兄弟は
  clamp した高さで決まる。3 ブラウザーで、掛からない場合(200px)と掛かる場合(100px)を、content-box と border-box、overflow
  visible / hidden / auto、下端に置いた absolute の子、max-height より大きい min-height、2 列の grid の行で測って一致
  (`e2e/layout-max-clamp.spec.mjs`)。最後の子の下の margin が箱を突き抜ける形は、掛かると WebKit だけが margin を外へ出す
  (Chromium と Firefox は出さない)ので Unknown のまま。% と `calc()` の max-height、flex の item の max-height も Unknown のまま。
- [x] **I22. block の中にただ 1 つの inline-level の箱(div の中のボタン)**: `inline-flex` / `inline-block` / `inline-grid` の箱が
  block の唯一の中身のとき、`Unsupported display` などで Unknown にしていた。箱は 1 行に単独で載る: 中身は block-level の display
  (inline-flex は flex、inline-block は block、inline-grid は grid)で組み、幅は shrink-to-fit(I18 の fit-content と同じ)、
  位置は内容の始点(text-align が start / left、ltr)。中身で大きさの決まる親へも block-level の display と同じ幅を渡す。
  行の高さは、親の strut(親のフォントの ascent と descent を親の line-height で上下に配ったもの)が箱の baseline(中のテキストの
  baseline。inline-block は自分のテキストの最後の行、inline-flex は 1 つのテキストの item の最初の行)の上下に収まれば箱の高さに
  なる。親の strut は、テキストの契約が持つフォントの値(丸めた ascent / descent に加えて、フォントの単位の ascender / descender と
  その値が成り立つ weight の範囲)から求める。親が同じ family で、その weight で値が成り立つときに限る。可変フォントは wght の
  範囲すべてで成り立つが、typo の値(USE_TYPO_METRICS)を使い MVAR の hasc / hdsc で instance ごとに変わるフォントは、既定の
  instance の weight だけにする(テキスト自身の weight も同じ。fixture の Roboto と日本語フォントは hhea の値を使い MVAR もないので
  400 以外の weight でも決まる)。
  3 ブラウザーで、親の font-size(0〜24px)と line-height(1、1.5、16〜40px)、テキストの font-size・line-height・weight、
  padding を組み合わせた 840 通りを、inline-block / inline-flex(item、中央寄せ、直接のテキスト、アイコンの後)/ inline-grid と
  ボタンの各形で、Roboto と ascent の高い日本語フォントで測った。strut が 0.5px 以上の余りで収まる組はすべて 3 ブラウザーで
  親が箱の高さ(34px の箱で 34px)、余りが 0.2px 以下では Firefox だけ 0.5px 高い。解析は 1px の余り(親とテキストの大きさが違い
  丸めが別になるときは 2px)を求める。収まらない対照(親の line-height 40px)は、箱の位置が 3 / 4 / 3.6875px と 3 ブラウザーで違う。
  Unknown のまま: 中にテキストのない箱と `overflow` が visible でない inline-block(baseline が下端で、strut の descent が下に
  はみ出し、親が 41 / 40.5 / 40.53px と違う)、親のフォントが分からないとき(`line-height: normal`、フォントのファイルのない
  family、別の大きさで単位のない契約)、`vertical-align` が baseline 以外(middle は余りがあってもブラウザーで違う)、
  text-align が start / left / center / right / end 以外(center / right / end で左右の margin のある箱も)、箱の上下の margin、auto の左右 margin、箱自身の min-width / max-width、
  `container-type: inline-size | size` の箱(size containment で shrink-to-fit の幅が中身を見ない)、inline-grid の
  block 方向、直接テキストを持つ inline-flex(匿名の flex item)、2 つ以上の inline-level の箱が並ぶ行。
  - 追記(text-align と block のテキストを包む inline-block): `text-align: center` / `right` / `end`(ltr)の行では、箱は行の空きのその割合だけ
    動き、行より広い箱は行頭に寄せる(CSS Text 3 §6.1。3 ブラウザーで同じ)。fit-content の block に auto の左右 margin を付けたものと同じなので、
    そのように組む。左右の margin がある箱は、行が margin box を寄せ、はみ出すと行頭に戻す点が auto の margin と違うので Unknown のまま。
    inline-block の唯一の子が block のテキスト(div で包んだ段落。上下の margin なし、`overflow` は visible / hidden / clip)なら、箱の
    baseline はそのテキストの最後の行の baseline(それより上の行は上の余りを増やすだけ)。子が clip しても baseline はテキストのまま
    (3 ブラウザーで測った)。親の strut がテキストと同じフォント(family・大きさ・weight・line-height)なら、丸め方も同じなので、上下の
    余りが 0 でも行は箱の高さになる(14 通りの line-height と 6 つの大きさ、inline-block 自身のテキスト・包んだ段落・inline-flex の item の
    126 通りで 3 ブラウザーとも一致)。照合は `e2e/layout-inline-align.spec.mjs`(管理画面のヘッダーのアカウント名: flex のメニューの中の
    右寄せの inline-block。長い名前が折り返してヘッダーより高くなるのを violated で、ブラウザーと同じ矩形で出す)。
  - 追記(テキストのないアイコンボタン): 唯一の item が px の高さの svg か img の inline-flex(`flex-direction: row`、`nowrap`、item に
    margin なし)は、baseline を item の border box の下端から合成する(CSS Flexbox §8.5、CSS Align §9.1)。親の strut は、文書の中で
    フォントファイルで測った同じ family のテキストの契約から求め(どこにもなければ Unknown)、合成した baseline の上下に 1px(丸めが別なら
    2px)の余りで収まれば、行は箱の高さ、箱は行の上端。3 ブラウザーで、standards mode、Roboto 16px の親の line-height 16 / 24 / 40px、
    箱の高さ 16 / 24 / 44px、item の高さ 8 / 20 / 30px、`align-items` center / start / end、padding 0 / 3px の 162 通りを測った。
    strut が箱の中に収まる組はすべて 3 ブラウザーで一致し(余り 0.5px でも)、spec どおりの計算と同じ。はみ出す組は Chromium が整数、
    WebKit が 1/64px に丸めて 142 通り中 131 通りで違う。(doctype のない quirks mode では、テキストのない行に strut がなく、親は常に
    箱の高さになる。最初の計測はこれで誤った。)照合は `e2e/layout-inline-align.spec.mjs` の icon button の 6 通り(svg と img、
    text-align right / center、auto の高さ、別の大きさの親)、単体は `lone-inline-level-replaced.test.mjs`。同じ行に他の箱があるもの
    (行の baseline の揃え)は Unknown のまま。
  - **block の兄弟に挟まれた 1 つの inline-level の箱 (#166 の最初の形)**: 見出しの後ろのボタン、block の `label` の後ろの入力欄の形。
    CSS 2 §9.2.1.1 のとおり無名の block box に包まれ、その行に 1 つだけ載るので、上と同じ規則(strut、text-align、縦の margin は
    Unknown)で組む。前後の兄弟がどちらも inline-level でなく、親に自分の文字がないときに限る(隣に文字や別の inline-level の箱が
    あれば同じ行に並ぶので Unknown のまま)。Chromium・Firefox・WebKit で、2 つの block のあいだの inline-block の矩形・後ろの
    block の位置・親の高さが一致(start と text-align: right、兄弟に縦の margin がある場合。兄弟の margin は無名の行を越えて相殺
    しない)。strut が箱より高い場合は箱の位置が 27 / 28 / 27.688px とブラウザーで違い、上と同じく Unknown。照合は
    `e2e/layout-inline-align.spec.mjs` の between two blocks の 3 通り、単体は `inline-level-between-blocks.test.mjs`。
    前後の兄弟は DOM の順で見る。block flow は `order` を無視し(`order: -1` の inline-block も block も DOM の位置のまま)、open な
    `details` は最初の `summary` を先に、残りを DOM の順でその後ろに置く(summary を inline-block の後ろに書いても上に出る)。
    どちらも Chromium・Firefox・WebKit で測り、組み方もそれに合わせた(以前は block flow でも `order` で並べ替え、details は DOM の
    順で組んでいた)。照合は同じ spec の order: -1 と open details の 2 通り。`details` はまとめて 1 つの本文にしない(開閉と summary
    の検査を通らなくなるため。開閉が実行時に決まる details や summary のない details は Unknown のまま)。
    実ページ(公開コーパスのフォーム)では、`label` の後ろの `input` / `textarea` は次の段(form 部品のベースライン: 中の文字の
    `line-height: normal` と内側の余白がブラウザーで違う)で止まる。
- [x] **I23. overflow の箱の中の操作部品とテキストを覆うもの**(見逃し): `html, body { overflow: hidden }`(スクロールの止め方)の body の中のボタンに、
  body を抜け出る fixed のシートが重なっても `E_A11Y_OCCLUDED` が出ず、何も報告しなかった。body が html に overflow を渡さずスクロールコンテナになり、
  中の箱の位置が決まらない(スクロール位置による)ので、覆いの判定が位置のない箱を飛ばしていた。fixed が抜け出る変更の前からある穴で、
  overflow: hidden の箱の外の absolute の兄弟でも同じだった。今は、overflow: clip の中は位置が決まるのでそのまま判定し、スクロールコンテナの中は
  `U_A11Y_SCROLLED_COVER` を出したうえでスクロール位置 0 の配置で `E_A11Y_OCCLUDED` を出す。どちらも祖先が切り取る部分は覆われたと数えない。
  テキストの `U_A11Y_SCROLLED_COVER` も auto / scroll だけを見ていたので、hidden と clip に広げた。375×667 で 3 ブラウザーの elementFromPoint が、
  html と body が hidden、html hidden と body clip、html auto と body hidden、350px の hidden / clip の箱(その下端より下のボタンは
  切り取られて当たらない)、対照(html hidden だけ、overflow なし)で一致し、hidden ではホイールも PageDown もスクロールしなかった。
  残り: 同じスクロールコンテナの中の覆い同士、`E_A11Y_FOCUS_OBSCURED`・`E_A11Y_FIXED_HIDES` などほかの覆いの規則は、位置のない箱をまだ見ない。
- [x] **I24. 絶対配置・fixed の箱の px の margin(負の値も)**: 0 でない margin は Unknown にしていた(広告の中央寄せ
  `top: 50%; left: 50%; margin: -125px 0 0 -150px` で、ページ全体の a11y の判定が消えた。文言も block の margin を消せという見当違いのもの)。
  margin の箱を inset に置く(CSS 2 §10.3.7 / §10.6.4): border の箱は始点の inset + 始点の margin から、終点の inset だけのときは
  終点の inset − 終点の margin で終わる。両側の inset で auto の大きさは、両側の margin も引く。決まりすぎ(大きさも両側の inset もある)の
  ときは終点の inset と margin を捨てる(終点は箱自身ではなく包含ブロックの direction で決まり、rtl では left 側。viewport の direction が html と body で食い違うなど分からないときは、幅か max-width・min-width があれば Unknown)。両側の inset で auto の大きさの置換要素(img など)は自分の大きさのままになるので Unknown。Chromium・Firefox・WebKit で、left/top と負の margin、right/bottom と margin、
  % の inset と px の margin、% の大きさの箱、正の margin、`inset: 0` と auto の大きさ、rtl の決まりすぎ、content-box の padding、border と
  padding のある包含ブロック、fixed の箱(中央寄せ、右下、`inset: 0`)の 16 通りを 320px と 400px で照合し、矩形が一致した
  (e2e `px margins offset absolute and fixed boxes`。対照として margin を 0 にすると全組で矩形が変わる)。包含ブロックの外に出る負の margin は
  inset と同じく `E_LAYOUT_ABSOLUTE_START`。`auto` と % の margin、静的位置の軸(両側の inset が auto)の margin、shrink-to-fit の幅の箱の
  横の margin は Unknown のまま(文言は箱の名前と margin を出す)
- [x] **I25. block flow の中の block の箱の px の inline margin(負の値も)**(issue #58): `.page { padding: 0 24px } .table-wrap { margin: 0 -24px }`
  (表や帯を親の padding まで引き出す)で `Only known zero inline margins are supported` になり、実ページの要素の 11% が止まっていた。
  正の px は block flow(1 列の grid として解く)の item の margin として済んでいたので、負の px を足した。幅が auto なら包含ブロックの幅から
  両側の margin を引いた幅(負なら広がる)、px か % の幅(% は包含ブロックに対して)なら決まりすぎで、ltr は margin-right を捨てて
  margin-left の位置に置く(CSS 2 §10.3.3)。fit-content・max-content・min-content はその前に px か auto の幅の上下限に直っているので、
  fit-content は margin の分だけ広い利用可能幅を取る。Chromium・Firefox・WebKit で、正、負(両側・片側・小数・-500px)、決まりすぎ
  (px、%、幅の広すぎ)、max-width、content-box の padding と border、入れ子(2 段)、fit-content・max-content、rtl の等しい margin
  (auto と px の幅)、grid と flex の箱の 20 通りを 320px と 500px で照合し、4 つの箱の矩形がすべて一致した。スクロールする箱(`overflow: auto` / `hidden`)
  の中は位置が出ないので大きさを照合した(e2e `layout-inline-margins.spec.mjs`)。はみ出しは今までどおり integrity で:
  padding までは何も出ず、border に入れば `E_LAYOUT_PROTRUSION`、viewport の右を越えれば `E_LAYOUT_PAGE_OVERFLOW`(ブラウザーでも
  横にスクロールすることを確かめた)、px の幅が margin を引いた幅より広ければ `E_LAYOUT_ITEM_SIZE`。
  Unknown のまま: % の margin(Firefox は丸めが違う。-5% で 380.6 と 380.59375)、rtl の等しくない margin(負と正で和が 0 になる組も)、
  負の margin と auto の margin の組、flex の item の交差軸の負の margin、負の margin の子を持つ箱の中身の幅(fit-content の親、grid の
  auto の列)
- [x] **I26. img の width / height 属性の比を、ファイルの比として信じていた**(健全性、#55): `images` にファイルの大きさがない img で、
  属性の比(`aspect-ratio: auto w / h`)から高さ(`height: auto`)や幅(I20 の、高さから幅を求める形)を決め、verified にしていた。
  この比は読み込み前だけのもので、読み込むとファイルの比が勝つ(#54 で 3 ブラウザー: `width="120" height="30"` で高さ 24px の img は、
  正方形のファイルで読み込み前 96px、読み込み後 24px)。今は既定で、その比で大きさが決まる img を `U_LAYOUT_IMAGE` にし、
  `images` でファイルの大きさを渡すか、`trustImageAttributes: true`(属性をファイルの大きさとみなす。読み込み前の配置を検査し、
  そう仮定したことを `assumptions` に書く)を案内する。`srcset` に幅記述子のある img と動的な `src` は読み込むファイルが決まらないので、
  `images` では名指せず、案内は `trustImageAttributes` だけ。`W_LAYOUT_IMAGE_DISTORTED` も、属性を絵の比とするのはこの option のときだけ。
  変わらないもの: ファイルの大きさが分かる img(`E_LAYOUT_IMAGE_RATIO` などもそのまま)、両方の軸が px の img(属性だけでも、CSS で
  決めても)、block の軸を検査しないときの `height: auto`。css-lint は `--images <file.json>` と `--trust-image-attributes`。
  残り: `video` の属性の比(動画の自然な比で同じことが起きる)と、作者の CSS の `aspect-ratio: auto w / h` は今までどおり。
- [x] **I28. リンクで包んだ inline の画像 1 つだけの block(バナー)**: `<div style="width:160px;height:600px;overflow:hidden"><a href><img></a></div>`
  は、`a` が inline の箱なので `its line layout is not modeled` の Unknown だった(display: block にすると判定できた)。リンクに文字、
  padding・border・margin がなく、フォントが親と同じ(strut が同じ)なら、リンクは行を変えない。画像を親の行に置く規則(layout-checking.md
  の inline の置換要素)で置き、リンクは画像の幅で行の高さの箱にする。画像の包含ブロックは親なので、% の幅・`max-width: 100%`・% の高さは
  親に対して解く。あわせて、auto の高さを比と px / % の幅から求め(% なら範囲での最小)、% の高さを親の px の高さから求めて、直接の子の
  画像の行も決めるようにした(以前は px の高さだけ)。Chromium・Firefox・WebKit で、空の strut(`font-size: 0`、a と span、300×250 と
  40×12 の画像、text-align: center、空白、50% の幅、`max-width: 100%`、固定の箱の 100% 幅と 100% 高さ)と `vertical-align: top` / `bottom` を、
  Chromium で Roboto 16px の font 契約(line-height 10・16・20・30px と 1.5、% の幅、直接の子の画像、% の高さ、aspect-ratio の iframe)を測り、
  画像の矩形・リンクの横の位置と幅・親の高さ・次の箱の位置が一致(`e2e/layout-inline-link-image.spec.mjs`、単体
  `packages/veriss/test/inline-link-image.test.mjs`)。Unknown のまま: リンクの padding・margin・border、別のフォントの大きさや line-height、
  リンクの `vertical-align`、`position: relative`、文字や 2 つ目の画像、リンクの中の箱、生成内容、font 契約のない baseline(ディセンダー)。
- [x] **I27. 安全なサブセットの差分 fuzzing**(`e2e/layout-fuzz-safe-subset.spec.mjs`、生成器 `e2e/support/layout-fuzz.mjs`、照合
  `e2e/support/layout-fuzz-check.mjs`): [安全なサブセット](safe-subset.md) §1〜§3 の文法(入れ子 1〜4 段の grid(px・`minmax(0,Nfr)`・
  `Nfr` の列、px の行、gap、span と明示の線、`justify-self` / `align-self`)、flex(row / column、row の wrap、px・%・0 の basis、
  grow / shrink、`min-width: 0`、揃えのキーワード)、block flow(px・%・vw・rem・calc の幅、max-width、px・負・auto の margin)、
  両軸に inset を持つ absolute、まれに fixed、padding・border・box-sizing、px の高さの空の箱と、折り返さない 1 語のテキストの葉)から、
  (seed, index) だけで決まるページを作る。8 件に 1 件は、サブセットが Unknown にする形(% の basis、置いた item のある素の fr、
  `min-width` のない flex の容器、`justify-items`)も混ぜる。各ページをその viewport で解析し、ブラウザーでは
  (1) 矩形を出した箱がすべてその位置と大きさにある(誤差は LayoutUnit の丸め: Chromium・WebKit は 1/64px、Firefox は 1/60px を、
  祖先と前の兄弟の数 + 2 回まで)、(2) 幾何の違反(`E_LAYOUT_ITEM_SIZE`・`TRACKS`・`BOX_EDGES`・`CONTENT`・`ABSOLUTE_*`・
  `PLACEMENT`・`PAGE_OVERFLOW`)の箱で、ブラウザーにもはみ出しがある(親の内容の箱、grid の領域(stretch して大きさ 0 にした
  探りの item で線の番号を読む)、包含ブロックの padding の箱、兄弟との重なり、子のはみ出し、track の長さ、padding と border だけの箱、
  テキストの行)、(3) verified のページでは、負の margin のない箱が親の内容の箱と grid の領域からはみ出さない、を確かめる。Unknown は
  数えるだけ。テキストの幅は各ブラウザーで測って、信頼する契約(`boxes` の min / max の幅と line-height の高さ)として渡す。
  食い違いは、部分木・宣言を落とし値を簡単にして最小のページに縮め、spec の `regressions` に置く。
  CI の既定は 1 ブラウザーにつき 400 件(`FUZZ_CASES` / `FUZZ_SEED` / `FUZZ_FIRST` で変える)。直したあとの長い実行では、seed 3 と 4 の
  2000 件ずつを 3 ブラウザーで回し、食い違いは 0(seed 3: 決まった件 78.8%(verified 666・violated 910・Unknown 424)、矩形を出した箱
  57.7%(24297 個中 14026)、seed 4: 74.7%、54.5%)。この割合を下回らないよう、spec は決まった件が 60% を超えることも確かめる。
  見つけて直したもの(単体テスト `packages/veriss/test/safe-subset-fuzz.test.mjs`、ブラウザーの値は 3 つで一致):
  - **健全性**: `justify-self: center | end` の grid の item が領域より広くても verified にしていた(`grid-template-columns: 10px` の
    20px の item は end で -10px にあり、領域から出る)。寄せる item は自分の幅で解くので、収まるかを領域の幅と比べていなかった。
    今は start と同じく `E_LAYOUT_ITEM_SIZE`。center と end では、終点の margin が入らないことも違反にする(100px の列で
    `width: 100px; margin-right: 20px; justify-self: end` は -20px から始まる。start なら終点の margin がはみ出すだけで、何も隠さない)。
  - **健全性**: 寄せる item の位置を、`max-width` / `min-width` で抑える前の幅で決めていた(width 20px・max-width 10px の end が 380、
    正しくは 390)。px の上下限で抑え、px でない上下限は Unknown にした。
  - **健全性**: auto の margin で寄せる border-box の箱の padding と border が幅より大きいとき、指定の幅で寄せていた(2px の幅と 2px の
    border を 100px の中央に置くと 48、veriss は 49)。幅を padding + border まで引き上げてから寄せる。px でない padding / border は Unknown。
  - **内部の誤り**: column の flex で、中身で高さの決まる `min-height: 0` の item が縮むと `Cannot read properties of undefined` で
    Unknown になっていた(縮みの重みの内側の大きさを持っていなかった)。§9.7 どおりに解く(20px と中身 30px の item を 10px に縮めて
    2.4px と 7.6px)。
  - **被覆**: `flex: N; min-width: 0` の flex の容器の item を、使わない中身の幅を測ろうとして Unknown にしていた(サブセットが勧める形)。
  - **ブラウザーで違う(Unknown にした)**: row の flex が border の箱 0 に伸ばす flex の容器の中の absolute の箱を、WebKit だけは伸ばす前の
    中身の高さに対して置く(`top: 0%; bottom: 50%` で 40px の子があると 20px、Chromium と Firefox は 0。`top: 0; bottom: 0` なら 40px)。
    0.5px・1px に伸ばす場合、padding のある容器、grid の親、`display: block` の容器、`top` と px の `height` で置く箱は 3 つで一致する。
    `bottom` か % の `top` / 高さで置く箱を、伸ばされた高さが 0 になりうる所で Unknown にした。
- 残り(Unknown のまま): % の max-width の flex の item、中身で大きさの決まる flex の item
  (`flex-basis: auto` で幅も auto)。そのほかは、
  [安全なサブセット](safe-subset.md) の「代わりの書き方」に回す。
- [x] **I29. 直列化で落ちた shadow root**(#48 の最初の一歩): DOM を HTML に書き出すと shadow root の中身は消えるので、
  ページ全体を覆う広告の層が shadow root の中にあると、空の `<div>` に見えて重なりの検査をすべて通っていた。shadow root を省いた
  直列化器が、その host に `data-veriss-omitted="shadow-root"` を付けると、host は配置が届いたところで `U_LAYOUT_HTML`(Unknown)に
  なる(HTML だけでは見分けられないので、印は直列化器が付ける)。知らない値(`data-veriss-omitted="..."`)も、何かを省いたことは
  分かるので同じく Unknown にする。表示しない部分木の中の host は Unknown にしない。ほかの adapter の Unknown と同じく、host 自身が
  `display: none` でも、スタイルを計算した時点で Unknown になる。単体 `packages/veriss/test/omitted-shadow-root.test.mjs`。
  宣言的 shadow DOM(`<template shadowrootmode="open|closed">`)は、shadow root を持てる要素(div・span・section など、
  `-` を含むカスタム要素)の子にあれば、その要素の shadow root として読む(`packages/veriss/src/shadow-tree.ts`)。描くのは flat tree で、
  host の子の代わりに shadow root の子を置き、各 `<slot>`(UA の `display: contents`)に、割り当てられた host の子
  (同じ名前の、木の順で最初の slot。テキストは名前のない slot)を置き、何も割り当てられない slot は自分の中身を描く。どの slot にも
  入らない host の子は描かない。shadow tree の中の `<style>` はその木だけに当たり、文書の css はその木に届かない(継承は届く)。
  `:host`・`:host(<compound>)` は中から host を選び、文書の規則には通常の宣言で負け、`!important` では勝つ(CSS Cascade 5 §6.1
  の context)。組み合わせ子・構造擬似クラス・`:has()` は DOM 自身の木でたどる(slot に入った要素の親は host)。描かれない host の
  子を数える必要があるときは Unknown。これで shadow root の中の覆う層が重なりの検査に入る。`::slotted()`・`::part()`・
  `:host-context()`、`shadowrootdelegatesfocus`、shadow tree から読み込むスタイルシートは Unknown のまま。ID 参照(`for`・
  `aria-labelledby` など)は木ごとに分けていない。単体 `packages/veriss/test/shadow-dom.test.mjs`、e2e
  `e2e/layout-shadow-dom.spec.mjs`(3 ブラウザーで、箱の矩形と、elementFromPoint で見た覆われ方を照合)。
- [x] **I30. 1 行に並ぶ複数の inline-level の箱(ボタンの組、バッジ)**(#57 の最初の形): block の中身が `inline-block` /
  `inline-flex` の箱だけで、マークアップで箱の間に空白がない(または親の font-size が 0)とき、`… its line layout is not modeled`
  の Unknown にしていた。箱は 1 行に左から並び、それぞれ shrink-to-fit の幅(行に全部収まるところでは max-content の幅)、
  `text-align`(start / left / center / right / end、ltr)で行ごと動く。これは、伸び縮みしない item を行の寄せ方で寄せた
  flex の行と同じなので、そのように組む。縦は、折り返し先を決めてから行ごとに baseline の上と下の最大値で行高を求める。
  親の strut がこの範囲内に収まる必要がある。inline-block の baseline は最後の行なので、そのテキストは 1 行の契約に限る。
  行に収まらないところでは折り返す: atomic inline の間には空白がなくても改行の機会があり(CSS Text 3 §5.1)、箱は margin box
  (行末の margin も)が前の箱の後に収まらなければ次の行へ行く。flex-wrap が item の外側の大きさで行を分けるのと同じ。各行は
  text-align で寄り、行の間は空かない(align-content: flex-start)。行より広い箱は行頭に置く(flex は中央寄せではみ出すので、
  その行だけ flex-start)。3 ブラウザーで一致を測った。テキストで幅の決まる箱の幅は上限(1/64px に切り上げ、Firefox は
  最大 0.053px 狭い)なので、次の箱が入らないと判定した所から箱ごとに 1/16px の帯の中は、ブラウザーでは入りうる: Unknown
  (幅の範囲が改行の境目をまたぐと、その範囲は Unknown になる。px の幅の箱は帯を持たない)。行より広い箱は、中で折り返せると
  行の幅まで縮む(shrink-to-fit)ので、px の幅でない限り Unknown。max-height / min-height のある block と、
  `white-space: nowrap` で行に収まらない範囲、生成内容は Unknown。単体 `packages/veriss/test/inline-row.test.mjs`、
  e2e `e2e/layout-inline-row.spec.mjs`(3 ブラウザーで異なる padding・border、inline-flex の固定の高さ、
  inline-block と inline-flex の混在を照合)。
  - **折り返し後の baseline と vertical-align (#165)**: 同じフォントの丸めが相殺される場合(同じファイルとサイズで
    行高の差の半分が整数 px)、または各フォントの ascent・descent・half-leading が整数 px の場合に判定する。
    `vertical-align` の整数 px と整数 px に解決する % を baseline に反映する。`top`・`bottom` は行高が baseline の箱で
    決まる場合に判定する。3 ブラウザーで、90〜1280px の折り返し、Roboto の太さ・サイズ・行高の差、異なるフォントファイル、
    `vertical-align: -4px`・`20%`・`top`・`bottom` の配置を照合した。Roboto 14px と 16px の組で最大 1px の差が出た形や、
    `middle`、行高を変える `top`・`bottom` は Unknown。
  - **箱の間の空白 (#164)**: 通常の空白・タブ・改行は、箱同士の間で親のフォントのスペース 1 個に畳まれる。行頭・行末と
    折り返しの位置から空白を除く。親と基準の文字が同じファイル・ウェイトで、親の strut が I22 の条件で各箱に収まるときに判定する。
    Chromium・Firefox・WebKit で Roboto 16px の空白が約 3.97px、`word-spacing: 2.25px; letter-spacing: 1.5px` を足すと
    約 7.72px。空白のない隣接箱、`nowrap` の収まる幅、折り返し後の矩形を対照とともに e2e で照合した。折り返し幅の前後は
    空白ごとに 1/16px の丸め幅を見込んで Unknown にする。親のフォントを測れない場合、`pre`、NBSP、行高を解析しない入力、
    `nowrap` のはみ出しは Unknown のまま。
- [x] **I31. `line-break: strict`**(日本語のサイトの `body { line-break: strict }`): どの値でも Unknown にしていた(継承するので、
  body で止まるとページ全体が決まらない)。strict と auto の改行を、lang ja と en で、改行モデルの文字(ASCII、かな、全角の約物、
  Latin-1・漢字・ヘブライ文字の代表)と `¥©®±×★☆／→※°`・NBSP の全組を幅 0 で描き、ランダムな文字列(各 20 万件)でも比べた。
  Chromium(改行モデルの元)で違うのは小書きかなと `ー`(クラス CJ)の前だけ(strict では切らない)。Firefox はどこも同じ(auto が
  strict)。strict は継承して箱に残し、配置するテキストに小書きかなと `ー` がなく、測った文字だけなら auto と同じに配置する
  (`strictLineBreakIssue`、`src/text.ts`)。見る文字は、箱と中の inline の要素の文字、生成内容(`::before` / `::after`)、契約が測った
  文字、動的なテキストの `chars`(`max-length` だけなら印字できる ASCII)。中の inline の要素が strict のとき
  (箱が auto でも、Chromium は要素の中に strict を使う)も、箱の文字全体を見る。1 行の契約(`lines: 1`)は折り返さないので
  見ない。WebKit は対象外: strict では ASCII を ICU で切り(`e-mail`・`1/2`・`時間:〜18` が auto と違う)、折り返すテキストは
  WebKit の ua では元から Unknown(`textBrowserMismatch`)。`normal`・`loose`・`anywhere` は Unknown のまま。
  単体 `packages/veriss/test/line-break-strict.test.mjs`、e2e `e2e/layout-line-break-strict.spec.mjs`(受けた文字列が Chromium と
  Firefox で strict と auto の同じ位置で切れる。`ショップのカード` は Chromium で違って切れる。WebKit の違いも記録する)。
- [x] **I32. `text-autospace`**(日本語のサイトの `body { text-autospace: normal }`): どの値でも Unknown にしていた(継承するので、
  body で止まるとページ全体が決まらない)。初期値は 3 ブラウザーとも `no-autospace`。`normal` は漢字・かなと英字・数字の間に 1/8em
  (16px で 2px)を足す。Chromium は `normal` と `no-autospace` しか読まず、Firefox と WebKit は `ideograph-alpha`・`ideograph-numeric`
  も読む。BMP の全文字を `日`・`あ`・`a`・`1` の前後に置いて `normal` と `no-autospace` の幅を比べると、空けるクラスはブラウザーで
  違う: Chromium はハングル・彝文字・注音字母・`〆`・縦書きの繰り返し記号を漢字の側、Firefox と WebKit は英字の側に置き、Firefox と
  WebKit は半角カナも英字の側(WebKit は声調記号 `〪`〜`〭` も)。全角英数字(`Ａ`・`０`)と約物(`「`・`。`・`・`)はどこでも空けない。
  このため Chromium と Firefox/WebKit の 2 つの組で、漢字の側と英字の側を上位集合で持ち(`autospaceBits`、`src/text.ts`)、
  どちらかの組で隣り合う組み合わせのあるテキストは Unknown(`autospaceIssue`)。`no-autospace` 以外の値は継承して箱に残し、
  1 行のテキストも見る(幅が変わる)。箱と中の inline の要素・生成内容の文字は、並び順が分からないので、端や空白の隣の文字どうしが
  隣り合いうるとみなす(`日本<b>ABC</b>` は Chromium と Firefox で空く。WebKit は要素の境目では空けない)。契約が測った文字列は
  それだけで、`chars` は動的な文字として見る。どのブラウザーも読まない値は Unknown。空ける幅は模していない。
  面 1 では、Chromium は西夏文字・契丹小字・女書(U+16FE0–16FE1、U+17000–18DFF、U+1B170–1B2FF)を漢字の側に置き(Firefox と
  WebKit は英字の側)、Firefox と WebKit は面 1 のかな(U+1AFF0–1B16F)を英字の側、U+16FE2 を漢字の側に置く。ブロックの lang が
  中国語(主言語サブタグ `zh`・`yue`・`cmn`・`nan` など。2 文字と 3 文字のサブタグを総当たりで測った 20 個)のとき、Chromium は
  Po の約物(`! , . : ; ? @ § ¶ ¡ ¿` など。`" ' * / · † ‡ …` と全角・半角・CJK の約物は除く)を英字の側に置き、`日本!` も空ける
  (Firefox と WebKit、ほかの lang の Chromium は空けない。inline の要素の lang は効かないが、見るのはブロックの lang)。動的な
  lang は中国語とみなす。Firefox は隣の文字を探すとき見えない文字(ZWJ・ZWNJ・双方向制御文字・ソフトハイフン・肌色の修飾子・タグ
  文字)を飛ばし(`年⁨123⁩月` も空く)、WebKit は保たれたタブを飛ばすので、それらの先の文字とも組にする。`::before`・`::after`
  自身の `text-autospace` も見る(Firefox は段落が `no-autospace` でも生成内容の側の値で空ける)。`<html>` に `lang` がないとき、
  Chromium は `<meta http-equiv="content-language">` の言語(最後のもの)でも中国語のモードになる: その pragma を文書の言語とし
  (`html.ts` の `pragmaLang`。リストや空白を含む値は `<dynamic>`)、`<html lang>` があれば(空でも)無視する。HTTP ヘッダーは
  見えないので、言語のない文書は中国語でないと仮定する(`docs/safe-subset.md`)。`<html>` のない断片は、中に `lang` がなければ
  言語が分からない(中国語でありうる)とみなす。Firefox は `white-space` が改行を畳むとき、
  全角・半角の文字(ハングルを除く)の間の改行を消すので(CSS Text 3 §4.1.3)、その 2 文字も Firefox の組で隣り合うとみなす。
  単体 `packages/veriss/test/text-autospace.test.mjs`、e2e `e2e/layout-text-autospace.spec.mjs`(BMP と面 1 の全文字と 4 文字の
  組で空いた組がすべて Unknown(BMP は lang `zh` でも)、中国語の lang、見えない文字、受けたランダムな文字列が全値で
  `no-autospace` と同じ幅、`normal` の body のページの配置)。
- [x] **I33. ボタンの中身の縦の中央寄せ**(偽の Verified): flex・grid でない button(と input type=button・submit・reset)は、
  中身を匿名の箱に入れて内容箱の縦の中央に置き、中身があふれるときは上端に置く(HTML rendering の button layout)。解析は中身を
  上端に置いて Verified にしていた(grid の項目の button の子が 6〜8px ずれる)。3 つのブラウザーで、display が block・inline-block・
  flow-root・table・list-item、高さが height・min-height・grid の area・flex の行の stretch・flex-grow、padding・border の偏り、
  子 2 つ、あふれ(上端)、button の align-content(start・end・unsafe center とも効かない)を測り、すべて一致した。flex・grid の
  button は div と同じ(中央に寄せない。grid の align-content は効く)。block flow の中身は、内容箱の高さ(宣言・stretch・min-height)
  と行の高さの差の半分(負なら 0)だけ下げる。文字だけの button は、文字の高さ(intrinsicBlockSize)との差の半分を `contentLead` に
  持ち、inline の箱の矩形・文字の範囲(integrity)・文字の始まりを覆う検査がそこから測る。inline-level の箱を 1 行に並べた中身
  (I30)は、高さが中身より高くなりうるとき(宣言・0 でない min-height・aspect-ratio・grid / flex の stretch)Unknown。文字の高さの
  契約がない文字だけの button は、中央寄せの量がわからないので `contentLeadUnknown` を持ち、文字は内容箱のどこかとして扱う
  (integrity は内容箱、文字の始まりを覆う検査は覆う箱があれば `U_A11Y_TEXT_UNPLACED`)。行に並ぶ inline-block の button は、
  高さが決まっていれば文字の行を中央に置いた位置が baseline になる(40px と 60px の button を並べると 40px の方が 10px 下がる)。
  button は中身を独立した整形文脈に置くので(flow-root と同じ)、子の margin は button を突き抜けて相殺しない(子の
  margin-top: 10px は button の中に残り、その高さごと中央に寄る)。button と input の button は UA の text-align: center を
  持ち、中身が継承する(inline-block の行は中央に並ぶ)。中央寄せの文字も、1 行が内容箱より広いところでは始まりに置かれる
  (CSS Text 3 §6.1)ので、測った幅があればそこで文字の始まりを覆う検査をする。幅を測っていない button の文字は、内容箱の
  始まりを覆う箱があれば `U_A11Y_TEXT_UNPLACED`(maxInlineSize より 4px 以上広いところは除く)。中身のない button は、
  Chromium と Firefox では margin を隔てるが、WebKit では自分と隣の margin が突き抜けて相殺する(10px と 15px の margin で
  次の箱が 30 と 20)。Chromium・Firefox の ua では解き、WebKit の ua と ua なしでは Unknown。
  幅: width が auto の button は、block flow では display(block・flow-root・list-item・table・flex・grid)によらず
  shrink-to-fit で、行の幅に広がらない(3 つのブラウザーで測った。min-width・max-width は効く)。block の button は
  width: fit-content として解き(中身の幅がわからなければ Unknown。auto の margin はその幅の残りを取る: margin: 0 auto で中央、
  margin-left: auto で右端。min-width・max-width・rtl との組み合わせは Unknown)、ほかの display と、left・right の両方を持つ absolute の
  button は Unknown。grid の項目(justify-self: normal)と flex の縦の項目は div と同じく stretch する。
  あわせて、WebKit(macOS)は作者の background・border(border-radius も)のない、appearance が none でない button を
  ネイティブの見た目で描き、高さ・display・font によらず border box を 15px 以上にする(height: 10px でも 15px)。Chromium・
  Firefox にはない。WebKit の ua(webkit・webkit-macos・webkit-linux)では、高さが 15px を下回りうるところで Unknown にする
  (Linux の WebKit は測っていないので macOS の下限を仮定する)。ネイティブの見た目をやめさせる宣言は、測って確かめた
  background(none も)・background-color・background-image・border とその辺・色の longhand に限って読む。border-spacing・
  border-collapse・background-repeat・background-blend-mode・outline・box-shadow は見た目を変えない(測定)。border-radius・
  border-image・background-position なども見た目をやめさせるが、読まないので Unknown のまま。grid の行などで 15px 以上に
  stretch される button は下限が効かないので解く。Unknown にした button について、その前に記録した中身の矩形と、その button
  とその中身のエラー・警告(15px でない高さからのはみ出しなど)は報告から取り除く。
  単体 `packages/veriss/test/button-content-centre.test.mjs`、e2e `e2e/layout-button-centre.spec.mjs`(各ブラウザーの ua で
  300〜600px の矩形を照合。WebKit のネイティブの高さも)。
- [x] **I34. `table-layout: fixed` の % の列幅**(examples/safe-subset の DataTable): 1 行目のセルの % の幅を Unknown にしていた
  (`Fixed table column widths must be px or auto`)。3 ブラウザーで 112 の表を測った(表の幅 300px と 100%、border-spacing 0 と
  4px、表の padding 0 と 6px、セルの padding 0 と 8px、列 60/40%・30%/auto・50/50%/auto・70/50%・20/20%・25%/100px/auto・
  33.3/33.3/33.4%。セルは border-box)。% の列は、表の中身の幅から border-spacing をすべて引いた幅のその割合。auto の列は残りを
  等分する。auto の列がなければ、% の合計が 100% を超えても下回っても、その比で分ける。ブラウザーの違いは丸めだけ(Chromium と
  WebKit は 1/64px、Firefox は 1/60px。正確な値から最大 0.031px)。内部の grid では fr の重みにする。% と px が混ざる列、
  合計 100% 以上の % の横の auto の列、content-box のセル、1 行目で複数の列にまたがる % のセルは Unknown のまま。
  3 ブラウザーで `30%/auto/auto/auto`、`0.2%/0.2%`、`30%` と auto の 2 列にまたがるセルも測り、同じ分配を確認した。
  単体 `packages/veriss/test/table-fixed-percent.test.mjs`、e2e は DataTable(70/30%)を `e2e/layout-safe-subset.spec.mjs` で照合。
- [x] **I35. 表のセルの `vertical-align`**(誤報): 表を grid に置き換えて解くため、セルの `vertical-align: top` を「grid の
  item には効かない」と `W_LAYOUT_DECLARATION_INERT` で報告していた。セルの中身の縦の位置を決めるので、セルでは報告しない。
  単体 `packages/veriss/test/inert-declarations.test.mjs`。
- [x] **I36. `lines: N` で高さが決まらない箱の後**(解析器の例外): min-height のない `lines: N` のテキストは、高さを決めずに
  `U_LAYOUT_TEXT_LINES` を出すが、その後で行数の比較と、flex の行・grid の行の高さが決まらない高さを足して例外になり
  (`Cannot read properties of null`)、そこから先の検査が止まっていた。行数の比較は飛ばし、flex の行と grid の行は、高さが
  決まらないことを明示した Unknown にする。単体 `packages/adapter-core/test/authored-lines.test.mjs`。
- [x] **I37. `{#if open}` で何も描かない状態の host**(誤報): 根のない状態を「host のない根」と数えて、host の食い違い
  (`E_CONTRACT_CONFLICT`)にしていた。要素を描かない状態は数えない。単体 `packages/adapter-core/test/authored-host.test.mjs`。

- [x] **I38. 自動レイアウトの表の % の列**(管理画面の請求書一覧の `th{width:20%}`): 自動レイアウトの表で列の幅が % だと
  `U_LAYOUT_TABLE`(列の幅は px か auto)にしていた。CSS Tables 3 §3.10 の幅の分配を Chromium の実装(`table_layout_utils.cc`)
  どおりに解く(`src/layout/auto-table.ts`)。3 つのブラウザーで、列の組 7 通り(% だけで 100%・100% 未満・100% 超え、% と auto、
  % が 1 列、長い nowrap の cell の下の小さい %、最後の列だけ %)× 表の幅(100%・auto・600px)× spacing と border の有無 × cell の
  box-sizing × viewport 6 通りを測った。Chromium の分配を書き直した予測と、Chromium と Firefox は全て 1/64px 程度で一致した。
  WebKit は、auto の列が min-content と max-content の間で幅を分ける区間(% のない表と同じ違い)と、content-box で spacing の
  ある表の幅だけ違う。% は cell の box-sizing によらず列の border box の幅、auto の幅の表の最大幅は % から決まる(対照: % を
  外すと max-content の和に戻る)。% の列が最小の幅に止まり、ほかの % の列が最小 / % の違う比で伸びる区間は列幅が幅の 1 次式に
  ならないので、その幅の範囲だけ Unknown(1 列だけが伸びる、または比が揃う場合は解く)。px と % の混ざった列、cell が葉でない
  表は Unknown。WebKit(Playwright 27.2)では、横の border を持つ表(`display: table` の箱も)が行の flex item のとき、最初の
  レイアウトだけ border の分広く置き、幅を変えると flex の大きさに戻る(履歴で変わる)ので、`ua: 'webkit'` では理由を付けて
  Unknown にする。単体: `test/auto-table-percent.test.mjs`。e2e: `e2e/layout-auto-table-percent.spec.mjs`(cell の矩形)。
  **修正**: `width: 0%` の列と、前の列で 100% に達して 0% に詰められた列を auto の列として幅を分け、verified にしていた。Chromium は
  その列を中身の最小の幅のままにするので、Unknown にする。分配そのものは、生成した表 1500 個 × 幅 7 通りで比べる
  (e2e `layout-auto-table-generated.spec.mjs`。WebKit は auto の列の分け方が違うので除く)。
- [x] **I39. HTML の断片の root の高さ**(管理画面のプレビュー): `html, body { height: 100% }` の stylesheet と、
  `min-height: 100vh` で端末の枠を中央に置く全幅の wrapper の断片を渡すと、wrapper が短い viewport で `E_LAYOUT_ITEM_SIZE`
  (block)になっていた。断片の root を viewport の高さの host に収まるべきもの(コンポーネントの契約)として検査していたため。
  ブラウザーでは、断片を margin のない body・UA の body(8px)・`html, body { height: 100% }` の文書のどれに置いても、root は
  中身の高さになり、viewport がスクロールする(3 ブラウザーで、viewport の高さ 500・1000、中央寄せの枠・長い列・自分で切る root を
  測った)。`<html>` のない入力(断片と `<body>`)の root を body の中身(`pageContent`)とし、`scrollbars` を宣言したとき、viewport より高い root は文書の root と
  同じく `pageScroll.overflows`(クラシックな profile なら `U_LAYOUT_SCROLLBAR`)にした。宣言しないときは従来どおり
  viewport の高さに収める(Unknown にすると root から下の検査が止まり、アクセシビリティの e2e の 40 余りの例がそうなった)。root が自分で
  中身を切る場合はエラーのまま。断片に当たらない html/body の規則は `assumptions` に selector を書く。box tree の入力は従来どおり
  host に収まることを要求する(root の `pageContent: true` で同じ扱い)。単体 `packages/veriss/test/fragment-page.test.mjs`、
  e2e `e2e/layout-fragment-page.spec.mjs`。
- [x] **I40. 高さの決まったスクロールコンテナの溢れ**(誤報の `E_LAYOUT_TRACKS`): 管理画面の実例で、`height` を持つ
  `overflow-y: auto | scroll` の箱の中身が長いと、契約(`overflowBlock: 'scroll'`)を書かない限り block 方向の `E_LAYOUT_TRACKS`
  になっていた。中身はスクロールで届くので、コアの既定を `scrollIntent: 'css'` にした([ADR-0021](adr/0021-scroll-intent-from-css.md))。
  hidden / clip は切り取りなので報告したまま。明示した `fit` 契約は CSS より優先する。`overflow-y: auto` だけでも overflow-x は auto に
  計算され、横も同じになる。入れ子は `W_LAYOUT_NESTED_SCROLL`(integrity)が引き続き出す。3 ブラウザーで、block・grid・flex 列・
  横の flex 行の箱をホイールで末尾までスクロールし、最後の子が elementFromPoint で見えること、hidden では見えないことを照合した。
  単体 `packages/veriss/test/scroll-intent.test.mjs`、e2e `e2e/layout-scroll-intent.spec.mjs`。
- [x] **I41. 画像だけの行の strut のはみ出しは結果で判定する**(誤報の `E_LAYOUT_TRACKS`): 本番の広告バナー(高さが画像と同じ
  箱に、リンクで包んだ inline の img 1 つ。I28)が `requires 605px but receives 600px` になっていた。baseline に乗る画像の行は
  strut の baseline より下(ディセンダーと half-leading)を画像の下に持つので、行が箱より数 px 高い。はみ出すのはその空いた行の
  部分だけで、何も描かれない。絶対配置のはみ出し(#99)と同じく、結果で判定する: 箱が hidden / clip なら切れるのは空きだけで
  エラーにしない。visible なら何も描かれないので箱のエラーにはしないが、行の終わりは囲むスクロールコンテナやページの
  scrollHeight を伸ばす(3 ブラウザーで測定: 箱の外の 250px の auto の容器が 254 / 256 / 254、ページが 604 / 606 / 604)ので、
  `overhang.ts` の判定に行の終わりを渡し、収まっていた容器・ページをスクロールさせるところ、すでにスクロールする範囲を
  24px より広げるところを、その箱の `E_LAYOUT_TRACKS` にする(容器の padding-bottom は空きを吸う: padding 10px の容器は
  スクロールしない。3 ブラウザー)。hidden / clip の祖先が切る分は何も失わない。箱が auto / scroll なら、中身が収まるのに
  空きのためにスクロールするので `E_LAYOUT_TRACKS`(`scrollIntent: 'css'` でも)。画像自身が箱より高いときは従来どおり
  エラーで、CSS でスクロールする箱では空きがその範囲を 24px より広げるときだけエラー。`height: auto` は従来どおり。
  どの場合も `W_LAYOUT_IMAGE_BASELINE_GAP` が隙間を知らせる(その警告が出る `<img>` に限る。iframe などは対象外)。
  描かれるものがないことは 3 ブラウザーで、箱の overflow を visible にしたときの箱の下の帯の画素で確かめた: 何も描かれないのは
  画像だけ、リンクの text-decoration(UA の下線、太い下線、overline・line-through。文字がないので描かれない)、箱の
  text-decoration、text-shadow。描かれるのは、リンク(span も)の background(内容領域がディセンダーまで届く)、box-shadow、
  outline、list-item の marker、`::first-line` の background、生成内容。前の 3 つと marker はエラーのまま(`::first-line` と
  生成内容はもともと Unknown)。リンクのフォーカスリングは Chromium と Firefox で行の下まで描かれるが、画像と同じ大きさの
  hidden の箱では strut がなくても(画像を display: block にしても)四辺とも切れるので、strut の問題ではない(対象外。WebKit は
  既定で Tab がリンクに止まらず測っていない)。単体 `packages/veriss/test/strut-overflow.test.mjs`、e2e
  `e2e/layout-strut-overflow.spec.mjs`(17 通り、帯の画素と、img を display: block にしたときと比べた scrollHeight で、
  3 ブラウザーとも判定が一致)。

- [x] **I49. 古いプレフィックス付きの別名**(`-webkit-box-sizing`・`-webkit-border-radius`・`display: -webkit-flex`・`-webkit-inline-flex`):
  未対応のプロパティ・値として Unknown にしていた(古い CSS を含むページでは、この 1 行で box の大きさ全体が Unknown になる)。
  `tools/browser-diff.cjs` で、プレフィックス付きと標準の宣言を 3 ブラウザーで比べた。
  - 一致したので標準として読む: どれも Chromium・Firefox・WebKit で、標準の宣言と box も画素も同じ。対照(宣言なし)と比べると
    box-sizing と display は box の大きさ・位置が、border-radius は画素が変わるので、別名は効いている。別名と標準は一つの
    プロパティとしてカスケードする(`box-sizing: content-box; -webkit-box-sizing: border-box` は border-box、逆順は content-box。
    3 ブラウザーで測定)。書かれたプロパティ名は残すので、`-webkit-border-radius` の後の `border-radius` は重複の宣言(F6)にならない。
  - `-webkit-user-drag` は 3 ブラウザーで box も画素も変えないので、配置に関わらないプロパティとして読み飛ばす。
  - `display: -webkit-box`(2009 年の flexbox)は別の配置なので、別名にしない(Unknown のまま)。
  単体 `packages/veriss/test/legacy-prefixed-aliases.test.mjs`。

- [x] **I48. 呼び出し側が「shadow root を持たない」と宣言した独自要素**(`experimental_plugin` の `customElements: {tag: 'light'}`。
  不安定な API): 独自要素は、何を描くかが markup から判らないので `U_LAYOUT_ELEMENT` にしている(既定はそのまま)。
  3 ブラウザーで、shadow root のない独自要素(未定義のもの、`customElements.define` で定義したもの)を span・div と比べた。
  display なしは span と、`display: block`・`display: flex` は div と、box がすべて同じ。宣言されたものだけ、UA の style
  のない要素として配置する。単体 `packages/veriss/test/experimental-plugin.test.mjs`。

- [x] **I42. 埋め込まれる文書(iframe の中身)のページ単位の規則**(`accessibility: {document: 'embedded'}`): ルートが
  html・body なら、h1(`W_A11Y_PAGE_H1`)・main(`W_A11Y_NO_MAIN`)・ランドマークの外の内容(`W_A11Y_REGION`)・スキップリンク
  (`W_A11Y_BYPASS`)をページの構造として求めていた。ウィジェット・プレイヤー・広告枠のように別のページに iframe で
  埋め込まれる文書では、見出しとランドマークは埋め込む側のページが持つので、呼び出し側が宣言したときはこの 4 つを出さない。
  ブラウザーの挙動ではなく文書の役割の宣言なので、測定はない。`lang` を含むほかの規則はそのまま判定する(対照: 宣言なしでは
  h1 と main の警告が出る)。単体 `packages/veriss/test/a11y-embedded-document.test.mjs`。

- [x] **I43. block の先頭の、inset のない absolute の箱の静的位置**(検知用。安全なサブセットには入れない): 両方の inset が auto の
  軸は、親が containing block のとき(grid、block)と、始点に揃える flex の中でしか静的位置を求めず、ほかは Unknown にしていた。
  そのメッセージが「inset はちょうど 1 つ」だったので、両方の inset を書いた形と区別できなかった(両方の inset は I 系の別項目で
  判定済み)。メッセージを、inset がない軸(静的位置が要る)と両方ある軸に分けた。
  3 ブラウザーで測った: block の container の中で、どの in-flow の箱よりも前にある absolute の箱は、container の content edge に
  置かれる。containing block がさらに上の祖先や初期 containing block でも同じ(既定の margin 8px の static な body の先頭 → (8, 8)、
  margin 5px 0 0 7px・padding 10px 3px・border 2px の static な親 → (12, 17)、padding 4px の static な親を margin-left 40px・
  padding 6px の relative な箱が包む → (50, 10))。親の `align-content` で動く(center で 45)、元が inline-level の箱は `text-align`
  で動く、in-flow の箱の後ろの箱は上の流れで決まる: どれも Unknown のまま。rtl も Unknown のまま。
  広告や古いページの `position: absolute` だけを書いた包み(inset を書かない)を判定するためのもので、書く側に勧める形ではない
  (安全なサブセットは「両方の軸に inset を書く」のまま)。単体 `packages/veriss/test/absolute-static-block-start.test.mjs`。

- [x] **I44. doctype のない文書(quirks mode)**(`checkDoctype: true`、`E_HTML_QUIRKS_MODE`): 解析は文書全体を標準モードで
  組むので、doctype のない文書(`<html>` で始まる)を渡すと、ブラウザーと違う形を判定していた。3 ブラウザーで測った: `body{height:100%}`
  の下の 20px の子は、`<!doctype html>` があると body も 20px、ないと viewport の高さ(250px)になる。about:blank の iframe に
  document.open/write/close で書いた文書でも同じ(doctype がなければ BackCompat)。doctype を省いた `<html>` を標準モードの
  ページとして渡す使い方(テストの大半がそう)は変えず、配信される文書そのものを渡すときだけ選べるようにした。`<!doctype html>` 以外の
  doctype(HTML 4.01 など。quirks か limited-quirks)も同じコードにする。quirks mode のレイアウトはモデル化しない。
  単体 `packages/veriss/test/check-doctype.test.mjs`。
- [x] **I47. quirks mode の文書のレイアウトの結果**(`U_HTML_QUIRKS_LAYOUT`、`quirksLayout`): I44 で quirks mode と判った文書でも、
  標準モードで計算したレイアウトの結果をそのまま出していた。quirks mode では行の高さ・百分率の高さ・単位のない長さが違うので、
  これらは誤報になりうる。3 ブラウザーで測った: 幅 100px の div の中に 100×60 の画像だけを置くと、div は標準モードで 64px
  (Firefox は 65.6px)、quirks mode で 60px(文字のない行に strut がない)になり、標準モードで出す `W_LAYOUT_IMAGE_BASELINE_GAP` は
  quirks mode では起きない。レイアウトの結果(`E_LAYOUT_*`・`W_LAYOUT_*`・`U_LAYOUT_*`)と `W_CSS_UNITLESS_LENGTH` は結果から外して
  `quirksLayout` に移し、件数を Unknown の `U_HTML_QUIRKS_LAYOUT` で知らせる。`E_HTML_QUIRKS_MODE` が残るので合格にはならない。
  `E_LAYOUT_IMAGE_SIZE_UNDECLARED` はレイアウトではなく宣言で判定するので残す。ただし足りない高さが百分率のもの(`percentHeight: true`)は移す:
  ファイルの応答を保留して 3 ブラウザーで測ると、auto の高さの div の中の `width: 100px` の img は両方のモードで高さ 0px、
  `height: 100%` も付けると標準モードで 0px、quirks mode で 400px(viewport の高さ。高さを持つ祖先で解決する)になった。幅が決まらなければ
  quirks mode でも大きさは決まらない(`height: 100%` だけの img は quirks mode で 0×400、`aspect-ratio: 2` を足すと 800×400)ので、
  移すのは幅が宣言済みか比率から決まるものだけにした。
  quirks mode のレイアウトはモデル化しない。単体 `packages/veriss/test/quirks-layout-findings.test.mjs`。

- [x] **I45. auto の高さの html の下の、body の割合の高さ**(F56 の続き): block の流れで auto の高さの親の下の割合の高さ・
  min-height・max-height は auto(0、none)になる(F56)が、親が文書の根の html のとき(その上に親がない)は当てはめず、
  `body{height:100%}` だけを書いた文書が Unknown になっていた。html も中身の高さなので同じ扱いにした。3 ブラウザーで、標準モードの
  300×250 の viewport と 20px の子で測った: `body{height:100%}`、`body{min-height:100%}`、`body{height:100%;max-height:10%}`、
  `html{min-height:100%} body{height:100%}` のどれでも body は 20px。`html,body{height:100%}` は今までどおり viewport の高さ(250px)。
  doctype のない文書(quirks mode)では body が viewport を満たすので当てはまらない(I44 の `checkDoctype` で検知する)。
  grid や flex の html の下は今までどおり。単体 `packages/veriss/test/body-percent-height.test.mjs`。

- [x] **I46. transform のある絶対配置の箱の切り取り**(誤報の `E_LAYOUT_ABSOLUTE_CLIPPED`): アクセシビリティか integrity の検査を
  有効にすると transform を許すが、切り取る包含ブロックとの比較は transform の前のレイアウトの箱で行っていた。大きな箱を
  `transform-origin: left top; transform: scale(…)` で枠にちょうど収めたものが、はみ出しとして報告された。切り取りが削るのは
  描かれた箱なので、平行移動してから中心で拡大縮小した箱(アクセシビリティの検査と同じ `translated` と `scaled`)で比べるようにした。
  切り取らない包含ブロックからのはみ出し(`judgeOverhangs`)も同じ箱で比べる。始点より手前に移動した `visibility: hidden` の箱は、
  箱自体が描かれないので `E_LAYOUT_ABSOLUTE_START` を出さない。任意の角度の回転は軸に沿った箱が残らないので、
  切り取る包含ブロックの中では Unknown(`U_LAYOUT_CSS`)、切り取らないものの中では従来どおりレイアウトの箱で比べる。transform の
  ない箱は変わらない。200×100 の `overflow: hidden` の枠で、左上を起点に半分にした 400×200 の箱(収まる)、中心で半分にした箱
  (両方向にはみ出す)、`translateX(150px)` の 100×50 の箱(横だけ)、`scale(1.5)` の 200×100 の箱(両方向の両端)を 3 ブラウザーの
  `getBoundingClientRect` で測り、すべて一致した。単体 `packages/veriss/test/absolute-clipped-transform.test.mjs`。
- [x] **I50. grid の item の auto margins(幅が auto か math 関数)**: grid の item の左右の auto margins は、幅が px か % のときだけ
  解いていた。公開コーパスでは 3 ページ・1,006 箱がここで止まっていた。2 つの形を解く。
  幅が auto の item は、エリアの中で shrink-to-fit になる。幅は fit-content `min(max-content, max(min-content, エリア))` に px の
  max-width、次に px の min-width を掛けたもの(min が勝つ)で、auto margins はエリアからその幅を引いた残りを取る(両方 auto なら半分ずつ)。
  残りが負なら margins は 0 で、item はエリアの先頭から始まる。中身の min / max-content は block の流れの fit-content と同じ
  `frAutoMinimums` で求め、わからなければ Unknown。行の高さを測るときも、この縮んだ幅で中身を組む。
  幅が math 関数の item(ページの外枠の `width: min(100% - 2 * var(--gutter), 1160px); margin-inline: auto`)は、幅を
  viewport の 1 次式の区間に分け、区間ごとに残りを auto margins に配る。3 ブラウザーで、中身の min 78px / max 208px の item を
  `margin: 0 auto`・`margin-left: auto`・`margin-right: auto`・`margin-left: auto; margin-right: 10px`、max-width 150px / 50px、
  min-width 120px、content-box、px の列の隣、中身のない item で、math 関数の幅は `min(100% - 40px, 300px)`・
  `min(100% - 2 * clamp(10px, 4vw, 30px), 300px)`・`calc(50% + 10px)` で、60〜800px の 7 つの幅の矩形を比べて一致した
  (`e2e/layout-grid-auto-margins.spec.mjs`。fit-content の中央寄せは 500px で幅 208・left 146、150px で 150・0、50px で 78・0)。
  rtl、% の max-width / min-width、aspect-ratio、置換要素とボタン、文字の max-content の契約がない中身は Unknown のまま。
  math 関数の幅の item を、`grid-template-columns` のない暗黙の列に置いた場合は、列の最小を求める段で Unknown のまま。
  単体 `packages/veriss/test/grid-item-auto-margins.test.mjs`。`grid-margins.test.mjs` の「auto 幅の auto margins は Unknown」は、
  中身のない item が幅 0 で中央に置かれる(3 ブラウザーで 320px で left 160、700px で 350)ことを確かめるテストに変えた。
  追記: % と math 関数の幅にも px の max-width / min-width を掛ける(以前は px の幅に限っていた)。幅の区間ごとに max-width、次に min-width で
  挟む。ページの外枠の `width: 100%; max-width: 1120px; margin-inline: auto` がこの形で、sites-checkout の 378 箱がここで止まっていた。
  3 ブラウザーで `width: 100%; max-width: 300px`・`calc(100% - 20px)` と min-width 200px・`50%` と max-width 300px / min-width 120px を
  150〜800px で比べて一致した。% や em の bounds と content-box は Unknown のまま。
- [x] **I51. 中身で大きさの決まる列の、column の flex の item と flex: 1 の item**: fr や auto の列の最小(と max-content)を求めるとき、
  `display: flex; flex-direction: column` の item と、行の flex の中の flex-basis を持つ item で Unknown にしていた。公開コーパスでは、
  column の flex の item で 4 ページ・713 箱、flex-basis の item で 2 ページ・119 箱が止まっていた。
  単一行の column の flex は item を縦に積むので、min / max-content の幅は block と同じく、item の寄与の最大に自分の padding と border を足したもの
  (CSS Flexbox §9.9.1)。3 ブラウザーで、min-content / max-content / 狭い fr の列、padding と border、`align-items: center`、item の margin を
  比べて一致した。折り返す column の flex(高さが決まると行が分かれる)は Unknown のまま。
  行の flex の item は、伸びも縮みもする(`flex-grow > 0` かつ `flex-shrink > 0`)なら、flex-basis によらず中身の寄与を数える。3 ブラウザーで
  `flex: 1`・`1 1 100px`・`1 1 300px`、`flex: 1` の item 2 つ、`flex: 1` と `flex: 2` が一致した(50px の item と gap 12px の隣で、
  min-content 122px、max-content 252px)。伸びない item と縮まない item は Chromium だけが寄与を basis で上か下から抑え(仕様どおり)、
  Firefox と WebKit は抑えないので Unknown のまま(幅 60px で `flex-basis: 30px` の item 3 つの max-content は Chromium で 100px、
  ほか 2 つで 190px。`flex: 1 0 100px` の min-content は Chromium で 162px、ほか 2 つで 122px)。
  単体 `packages/veriss/test/grid-column-flex-item.test.mjs`、e2e `e2e/layout-grid-implicit-column.spec.mjs`。
- [x] **I52. 列の最小を求めるときの item の置き場所**: 中身で大きさの決まる列の最小は、item を自前の cursor で列に割り振っていた。
  grid-row や名前のエリアで置いた item があると Unknown にし、grid-column で置いた item の後ろの auto の item を誤った列に数えていた
  (`min-content min-content` の 1 列目に 50px の item、その後ろに 100px の auto の item で、1 列目を 100px、2 列目を 0px として
  `E_LAYOUT_ITEM_SIZE` の誤報を出していた。3 ブラウザーでは 1 列目 50px、auto の item は 2 列目)。レイアウト本体と同じ `place()`
  (Grid §8.5)で置くようにした。名前のエリア、行に固定した item、両方の線を持つ item を 3 ブラウザーで比べて一致した。
  内容で大きさの決まる列をまたぐ item(span 2 以上)は Unknown のまま。
  item の style が grid の region の中で変わる場合(media query で padding が変わる)も Unknown にしていた。style が変わらない部分ごとに
  分けて grid を解き直す(3 ブラウザーで 100px と 1fr の列、max-width 450px で padding が 24px から 4px に変わる item を比べて一致)。
  table は分けない。単体 `packages/veriss/test/grid-placed-items-minimum.test.mjs`。
- [x] **I53. 色を書かないリンクのコントラスト**(以前は `U_A11Y_CONTRAST`「color ua-link is not a modeled color」): `defaultColors` の仮定
  (light の設定で、ページが dark の color-scheme を宣言しない)の下で、リンクの UA の色を未訪問 #0000ee、訪問済み #551a8b とし、
  比の低い方で判定する。未訪問は 3 ブラウザーで計算値と画素を測った(e2e `defaultColors: an unvisited link …`)。訪問済みは
  Firefox でだけ測れた。Chromium と WebKit は playwright の下では履歴を持つ profile でもリンクを訪問済みにしないので、HTML の
  rendering の節の値を使う。明るい背景では訪問済みの比が未訪問より高く、暗い背景ではどちらも 2.3:1 未満なので、結果を決めるのは
  未訪問の色になる。color-scheme: light dark の下の dark の色は、Chromium と WebKit が #9e9eff、Firefox が #00cadb と #ffadff で
  違うので、仮定の外のまま。解析はリンクを未訪問として扱い `:visited` のルールを当てないので、`:visited` のルールがあるページでは
  訪問済みの色が UA の色とは限らず、Unknown のままにする。
- [x] **I54. `flex` の省略形の basis の rem と em**(以前は `U_LAYOUT_CSS`「Invalid flex」): 省略形の basis は px・%・vw・vh と関数しか
  受け付けず、有効な `flex: 1 1 14rem` を誤りとして Unknown にしていた。`flex-basis` が受け付ける長さの単位をすべて受け付け、
  どれを読むかは longhand に任せる(rem と em は px に解決し、vmin・ch などは longhand の理由で Unknown)。3 ブラウザーで
  `flex: 1 1 14rem` と `flex: 1 1 224px`(root 16px)の配置が同じことを `tools/browser-diff.cjs` で確かめた(200px との対照は違う)。
  単体 `packages/veriss/test/relative-lengths.test.mjs`。
- [x] **I55. grid の track の rem・em と `min(100%, L)`**(以前は `U_LAYOUT_GEOMETRY`「Unsupported CSS pixel length」): track の
  rem と em を計算スタイルで px にし、`min(100%, L)` を読める順の `min(L, 100%)` に揃える。12 種の書き方 × 6 幅 × 3 種の padding・border の
  216 通りを Chromium・Firefox・WebKit で測り、px で書いた grid と全部同じ配置だった。root の font-size が分からない rem、px でない
  font-size の em、`minmax()` の中の `calc()`・`max()`・`clamp()` は Unknown のまま。`e2e/layout-grid-font-relative-tracks.spec.mjs`
- [x] **I56. `1fr` の列の中の `repeat(auto-fill, …)` の grid**(以前は `U_LAYOUT_GEOMETRY`「Use a bounded integer grid repeat」): 親の列の
  最小を求めるとき、`auto-fill`・`auto-fit` の grid は 1 列と数える。px の最小を持つ track はその px(中身では広がらない)、
  `min(L, 100%)` の track は中身の最小。外側 8 種 × track 8 種 × 中身 5 種 × 幅 2 種 × padding・gap の有無の 1,280 通りを Chromium・Firefox・WebKit で
  測り、差は 0.02px 以下の丸めだけ。max-content(`auto` の列、flex item)、列をまたぐ item、
  `max-width`・`min-width` のある grid(列の数がそれで決まる。`min(L, 100%)` では WebKit だけ違う)、item のない `auto-fit`(0 につぶれる)は Unknown のまま。
  `e2e/layout-grid-nested-auto-fill.spec.mjs`
- [x] **I57. 文章の中にないリンクの `E_A11Y_LINK_IN_TEXT`**(誤報): inline のリンクをすべて文中のリンクとして扱い、ナビゲーションの `li` に
  1 つだけあるリンクも、下線がなく文字色との比が 3:1 未満なら報告していた。同じ行の流れに、リンクとボタン以外の文字(文字か数字を含む)が
  あるときだけ報告する。区切り(`|`、`/`)は文字に数えず、中身の判らない文字(`…`)は数える。公開コーパスの responsive-card-grid で見つけた。
  単体 `packages/veriss/test/accessibility.test.mjs`。
- [x] **I58. 縦の flex の `flex: 1`**(以前は `min-height` が auto なら `U_LAYOUT_FLEX`): 基準が 0 か px の item の自動の最小は、中身の高さを測って使う。
  高さが中身で決まる縦の flex では、伸びる item があっても余白は残らない。同時に誤りを 2 つ直した。割合の基準(`flex: 1` は `0%`)は、高さが
  確定していない(auto、`min-height` だけ、確定していない縦の flex の中)とき中身の高さになる。scroll container は中身の高さより縮む。
  高さの決まり方 29、`flex` 9、item 14、並び 4 の組み合わせ 14,616 通りを 3 ブラウザーで測り、判定できた 11,544 通りはすべて一致。
  item の中の割合の高さは、縦の flex の高さか item の px の基準が確定しているときだけ解決する(3 ブラウザーとも同じ。ほかは Unknown)。
  Unknown のまま: 中身より高い `min-height` を持ち中身から伸びる item が、ほかの伸びる item と並ぶとき(WebKit だけ min-height から伸ばす)、
  `max-height`、`height` と `flex-basis` の両方。単体 `packages/veriss/test/flex-column-auto-minimum.test.mjs`、
  e2e `e2e/layout-flex-column-auto-minimum.spec.mjs`。
- [x] **I59. 画面の大きさで変わる余白**(以前は `U_LAYOUT_CSS`): `padding` と `gap` の `vw`・`vh`・`calc()`・`min()`・`max()`・`clamp()`。
  スタイルを決める段で、関数が選ぶ引数の変わる幅(と高さ)で範囲を分ける。範囲の中で定数なら px に、変わるなら画面の大きさの一次式にする。
  `margin` は解析する範囲の全体で定数のときだけ判定し、一部でも変われば Unknown。`%` を含む式、flex item の変わる `padding`、中身で決まる列や幅の中の変わる
  `padding` も Unknown。開発時に式 14 と置き場所 62 の組み合わせを 10 の幅で 3 ブラウザーと比べ、
  判定できた 5,930 通りはすべて一致(下の照合はその一部を CI で続けるもの)。負の値をそのまま書いた `padding` と `gap` は無効で、Unknown。
  比べる途中で、負になる `margin`(`min(-5px, 1vw)`)を 0 と読む誤りを見つけて直した。
  単体 `packages/veriss/test/spacing-viewport-lengths.test.mjs`、照合 `e2e/layout-spacing-viewport-lengths.spec.mjs`。
- [x] **I60. 式の中の `env(safe-area-inset-*)`**(以前は `U_LAYOUT_CSS`): `padding`・`gap`・幅・高さの `calc(64px + env(safe-area-inset-bottom))` など。
  値は端末で違うので決めつけない。`viewport-fit=cover` のページでは `safeArea` option の値を使い、宣言がなければ Unknown。cover でなければ 0。
  Chromium は DevTools の上書きで 3 種類の inset、Firefox と WebKit は 0 の inset で、式 9 と置き場所 9 と幅 3 を比べて一致。
  単体 `packages/veriss/test/spacing-viewport-lengths.test.mjs`、照合 `e2e/layout-safe-area-lengths.spec.mjs`。
- [x] **I61. `minmax(px, max-content)` の列**(以前は `U_LAYOUT_GEOMETRY`。`auto` と `min-content` も): px の幅から始まり、余りの幅を使って中身の幅まで広がる。
  `auto` は `justify-content` が normal か stretch のとき、さらに余りへ広がる。中身の幅が判らない item と、複数の列にまたがる item は Unknown。
  列 6・並べ方 12・item 11・コンテナ 6・幅 4 の 19,008 通りを 3 ブラウザーと比べ、位置まで判定できた 13,679 通りはすべて一致(5,184 は Unknown、
  145 は中央寄せの列があふれる違反で位置を出さない)。
  単体 `packages/veriss/test/grid-px-to-content-tracks.test.mjs`、照合 `e2e/layout-grid-px-to-content-tracks.spec.mjs`。
  中身から幅を決める列はどれも、`order` と `display: contents` を反映した配置と同じ並びで item を数える(以前は DOM の順で数え、
  誤った `E_LAYOUT_ITEM_SIZE` や、位置を誤ったままの verified があった)。
- [x] **I62. 中身から幅を決める列・item とコンテナクエリ**: グリッドや flex の箱自身が `container-type` を持つとき、列や item の幅を測る段でも
  その箱の内容幅でクエリを判定する(以前は当たらない扱い、外側のコンテナでの判定、名前つきでは内部の例外)。大きさがまだ判らないコンテナに
  当たるクエリと、`display: contents` の箱の `container-type`(3 ブラウザーともクエリは当たらない)は Unknown。
  幅を測らずにスタイルだけを読む段では、`E_LAYOUT_IMAGE_SIZE_UNDECLARED` を、クエリがどれも当たらない・全部当たる・1 つずつ当たる場合の
  すべてで成り立つときだけ出し、違えば `U_LAYOUT_IMAGE`(以前は当たらないと決めつけて誤ったエラーを出した)。
  単体 `packages/veriss/test/container-content-sizing.test.mjs`、照合 `e2e/layout-container-content-sizing.spec.mjs`(3 ブラウザーで一致)。
- [x] **I63. 暗黙の列と media query**: `grid-template-columns` のないグリッドで item のスタイルが範囲の途中で変わるとき、変わる所で範囲を分けて
  列を測る(以前は Unknown。列を書いたグリッドと container のグリッドは対応済みだった)。グリッド 9・変わり方 9・外側 3 の 243 通りのうち
  判定できた 141 通りが、幅 5 つで 3 ブラウザーと一致。残りは外側が中身から幅を決める箱などで Unknown。
  単体 `packages/veriss/test/grid-implicit-column-regions.test.mjs`、照合 `e2e/layout-grid-implicit-column-regions.spec.mjs`。
- [x] **I64. 折り返す縦の flex**(`flex-direction: column` と `flex-wrap: wrap`。以前は常に Unknown): 高さが決まらないか、全部の item が収まる高さなら
  折り返しは起きず、`nowrap` と同じ配置になる。min-content の幅は、高さがどうであっても最も広い item の幅(3 ブラウザーで一致)。
  max-content の幅は高さが決まるとブラウザーで違うので Unknown。`align-content` が normal・stretch 以外、`wrap-reverse`、高さに対する % の item も Unknown。
  単体 `packages/veriss/test/flex-wrapping-column.test.mjs`、照合 `e2e/layout-flex-wrapping-column.spec.mjs`。
- [x] **I65. 高さのあるグリッドの `auto` の行と `min-height`**: 行は item の最小の高さ(`min-height` があればその値)から始まり、余りの高さを
  均等に使って中身の高さまで伸びる。以前は常に中身の高さとし、誤った `E_LAYOUT_TRACKS` と位置のずれがあった(グリッド 15・item 11・行 2 の
  330 通りのうち 77 通り。直した後は 0、3 ブラウザーの間に違いはない)。px でない `min-height` は、中身が収まらない範囲だけ Unknown。
  単体 `packages/veriss/test/grid-row-min-height.test.mjs`、照合 `e2e/layout-grid-row-min-height.spec.mjs`。
- [x] **I66. 縦の flex の item の `%` の幅と左右の余白**: `width`・`min-width`・`max-width` の `%` は flex コンテナの内容幅に対する割合で、
  item の余白を引かない。以前は余白を引いた残りに対する割合とし(200px の中の `width: 100%; margin: 0 7px` を 186px)、はみ出しも見逃して
  verified にしていた。item 4・幅 10・余白 7・親 11 の 3080 通りのうち判定できた 1737 個の矩形が 3 ブラウザーと一致。
  単体 `packages/veriss/test/flex-column-percentage-margin.test.mjs`、照合 `e2e/layout-flex-column-percentage-margin.spec.mjs`。
- [x] **I67. `%` の幅を持つフォーム部品と画像の最小幅**(CSS Sizing 3 §5.2.2): 中身から幅を決める列や item への寄与は padding と border の
  合計(と `min-width`)だけで、ブラウザーごとに違う既定の幅は関係しない(以前は常に Unknown)。画像・video・canvas・iframe は `max-width` の `%` でも同じ。
  入力欄(text・search・email・password・tel・url・number)と textarea は純粋な `%` か `min(px, %)` だけで、`calc()`・`max()`・`clamp()`・
  `aspect-ratio` は 3 ブラウザーで違うので Unknown。ほかの種類の input と、グリッドの item の textarea・`overflow` つきの部品も違うので Unknown。
  `src` も `srcset` もない img は代替テキストの箱で、縮まないブラウザーがあるので Unknown。
  既定の見た目の select は WebKit だけ狭いので「最大でもこの幅」とし、もっと広い兄弟があるときだけ決まる(`appearance: none` なら同じ)。
  単体 `packages/veriss/test/percentage-control-minimum.test.mjs`、照合 `e2e/layout-percentage-control-minimum.spec.mjs`。
- [x] **I68. 線を重ねた表(`border-collapse: collapse`)で幅の違う線**: 1 本の線の幅は、そこに接するセル・行・表の枠のうち最も広いもので、
  両側のセルに半分ずつ入る。以前は全部のセルの四辺が同じ幅のときだけ計算し、行の下だけの線(`td { border-bottom }`、`tr { border-bottom }`、
  最後の行だけ線なし)は Unknown だった。線の途中で幅が変わる表、行グループの枠、`solid` 以外、`hidden`、caption や結合セルのある表は Unknown。
  線の幅は行や行グループから継承した値で読み、表示されない行の枠は数えない。2112 通りの 14608 個の矩形が Chromium・Firefox と一致。WebKit は線を px 単位で分けるので 2px まで許す(表は Chromium に合わせて計算する)。
  単体 `packages/veriss/test/border-collapse.test.mjs`、照合 `e2e/layout-border-collapse-lines.spec.mjs`。
- [x] **I69. 表の `display: none` のセル・行・行グループ**: ないものとして表を組む。次のセルがその列に入り、隠した先頭行は列幅を決めない
  (以前は、隠したセルは Unknown、隠した先頭行の列幅は使って誤った verified にしていた)。画面幅で隠すときは、変わる所で範囲を分ける。
  行ごとに残るセルの数が違う表、1 つも残らない行や表、`border-spacing` のある表の隠した行(Firefox だけ間隔が残る)は Unknown。
  表の各部のスタイルは、必ず親の行グループと行から継承して読む(以前は行グループのカスタムプロパティで決めた高さや幅の制限を見落とした)。
  510 通りを幅 3 つで測り、10530 個の矩形が 3 ブラウザーと一致。
  単体 `packages/veriss/test/table-hidden-cells.test.mjs`、照合 `e2e/layout-table-hidden-cells.spec.mjs`。
- [x] **I70. 表のセルの中身**: 普通の block の中身として組む。兄弟や親子の上下の余白は折りたたまれ(セルの外へは出ない)、
  inline-level の箱(ピル、ボタン)は I22・I30 の条件で行に並ぶ。以前は余白を足し合わせて誤った verified にし、inline-level の箱は
  Unknown だった。`vertical-align: baseline` のセルが並ぶ行は、中身が余白も文字もない block だけのときに限り、中身の下端を基準線にする
  (以前は px の高さの箱の余白と文字を見落とした)。アイコンと文字を並べた `inline-flex` は Unknown。
  余白を外へ出さない箱(`container-type`、`align-content`、`contain: content` / `strict`)も見る(表の外の block でも誤っていた)。
  `min-height` のある箱の下の余白は、中身と min-height のどちらが高いかで変わるので Unknown。`tr::before` などの生成された箱も Unknown。
  23 通りの中身 × 揃え方 8 × 隣のセル 5 × 線の有無の 1840 表で、10066 個の矩形が 3 ブラウザーと一致。
  単体 `packages/veriss/test/table-cell-flow.test.mjs`、照合 `e2e/layout-table-cell-flow.spec.mjs`。
- [x] **I71. `::before` / `::after` のセレクターは元の要素で調べる**: 生成された箱は兄弟に含まれず子もないので、`li + li::before`、
  `.x:first-child::before`、`:nth-child()`、`:not(:last-child)`、`:has()`、`:empty` が誤って一致しない(する)ことがあり、
  生成された文字を見落として verified にしていた(108 通りのうち 72)。箱に元の要素(`origin`)を持たせ、なければ例外にする。
  4 種類のページ × 142 のセレクター × before / after の 1136 通りで、生成されるかどうかが 3 ブラウザーと一致。
  単体 `packages/veriss/test/pseudo-element-selectors.test.mjs`、照合 `e2e/layout-pseudo-selectors.spec.mjs`。
- [x] **I72. 要素の入ったセルで決まる列の幅**(管理画面の `.queue-title`(縦に並べた 2 行の文字)と `.status-pill`): 自動レイアウトの表は、
  セルが空・文字だけ・px の箱 1 つのときしか列の幅を計算せず、ほかは「An automatic table column without a px width is sized by its
  content」にしていた。セルの最小・最大の中身幅を、grid の `fr` の最小幅と同じ計算(`frAutoMinimums`)で求めて列の幅に使う。判らない
  中身はセルの名前と理由を付けて Unknown にする。中身 10 通り × 見た目 8 通り(線・外枠・spacing・px の列・% の列・縦の中央・`max-width`)× 幅 100% と auto
  × viewport 9 通りで、判定した矩形(WebKit 6,993 個)が 3 つのブラウザーと一致した。
  **修正**: (1) auto の列が min-content と max-content の間で幅を分ける区間は、WebKit だけ分け方が違う(3 列の文字の表で行数まで変わる)のに、
  `ua` の指定がなくても Chromium の幅で verified にしていた。Unknown にする。伸びる列が 1 つのときと、どの列も最小と最大の比が同じときは
  3 つとも同じなので解く。`ua: 'chromium'` なら今までどおり解く。(2) 最小の幅より狭い範囲を含む viewport では、内部の例外で表全体が Unknown に
  なっていた。% の幅ならその範囲だけを `E_LAYOUT_TRACKS` にする。(3) px で書いた幅が列に必要な幅より狭い表は、ブラウザーでは広がる。% の列の表では
  書いた幅のまま違反にしていた。親は書いた幅で置くので(中央寄せ・flex・`fit-content` で測った)、広げずに Unknown にする。
  (4) `border-collapse` の線の太さが奇数 px で、列ごとに半分ずつの和が整数にならない表(`table{border:1px solid}` だけ、`td{border-right}` など)は、
  WebKit が線を整数 px に分けるので列の最大幅が 0.5px ずれ、余りを最大幅の比で分けるときに(表の幅 ÷ 最大幅の和)倍になる。線 8 通り × 中身 5 通り × 列の幅
  3 通り × 表の幅 7 通りで測り、2 倍までは 1px 以内、それより広いと最大 9.8px。2 倍を超える範囲を Unknown にする(`ua: 'chromium'` を除く)。
  (5) 幅が auto の表に書いた `max-width` を捨てていた。px なら解き、% と `content-box`(WebKit だけ違う)は Unknown にする。
  残り: `content-box` で spacing と border のある表は、WebKit だけ幅が違う(I38)。
  単体 `packages/veriss/test/table-content-columns.test.mjs`、照合 `e2e/layout-table-content-columns.spec.mjs`。

## J. 親子の構造(HTML の内容モデルと ARIA の所有)

一覧と、検査しないものは [content-model.md](content-model.md)。e2e は `e2e/layout-content-model.spec.mjs`(3 ブラウザー)、単体テストは
`packages/veriss/test/content-model.test.mjs`。

- [x] **J1. 表の外の表の部品**(`W_HTML_RESTRUCTURED`、kind `dropped`): `<div>` の中の `<td>`・`<tr>`・`<thead>`・`<caption>` などは、
  解析が開始タグを捨て、要素がなくなる(中の文字は残る)。書いた木(作者が閉じた開始タグの入れ子)と解析した木を、開始タグの位置で
  比べて見つける。表の中、tbody を省いた表、template と svg の中は対照で報告しない。3 ブラウザーの DOM と一致。
- [x] **J2. 同じ種類の中の、終了タグを省ける要素**(`W_HTML_RESTRUCTURED`、kind `auto-closed`): `li` の中の `li`、`dd`/`dt`、`option`、
  `optgroup`、セルの中のセル・行・行グループは、内側の開始タグが外を閉じて兄弟になる。外の要素の終了タグを作者が書いたとき
  だけ報告する(`<li>a<li>b</ul>` のように省いた書き方は正しい HTML)。本当に入れ子のリスト・表は対照。3 ブラウザーの DOM と一致。
- [x] **J3. details の子でない summary**(`W_HTML_SUMMARY_OUTSIDE`): `summary.click()` が details を開くのは子のときだけ(他の内容の
  後ろでも開く)。3 ブラウザーで一致。
- [x] **J4. fieldset の子でない legend**(`W_HTML_LEGEND_OUTSIDE`): 枠の上(fieldset の上端)に描かれるのは子のときだけ。3 ブラウザーで一致。
- [x] **J5. 複数のコントロールを含む label**(`W_HTML_LABEL_EXTRA_CONTROL`): `control.labels` に入るのは最初のラベル付けできる要素
  (hidden の input は除く)か for の指す要素だけ。7 通りで 3 ブラウザーと一致。
- [x] **J6. 内容モデルだけが禁じるもの**(`W_HTML_CONTENT_MODEL`、lint の `strict` だけ): phrasing だけを受ける要素の中の flow の要素、
  header/footer の入れ子、select の外の option、figure の外の figcaption、label の中の label。3 ブラウザーとも書いたとおり保って描く
  (測れる違いがないので recommended に入れない)。仮説「button の中の見出しは見出しでなくなる」は Chromium の a11y tree で外れた。
- [x] **J7. DOM で組み立てた木の、p の中の flow の要素**(`E_HTML_PARAGRAPH_CONTENT`、spec 層): `createElement` で作ると 3 ブラウザーとも
  中に保って描き、同じマークアップを解析し直すと `<p>` の外に出る(hydration で食い違う)。adapter のテンプレートと box tree の入力で報告する。
- [x] **健全さの修正**: コンポーネントの根で親だけが決める指摘(`E_A11Y_LIST`・`E_A11Y_DL`・`E_A11Y_ROLE_PARENT`、根の表の部品・summary・
  legend・option・figcaption)に `atRoot` を付け、component lint は info にする。構造の a11y 規則は配置が Unknown でも木だけで判定する。
  ARIA の必要な所有に `treegrid`・`rowgroup`・`feed` を足した。

## K. CSS Modules

- [x] **K1. モジュールにないクラス**(`E_CSS_MODULE_CLASS`): `styles.x` の `x` がモジュールのクラスにない。bundler は `undefined` を
  返し、要素にそのクラスが付かない。ブラウザーの挙動ではなく bundler の出力の事実なので、ブラウザーでは測っていない。ダッシュを含む
  クラスの camelCase での参照は bundler の設定(`localsConvention`)で変わるので Unknown。単体テストは
  `packages/react-adapter/test/css-modules.test.mjs`。Vue の `<style module>`(`$style.x`)も同じで、Vue の SSR に解析器の
  export を `$style` として渡し、展開した HTML と一致することを `packages/vue-adapter/test/css-modules.test.mjs` で確かめた。
- [x] **K2. モジュールのセレクタと親子関係**: 新しい警告ではない。モジュールのルールを解析に入れ、既存の `W_CSS_SELECTOR_UNMATCHED` /
  `W_CSS_SELECTOR_RELATION` と `E_SCOPE_GLOBAL` / `E_SCOPE_ESCAPE` を、モジュールのファイルと行で報告する。Vue の `<style module>`
  では SFC の行で報告する。
- [x] **K3. tsrx の compiler が消したルール**: 新しい警告ではない。tsrx の compiler は、`<style>` の範囲(それを持つ要素の中の
  要素)のどれにも当たらないルールを `/* (unused) … */` のコメントにして出力から消す。解析にはこのルールが届かないので、
  綴りの間違い(`.tga`)も、`<style>` を持つ要素自身や祖先を書いたセレクタ(`.wrap .tag`)も、これまで報告されなかった。
  veriss-tsrx はそのコメントのセレクタを `W_CSS_SELECTOR_UNMATCHED` として、検査する component の `<style>` の行で報告する。
  同じセレクタが別の `<style>` にもあり、どれが消されたか決まらないときは報告しない。ネストしたルールは親を含めたセレクタ
  (`.tag { .wrap {…} }` なら `.tag .wrap`)で報告する。中のルールがすべて消えて何も残らないルールを、compiler は丸ごと
  `/* (empty) … */` にする。その中で宣言を持つルールを、それぞれ親を含めたセレクタで報告する。宣言を持たないルール
  (`.tag {}`)は、何に当たるかにかかわらず空になるので報告しない。ルールの入れ子と位置は compiler の parser
  (`getStyleElementStylesheet`)で読む。ブラウザーの挙動ではなく compiler の出力の
  事実なので、ブラウザーでは測っていない。`@tsrx/solid` の出力と isle の compiler の出力で、`<style>` を持つ要素に scope の
  クラスが付かず、ルールが当たらないことを確かめた。単体テストは `packages/tsrx-adapter/test/styles.test.mjs`。

## L. コンポーネントの要約(ADR 0031)

- [x] **L1. host の幅の推論**(`inferSummary`、段階 1): 新しい警告ではない。単独で解析したコンポーネントから、根に割り当てる幅
  `h` ごとに verified / violated / Unknown を求める。`h` は根の親の content box(または viewport から host inset を引いた幅)で、
  解析の viewport の幅 `v` に対して `v + c` でなければすべて Unknown(`U_SUMMARY_HOST`)。viewport を読む CSS(`@media`、viewport
  単位、`position: fixed`)は host の幅で置き換えられないので、adapter が host の範囲で置いたか、CSS が viewport を読まないと
  分かるときだけ判定する(`U_SUMMARY_VIEWPORT`)。e2e は `e2e/layout-component-summary.spec.mjs`、単体テストは
  `packages/veriss/test/component-summary.test.mjs` と `packages/adapter-core/test/host-option.test.mjs`。
  測ったこと: 4 例(96px / minmax(0,1fr) / 96px で中央に 16px の箱、同じ行で 16px と 40px の 2 状態、3fr / 7fr で 50px の箱、
  gap 7.5px の 3 列で 33.25px の箱)を、推論した verified の端(248、272、500/3、499/4)の ±1px と端を挟む整数、各区間の 1/4・1/2・3/4 の
  点で、その幅の host に描いた。箱の border box が親の content box から inline 方向にはみ出すのは violated の幅だけで、Chromium・
  Firefox・WebKit で一致した。対照として、verified の端を 1px 内側と外側にずらした予測は、どの例でも標本のどこかで外れた。
- [x] **L2. 親の照合**(`E_LAYOUT_CHILD_HOST`、`U_LAYOUT_CHILD_HOST`、`U_LAYOUT_CHILD_SIZE`、段階 2): 子のタグを、割り当てを埋める
  内在的な大きさのない箱にして、親が割り当てる幅 `a(v)` を子の要約と照合する。e2e は
  `e2e/layout-component-summary-parent.spec.mjs`、単体テストは `packages/veriss/test/component-summary-parent.test.mjs`、
  `packages/adapter-core/test/child-summary.test.mjs`、`packages/tsrx-adapter/test/summaries.test.mjs`。
  測ったこと: 子(verified [248, 1200])を `100px minmax(0,1fr)` gap 8px の親に置くと、反例の viewport 200px と 340px、と 355px で
  子の中の箱が親の content box からはみ出し、356px、357px、800px でははみ出さない(Chromium・Firefox・WebKit)。対照の
  `minmax(248px,1fr)` の親では、同じ幅で子ははみ出さない。展開(veriss-tsrx の値の方言)で violated か Unknown の 7 通りの親は、
  要約でも verified にならない。
- [x] **L3. 場所と children**(`OBLIGATION`、`U_LAYOUT_SLOT_SIZE`、段階 3): `{children}` を大きさのない箱(場所)にし、子を単独で
  検査するときは、場所の幅を義務(info)として出す。場所の幅が中身による(内容で決まる track や flex-basis、shrink-to-fit、場所の
  親が flex、下に書く場合の grid)なら `U_LAYOUT_SLOT_SIZE`。親が渡す markup は、幅 `slot(a(v))` で検査して、指摘を親の行に出す。e2e は
  `e2e/layout-component-summary-slot.spec.mjs`、単体テストは `packages/veriss/test/component-summary-slot.test.mjs`、
  `packages/adapter-core/test/children-slot.test.mjs`、`packages/tsrx-adapter/test/children-slot.test.mjs`、
  `packages/react-adapter/test/children-slot.test.mjs`。
  測ったこと: 場所が `h - 32` の frame を `100px minmax(0,1fr)` gap 8px の親に置き、248px の行を渡すと、指摘は [200, 388)。
  200px、300px、387px で渡した箱が親の content box からはみ出し、388px、389px、800px でははみ出さない(Chromium・Firefox・WebKit)。
  対照の 40px の箱は verified で、同じ幅ではみ出さない。同じ markup を手で展開した source と比べて、展開で violated の 4 通りは
  要約でも violated、場所が grid / inline-block / flex の 3 通りは要約で Unknown になり、verified にしたものはない。
  場所の親が grid のとき(2026-12-23 に変更): 渡した markup は場所の箱の cell に入るので、cell の幅が item によらなければ
  場所の幅はその cell の幅で、渡した markup の根が block flow と同じ幅になる item のときだけ、その幅で検査する。cell の幅が
  item による(`auto` の column、暗黙の column)ところは、engine が場所の箱の幅を要して Unknown にする。根が inline-level、float、
  out of flow、`grid-row` / `grid-column`、`order`、`justify-self`、inline 方向の `margin: auto`、`aspect-ratio` を持てば
  `U_LAYOUT_SLOT_SIZE`(`root.gridItem` に理由)。測ったこと: `80px minmax(0,1fr)` gap 8px の grid の 2 番目の cell と、その
  cell と同じ幅の block に同じ根を描き、300px と 640px で比べた(Chromium・Firefox・WebKit)。差がないと判定する 9 通り(無指定、
  flex、grid、list-item、padding と border、`width: 50%`、`max-width`、左右の margin、`position: relative`)は幅が一致し、
  差として挙げる `grid-column: 1`、`order: -1`、`display: inline-block`、`margin-left: auto` は幅が変わる。
  `aspect-ratio: 4` は、row を auto、30px、300px、`align-items: start` にしても幅が変わらなかったが、測っていない条件があるので
  Unknown のまま残す。body が `minmax(0,1fr)` の grid の frame に 248px の行を渡すと、はみ出す幅は指摘の範囲と一致し、対照の
  40px の箱は verified で、はみ出さない。
  子と場所の箱はカスタム要素(`veriss-child`、`veriss-slot`)で、selector の検査では component の要素に数えない。author の
  規則が箱に当たり、配置を変えうる宣言を持つなら Unknown(`packages/veriss/test/component-summary-placeholder.test.mjs`)。
  要約は根が受け継ぐ値を前提として持ち、親の値が違えば Unknown。Roboto で測る行(nowrap の文字と 100px の箱)は、16px で
  作った要約が親の `font-size: 40px` で verified にならない(同じ markup の展開は violated)。場所の祖先の `font-size: 40px` は
  渡した markup の解析に反映され、violated になる(`packages/adapter-core/test/summary-inherit.test.mjs`)。
- [x] **L4. module のグラフ**(`U_SUMMARY_CYCLE`、段階 4): 新しい幾何の判定ではない。veriss-tsrx が `.tsrx` の import を
  解決し、component のグラフを葉から要約して、子を要約で検査する。循環と、要約を作れない子は、どの幅でも Unknown の要約に
  なり、親で `U_LAYOUT_CHILD_HOST`。単体テストは `packages/tsrx-adapter/test/modules.test.mjs`。測ったこと: 別の module の子を
  持つ親 8 通りを、一つの module にまとめて展開した source と比べ、展開で violated か Unknown のものを verified にしない。
- [x] **L5. block 軸で止まった状態の幅**(新しい code はない、ADR-0031「block 軸」): viewport の高さを与えた検査で、子や場所の
  高さを問うて layout が止まった状態を、高さを切ってもう一度解析し、inline 軸の判定(`E_LAYOUT_CHILD_HOST`、children、幅の
  checks、selector)を取る。block 軸は `U_LAYOUT_CHILD_SIZE`(`axis: 'block'`)のまま。高さで inline 軸が変わりうる形(幅の
  ある scrollbar、`vh` などの長さ、`aspect-ratio`、縦書き、高さを読む query、段組、置換要素と % の高さ)が CSS か markup に
  あれば、高さを切った解析を使わない。単体テストは `packages/adapter-core/test/child-block-axis.test.mjs`。測ったこと: 狭い親
  (高さあり)が `E_LAYOUT_CHILD_HOST` になる。収まる親は子のタグの幅の checks が出て、Unknown は block 軸だけ。対照として、
  `min-height: 50vh` と、幅 15px の scrollbar の profile では幅の checks を出さない(高さなしの解析では出るので、対照は空振り
  でない)。ブラウザーで新しく測る幾何の判定はないので、e2e は足していない。
- [x] **L6. 子の高さ**(新しい code はない、ADR-0031「子の高さ」): 要約が根の高さを host の幅ごとに持ち(`root.block`)、
  親は子の箱にその高さを与えて block 軸を検査する。場所を持つ子は、渡した children の高さの一次関数として持ち、親で合成する。
  単体テストは `packages/veriss/test/component-summary-block.test.mjs`、`packages/adapter-core/test/child-height.test.mjs`、
  `packages/tsrx-adapter/test/modules.test.mjs`。測ったこと(`e2e/layout-component-summary-height.spec.mjs`、Chromium・
  Firefox・WebKit): 幅で折り返す子(300px 未満で 40px、以上で 20px)と、それを children として受ける frame を、親で要約から
  検査した値と、子を展開して描いた値で比べた。後ろの箱の位置と親の高さは 200〜1200px の 7 つの幅で一致し、固定の高さ
  (30px、60px)の溢れは報告した範囲 [200, 300) でだけ起きた。対照の高さ(40px、76px)はどの幅でも溢れない。展開で violated か
  Unknown の親を要約で verified にしない(単体テスト、8 通り)。伸ばした grid の item は Unknown。
- [x] **L7. 子の中身の幅**(新しい code はない、ADR-0031「子の中身の幅」): 要約が根の min-content と max-content を持ち
  (`root.intrinsic`)、親は子の箱にそれを与えて、auto の track、grid の暗黙の列、内容で決まる flex item を検査する。
  単体テストは `packages/adapter-core/test/child-intrinsic.test.mjs`(展開との比較 18 通り、margin を持つ根)、
  `packages/tsrx-adapter/test/modules.test.mjs`。測ったこと(`e2e/layout-component-summary-intrinsic.spec.mjs`、Chromium・
  Firefox・WebKit): 折り返す子(min 150px、max 300px)と固定の列の grid(108px)を、auto の列の grid と flex の親に置き、
  100〜1200px の 13 の幅で、子の幅(列の幅)と溢れを、要約から検査した値と展開して描いた値で比べ、すべて一致した。対照として、
  幅が % の子(要約に中身の幅がない)は両方の親で Unknown のままで、描くと flex の親で溢れる。
- [x] **L8. 要約の accessibility**(`U_A11Y_CHILD`、ADR-0031「accessibility」): 要約の `host` は配置の判定だけにし、幅で
  結果が変わる accessibility の結果(範囲を持つもの)を `accessibility` の欄に host の幅ごとに持つ。親は子に与える幅と場所の
  幅で照合し、子の理由のコードを子のタグの行に出す。子のタグや場所の箱を親が覆う、切る、隠す形は `U_A11Y_CHILD`
  (Unknown)。新しい幾何の判定は足していないので e2e はない。単体テスト `packages/adapter-core/test/child-a11y.test.mjs`
  で展開と比べた: target size の違反が展開と同じ幅(子は [200, 480)、場所に渡した children は [200, 520))で出る。高さの
  ない要約では target size が Unknown として親に届き、配置は verified のまま。固定の header、絶対配置の覆い、自分の
  children を覆う子は、展開で violated のところを Unknown にする。対照として、流れの中の header は両方で verified。
  9 通りの親で、展開に accessibility の違反か Unknown があれば、要約で verified にしない。
  コントラストの前提(`root.paint`、`slots[].paint`)は `packages/adapter-core/test/child-contrast.test.mjs` で展開と比べた:
  親の暗い背景の上の、背景のない暗い文字の子と、親が明るい color を与える color のない子は、展開で violated、要約で
  `U_A11Y_CHILD`。対照として、不透明な背景と color を自分で持つ子は、親の背景と color を変えても両方で verified。3 つの子と
  9 つの親で、展開にコントラストの違反か Unknown があれば要約で verified にしない。場所に渡した children も、暗い枠の中では
  `U_A11Y_CHILD`、何も塗らない枠では出ない。
  置かれる場所の文脈は `packages/adapter-core/test/child-a11y-context.test.mjs` で展開と比べた: 暗い背景の Mid の中の、背景の
  ない暗い文字の孫は、展開で violated、ページで `U_A11Y_CHILD`(対照の背景なしの Mid は verified)。li を根に持つ子は、ul の
  中で展開が verified、要約で違反なし(以前は `E_A11Y_LIST`)。div の中では展開が violated、要約で Unknown。ul、dl、
  role="list" が子のタグの箱だけを持てば `U_A11Y_CHILD`、ほかに p を持てば違反。子自身のコントラストの違反は、ページでも
  `E_A11Y_CONTRAST`。
- [x] **L9. React と Solid の子の要約**(`U_SUMMARY_SCOPE`、`U_REACT_STYLESHEET`、ADR-0031「段階 5 で決めたこと」):
  同じ module の関数と相対 import の component を葉から要約し、子のタグを要約で照合する。親の規則が子の要素に、子の規則が
  渡した children に当たりうる形は `U_SUMMARY_SCOPE`。新しい幾何の判定は足していないので e2e はない。単体テスト
  `packages/react-adapter/test/child-summary.test.mjs` で、同じ markup を親に書いた source と比べた: 子の `min-width: 300px`
  は両方で violated、上限 300px が同じ。8 通りの子と親の CSS で、展開で violated か Unknown のものを要約で verified に
  しない(`main p` のように親の規則が子の要素に当たる形は、展開で violated、要約で `U_SUMMARY_SCOPE`)。`className`、
  `style`、spread を渡すタグは Unknown のまま。`packages/adapter-core/test/child-scope.test.mjs` で、当たる規則と当たらない
  規則(`main span`、combinator のない `p`)を対照として測った。
- [x] **L10. Vue の子の要約と名前つきの slot**(新しい code はない、ADR-0031「段階 5 で決めたこと」の Vue):
  `.vue` の子を要約で照合し、既定と名前つきの slot に渡した markup を、それぞれの場所の幅で照合する。fallthrough の
  あるタグは Unknown(`--compose` で展開)。新しい幾何の判定は足していないので e2e はない。単体テスト
  `packages/vue-adapter/test/child-summary.test.mjs` で展開(`compose: true`)と比べた: header の場所に渡した 300px は
  316px 未満で、既定の場所に渡したものは 400px 未満で violated(子の padding 8px と 50px)、展開でも violated。8 通りの
  子と親で、展開で violated か Unknown のものを要約で verified にしない。親の `.p section` は `U_SUMMARY_SCOPE`、子の
  plain な `<style>` が親の要素を広げる形は violated。core の名前つきの slot は
  `packages/adapter-core/test/named-slots.test.mjs`。
- [x] **L11. Svelte の子の要約**(新しい code はない、ADR-0031「段階 5 で決めたこと」の Svelte): `.svelte` の子を要約で
  照合し、`{@render name()}`、`<slot>` を名前つきの場所として、`{#snippet}` と `slot="x"` で渡した markup をその幅で照合する。
  新しい幾何の判定は足していないので e2e はない。単体テスト `packages/svelte-adapter/test/child-summary.test.mjs` で同じ
  markup を親に書いた source と比べた: header の snippet の 300px は 316px 未満、既定の場所は 400px 未満で violated。6 通りの
  子の CSS と渡し方(`:global` の規則を含む)で、展開で violated か Unknown のものを要約で verified にしない。親の scoped な
  `section` は子に当たらず(対照)、`.p :global(section)` は `U_SUMMARY_SCOPE`。属性で渡す snippet、`--custom` の属性、fallback
  のある `<slot>` は Unknown。

## 済み(このチェックリストを作る前に済んだもの)

- [x] easing の行き過ぎ(cubic-bezier、`linear()`)の極値でのシフト検査と CLS の上限、終わりの戻り、relative のオフセット、
  複数のアニメーションの並び、同じ区間で一緒に動くプロパティ、`rem` の補間
- [x] `@property`、`@scope`(`to` を含む)、入れ子の CSS、`@supports`(表)、`@starting-style`(描画だけ)、`@namespace`
  (接頭辞付きと、SVG のないページの XHTML)、`@counter-style`、`@font-palette-values`、`@charset`、`@page`、`@view-transition`
- [x] `translate`・`rotate`・`scale` のプロパティ、回転角の `turn`・`grad`・`rad`
- [x] `W_CSS_IMPORT_IGNORED`、`W_CSS_KEYFRAME_IMPORTANT`、`W_CSS_FONT_NO_GENERIC`、inline の箱の `transform`

- **初期表示の CSS と実行時の CLS の照合** (`e2e/layout-runtime-shifts.spec.mjs`):
  ホバーで高さが 80px から 100px になるバナーと、最初から 100px を予約した対照を描く。
  後続要素の開始位置を比較し、Layout Instability API のある環境では動いた要素、矩形差、
  CSS の候補行、ゼロ予算の成否も照合する。
- **ホバーのシフト予測と Layout Instability API の照合** (`tools/shift-eval/`、`e2e/layout-shift-eval.spec.mjs`、
  skill `.claude/skills/evaluating-shift-predictions`):
  5 種のコンテナ(block、flex の column・row・wrap、grid)と 8 種のホバー効果(transform・outline・背景の対照 3 種を含む)を生成する。
  Chromium で動いた要素(transform を外した矩形)と hadRecentInput のない layout-shift の値を測り、`E_LAYOUT_HOVER_SHIFT` の箱と
  `scoreBound` と比べる。seed 1〜3 の各 200 例(計 600 例)で、予測外の移動や上限超えはなかった。
  測って判ったこと:
  - 縮む flex item のように小数位置の箱では、Chromium の値が正確な有理数の面積より大きい
    (seed 1 #87: 実測 0.00082465、旧上限 0.00082324)。外接する整数ピクセルの矩形で計算すると実測と一致した。
    そのため上限は矩形を整数ピクセルに広げ、LayoutUnit(1/64px)に乗らない移動には 1/64px を足す。
  - Chromium の `el.matches(':hover')` は `:hover` の規則が効いている間も false を返す。ホバーが保たれているかは、
    カスタムプロパティで判定する。
  - ポインターの下から箱が動くとホバーが外れ、変化が 1 回ではなくなる。こうした例は比較しない(`unstable`)。
- **アニメーションのシフト予測と CLS の照合** (`tools/shift-eval/` の `--kind animation`):
  6 種のプロパティ(transform と opacity は対照)、4 種のキーフレームの形、6 種の easing、count(1、2、2.5、infinite)、
  direction、fill、delay、後続の箱の数を生成する。Chromium で読み込みから動いている間の layout-shift を測り、最大の
  session window と `E_LAYOUT_ANIMATION_SHIFT` の箱と `scoreBound.window` を比べる。動いた箱は sources から読む。
  sources は最大 5 ノードなので、予測外の移動は見つけられるが、予測した箱が動かなかったことは示せない。
  修正前の engine では、seed 1 の 200 例のうち 15 例が unsound だった。修正後は seed 1〜4 の計 800 例で 0 例。
  - margin のキーフレームでは、後ろの箱も動く(sources に出る)。engine は、その箱自身だけを報告して上限を出していなかった。
    いまは配置し直すので、後ろの箱と上限が出る。
  - 1 イテレーションに 2 回跳ぶ `steps(2, jump-none)` で、後ろの箱が 1 つのとき、最大の window に入った跳びは
    1 秒で 10 回、1.25 秒で 9 回だった。旧上限はそれぞれ 9 回分と 7 回分しかなかった。window はイテレーションの途中から
    始まり、フレームの時刻の揺らぎでさらに 1 回入る。そのため各部分を `floor(5 / duration) + 2` 回まで数える。
    小数の count は丸ごと数える。
  - `animation` の shorthand に数式の関数(`calc(1s)` など)があると、以前は時間として読まずに捨てていた。duration なら
    アニメーションが無いことになり(verified)、delay なら開始時の跳びが上限から抜けていた。いまは `U_LAYOUT_CSS`。
    longhand の `animation-delay: calc(…)` は正の delay として数える。
- **クリティカル CSS と CLS の差分 fuzz** (`e2e/layout-fuzz-critical-shifts.spec.mjs`):
  SVG 内部と参照先の塗り、名前付きレイヤーを最初に宣言する位置、media query 内で宣言済みレイヤーを再利用したときの fold、
  フォーカス・アニメーションを含む 10 種の操作を 3 ブラウザーで照合。生成条件・観測データ・再現方法は [critical-css.md](critical-css.md#差分-fuzz-のコーパス)。
  固定回帰 (`e2e/layout-critical-css.spec.mjs`) では、図形を持つ SVG とコメントのみの SVG の直後で、
  `:empty` によって背景と高さが切り替わる要素の画素と位置を照合する。
- **画面外の描画とクリティカル CSS** (`e2e/layout-fuzz-critical-shifts.spec.mjs` の `ink`):
  12 種の効果と 5 種の適用条件を生成し、3 ブラウザーで元の CSS・抽出後・描画効果を無効にした対照を比較する。
  `e2e/layout-critical-css.spec.mjs` では SVG の子に指定した `filter="url(#f)"` の影が初期画面に届く場合も照合する。
- **SPA スケルトンによるレイアウトの予約** (`e2e/layout-spa-skeleton.spec.mjs`):
  遅延描画の前後で初期画面の矩形と後続要素の位置を3ブラウザーで照合。Chromium で空の outlet から挿入する対照とスケルトンから差し替える場合の CLS を比較する。
  子の上下マージンが outlet の外に相殺される場合は `unknown`。3 ブラウザーで親の矩形だけを予約した対照では、20px と 40px の外側余白が消え、フッターが 60px ずれることを照合する。
  `:has()` がヘッダーの高さを切り替えてフッターが 40px 動く対照と、カスタム要素が `aria-busy` の変更中に別ルートを適用するケースも照合する。
  配信用 JSON を復元し、3列×4行の矩形、メディアクエリの境界と範囲外での予約高を3ブラウザーで照合する。

- **インラインSVGの描画境界とアクセシビリティ**（`e2e/layout-inline-svg.spec.mjs`）。
  viewBoxまたは指定したユーザー座標の矩形に対して、線幅を含むrect・circle・ellipse・line、単純なパス、グループの平行移動を検査する。
  外側のSVGの自動クリップで欠ける絵も検出する。内部に完全に収まる矩形clipPathは境界の根拠にできる。
  ブラウザーでは47図形（固定seedの40例を含む）の実際の画素、名前を持つ画像と無名画像、aria-hidden内のTab移動を照合する。
  複雑な描画、スタイル、参照、操作部のセマンティクスは該当項目をUnknownにする。

## CSS の版間比較

- [x] `veriss diff` は指定 ID のボーダーボックスの表示有無・位置・寸法を固定高さの全幅で比較する。[サンプル](layout-diff.md) で 399・400・407・408・430px のボタン位置とツールバーからのはみ出しをブラウザーと照合。単体テストで式の交点、小数幅だけの差、明示的に隠れた祖先、未計測の幾何を区別する。
