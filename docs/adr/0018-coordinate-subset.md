# ADR-0018: 座標計算サブセットの再定義と、Z3 による独立した仕様

状態: 提案(第一段を実装。第二段は Lean だけ)

## 背景

veriss の engine(`packages/veriss/src/layout/`)は、Grid と Flex の配置を viewport 幅のアフィン式として解き、Z3 で違反を探す。
どの CSS なら座標が確定するか(サブセット)は、engine のコードと [layout-checking.md](../layout-checking.md)・[ADR-0011](0011-flex-and-contents-subsets.md)
の文章に散らばっていて、engine から独立した定義がない。engine の誤りは、ブラウザーとの差分照合(e2e)でしか見つからない。

isle の `models/css_layout/contract.smt2` と `models/layout_contract/contract.smt2` は、engine から独立した Z3 の参照仕様だった。
ただし「4 つの箱」の例に固定した数行の式で、Grid・Flex の一般の座標計算ではない。考え方(生成した式と独立した仕様の XOR が UNSAT
なら一致、壊した仕様では SAT になって比較が空振りでないこと)は引き継ぐ。

## 判断

座標計算サブセット(以下 L1)を、**値の文法**と**座標の式**の二つで定義し直す。式は `models/layout/spec.mjs` が設定(JSON)から
SMT-LIB2(QF_LRA)として書き出す。engine のコードは使わない。L1 に入る CSS では、コンテナの内容幅 `W` を変数として、すべての箱の
border box の位置と大きさが `W` の区分線形な式で一意に決まる。L1 の外は Unknown(engine と同じ)。

仕様は三つの照合に使う。

1. 仕様 × 手計算(単体テスト): 式が意図どおりか
2. 仕様 × engine(範囲全体): engine が出す領域ごとのアフィン式と、仕様の式の差を Z3 に探させ、UNSAT なら幅の範囲全体で一致
3. 仕様 × Chromium・Firefox・WebKit(e2e): ランダムな設定と幅で実測と比べる。仕様が CSS の読み方として正しいか

### L1 の共通の前提

- `box-sizing` はどちらでもよいが、L1 の箱は padding・border・margin が 0(第一段)。座標は border box、コンテナの内容 box の左上が原点
- `writing-mode: horizontal-tb`、`direction: ltr`
- 項目は中身のない要素(文字を含む項目は ADR-0010 の文字の寸法を足す第二段)。中身がないので、自動の最小の大きさは 0
- 長さは px の有限小数。`%`・`em`・`calc()`・`min()`・`max()`・`clamp()`・キーワードの大きさ(`min-content` など)は第二段以降
- ブラウザーは長さを 1/64px に丸めるので、ブラウザーとの比較は 0.05px までの差を一致とみなす(式は有理数で厳密)

### Grid(第一段)

| 性質 | L1 で受け付ける値 |
|---|---|
| `grid-template-columns` | `<px>` と `minmax(0, <n>fr)` の並び(`repeat(<整数>, …)` は展開して同じ) |
| `grid-template-rows` | `<px>` の並び |
| `column-gap` / `row-gap` | `<px>` |
| `grid-column` / `grid-row` | 正の線の番号 `a / b`(a < b、明示したトラックの中) |
| 項目の `width` / `height` | `auto` か `<px>` |
| `justify-self` / `align-self` | `stretch`(既定)・`start`・`center`・`end` |

式(列。行も同じで、fr がないだけ):

- `F = W − Σ(px の列) − (列数 − 1) × column-gap`、`F⁺ = max(F, 0)`
- fr の和 `Σfr ≥ 1` なら `fr の列 = F⁺ × fr / Σfr`、`Σfr < 1` なら `F⁺ × fr`(CSS Grid §12.7.1)
- 列 c の開始 `X_c = Σ_{k<c}(列_k + column-gap)`
- 項目の領域: `x₀ = X_a`、`領域の幅 A = X_{b−1} + 列_{b−1} − X_a`
- `width: auto` かつ `stretch` なら `w = A`、`x = x₀`。それ以外は `w = <px>`、`x = x₀`(start・stretch)、`x₀ + (A − w)/2`(center)、`x₀ + A − w`(end)
- center・end は `w ≤ A` のときだけ L1(はみ出すときの既定の揃えは測るまで外す)

