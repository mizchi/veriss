# CSS ベースライン(Chromium・Firefox・WebKit)

静的な検査は、ブラウザーの既定の振る舞い(UA のスタイル、既定値、レイアウトのアルゴリズム)を前提にしています。今の前提は Chromium で測ったものです。Firefox と WebKit も検査の対象にするには、どの前提をブラウザーごとに持つ必要があるかを、2 つの方法で測りました。

- **ベースラインの測定**(`tools/css-baseline.mjs`): 前提にしている UA の値と挙動を 42 項目、3 つのブラウザーで同じページを開いて測ります。結果は `evals/results/css-baseline/baseline.md` と `baseline.json`(Linux)、`evals/results/css-baseline-macos/`(macOS、53 項目)。
- **e2e の 3 ブラウザー化**(`playwright.layout.config.mjs` の `chromium` / `firefox` / `webkit` の project): Chromium と照合するために書いたレイアウトの e2e を、Firefox と WebKit でも流します。合わないテストは `e2e/support/browser-baseline.mjs` に、理由と分類を付けて載せています。

測ったブラウザーは Chromium 153、Firefox 157、WebKit 27.2(いずれも Playwright 1.64.1、Linux、headless)です。フォームの部品の値は、macOS 26 でも測りました(Chromium 156、Firefox 157、WebKit 27.2、Playwright 1.64.1、headless。下の「プラットフォームの違い」)。

```bash
node tools/css-baseline.mjs
```

```bash
npx playwright test -c playwright.layout.config.mjs --project firefox
```

## 結果の要約

e2e(Chromium で 390 件)のうち、Firefox で 34 件、WebKit で 43 件が Chromium と合いませんでした。

