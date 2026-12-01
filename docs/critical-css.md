# クリティカル CSS の抽出(`veriss/critical`)

ページのファーストビュー(読み込んだ直後、スクロールしていない画面)の表示に要る CSS の規則だけを抜き出す。対象の画面は、
一般的なスマートフォンと PC の範囲のすべての大きさ(`firstViewProfiles`)。

| profile | 幅 | 高さ | スクロールバー |
|---|---|---|---|
| smartphone | 320〜430px | 568〜932px | overlay(幅 0) |
| pc | 1263〜1920px | 720〜1080px | overlay。通常のスクロールバー(15px・17px)は、幅の範囲を 17px 下げて含める。CSS が `vw` などの viewport の単位を使うときは、通常のスクロールバーそのものを解析に入れる(`vw` はスクロールバーを含む) |

```js
import {extractCriticalCSS} from 'veriss/critical';
const {css, rest, elements, profiles} = extractCriticalCSS(html, {css: stylesheet});
// css: ファーストビューの規則(元の順番、元の @media などの中)。rest: それ以外(後から読み込む)
```

## 文字

フォントのファイルを渡すと(`textMetrics`: `loadTextMetrics` の結果、`fonts`: family 名とファイル)、中身が文字だけの要素(text leaf)を、
計算されたフォントで測って、その文字が要る大きさで配置する(1 回目の解析で各文のフォントを報告させ、2 回目に測った契約で配置する)。

```js
import {loadTextMetrics} from 'veriss/text/node';
const fonts = {Roboto: {file: 'fonts/Roboto.ttf'}};
const r = extractCriticalCSS(html, {css, textMetrics: await loadTextMetrics({fonts}), fonts});
```

- **自由な文字列**(`data-text-free`、長さの上限だけを書いた `data-text-max-length`、adapter が式の値を表す `…`)は、どんな長さにもなりうる。
  いくらでも伸びうるとし、配置は空(0 × 0)、つまり最も小さい場合で行う。ふつうの block の流れでは、文が長くなると後ろの要素は
  下に押されるだけなので、「ファーストビューに入りうるか」は最も小さい場合で決まる
- 中身を中央や下に寄せる block コンテナ(`align-content` が start 系以外)では、文が長くなると前の要素が上に動くので、ふつうの block の
  流れとして扱わない(中身は残す)
- 測れない文(フォントのファイルがない family、`font-style: italic`・`letter-spacing` など測り方が扱わない書き方)は契約を付けず、
  その profile は Unknown のまま(すべて残す)
- 文字と子の要素が混ざった要素(`<p>text <a>link</a></p>`)はまだ測らない(Unknown)

## 何を残すか

ファーストビューを元の CSS と同じに描けることを優先し、**外してよいと示せなかったものはすべて残す**。

- 要素 E を残すのは、次のどれかのとき
  - ある profile のある画面の大きさで、E の border box の上端が画面の高さ以下になりうる(engine の配置の式の、領域の頂点で判定。
    上端は幅と高さのアフィン式なので、凸な領域での最小は頂点にある)
  - その profile の解析が Unknown(配置が決まらない。例: 測っていない文字、扱わない CSS)。その profile ではすべて残す
  - E に配置された箱がない(`display: none`・inline の要素・解析しなかった箱)。隠す規則そのものがファーストビューに要る
  - E か祖先が、ふつうの block の流れ(`display: block`・`flow-root`・`list-item`、`position: static`・`relative`、float なし)にない。
    flex や grid の項目は、兄弟の大きさで上の項目の大きさや位置が変わる。絶対配置や float の箱は、中身で幅が変わる
  - 祖先が、要素の高さで大きさの変わる背景(画像・グラデーション・mask・border-image)を描く。下の要素で高さが変わると、
    ファーストビューの色が変わる
- `box-shadow`・`text-shadow`・`outline`・`filter` で border box の外まで描く可能性があるときは、
  描画元の部分木と、そこまでの文書順で先行する箱を残す。たとえば画面の 7px 下にある要素の上向きの影は初期画面に届く。
  影の手前にある余白や、影の形を決める子要素の規則も必要になる。影の距離、クリップ、media 条件、カスケードでの打ち消しは
  この判定では絞り込まない。対象が特定できないキーフレームなどでは全体を残す。`none` や全層がリテラルの `inset` の box-shadow はこの保持を追加しない。
- 残した要素の祖先も残す
- 規則は丸ごと残すか外すか。どれかのセレクタが残した要素に当たりうるなら残す(`:hover` などの状態や擬似要素は、当たるものとして
  数える)。解析が読めないセレクタと、入れ子の CSS は残す
