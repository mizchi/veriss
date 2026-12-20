# ADR-0028: L1 の flex を Yoga へ下ろし、Lean と同じ箱になる範囲を測る

- 状態: 実験(`models/yoga/yoga.mjs`、`tests/lean-yoga.test.mjs`)
- 日付: 2026-12-20
- 関係: [ADR-0018](0018-coordinate-subset.md)(L1 の Lean モデル)、[ADR-0026](0026-typed-layout-values.md) の「次の段」2(Web 以外のホスト)

## 背景

ADR-0026 の型付きの値は、Lean の L1 を言語の定義にして、CSS を出力の 1 つにしている。そうであれば、同じ値を Web 以外の
レイアウトエンジンに渡しても、Lean と同じ箱になるかを確かめられる。最初の相手には Yoga(`yoga-layout`、React Native の
レイアウトエンジン)を選んだ。npm から入り、wasm で Node の中で動くので、ブラウザーを起こさずに単体テストで照合できる。

## 判断

- Yoga 3.2.1 には grid がないので、下ろすのは入れ子のない flex の行だけにする。grid は `outside` が理由を返す。
- Yoga が CSS と違う所を 4 つ測った。lowering で補えるものは補い、補えないものは L1 の外(比べると Unknown)にする。

| 違い | 扱い | 根拠(Lean との照合) |
|---|---|---|
| 縮める量の重みに、中身ではなく border box の flex-basis × shrink を使う(CSS は §9.7 の scaled flex shrink factor で中身の flex-basis) | lowering で shrink に「中身の basis / border box の basis」を掛けて渡す | 補わないと 4575 幅のうち 486 幅でずれる |
| grow の合計が 1 未満のとき free space に合計を掛ける規則を、縮めるときにも当てる | `grow`: 0 < grow < 1 の item を外にする | 外にした設定の 2370 幅のうち 575 幅でずれる |
| min-width・max-width で切った大きさから伸縮を始める(CSS は flex-basis から始め、後で切る) | `basis`: flex-basis が [min, max] の外にある item を外にする | 86 幅のうち 60 幅でずれる |
| 折り返す行で、item の上下の margin を行の高さと `align-self: center` に数えない | `margin`: 折り返す行で上下の margin を持つ item を外にする | 3248 幅のうち 1551 幅でずれる |

- さらに、ある幅で item が min・max・0 に当たる(clamp される)と、CSS は §9.7 の固定を繰り返すが、Yoga は少ない回数で
  済ませる。これは幅ごとの条件なので、Lean の結果で clamp された item がある幅は Unknown にする(`clamped`)。例えば
  basis 100・grow 1・shrink 2 の item と basis 100 の item を幅 10 に置くと、CSS と Lean は 0 と 10、Yoga は 110 と 100。
  条件を満たす設定でも、clamp される 2504 幅のうち 142 幅でずれた。
- Yoga は既定で辺を画素に丸めるので、`setPointScaleFactor(0)` で丸めを切る。Yoga の値は 32 bit の浮動小数なので、
  Lean の有理数とは 1e-3 の差まで同じとみなす。

## 照合

`tests/lean-yoga.test.mjs`(CI の lean の job が `tests/lean-*.test.mjs` として回す)。stage 2 のランダムな flex
(縁あり、max-width あり、折り返しあり)を種類ごとに 1000 個、11 幅で比べる。

| 範囲 | 結果(2026-12-20、手元) |
|---|---|
| 理由がなく clamp もない幅 | 673 設定、4575 幅、7658 箱がすべて一致 |
| 理由が 1 つだけの設定 | 理由ごとに上の表の数だけずれる(理由が要ることの対照) |
| 補正を外した lowering | 486 幅でずれる(補正が要ることの対照) |

理由と補正は、ずれた例を 1 つずつ手で計算して見つけた。`grow` は 1 個の item(basis 200、grow 0.5、shrink 2、幅 120)で、
CSS は 120、Yoga は 60。`basis` は max 40 で basis 140 の item で、CSS は 140 から縮め、Yoga は 40 から縮める。

## 残り

- 入れ子(flex の中の flex)。Yoga は入れ子をそのまま扱えるので、ADR-0025 の入れ子の設定のうち flex だけのものを比べる。
- `auto` の行(ADR-0027)にあたるものは Yoga の flex にはない。中身の高さは、折り返さない flex の高さ `auto` として渡せるかを測る。
- clamp される幅を Unknown にせず、Lean が固定の結果を先に計算して Yoga に渡す道もある。ただしそれは Yoga に配置させず、
  Lean の箱を描かせるだけになる。