| 分類 | Firefox | WebKit | 内容 | ベースラインに要るもの |
|---|---|---|---|---|
| 照合の手段がない | 14 | 16 | レイアウトシフトの照合に使う Layout Instability API(`layout-shift`)、forced colors のエミュレーション。どちらも Chromium にしかない | なし(CSS の差ではない。そのブラウザーでは skip) |
| テキスト | 12 | 8 | 改行の位置(UAX #14 の実装、日本語の句読点の前後)、字形の幅(letter-spacing、ヘブライ語)、長い語のはみ出し | ブラウザーごとの改行の規則と、shaping の差の上限 |
| 表 | 4 | 14 | rowspan のセルが行を伸ばす配り方、自動レイアウトの表の列幅、固定レイアウトの表の幅 | 表のアルゴリズムをブラウザーごとに(仕様が決めていない部分) |
| フォームの部品 | (下の表) | (下の表) | フォント、padding、大きさ、色 | UA スタイルの値をブラウザーごとに |
| canvas の色 | 1 | 1 | dark の preference での canvas と canvastext。Chromium は #121212 の上に黒い文字 | 既定の色の仮定をブラウザーごとに |
| システムカラー | 0 | 1 | ボタンの ButtonFace(WebKit は #c0c0c0) | ButtonFace / ButtonText をブラウザーごとに |
| レイアウトの丸め | 0 | 2 | WebKit は位置を 1/64px に丸める(3 等分の位置がずれる) | 丸めの単位と規則 |
| grid | 0 | 1 | size containment の grid item と auto の行の高さ | 調査が要る(実装差か仕様の解釈か) |

照合の手段がないものを除くと、Firefox で 20 件、WebKit で 27 件が、ブラウザーの CSS の振る舞いの差です。

この測定のあとに足した `word-break: break-all` の改行(`e2e/layout-word-break.spec.mjs`)も、Chromium の組の表です。145 文字の全組(21,025 組)を
測ると、Firefox は Chromium が切る 1,034 組で切らず(行が増えうる。e2e は baseline に載せた)、26 組で余分に切る。WebKit は約物の前後を
中心に 3,068 組で余分に切り、83 組で切らない(e2e の文では Chromium 以上の行数に収まったが、一般には保証されない)。

## UA の既定値(ベースラインの測定から)

42 項目のうち 18 項目で、ブラウザーの値が違いました。違ったのは、ほぼすべてフォームの部品です。

| 項目 | エンジンの前提(Chromium) | Firefox | WebKit |
|---|---|---|---|
| ボタン・入力欄・select のフォント | Arial 13.33px | sans-serif 13.33px | 16px(-webkit-standard) |
| ボタンの padding | 1px 6px | 1px 4px | 2px 6px |
| textarea のフォント | monospace 13.33px | monospace 12px | 16px |
| チェックボックスの大きさと margin | 13 × 13、3px 3px 3px 4px | 14 × 14、同じ | 12 × 12、3px 2px |
| radio の margin | 3px 3px 0 5px | 同じ | 3px 2px |
| text の入力欄の既定の大きさ | 185 × 21 | 202 × 22 | 213 × 26 |
| text の入力欄の padding-left | 2px | 2px | 1px |
| range の大きさ | 129 × 16 | 160 × 20 | 129 × 20 |
| select の padding-left と border | 0、1px | 4px、2px | 0、1px |
| placeholder の色 | rgb(117, 117, 117) | 黒の 54% | rgb(169, 169, 169) |
| フォーカスの枠の太さ | 1px | 1px | 3px |
| 既定のフォント名 | "Times New Roman" | serif | -webkit-standard |

見出しの大きさ(h1 32px、h3 18.72px)と small の大きさ(13.33px)は、小数の丸めだけが違います(18.72 / 18.7188 / 18.719999)。

違わなかったもの(今の前提がそのまま使える):

- body・p・ul・dd の余白、見出しと th の太さ、表の border-spacing、fieldset の余白、details と summary の display、閉じた dialog、svg の既定の大きさ(300 × 150)、Roboto 16px の line-height normal(19px)。
- 今回の作業で Chromium で測って入れた挙動: sticky・backdrop-filter・will-change が重なりの文脈になること、backdrop-filter と will-change: transform が fixed の子孫を閉じ込めること(will-change: opacity は閉じ込めない)、`minmax(0, 1fr)` の grid の min-content が 0 であること、flex item のボタンの `min-width` が auto であること。

## UA profile(初期条件)

フォームの部品の UA スタイルは、レイアウトのオプション `ua` で選びます(`packages/veriss/src/layout/ua-profile.mjs`)。

- `ua: 'chromium' | 'firefox' | 'webkit'`: プラットフォームに依らない profile。ボタン・文字入力欄・数値の入力欄・textarea・select の padding と border、チェックボックスと radio の margin、range の margin、ボタンの色、コントロールのフォント。Linux と macOS で値が違うものは持たない(`'ua'`、不明)ので、それに依る配置は Unknown になる(下の「プラットフォームの違い」)。
- `ua: 'webkit-linux' | 'webkit-macos' | 'firefox-linux' | 'firefox-macos'`: 1 つのプラットフォームで測った値の profile。Chromium は両方で同じ値だったので `chromium` だけ。
- `ua: { base: 'webkit-macos', button: { padding: ['0px', '10px', '0px', '10px'] } }`: profile の一部を置き換えた初期条件(社内の基準のブラウザー、独自の UA の想定など)。
- 省略したとき: これまでどおり。ボタンと range は Chromium の値、ほかの部品の UA の padding・border・margin は Unknown。

`ua` を指定すると、作者が padding と border を書いていない入力欄も、その profile の値で解析できます。各ブラウザーで、何も指定していない部品(content-box の入力欄と textarea、ボタン、チェックボックスと radio の margin)の位置と大きさが、そのブラウザーとプラットフォームの profile のモデルと一致すること、プラットフォームに依らない profile がどちらかのプラットフォームの profile と食い違う配置を決めない(Unknown にする)ことを確かめました(`e2e/layout-ua-profiles.spec.mjs`。`process.platform` で macOS なら `*-macos`、Linux なら `*-linux` を使う)。CLI では `css-lint --ua webkit-macos`。

### プラットフォームの違い

macOS で `tools/css-baseline.mjs` を流し、Linux の値と比べました(`computed style` の値)。

| 項目 | WebKit・Linux(`webkit-linux`) | WebKit・macOS(`webkit-macos`) | `webkit` |
|---|---|---|---|
| 文字の入力欄の padding | 1px | 2px 5px | 不明 |
| 数値の入力欄の padding | 1px | 2px 2px 2px 5px(spin button の側が 2px) | 不明 |
| textarea の padding | 2px | 2px 5px | 上下 2px、左右は不明 |
| ボタンの padding | 2px 6px 3px | 0 6px 1px | 左右 6px、上下は不明 |
| ボタンの文字の色 | rgba(0, 0, 0, 0.8) | rgba(0, 0, 0, 0.847) | 不明 |
| コントロールのフォント | -webkit-standard 16px | system-ui 11px | 不明 |
| 入力欄・textarea・select・ボタンの border、select の padding、チェックボックスと radio の margin と大きさ、range の margin、placeholder の色、フォーカスの枠 | 同じ | 同じ | 同じ値 |

macOS の WebKit の文字の入力欄・数値・textarea の padding は、コントロールのフォントの大きさで変わります(`floor(大きさ / 4)` `floor(大きさ / 2)`: 11px で 2px 5px、12px で 3px 6px、14px で 3px 7px、16px で 4px 8px、20px で 5px 10px、30px で 7px 15px。数値の欄の spin button の側は `floor(大きさ / 4)`)。`appearance: none` では 1px(textarea 2px)、ボタンは 2px 6px 3px になり、ほかの `appearance`(`textfield`、`button`、`textarea`、`menulist-button`)では変わりません。Linux の WebKit と、macOS の Chromium・Firefox では、フォントの大きさでも `appearance` でも変わりません(macOS で 11-30px と `appearance: none` を測った)。そこで `webkit-macos` は、作者がフォントの大きさか `appearance: none` を書いた欄とボタンの、作者が書いていない側の padding を不明にします(式は 8 つの大きさで合ったが、解析の段階でフォントの大きさが px に決まっていないので、使っていない)。

Firefox は、コントロールのフォントだけが違いました(Linux sans-serif、macOS -apple-system。textarea の大きさ 12px と 13px)。解析はコントロールのフォントを使わない(`font: inherit` などを書くまで測らない)ので、配置は変わりません。Chromium は profile のすべての値が同じでした(既定のフォント名は Linux "Times New Roman"、macOS Times)。

この違いが見つかったきっかけ: vlmkit の `check reset` が macOS で、`webkit × none` の 107px の列の textarea を「収まる」と読んだ veriss の判定が、macOS の WebKit で 5px はみ出すことを示した(Linux の値 2px では 106px、macOS の 5px では 112px)。いまは `webkit` では Unknown(`U_LAYOUT_BROWSER`、両方の値を名指す)、`webkit-linux` では verified、`webkit-macos` では violated です。

## 最小の CSS Reset の提案

`suggestReset({ browsers, target })`(`css-lint --suggest-reset chromium,firefox,webkit`)は、選んだブラウザーの profile のうち、値が違うものだけを打ち消す reset を返します。

- 最近の reset の書き方に合わせる: `font: inherit`(Josh Comeau、Andy Bell の reset と同じ)、チェックボックスと radio の `margin: 0`、論理プロパティ(`padding-block` / `padding-inline`)、`:where()` で詳細度を足さない。
- 値が同じものには規則を出さない。Chromium と Firefox だけなら、チェックボックスの margin と入力欄の padding の規則は出ない。プラットフォームで違う値(`webkit` の入力欄の padding など)は、違うものとして規則を出す(`webkit` 1 つでも)。
- `target` に、規則に要る値を知らない profile(`webkit`)は使えない(`webkit-linux` か `webkit-macos` を選ぶ)。
- どれか 1 つの値に決めなければならないもの(padding、チェックボックスの大きさ)は、`target` の値に合わせる。既定は検査の基準の Chromium なので、reset を当てれば `ua: 'chromium'` の解析がどのブラウザーにも当てはまる。
- デザインで決めるもの(ボタンの色、フォーカスの枠、ページのフォント、入力欄と range の既定の大きさ)は reset に入れず、注記として返す。

3 つのブラウザーに対する提案:

```css
/* The smallest reset for chromium, firefox, webkit (values kept from chromium where one has to be picked). */

/* the control font differs (chromium Arial 13.3333px, firefox differs by platform, webkit differs by platform; textarea chromium monospace 13.3333px, firefox differs by platform, webkit differs by platform); inheriting the page font also lets its text be measured */
:where(button, input, select, textarea) {
  font: inherit;
  letter-spacing: inherit;
  word-spacing: inherit;
}

/* the UA margins differ (checkbox chromium 3px 3px 3px 4px, firefox 3px 3px 3px 4px, webkit 3px 2px; radio chromium 3px 3px 0px 5px, firefox 3px 3px 0px 5px, webkit 3px 2px) */
/* the default size differs (chromium 13px, firefox 14px, webkit 12px) */
:where(input[type="checkbox"], input[type="radio"]) {
  margin: 0;
  inline-size: 13px;
  block-size: 13px;
}

/* the button padding differs (chromium 1px 6px, firefox 1px 4px, webkit differs by platform) */
:where(button, input[type="button"], input[type="submit"], input[type="reset"]) {
  padding-block: 1px;
  padding-inline: 6px;
}

/* the text field padding differs (chromium 1px 2px, firefox 1px 2px, webkit differs by platform) */
:where(input:not([type]), input[type="text"], input[type="email"], input[type="search"], input[type="password"], input[type="tel"], input[type="url"], input[type="number"]) {
  padding-block: 1px;
  padding-inline: 2px;
}

/* the textarea padding differs (chromium 2px, firefox 2px, webkit differs by platform) */
/* the textarea border differs (chromium 1px, firefox 2px, webkit 1px) */
:where(textarea) {
  padding-block: 2px;
  padding-inline: 2px;
  border-width: 1px;
}

/* the select padding differs (chromium 0px, firefox 1px 4px, webkit 0px) */
/* the select border differs (chromium 1px, firefox 2px, webkit 1px) */
:where(select) {
  padding-block: 0px;
  padding-inline: 0px;
  border-width: 1px;
}

/* the placeholder color differs (chromium rgb(117, 117, 117), firefox rgba(0, 0, 0, 0.54), webkit rgb(169, 169, 169)) */
::placeholder {
  color: rgb(117, 117, 117);
  opacity: 1;
}

/* Not in the reset (decide them in your design):
 * - button colors differ (chromium #000000 on #efefef, firefox #000000 on rgb(233, 233, 237), webkit differs by platform): set background-color and color on your buttons
 * - the default font differs (Chromium "Times New Roman" on Linux and Times on macOS, Firefox serif, WebKit -webkit-standard): set font-family on html (the controls inherit it with this reset)
 * - a field's default width (its size attribute) and a range's default size come from the font and the browser: give them an inline-size (and block-size)
 * - the focus ring width differs (chromium 1px, firefox 1px, webkit 3px): give :focus-visible an outline of your own
 */
```

確かめ方(Linux で、textarea の padding の規則を足す前の reset で測った。この規則は macOS の WebKit の 2px 5px のために加わった): この reset を当てて 3 つのブラウザーでベースラインを測り直すと(`node tools/css-baseline.mjs --reset reset.css`)、違う項目は 25 から 13 に減り、profile の値はボタンの色を除いてすべて揃いました。残った 13 項目は、ページの既定のフォント(名前の違いと、それによるボタンの幅)、見出しの大きさの丸め、入力欄と range の既定の大きさ、ボタンの色、フォーカスの枠で、どれも注記に挙げたものです。また、reset を当てた何も指定していない部品は、3 つのブラウザーとも `ua: 'chromium'` のモデルどおりの位置と大きさになりました(`e2e/layout-ua-profiles.spec.mjs`、33 件)。

## reset のスタイルシートごとの初期条件

UA の profile と、作者が先に読み込む reset(7 つ)の組ごとに解析する `analyzeResetMatrix` と、各 reset を 3 ブラウザーで描いて照合した結果は [UA × reset の行列](reset-matrix.md) にあります。

## 検査をほかのブラウザーに広げるには

1. (対応済み)**UA スタイルの値をブラウザーごとに持つ**: `ua` オプションの profile。
2. **既定の色をブラウザーごとに持つ**: canvas と canvastext(dark の preference)、ButtonFace / ButtonText。
3. (対応済み)**表と改行は Unknown にする**: `ua` の profile が Chromium 以外(`firefox`、`webkit`、それらを `base` にした上書き)のとき、次の解析は `U_LAYOUT_BROWSER` の Unknown になる(Chromium の判定を流用して成功にしない)。
   - 表(`<table>`): rowspan の行の伸ばし方、自動レイアウトの列幅、WebKit の固定レイアウトの表の幅が違う。自動レイアウトの % の列は、Firefox は Chromium と一致する。WebKit は、auto の列が min-content と max-content の間で幅を分ける区間と、content-box で border-spacing のある表の幅だけ違う(列の組 7 通り × 表の幅 3 通り × spacing 2 通り × box-sizing 2 通り × viewport 6 通りで計測)。WebKit(Playwright 27.2)は、横の border を持つ表(`display: table` の箱も)が行の flex item のとき、最初のレイアウト(読み込み直後)では flex の大きさより border の分(`border-left + border-right`、collapse なら半分)だけ広く置き、その後のレイアウト(幅の変更など)では flex の大きさに戻す。結果がページの履歴で変わるので、`ua: 'webkit'` では理由を付けて Unknown にする。Chromium と Firefox は常に flex の大きさで置く。li を `display: block` にするか、border を `outline` や inset の `box-shadow` で描けば 3 つとも一致する(`min-width: 0` では一致しない)。
   - 折り返すテキスト(行のプロファイル): 改行の位置(UAX #14、日本語の約物)が違う。
   - 行の中の inline 要素の位置(`textMetrics.inline`)。
   - letter-spacing / word-spacing のあるテキスト、右から左に書くテキスト(`direction: rtl`、ヘブライ文字・アラビア文字)。
   - 全角の約物を含むテキスト: Chromium は行末の閉じ括弧・句点を半角に詰める(text-spacing-trim)が、Firefox と WebKit は詰めない(「日本語のテキスト幅検査。」は Chromium で 191.6px 以内、Firefox 192px、WebKit 192.02px)。

   1 行の左から右へ書くテキスト(字間の指定なし)は、WebKit では字形の幅の合計が Chromium と同じなので、そのまま解析する(`e2e/layout-ua-profiles.spec.mjs` のボタンのラベル)。
   Firefox は字形ごとに幅を丸める(フォントの単位の整数、次に 1/60px)ので、長い行は Chromium の上界より広くなりうる(Roboto 12px の 73 文字で 0.15px)。
   `firefox` では、text 契約に測っておいた Firefox の幅(`textMetrics.engines.firefox`)を使い、それがない契約(CJK を含むテキスト、古い契約)は Unknown にする
   ([ADR-0010](adr/0010-font-derived-text-metrics.md)「Firefox の丸め」)。
4. **丸め**: WebKit の 1/64px への丸めは、許容誤差の側で扱えるか確かめる。

差の中身を見るときは `BASELINE_OFF=1` を付けて e2e を流すと、一覧の項目も普通のテストとして失敗を報告します。

`e2e/support/browser-baseline.mjs` の項目は、差がある限り「失敗することを確かめるテスト」(`test.fail`)として流れます。ブラウザーの更新やエンジンの対応で差がなくなると、そのテストが失敗として報告されるので、一覧から外せます。