- `@media`・`@supports`・`@container`・`@layer {…}` は中身ごとに分ける。中身が空でも名前付きレイヤーのブロックは順序を定めるので残す。`@font-face`・`@keyframes`・`@property`
  などのほかの at-rule は残す

## 確かめたこと

- `packages/veriss/test/critical.test.mjs`: 外れる規則と残る規則、Unknown・flex・グラデーション・隠れたメニュー・読めないセレクタ・
  `vw` で残すこと
- `e2e/layout-critical-css.spec.mjs`: 文字のない 3 つのページと、フォントで測る文のページ・自由な文のページ(空・短い・長い文に差し替えて描く)を、スマートフォンと PC の 8 つの大きさで、すべての CSS と抜き出した CSS だけで描き、
  Chromium・Firefox・WebKit で、ファーストビューに入る要素の箱と、画面の画素が同じ。どのページでも規則が外れる(空振りでない)。
  抜き出した CSS からファーストビューの規則を 1 つ消すと、画素が変わる

## 限界

- engine の配置が Unknown になるページ(フォントのファイルのない文、文字と要素が混ざった段落、`%` の padding など)では何も外れない(健全だが役に立たない)
- 規則の単位で残すので、ファーストビューの要素と画面の外の要素が同じ規則を使えば、その規則は残る
- `prefers-color-scheme` などの好み・印刷は、元の @media のまま残す(画面の大きさだけで判定する)

## 初期表示の規則から CLS の修正箇所をたどる

ビルド時に `explain: true` を渡すと、`criticalPath.rules` に、残した規則が元の CSS の順番で入る。
`line` と `column` は入力した CSS の 1 始まりの位置、`context` は外側から順に並べた
`@media` などの条件、`paths` は規則が一致しうる初期表示の要素(`elements[].path`)。
状態・条件・カスケードを経た勝者だけに絞ってはいない。入れ子の CSS、解釈できないセレクタ、
`@font-face` など、個々の要素に帰属させずに保持した規則は `paths: null` になる。

たとえば、ホバーでバナーが伸び、その下の記事が押されるページを調べたいとする。

```html
<div class="banner"></div>
<article id="story" data-noshift="story"></article>
```

```css
.banner { height: 80px; background: navy }
.banner:hover { height: 100px; background: blue }
#story { height: 1200px; background: gray }
```

```js
// ビルド時。html はページ全体、stylesheet はそのページの CSS。
const {css, criticalPath} = extractCriticalCSS(html, {css: stylesheet, explain: true});
```

`css` を初期表示に使い、開発・テスト時に `criticalPath` を JSON としてブラウザーに渡す。
`veriss/runtime` はブラウザーの観測だけを行う。ビルド時の解析器や solver を読み込まない。

```js
import {observeLayoutShifts} from 'veriss/runtime';

const monitor = observeLayoutShifts({
  criticalPath,
  onShift(event) {
    for (const source of event.sources) {
      console.log(event.value, source.selector, source.previousRect, source.currentRect);
      for (const candidate of source.target?.candidates ?? []) {
        const rules = criticalPath.rules.filter(r => r.paths?.includes(candidate.triggerPath));
        console.log(candidate.profile, candidate.message, rules);
      }
    }
  },
});
// ここで初期描画を待ち、バナーを hover し、ブラウザーの描画を待つ。
try {
  monitor.assertBudget(0);
} finally {
  monitor.disconnect();
}
```

この例では、観測される要素は `#story`、静的な候補は `.banner` の高さを変える `:hover`。
`.banner` の初期状態で 100px を予約すれば、ホバー時に色だけが変わり、記事の開始位置は動かない。
同じ操作で `assertBudget(0)` を再実行できる。

- 診断は `layout-shift` を観測できる単一 document の、取得できた buffered entry と観測期間が対象。
  直前の入力に伴うものを除き、間隔 1 秒未満・先頭から 5 秒未満の窓の合計の最大値を `cls` とする。
  iframe の集計、バックグラウンドで読み込んだページの除外、bfcache 復帰時の区切りなど、訪問単位の集計は行わない。
- `sources` はブラウザーが示す動いた要素と前後の矩形。DOM 参照が失われた場合は位置を `null` にし、
  要素が報告されないシフトもスコアに数える。`line` は実際の DOM に `data-src-line` がある場合に返す。
  `assertBudget` が失敗すると、例外の `cause` から最大の窓で最も寄与した 1 回のシフトを読める。