### Flex(第一段: `flex-direction: row`、`flex-wrap: nowrap`)

| 性質 | L1 で受け付ける値 |
|---|---|
| コンテナの `height` | `<px>` |
| `gap`(`column-gap`) | `<px>` |
| `flex-basis` | `<px>`(項目の `width` は書かない) |
| `flex-grow` | 0 以上の数 |
| `flex-shrink` | 0 か 1 以上(和が 1 未満になる凍結を避ける) |
| `min-width` | `<px>`(既定 0)。`min-width ≤ flex-basis` |
| `justify-content` | `flex-start`(`normal`・`start`)・`flex-end`(`end`)・`center`・`space-between`・`space-around`・`space-evenly` |
| `align-items` / `align-self` | `stretch`(既定)・`flex-start`・`center`・`flex-end` |
| 項目の `height` | `auto` か `<px>` |

式(n 個の項目、`T = W − (n − 1) × gap`、`free = T − Σ basis`):

- 伸びるとき(`free ≥ 0`): `Σgrow = 0` なら `size = basis`。`Σgrow ≥ 1` なら `size = basis + free × grow / Σgrow`、`Σgrow < 1` なら
  `basis + free × grow`(CSS Flexbox §9.7)。max がないので凍結はない
- 縮むとき(`free < 0`): `s = shrink × basis` とし、ある `t ≥ 0` について `size = max(min, basis − s × t)`(`s = 0` なら basis)、
  `Σ size = T`。そのような t がない(すべて min でも T を超える)ときは `size = (s > 0 ? min : basis)`。
  §9.7 の凍結の繰り返しは、min だけで凍る場合、この「共通の t による水位の式」と同じ結果になる(凍結した項目は min に止まり、
  残りは縮め係数に比例して同じ t で縮む)。凍結の手順を式で書かずに、結果の性質で定義する
- 余り `L = T − Σ size`。`L ≥ 0` のとき `justify-content` で配る(between は `L/(n−1)` を間に、around は `L/n` の半分ずつ両側に、
  evenly は `L/(n+1)`)。`L < 0` のときは `flex-start` と `space-between`(flex-start に戻る)だけを L1 とする
- 交差軸: `height: auto` かつ `stretch` なら `h = コンテナの height`、`y = 0`。それ以外は `h = <px>`、`y` は start で 0、center で
  `(H − h)/2`、end で `H − h`(はみ出すときは start だけ L1)

### 第二段以降(この ADR の範囲外として記録)

文字を含む項目(ADR-0010 の幅の区間)、`%` と `calc()`、column、Grid の auto-placement・名前つきの線と領域・暗黙のトラック・`auto` の行、
subgrid、負の値の margin・padding・border、`flex-basis` が負。
engine はこれらの一部をすでに扱う。仕様に足すときは、同じく三つの照合を通す。第二段の項目の margin・padding・border、Flex の
`max-width`、`flex-wrap: wrap` は次の節で Lean に足した。

## 第二段(Lean だけが参照)

第二段は Lean(`models/lean/`)だけが定義する。Z3 の参照仕様(`models/layout/spec.mjs`)はこれらのフィールドを持つ設定を拒否する
(`tests/layout-spec.test.mjs`)。第一段の設定には何も変わらず、Lean = Z3 の比較は第二段の後も通る。

### 受け付ける値

| 性質 | L1(第二段)で受け付ける値 |
|---|---|
| 項目の `margin` / `padding` / `border` | 4 辺(上・右・下・左)の `<px>`、各 0 以上(Grid・Flex 共通) |
| 項目の `box-sizing` | `content-box`(既定)・`border-box`。`width` / `height` / `flex-basis` / `min-width` / `max-width` の読み方が変わる |
| Flex 項目の `max-width` | `<px>`(`none` が既定)。文字列は外 |
| Flex コンテナの `flex-wrap` | `nowrap`(既定)・`wrap` |
| Flex コンテナの `align-content` | `stretch`(既定)・`flex-start`(`wrap` のときだけ効く) |

`width: auto` の項目は `stretch` のときだけ L1(それ以外は中身の大きさで決まるので外)。

### 式(一行ずつ)

