# 引き継ぎ(2026-11-25、2026-12-07 に追記)

isle から切り出した CSS 検証器(veriss)を、別のマシンで続けて開発するための文書。今どこにいて、何をどう続けるか。

## 今どこにいるか

- `main` に全部入っている(このセッションの作業も)。isle は veriss の利用者になった(npm の `veriss` を使う)
- **実ページの Unknown を減らす(2026-11-24〜25、PR #19〜#37)**: CSS-in-JS の管理画面の実ページ(44 ページ)に veriss を当て、
  止まりどころを 1 つずつ潰した。チェックリストの I1〜I26。自分で書く側の規約は [安全なサブセット](safe-subset.md)
  - 誤検出を直した: keyframes 名の大文字・小文字、辺ごとの border の一括指定、caret、`*` の擬似要素のリセット(1 万 7 千件 → 0)
  - Unknown を箱ごとにした: 未対応の宣言・セレクター・入力の段の問題が当たる箱だけを Unknown にし、ページ全体を止めない
  - 判定できるようにした: flex の container の absolute の子、% の幅の flex item と px の max-width(中央寄せの容器)、clip する祖先の中の
    containing block、折り返すテキストの `word-break: break-all`(Chromium の組の表)、配置を変える `:active`(押した状態で配置し直す)、
    `:has()` の中の `>` と子孫の結合子、`border-image: none`、block の流れの中の `width: fit-content` / `min-content` / `max-content`(auto margins で寄せる形も、#39)
  - mizchi/css の border の幅の誤りを見つけて直した(0.8.3)。オラクルは 0.8.3 を使い、border の全形式を比べる
  - 止まりどころの重みは `tools/blocker-weights.mjs` で測る(下の「次にやること」)
- **コンポーネントの CSS を中に閉じる(PR #33)**: コンポーネントの CSS がコンポーネントの外の要素に当たらないこと(外向き)を、
  `E_SCOPE_GLOBAL`(ページ全体に効く CSS で、どの compound にも固有のクラスがない)・`E_SCOPE_REACHES`・`E_SCOPE_OUTSIDE`・
  `E_SCOPE_ESCAPE` で保証する。styled-components にもスコープを付け、`createGlobalStyle` は escape。[component-lint.md](component-lint.md)
- **押せない部品の検査(2026-11-23〜24、PR #14・#15)**: 覆い(見えない層、stacking context に閉じ込められた z-index、`filter`)、`inert`、
  端末の safe area とヒンジ、fixed の箱の viewport 外。チェックリストの H1〜H20。端末のプロファイル(StatCounter・Playwright・手で書いた safe area)は
  [docs/devices.md](devices.md)。safe area とヒンジの照合は Chromium の DevTools Protocol でしかできない(Firefox・WebKit は未照合)
- **幅の測定(`frAutoMinimums`)の抜け**: PR #10・#11 と #14 のレビューで、測れないもの(流れの中の擬似要素、`aspect-ratio` の子孫、閉じた
  `details`、1 行に並ぶ inline-level の兄弟、`max-width` が掛かったままの base)を 0 や誤った値として使う型の抜けを直した。どれも Unknown にした。
  18 通りの子の形を 3 ブラウザーと比べる調べで、verified の値はすべて一致(残る抜けは見つかっていない)
- **静的検査のパターン**: [docs/static-check-checklist.md](static-check-checklist.md) に F1〜F133。カテゴリごとの進み具合と残りの観点は [TODO.md](../TODO.md)(89 / 90)
  - F26 の見逃しを直した(PR #2): 補われた tbody をセレクタの途中で飛ばす `.t > .r > td` も報告する(3 ブラウザーで照合済み)
  - F126 の健全性の修正: `clip` の横のスクロール値で `clip` が `hidden` になるのは Firefox・WebKit だけ(Chromium 156 は `clip`)。解析は Unknown
  - F133: container のない軸の `cqw` / `cqh` は `svw` / `svh` になる
  - 保留: F91(段組の外の `break-*`。印刷を対象にするか未決)、F95(`li{display:flex}` でマーカーが消える。警告の条件が未決)
  - 見送り(実測したら効いていた): flex の `text-indent`、`perspective`、表のセルの `max-width`
  - 健全性の修正: F89(`calc(100%-10px)` を 100%−10px として計算していた)、F99(引用符のない不正な `font-family` を適用していた)
- **モジュール分割**: [ADR-0016](adr/0016-module-decomposition.md)。M1〜M7 が済み、M8 から
  - M1 `src/color/`(色の数学。依存なし)
  - M2 `test/module-boundaries.test.mjs`(import の向きの検査)
  - M3 構文の段の結果を `notes[]` に(`src/rules/syntax-notes.mjs` が文言)
  - M4 捨てた宣言を `style.$dropped[]` に(`src/layout/dropped.mjs`)
  - M5 CSS の誤りの検査を `src/rules/css-mistakes.mjs` の `createCssMistakes({ report, facts, tools })` に
  - M6 効かない宣言の判定を `src/rules/inert-declarations.mjs` に(layout は親の display・flow の中かを渡すだけ)。style の検査は 1 本の walk(全 box・全 state)。所見の集合の差分は `tools/finding-set/`
  - M7 コントラストを `src/rules/contrast.mjs` に。レイアウトが Unknown のときも style の段の行で判定し、`W_A11Y_CONTRAST_UNPLACED`(警告)を出す
- **座標計算サブセット L1**: [ADR-0018](adr/0018-coordinate-subset.md)。Grid と Flex(row・nowrap)の座標を、engine から独立した
  Z3 の仕様(`models/layout/spec.mjs`)として定義し直した。engine の領域ごとの式と幅の範囲全体で一致(`tests/layout-spec.test.mjs`)、
  3 ブラウザーとランダムな設定で一致(`e2e/layout-spec.spec.mjs`)。次の段は TODO.md の「座標計算サブセット L1」
- **CLS の壊れた例**: `models/layout/shift-cases.mjs`(壊れた 12、正しい 6)。2 つの状態を同じ幅で Z3 に解かせ(`shift.mjs`)、
  3 ブラウザーで確かめた(`e2e/layout-shift.spec.mjs`)
- **クリティカル CSS**: `packages/veriss/src/critical.mjs`([docs/critical-css.md](critical-css.md))。engine の `sizes` の行に `display`
  と `float` を足した(block コンテナは内部で 1 列の grid として配置するが、行には block と書く)
- **文字幅の型**: [ADR-0019](adr/0019-text-width-type.md)。`models/text/width.mjs` の `textWidth` が、総称の family を OS × ブラウザーの
  表(`system-fonts.mjs`)で解決し、E2E の記録(`linux-widths.json`、`tools/text-widths.mjs`)か MoonBit の値 ± 許容で区間にする。
  L1 の Flex の仕様で、文字の min-content を区間の中の変数にした。parley(`tools/parley-widths`、Rust)は MoonBit と同じ値を出した
- **Lean**: `models/lean/`(Lean 4.36、elan で入れた。Mathlib なし)。L1 の定義・性質の証明(`sorry` なし)・oracle。`tests/lean-oracle.test.mjs` は Lean がない環境では飛ばす(CI の `lean` job では `L1_REQUIRE=1` で必ず回す)
- **検査ルール一覧**: [docs/rule-catalog.md](rule-catalog.md)(Web 版 https://mizchi.github.io/veriss/、README からリンク)。約 420 のコードを
  13 の役割に分け、「検査可 / 一部 / 仕様のみ / 差を報告 / Unknown」を表にし、役割ごとに NG / OK の実例の画像(`docs/rule-catalog/*.png`)を付けた
  - 実例は `tools/rule-catalog/examples.mjs`。`run.mjs all` で判定、`shoot.mjs` で画像、`build-page.mjs <出力先>` で Web 版
  - main に push すると `.github/workflows/pages.yml` が Pages に出す(画像は CI では作らない。例を変えたら手元で作り直して commit)
  - 新しい検査を足したら、一覧の役割の表にも行を足す
- **作者が書く制約と安全なサブセットの例(2026-12、PR #174〜#178)**: [component-lint.md](component-lint.md) の「作者が書く制約」
  - 1 つの文法を 2 か所に書く: 属性 `data-veriss="max-length: 40; lines: 2"` と CSS の `@veriss .sel { ... }`(svelte は `verissPreprocess()` で剥がす)。
    `src/authored.mjs` が `box.authored` に正規化する。旧属性(`data-text-*`)も読む。誤りは `E_CONTRACT_SYNTAX` / `E_CONTRACT_CONFLICT`
  - `host: fill | fit | fill <min>px <max>px`: コンポーネントの根の置かれ方。adapter-core が置き方の CSS を足して解析し直す
  - `items: <min>..<max>`: 一覧を包む要素の属性にだけ書く。svelte / vue / react の adapter が範囲のすべての件数を展開する
  - `lines: N`: `max-length` の動的なテキストの行数。証明・違反(`E_LAYOUT_TEXT_LINES`)・Unknown の 3 区間(`adapter-core/src/lines-bound.mjs`)。
    高さは `min-height` で N 行分を確保したときだけ決まる。WebKit は Chromium と同じ区間。Firefox の `ua` では Firefox の文字幅の上界で証明し、違反の区間は Unknown(PR #180)
  - [examples/safe-subset/svelte](../examples/safe-subset/svelte) の 12 のコンポーネントは lint で Unknown なし(`examples/safe-subset/page.css` のページで。`tests/safe-subset-examples.test.mjs`、
    3 ブラウザーの照合は `e2e/layout-safe-subset.spec.mjs`)。書き方は [safe-subset.md](safe-subset.md) の 9 章
  - テキストのない inline-flex(アイコンボタン)の単独の行: baseline を svg / img の下端から合成(チェックリスト I22 の追記)
- **Playwright の page を入力にする**: `packages/playwright-adapter`(`veriss-playwright`、未公開)。scripts が走った後の DOM と、
  CSSOM に入った規則(CSS-in-JS の `insertRule`)・adopted stylesheet を取り出して `analyzeInput` に渡す。元の text と CSSOM が
  一致する sheet は text を渡す(ブラウザーが捨てた宣言も誤りとして報告できる)。body の script などは `tools/corpus/capture.mjs` と
  同じく空の template に置き換える。読めない sheet・shadow root・top layer・置き換えで照合が変わる selector は `U_ADAPTER_PAGE`
  (Unknown)。閉じた shadow root は page から見えず検出できない。テストは CI の e2e ジョブで 1 エンジンずつ回す。
  `tools/corpus/capture.mjs` もこれで取る(vlmkit のページは http で配る。`file:` だと stylesheet を page から読めない)。
  文字を含むページは `checkPage`(adapter-core の `analyzeStates`、`assumeText` / `textMetrics`)。styled-components の本番 build
  (`examples/styled-components-app`)は取り出しは完全だが、core の `repeat(auto-fill, minmax(200px, 1fr))`(`U_LAYOUT_GEOMETRY`)と、
  その次の文字幅(`U_LAYOUT_INTRINSIC` / `U_LAYOUT_FLEX`)で止まる
- **実験**: [experiments/style-language/](../experiments/style-language/README.md)(ADR-0014・0015 の構文案 A〜E と、今の veriss での扱い)

## 始め方

```sh
git clone https://github.com/mizchi/veriss && cd veriss
pnpm install
npx playwright install chromium firefox webkit   # e2e は 3 ブラウザで測る
tools/gate.sh                                     # push の前に毎回。単体テストだけ(1 分ほど)。e2e と eval は PR の CI
```

- ブラウザーが既定の場所にないときは `PLAYWRIGHT_BROWSERS_PATH` を指定する
- 1 つのパターンだけの e2e: `npx playwright test -c playwright.layout.config.mjs --trace off e2e/layout-css-mistakes.spec.mjs -g F106 --project=chromium --project=firefox --project=webkit`
- 解析器の読み方を見る: `node tools/probe.mjs '<css>' ['<html>']`
- 宣言が効くかを 3 ブラウザで比べる: `node tools/browser-diff.cjs '<css>' '<css + 宣言>' '<html>'`

## どこで何が走るか

重い検査は GitHub Actions で回す。手元の Mac でしか落ちない失敗(下の「環境でだけ落ちるもの」)は、もう push を止めない。

| どこ | いつ | 何を | 起動 |
|---|---|---|---|
| 手元 `tools/gate.sh` | push の前 | root と全 package の単体テスト(並列、1 分ほど) | `tools/gate.sh` |
| 手元 `tools/gate.sh --full` | 必要なときだけ | 以前の gate(単体テスト、eval、css-mistakes の e2e を 3 ブラウザー。20〜30 分) | `tools/gate.sh --full` |
| `ci.yml`(Linux) | PR と main への push | `unit`(単体テストを 3 job で: root と小さい package、veriss package の前半と後半。後半の job は続けて厳密な算術のミューテーションテスト `npx mutator --fail-on-survived` も回す)、`e2e`(layout の e2e 全部を 3 ブラウザー × 5 shard、shard ごとに 2 worker。shard はテストごとに実測時間 `tools/ci/e2e-durations.json` で切る。安全なサブセットの fuzz は固定の `regressions` だけ、`FUZZ_CASES=0`。visibility の fuzz は seed 1〜8、`FUZZ_SEEDS=8`)、`eval`(component-lint の eval の before / run-1 / run-2 / run-3 を 1 job で同時に走らせ、記録と比べる)、`lean`(models/lean の oracle をビルドし、Lean と Z3 の仕様・engine・3 ブラウザーとの照合と、型付きの値(models/style)の Lean との照合を 1 job で回す。`L1_REQUIRE=1` で、Lean がないときは飛ばさずに落とす)。GitHub が同時に走らせる job は 20 まで(超えた分は待つ)なので、合計を 20 に保つ。どの job も数分 | PR を開く、または `tools/gate.sh --remote` |
| `fuzz.yml`(Linux) | 毎日 03:17 JST(記録の日付は UTC。前日の日付で記録される)。main が最後に記録した commit から動いていなければ何もしない(手動の実行は常に走る) | 安全なサブセットの seed つき fuzz(既定 5000 ケース × seed 1,2,3 × 3 ブラウザーを 500 ケースずつ 90 job)と、visibility の fuzz の seed 1〜45(ブラウザーごとに 1 job。15 seed の範囲では片方の結果が出ないことがあるので分けない。ダッシュボードには載らない)。結果を `fuzz-data` branch に足し、[fuzz dashboard](https://mizchi.github.io/veriss/fuzz/) を出し直す | `gh workflow run fuzz.yml -f cases=5000 -f seeds=7 -f browsers=webkit`(記録するときは `-f record=true`) |
| `macos.yml`(macOS) | 毎週 | platform で UA プロファイルを選ぶ spec(ua-profiles、reset-matrix)を 3 ブラウザー。`webkit-macos` / `firefox-macos` の照合 | `gh workflow run macos.yml` |
| `coverage.yml` | 手動だけ | 安全なサブセットの被覆(`tools/subset-coverage.mjs`、mizchi/vlmkit を `.corpus/vlmkit` に checkout して渡す) | `gh workflow run coverage.yml` |
| `text-widths.yml` | 手動だけ | Windows / macOS の文字幅の記録と照合 | `gh workflow run text-widths.yml -f os=both` |

- branch で回すときは `--ref <branch>` を付ける(`gh workflow run fuzz.yml --ref claude/x -f cases=500`)。手で起動する workflow は
  main にあるものしか起動できない(新しい workflow を branch で試すときは、一時的に `push: branches: [<branch>]` を足す)
- Linux の job は `tools/ci/install-fonts.sh` で、文字幅の記録(`models/text/linux-widths.json`)を取ったマシンのフォントをそろえる
- 結果の見方: `gh run list --workflow ci.yml --branch <branch>`、`gh run watch <id> --exit-status`、落ちた job のログは `gh run view <id> --log-failed`、
  Playwright の report と trace・fuzz の縮めたケース・eval の結果は `gh run download <id>`(e2e の artifact は失敗したときに上がる。fuzz と eval は失敗した job でも毎回。eval は 4 本とも終わったとき比較が落ちても上がる `component-lint-eval`。attempt が落ちたときはログの `component-lint-eval-logs` だけ)
- 各 job の summary(run のページ)に、eval の差分と fuzz の決まった割合の表が出る
- `tools/gate.sh --remote` は branch を push し、その commit の ci.yml を `gh run watch` で待つ(PR がないと ci.yml は走らない)。`--print` でコマンドだけ出す
- e2e の config は `fullyParallel`(テストごとに別の worker・別の shard に行ける)。テストどうしが状態を共有する spec は
  `test.describe.configure({mode: 'default'})`(または `'serial'`)で 1 worker・ファイル順に保つ(今は `layout-individual-transforms`:
  乱数列を順に引く)。`layout-accessibility` / `layout-integrity` の `report.json` は、全ケースを 1 worker で通したときだけ書く
- ci.yml の shard は `tools/ci/e2e-shards.mjs` が切る(長いテストから順に、いちばん延びない shard へ。1 shard 2 worker)。時間は
  `tools/ci/e2e-durations.json`(載っていないテストは中央値)。spec が大きく速く・遅くなったら、緑の run のログから取り直す:
  `gh run view <id> --log > ci.log && node tools/ci/e2e-shards.mjs record ci.log > tools/ci/e2e-durations.json`。
  shard が 4〜5 分を超えたら `SHARDS` と matrix の `shard` を増やす

### fuzz dashboard の読み方

https://mizchi.github.io/veriss/fuzz/ (`tools/fuzz-dashboard/build.mjs` が `fuzz-data` branch から作る。pages.yml の build で)

- **Trend**: ブラウザーごとの「決まった割合」(verified か violated。残りは Unknown)の日ごとの線と、その下に日ごとの mismatch 数。
  中が白い点は、終わらなかった chunk(時間切れ、5 件の mismatch で途中で止まった残り)か落ちた chunk がある日。軸の上の × は、そのブラウザーで
  終わった chunk が 1 つもない日(割合はなし。0% ではない)
- **Latest run**: 最新の run の browser × seed ごとのケース数(走った数 / 予定)、verified / violated / unknown、決まった割合、
  矩形が決まった箱の割合、mismatch 数、終わらなかった chunk の範囲
- **Open mismatches**: 最新の run の mismatch。縮めたケース、css / body、ブラウザーとの違い、再現コマンド(手元で 1 ケース、
  GitHub Actions で 1 ケース)。直したら縮めたケースを `e2e/layout-fuzz-safe-subset.spec.mjs` の `regressions` に貼る(PR ごとに走る)
- **Runs**: 日ごとの run へのリンク(各 chunk のログと `fuzz-*` artifact)
- `fuzz-data` branch(コードを持たない orphan branch): `history/<YYYY-MM-DD>.json` がその日の結果(`date`、`commit`、`runUrl`、`ok`、
  ブラウザーごとの `totals`、browser × seed ごとの `runs`: `cases` / `planned` / `verified` / `violated` / `unknown` / `decided` /
  `boxesDecided` / `missingChunks` / `failedChunks` / `problems` / `mismatches`(`index`、`kind`、`shrunk`、`css`、`body`、`mismatches`、`repro.local`、`repro.ci`))、
  `index.json` が日の一覧(`days[]`: `date`、`file`、`commit`、`runUrl`、`ok`、`totals`)。日付は `date -u` の UTC(03:17 JST の定期実行は前日の日付)。同じ UTC 日付でもう一度記録すると置き換わる。
  形は `tools/ci/fuzz-summary.mjs`、試験は `tests/ci-tools.test.mjs`
- 決まった割合(60% より上)と、verified・violated が 1 件以上あることは、chunk ごとではなく browser × seed の合計で aggregate が見る
  (`problems`)。spec は FUZZ_REPORT なしで 100 ケース以上のときだけ自分で見る(1 ケースの再現は一致だけ)
- mismatch、終わらなかった chunk、落ちた chunk(`failedChunks`: テストが落ちたが mismatch はない)、`problems` のどれかがあると、記録したあとで run は赤くなる
- 新しい spec が `process.platform` で UA プロファイルを選ぶなら、`macos.yml` の `SPECS` に足す

## パターンを足す手順

1. 候補を 3 ブラウザで実測する(`tools/browser-diff.cjs`)。**中身と条件を変えて何通りも測る**(1 文字のセルで差が出ず、効く宣言を候補にしたことがある)。対照(効く場合)も一緒に測り、比較が空振りでないことを確かめる
2. 解析器の今の扱いを見る(`tools/probe.mjs`)。verified なのに値がブラウザーと違えば健全性のバグ(最優先)
3. 単体テストを先に書く(`packages/veriss/test/css-mistakes.test.mjs`)。落ちることを確かめる
4. 実装する。置き場所は検査の種類で決まる:
   - 宣言が文法上不正でブラウザーが捨てる → `css.mjs` の宣言の読み込みで `note('W_…', {...})` して宣言を捨て、`src/rules/syntax-notes.mjs` に文言を足す
   - computed style を作るときに捨てる(効かないので解に入れない) → `css.mjs` で `drop(values, reason, property, value)`、文言は `src/rules/css-mistakes.mjs`
   - box と祖先の style から判る → `src/rules/css-mistakes.mjs`(必要な事実は `createCssMistakes` の引数で受ける)
   - 判定できない値は **Unknown のまま**(成功に変えない)
5. e2e(`e2e/layout-css-mistakes.spec.mjs`)、新しいコードなら `packages/adapter-core/src/lint.mjs` の説明、チェックリストの行、TODO.md の観点を更新
6. `tools/gate.sh` が通ったら commit して push し、PR の CI(ci.yml)が通るのを待つ

## 次にやること

- **実ページの Unknown**: 止まりどころは 1 ページに何段も重なっていて、ページ単位では直した効果が見えない。`tools/blocker-weights.mjs` で
  箱単位の重みを測る(Unknown の箱を中身ごと外して解析し直し、外した要素の数を理由ごとに数える)。CSS-in-JS の管理画面 44 ページ
  (約 2 万要素、Noto Sans JP を `--font` で渡した)の上位(2026-11-25、I17 まで入った main):

  | 割合 | ページ | 理由 |
  |---|---|---|
  | 16.7% | 34 | 中身で大きさの決まる flex item の中に、幅の書かれていない img・フォーム部品(#40) |
  | 12.1% | 25 | `CSS max size clamping is not modeled`(max-width の掛かる箱の種類が足りない。#41) |
  | 9.9% | 10 | 0 でない inline 方向の margin(`margin: 0 -24px` で表をページの padding まで広げる) |
  | 9.6% | 31 | inline-flex の箱の内容幅。block の中に inline-level の箱が 1 つだけある形で、親のフォントの strut が要る(#42) |
  | 9.1% | 26 | 解析の作業量の上限(`U_LAYOUT_LIMIT`) |
  | 7.7% | 3 | テキストと子要素の混在 |
  | 7.6% | 9 | `border-collapse: collapse` で border のある表 |
  | 4.2% | 2 | `text-box`(ボタンの中の `text-box: cap alphabetic`) |

  - 外していくと 44 ページ中 19 ページが判定まで進み、25 ページは外せない Unknown(ページ全体のものなど)で止まった
  - 表は #37(fit-content)の前に測った。#37 で減った分は測り直していない
  - **この表は数え方の誤りで歪んでいた**(I20 で直した): アダプターが付けるクラス(`__text0`・`__ph0`)のせいで外す箱を見つけられず、
    ページの残り全部をその理由に数えていた。直した数え方で測り直すと(2026-11-26、I20 の branch)、44 ページ中 41 ページが判定まで
    進み、上位は max size clamping 19.9%・inline-flex の内容幅 16.3%・作業量の上限 14.2%・0 でない inline margin 11.2%・
    `border-collapse` 8.4%。#40 の理由は 0.7%(ロゴの img 41 か所。高さ % で幅が画像ファイルの比で決まる。それと幅 auto の
    text input 14 か所。どちらも Unknown が正しい。チェックリスト I20)
  - `width: fit-content; margin: 0 auto` の中央寄せ(#39)は判定できるようにした(I19)。残りの各 issue に 3 ブラウザーの実測値と止まる文言を書いてある
  - 自分で書く側の規約は [安全なサブセット](safe-subset.md)。Unknown の原因を潰すたびに、サブセットの「書いてよい形」へ移す
  - #56: 共有予算を使う全プロファイル・再レイアウトの消費を `work` に累積し、`tools/blocker-weights.mjs` は
    1 回の解析で複数の箱が同じ予算切れを報告しても 1 回だけ数える。`tests/blocker-weights.test.mjs` の合成入力
    (160 行、右端が同じタグの属性セレクタ 1,300 件)では、約 200 万単位のうち 99.95% がスタイル照合だった。
  - 元の 44 ページのスナップショットは利用できない。予算切れの再現には、日本語の管理一覧を生成して実ページと同じ幅
    (320–1440px)、高さ (600–900px)、アクセシビリティ・integrity・セレクタ検査の設定で測る。
    Noto Sans JP を使った 32・64・96 行 (169・329・489 要素) で、クラス指定はすべて判定できた。
    タグで候補を選んでいた版では、同じセルをタグ＋属性で指定すると、64 行と 96 行で `U_LAYOUT_LIMIT` が出た。96 行の 2,000,280 単位のうち
    1,995,797 (99.8%) がスタイル照合。96 行の 384 セルは幅 320・719・720・1440px で矩形・文字色・背景・左 padding が、
    どちらの指定でも Chromium・Firefox・WebKit で一致した。
    右端の複合セレクタの属性完全一致も候補の索引に入れると、64 行・96 行とも `verified` になった。
    32 行版は解析した矩形が一致し、作業量は 1,891,177 から 123,881 単位に減った。96 行版は 365,289 単位で完走した。

    ```sh
    snapshots=$(mktemp -d)
    node tools/admin-work-snapshots.mjs "$snapshots"
    node tools/blocker-weights.mjs --steps 1 --font "Noto Sans JP=packages/veriss/text-metrics/fixtures/japanese-variable.ttf" \
      --out "$snapshots/work.json" "$snapshots"/*.json
    ```

    公開デモも比較した。[React-admin e-commerce](https://marmelab.com/react-admin/Demos.html#e-commerce) の配布物
    (`marmelab/react-admin-demo` の `209ad7461ead4bf92be843eaced4b79c3820c328`) の 8 画面・6,449 要素は、
    各画面の最初の Unknown が `fit-content` で、各画面 8 ステップまでに予算切れはなかった。
    [MUI Dashboard](https://mui.com/material-ui/getting-started/templates/dashboard/) (2,197 要素、CSS 1,531 規則) は、
    ユーザー設定に応じたメディアクエリがレイアウトを変えるため、最初の解析で `U_LAYOUT_QUERY` になった。

- **作者が書く制約の続き**: テキストの幅で決まる箱(`U_LAYOUT_INTRINSIC`)を変数で解く([ADR-0020](adr/0020-text-width-as-region-variable.md) の段の計画。第一段は未着手)
  `host: fill` で body に置いた根の strut は、ページのフォントが分からないので Unknown(ページ側の CSS で決まる)
- **eval の基準**: `evals/results/component-lint/` は Chromium 156(Playwright 1.64.1)で記録した。結果の `browser` が記録した版。別の版では文字の組み方の差で狭い幅の判定が動くので、gate で eval が変わったら、まず `browser` の行(gate が並べて出す)を見る
- **M6 の残り**: layout が style を書き換えて報告する inert(% の高さ → auto、block flow の auto の上下 margin → 0、block flow の grid 配置)と inline の box の効かない寸法は engine に残る。`solve` の正規化(`$blockFlow`・`$inertMain`・`$anonymousGridText`)を style の段に出せれば、規則に移せる
- **M7 の残り**: 状態・placeholder・欄の境界・文中リンク・フォーカスの輪郭の色の規則は、状態の幾何を読むので `accessibility.mjs` に残る。アイコンのコントラストは、制御の名前を幾何の行から読むので、レイアウトが Unknown のときは走らない
- **M8**: a11y を DOM の規則と幾何の規則に分ける。integrity と CLS も規則にする
- **M9**: 境界テストの許可が空になったら `packages/` に分ける
- **パターン**: TODO.md の残りの観点(色の関数の不正、`@supports` / `@layer` / `@font-face` / `@property`、`<col>`、`letter-spacing`、3D の transform、フォーム部品の差、重複した `id`、`:has()` の中の状態、ブラウザー差の測り方)
- **isle から移す候補(未移動)**:
  - `models/css_layout/`、`models/layout_contract/`(Z3 検査・契約検査を照合する独立した SMT 仕様)。isle のテストが読んでいる。veriss に置くなら `packages/veriss` の外では isle から読めないので、置き場所と isle のテストの参照を一緒に決める
  - `tests/types/css-verifier.mts`(veriss の型定義の検査)。veriss に TypeScript の検査を入れてから
  - isle の `package.json` が veriss の API を `@isle/prototype/layout/*` として公開し直している。残すか、利用者に veriss を直接使ってもらうか

## 落とし穴

### 開発環境と gate

- worktree に `node_modules` をシンボリックリンクでつながない。worktree で pnpm を動かすと、元の作業ツリーの `node_modules/.pnpm/node_modules`
  のリンクがその worktree 基準に張り替えられ、worktree を消すと壊れる(react-adapter のテストが `@babel/plugin-syntax-jsx` を見失った)。
  worktree ごとに `pnpm install --frozen-lockfile` する
- `tools/gate.sh` は Node 24 の `ℹ fail` を数えるようになった(以前は `# fail` だけで、単体テストの失敗を見落としていた)
- 手元の Mac でだけ落ちるもの(もう push を止めない。CI の Linux で通ることを確かめた、2026-11-28 PR #83):
  - root の 2 件(MoonBit の文字幅の較正、generic family)は、`models/text/linux-widths.json` を記録したマシンのフォントを
    `/usr/share/fonts` から読む。CI は `tools/ci/install-fonts.sh` でそのフォント(Inter は記録と同じ 4.0)と fontconfig の
    `sans-serif` / `system-ui` → Inter を入れ、通る。Ubuntu 26.04 の Inter 4.1 では "Pricing" が 0.09px ずれる。
    手元では `tools/fetch-fonts.sh` が同じ版のパッケージを Ubuntu のアーカイブから取り(SHA-256 を固定)、`.cache/fonts`
    (git の外、約 100MB)に展開する。テストはそこ(または `$VERISS_FONT_ROOT`)から読み、2 件とも通る。
    CI の版が変わったら、スクリプトの版と SHA-256 を CI のログ(`Unpacking fonts-…`)に合わせる
  - e2e の F130(スクロールバー)、100vw とクラシックスクロールバー、invalid-fields-and-messages、フォントの差し替えの警告は Linux で通る
  - component-lint の eval の 320〜375px の行の揺れは Linux では出ない。記録は CI で取るので、手元の `--full` で eval が変わっても push は止めない
  - svelte-adapter の `text-max-length` は実時間を測る。CI では上限を 30s にした(runner は 3.5 倍ほど遅い)。gate.sh はこれだけ他と並べずに回す
- CI(Linux)で初めて見つかり、PR #83 で直したもの:
  - inline の span の `aspect-ratio` が `W_LAYOUT_DECLARATION_INERT` にならなかった(style の段で捨てた値が auto に見えていた)
  - 足りない幅が 1/16px 以内の違反は `U_LAYOUT_ROUNDING`(Unknown)。Firefox は 1/60px で組み、0.022px の不足を描かなかった(fuzz seed 3 の index 63)
  - grid container の `text-overflow` は inert として報告しない(WebKit は匿名の item の文字に省略記号を描く)。flex は 3 ブラウザーで inert
  - e2e の期待をブラウザーごとに: Firefox は display を transition しない。WebKit は Playwright の mouse で角をドラッグしても大きさが変わらない(対照は Chromium・Firefox で測る)
  - Linux の Chromium は既定で字形の送り幅を hinting する(フォントファイルの文字が 1 語で 0.5625px 広がった)。chromium の project は `--font-render-hinting=none`(macOS と同じ、モデルと同じ)
  - component-lint の eval の記録は CI(Linux)で取り直した(`U_LAYOUT_IMAGE` の分)。ci.yml の eval は止める job。取り直すときは run の `component-lint-eval` artifact を commit する
- ゲートの実行中に作業ツリーを変えると、結果がどの版のものか分からなくなる。ゲートの間はツリーの外(一時ディレクトリ)で準備する
- `css-mistakes.test.mjs` は 1 ファイルで 20 秒以上かかる(止まっているのではない)
- ブラウザーが Playwright の期待する場所にない環境(クラウドのセッションなど)では、e2e も `tools/eval-component-lint.mjs` も起動の時点で
  失敗する(「Executable doesn't exist」。eval は結果を書かないので、`git status evals/` だけ見ると変わっていないように見える)。
  e2e は `launchOptions.executablePath` を設定した一時の config で、eval は `chromium.launch` を差し替える `node --import <フック>` で回す
- a11y の e2e は `evals/results/layout-accessibility/` を書き換える(コミット済みの `report.json` は古い)。コミットに混ぜない
- 複数の PR が同じ箇所(チェックリストの末尾の「残り」の直前)に書き足すと、毎回そこが衝突する。git の rerere は以前の解き方を
  黙って再適用し、片方の記述を落とした。この repo では rerere を切ってある。解いたら必ず中身を確かめる
- この環境の `git diff` は外部の diff(difftastic)を通すので、出力はパッチにならない。パッチを取るときは `git diff --no-ext-diff`
- pnpm の git 依存では `workspace:*` が解決しない(内部パッケージは peerDependencies で、公開するものは `^<version>`)。`font_ffi.js` のビルド結果は `.gitignore` の否定でコミットしている

### ブラウザーでの実測と e2e

- e2e の F26 のように「ブラウザーで当たらない」と「警告が出る」を 1 つの印で比べる表には、「当たらないが警告も出ない」組
  (tbody を書いた表の `.t > .r > td`)を入れられない。そういう対照は単体テストに置く
- 撮影(`tools/rule-catalog/shoot.mjs`)でページを使い回すと、前の撮影のホバーやフォーカスが残る。撮影ごとに新しいページを開く
- Playwright の `setContent` はページのグローバルを持ち越す: script の `const` はブロックで包む
- WebKit の `::selection` の基準には `::selection{--z:1}` の規則が要る。canvas は描かれるのを待ってから撮る
- div を `display: list-item` にしてもマーカーは箱の左外に描かれて写らない(`ul > li` で比べる)。グラデーションは固有の大きさがないので `list-style-image` の対照に使えない(SVG の data URL を使う)
- `perspective` は none 以外でスタッキングコンテキストを作る。`text-wrap` はショートハンドで `text-wrap-mode` を wrap に戻す(`nowrap` の後に `text-wrap: balance` を書くと折り返しが戻る)
- quirks モード(doctype なし)の WebKit は単位のない長さを px として受ける。解析は標準モードを前提にする
- フォントを使う e2e: `setContent` の about:blank からは相対 URL のフォントを読めない(route したオリジンに `goto` する)。
  `document.fonts.ready` は読み込みが始まる前に解決することがあるので、`[...document.fonts].map(f => f.load())` を待つ。
  日本語は `<meta charset="utf-8">` と `text/html; charset=utf-8` を付ける(付けないと文字化けした行数を測る)
- Playwright の `expect(a).toBe(b)` の失敗表示は Expected が b、Received が a。モデルとブラウザーのどちらを a にしたかで読み違えやすい

### 実ページ

- 描画したページを CSSOM から取り出すと、ブラウザーは一括指定を書き出し直す(border: none → border-width: medium; border-style: none; border-color: currentcolor; border-image: none)。実ページの照合はソースの CSS と形が違う
- 動くページ(JS あり)で宣言を外して比べると、遅延して読まれるフォント(unicode-range で分割した web フォント)や再描画で画素が変わる。取り出したスナップショットを静的に開き、document.fonts.ready を待ってから比べる。角の数画素(差 1〜2)は描画のゆらぎ
- engine は最初の Unknown で配置を打ち切り、`sizes` を返さない。「判定できた箱の数」は直接数えられないので、
  `tools/blocker-weights.mjs` は Unknown の箱を中身ごと HTML から外して解析し直すのを繰り返し、外した要素の数を理由ごとに数える(見積もり)
- 診断の `path`(`P/0/3/…`)は要素の子の番号。P が html、P/0 が body で、head は数えない
- 実ページのテキストの寸法: unicode-range で分割した web フォント(Noto Sans JP の約 120 個の woff2)はそのまま渡せない。google/fonts の
  完全版(`text-metrics/fixtures/sources.json` の出典と同じ)を `--font` に渡す

## isle との関係

- isle は npm の `veriss` を使い(2026-12-23 時点で `^0.1.0`。git 依存は adapter-core だけ)、`veriss/src/<module>.mjs` を約 30 個、深く import する。
  `./src/*` は build した `dist/*` につながるので、`.ts` にした module も `.mjs` の名前で残る。veriss を変えたら、isle の版を上げて isle の照合テスト(`just css-verifier-check`、`just css-text-check`)を回す
- isle に残るのは isle の利用者側だけ: テンプレート → 箱の木(`lib/layout*`)、vite のビルド、`.isle` の例と eval、isle の構文(`layout SafeGrid { ... }`、`@noshift`)の文書