- `contract` は最も近い `data-noshift` の名前。動いた要素自身にその名前があり、解析結果と実 DOM の双方で一意なら
  `target` から hover・focus・animation・carousel の静的な候補をたどれる。候補には解析した profile が付く。
  子孫だけの移動や、名前が重複するコンポーネントに親の違反を割り当てることはしない。
  契約がないページでも、スコアと動いた要素は取得できる。
- API がない環境では `supported === false`、`cls === null` となり、`assertBudget` は計測不能を例外で返す。

## 差分 fuzz のコーパス

[観測データ (JSONL、gzip)](../evals/results/critical-shifts/observations.jsonl.gz)。
seed 1・7 × 3 系統 × 各 80 入力を、Linux の Chromium 156.0.8078.4、Firefox 157.0、WebKit 27.2 で照合した。
1 行は 1 入力を 1 ブラウザーで測った結果で、HTML・CSS・viewport・操作・静的判定も含む。seed と index で入力を再生成できる。

| 系統 | 変化させるもの | 照合 |
|---|---|---|
| `paint` | 直接描く図形、グループ、別の SVG の `<use>` 参照、グラデーション、画面外の祖先から継承する色。通常・入れ子・条件付きレイヤー、通常宣言と `!important` | 元の CSS と抽出後の初期表示を画素で比較。塗り規則を外した対照も描く。SVG の参照元の祖先を条件にしたセレクタでは、対照との差にブラウザー差があった |
| `layer` | 事前宣言した 2 層の順序と優先度、幅・高さの min/max 条件の境界 ±1px | 実測した次の要素の上端が画面内に入るかと抽出判定を比較し、初期表示の画素も照合 |
| `shift` | block・grid・縦 flex、hover・focus・focus-visible・focus-within・Tab・クリック・サイズ変更・挿入・カルーセル・キーフレーム。高さ・padding・border・margin・outline・背景色・transform・opacity、media の有効・無効 | 全ブラウザーで移動量を測定。静的なトリガーを持つ状態は候補の有無を照合。Chromium では入力除外、スコアの有無、動いた要素への帰属も照合。アニメーションは終了時の位置を測る |

`0702a15` と同じ入力で比べると、`layer` の 160 入力はすべて Unknown から verified になった。
対象はトップレベルで順序が決まった単純な名前のレイヤーを、直下の media query 内で通常の style rule に再利用する場合。
`shift` では後続要素に結び付く候補がフォーカス 35 入力、アニメーション 8 入力増えた。
フォーカスの候補は `accessibility: true` のときに得られる。キーやクリック直後の移動は静的な候補になっても実測 CLS には加算されない。
アニメーションの点滅が判定できない場合、ページの判定は Unknown のままで、比較できた矩形の移動だけをあわせて報告する。

```sh
FUZZ_SEED=7 FUZZ_FIRST=0 FUZZ_CASES=80 pnpm exec playwright test \
  -c playwright.layout.config.mjs e2e/layout-fuzz-critical-shifts.spec.mjs --project chromium
```

1 入力だけの追試は `FUZZ_FIRST=<index> FUZZ_CASES=1` と `-g 'CLS: shift'` などで行う。
実行ごとに Playwright の出力先の各テストディレクトリに `cases.jsonl` ができる。PR の CI (`FUZZ_CASES=0`) は固定の小さな組を実行する。

### 画面外から届く影とアウトライン

[描画の観測データ (JSONL、gzip)](../evals/results/critical-shifts/ink.jsonl.gz)。`ink` 系統は、border box の上端を画面の下に置き、
上向きの影・下向きの影・内側の影・複数の影・広がり・アウトラインと offset・blur・drop-shadow・変数・文字の影・none を切り替える。
スタイルシート、inline、media の成立・不成立、親によるクリップを組み合わせ、影の上端が画面端ちょうどになる場合とその前後も描く。

seed 1・7 × 各 60 入力 × 3 ブラウザーで 360 観測。`8abf60c` は抽出前後の画素差が 108 観測あり、この修正では 0。
効果を無効にした対照と元の画面に画素差があったのは 102 観測。残る差の 6 観測は inline の影・アウトラインで、
元は見えなかった描画が、余白を遅延 CSS に移したことで見えてしまうケースだった。全観測で対照と元の border box の上端は一致した。
`samePixels` は抽出前後の一致、`baselineSamePixels` は同じ入力に対する旧版の一致を表す。

```sh
FUZZ_SEED=7 FUZZ_CASES=60 pnpm exec playwright test \
  -c playwright.layout.config.mjs e2e/layout-fuzz-critical-shifts.spec.mjs -g 'CLS: ink'
```