- 箱の大きさ(CSS Box Sizing §3.1): `content-box` は指定値が内容 box、`border-box` は内容 box = `max(0, 指定値 − (padding + border))`。
  border box = 内容 box + padding + border
- Grid(領域 `A`、margin `m₀`・`m₁`、padding + border `pb`): `auto` かつ `stretch` は `w = max(pb, A − m₀ − m₁)`、`x = x₀ + m₀`。
  指定値は border box `s` を margin box ごと置く: start・stretch は `x₀ + m₀`、center は `x₀ + m₀ + (A − (m₀ + s + m₁))/2`、
  end は `x₀ + A − m₁ − s`。center・end は `m₀ + s + m₁ ≤ A` のときだけ L1
- Flex の外側の大きさ(§9.7 1): 外側 = 内容 + padding + border + margin。凍結の手順の空き `free` は外側の大きさで数える。
  縮める重みは `shrink × 内容 box の basis`(外側の大きさではない。§9.7 4.c)
- Flex の clamp(§9.2 3・§9.7 4.d): `clamp(v) = max(min, min(v, max))`。min が max を超えるときは min が勝つ(CSS 2.1 §10.4)。
  border-box の min は内容 box に直すと `max(0, min − (padding + border))`。つまり border box は padding + border を下回らない(content-box の min はそのまま)
- 違反の合計 `Σ(clamp(target) − target)`: 0 なら全部を凍結、正なら min に動かされた項目、負なら max に動かされた項目を凍結(§9.7 4.e)。
  この符号の分岐を外して clamp された項目をすべて凍結すると誤りになる
- 行の分け方(§9.3 5): 項目を順に行へ入れ、`行の使用量 + gap + 外側の仮の主軸の大きさ ≤ W` の間は同じ行。行には最低 1 項目。
  gap は行の分け方に数える(CSS Box Alignment §8.1)。各行は第一段と同じ手順で別々に解く。`gap` は column-gap のみで、行どうしに隙間はない
- 行の交差軸(§9.4 8): 行の高さ = 行の項目の外側の仮の交差軸の大きさの最大。`align-content: stretch` は余った高さを行に等分、
  `flex-start` は上から積む。高さが足りないとき `stretch` は `flex-start` と同じ(Flexbox §8.4)なので、位置は L1 に残る
- 交差軸の項目(§9.6): `stretch` は行の高さから交差軸の margin を引いた大きさ(padding + border を下回らない)

### 三つの照合

1. 手計算(`tests/lean-cases.test.mjs`): Grid G1–G3、Flex F1–F3・M1–M6(max と凍結)・R1–R3(wrap)、L1 の外の設定を拒否するケース
2. Lean = engine(`tests/lean-oracle.test.mjs`): 第二段の Grid・Flex、Flex の max、wrap をランダムな設定 × 複数の幅で、engine の領域の式をその幅で
   評価して比べる(複数行になった設定があることも確かめる)
3. Lean = ブラウザー(`e2e/layout-lean.spec.mjs`): 同じ生成器の設定を Chromium・Firefox・WebKit で描いて比べる

許容差は、大きさが 0.05px、k 番目(0 始まり)の項目の位置が `0.05px + k/64` まで。WebKit は配った空き(space-evenly など)を 1/64px に
切り下げ、その切り下げが行に沿って足し合わさるため(「flex max」の種 6、W 640 で Lean 548.8333、WebKit 548.78125。切り下げた和にちょうど一致)。

### 壊した oracle が落ちたこと

`L1_ORACLE` に誤りを入れた版を渡して、比較が空振りでないことを確かめた。

- `distribute` の縮める量の掛け方が border-box で誤っていた版: Flex 第二段が engine と 3 ブラウザーで落ちる
- `place` の stretch から padding + border の下限を外した版: Grid 第二段が落ちる(`place_auto_ge_pb` の証明もコンパイルできなくなる)
- clamp された項目を違反の符号に関わらずすべて凍結した版: 「flex max」が engine と 3 ブラウザーで落ちる(手計算 M4 も落ちる)
- 行の分け方から gap を外した版: 「flex wrap」が落ちる(engine は種 2 の W 120.5、ブラウザーは種 2 の W 120)

### 照合で見つかったこと

- **engine の不具合(直した)**: Flex 項目の min-width が max-width を超えるとき、engine は max に clamp していた。CSS 2.1 §10.4 と 3 ブラウザーでは min が勝つ。
  最小の例: コンテナ 200px、`.i0{flex:0 1 180px}`、`.i1{flex:2 1 190px;min-width:50px;max-width:40px}` で、ブラウザーと Lean は 150/50、engine は 160/40 だった。
  直した: §9.7 の行の解決(`resolveFlexLine`)の入口で、定数の max が定数の min より小さい項目の実効の max を min にする。4.d–e で max を
  超えた目標は min に clamp され、そこで凍結される(`packages/veriss/test/flex-min-over-max.test.mjs`)。この設定を「flex max」と「flex wrap」の
  engine との比較から除いていたのも外した。wrap の行分けの仮説サイズは、もとから min が勝っていた
- **oracle の実行**: 以前は elan に既定のツールチェーンがないと、Lean の oracle の実行が黙って飛ばされていた(`lake --version` を `models/lean` の外で
  実行していたため)。`models/lean` の中で実行するように直した。飛ばすのは Lean がないときだけで、ビルドの失敗はエラーになる

### 証明

`freeSpace_nonneg`・`frUnit_nonneg`・`sum_sizes`・`columns_fill`・`resolveLoop_items` は第一段から残した。足したもの:

- `place_auto_ge_pb`・`place_auto_fills`: `auto` の border box は padding + border を下回らず、margin box が収まるなら領域をちょうど埋める
- `resolve_within`(`resolve_ge_min` を置き換え): どの項目も min 以上、min ≤ max なら max 以下、min > max なら min ちょうど
- `step_progress`・`resolveLoop_all_frozen`(と補題): 凍結の手順は 1 周ごとに少なくとも 1 項目を凍結し、項目数 + 1 周でどれも凍結される
- `sumBy_append`・`breakLines_flatten`・`breakLines_fit`: 行を連結すると入力に戻る(並べ替えも欠落もない)。2 項目目以降は行からはみ出さない

`sorry` なし。`#print axioms` は `propext`・`Classical.choice`・`Quot.sound` だけ。

L1 の外として `Main.lean` が拒否するもの: 負の margin・padding・border、負の `flex-basis`・`min-width`・`max-width`、文字列の `max-width`、
`auto` の大きさと `stretch` 以外の揃えの組み合わせ。

## 検証

- `tests/layout-spec.test.mjs`: 手計算との一致、engine との範囲全体での一致(違いが UNSAT)、壊した仕様(fr の配り方を変えたもの)で
  SAT になること
- `e2e/layout-spec.spec.mjs`: ランダムな L1 の設定を 3 ブラウザーで描き、仕様の座標と 0.05px まで一致すること

## Lean による定義と証明(実装済み)

`models/lean/`(Lean 4.36、Mathlib なし)に三つ目の定義を置いた。Flex は §9.7 の凍結の手順そのもので書き、Z3 の仕様(結果の性質)と
独立にした。証明した性質: fr の空きと単位が負にならない、固定のトラックが収まり fr の和が 1 以上ならトラックと gap が幅をちょうど
埋める、凍結の手順が項目を入れ替えない、どの項目も min を下回らない(第二段の証明 `resolve_within` などは「第二段」の節)。実行ファイルを oracle にして、Z3 の仕様と(有理数で厳密に)、
engine と(領域の式をその幅で評価して)、ランダムな設定 × 12 の幅で一致することを確かめた(`tests/lean-oracle.test.mjs`)。

**照合の不具合の修正**: ランダムな設定を作る乱数(xorshift32)が、小さな種で最初にとても小さな値を出していた。そのため、Flex の設定は
すべて項目 1 つ、Grid はすべて 1 列で、照合が一部の場合しか試していなかった(Lean に誤りを入れた版で比較が落ちなかったことで気づいた)。
種を混ぜて最初の値を捨てるように直し、engine との範囲全体の照合(Grid 115・Flex 477 の領域)、3 ブラウザーとの照合、Lean との照合を
回し直して、どれも一致した。

## 未決の点

- Lean で証明する性質を広げる(凍結の手順と「共通の水位」の式が同じ結果になること、W に対して単調、重ならない)
- engine を仕様から作り直すか(今は照合だけ)
