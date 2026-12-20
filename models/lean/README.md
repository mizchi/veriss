# L1 の Lean による定義と証明(oracle)

[ADR-0018](../../docs/adr/0018-coordinate-subset.md) の座標計算サブセット L1 の、Lean 4 による三つ目の定義(Mathlib なし、
Lean 4.36 の標準だけ)。Z3 の仕様(`models/layout/spec.mjs`)とも engine とも独立に書いた。

- `L1/Edges.lean`: 項目の margin・padding・border と `box-sizing` による内容 box と border box の変換(`L1.Box` が border box の名前なので Box ではなく Edges)
- `L1/Grid.lean`: トラック(`px`・`minmax(0, fr)`)、fr の配り方(CSS Grid §12.7.1)、領域と self の揃え
- `L1/Flex.lean`: row の Flex(nowrap と wrap)。min と max の clamp、外側の大きさ(margin・padding・border を含む)、§9.3 の行の分け方、行ごとの配置。伸び縮みは CSS Flexbox §9.7 の**凍結の手順そのもの**(Z3 の仕様は「共通の水位」という結果の
  性質で書いたので、二つは別々の定義)。係数の和が 1 未満のときの規則(§9.7 4.b)も手順どおり
- `L1/Nest.lean`: 入れ子([ADR-0025](../../docs/adr/0025-nested-l1.md))。項目は子の容器を持て、子は項目の内容 box に置く。`layout_roots_grid`・`layout_roots_flex`: 項目の箱は子が何であっても入れ子のない配置と同じ(大きさは上からだけ決まる)。oracle は項目の `child` を読み、箱を文書の順(項目、その子)に返す
  - `auto` の行([ADR-0027](../../docs/adr/0027-auto-rows.md)): 行の高さはその行だけに置かれた item の寄与の最大。子の中身の高さ(`Node.height`: 宣言した中身、grid の行の和、折り返さない flex の最大)は幅によらず、折り返す flex と、`auto` の行と別の行にまたがる item は `none`(oracle が拒む)。`layout_roots_grid_heights`: 子の中身の高さが同じなら item の箱は同じ。`layout_roots_grid_fixed`: `auto` の行がなければ入れ子のない配置と同じ
- `L1/Theorems.lean`: 証明した性質(`sorry` なし。`#print axioms` は `propext`・`Classical.choice`・`Quot.sound` だけ)
  - `freeSpace_nonneg`・`frUnit_nonneg`: fr の空きと 1 単位は負にならない
  - `sum_sizes`・`columns_fill`: 固定のトラックが収まり fr の和が 1 以上なら、トラックと gap の和はコンテナの幅にちょうど等しい
  - `resolveLoop_items`: 凍結の手順は項目を入れ替えない(対象と凍結の印だけを変える)
  - `place_auto_ge_pb`・`place_auto_fills`: `auto` の border box は padding + border を下回らず、margin box が収まるなら領域を埋める
  - `resolve_within`(`resolve_ge_min` を置き換え): どの項目も min 以上、min ≤ max なら max 以下、min > max なら min ちょうど
  - `step_progress`・`resolveLoop_all_frozen`: 凍結の手順は 1 周ごとに項目を凍結し、項目数 + 1 周でどれも凍結される
  - `breakLines_flatten`・`breakLines_fit`: 行を連結すると入力に戻る。2 項目目以降は行からはみ出さない
- `Main.lean`: oracle の実行ファイル。`[{"config": …, "W": …}]` を標準入力から読み、箱を厳密な有理数(`"n/d"`)で返す

```sh
(cd models/lean && lake build)        # 定義・証明・oracle(elan で Lean を入れる)
node --test tests/lean-oracle.test.mjs # Lean = Z3 の仕様(厳密)、Lean = engine(第一段・第二段・max・wrap)
node --test tests/lean-cases.test.mjs                 # 手で計算した第二段のケース
pnpm test:e2e -- e2e/layout-lean.spec.mjs             # Lean = Chromium / Firefox / WebKit
node --test tests/lean-nest.test.mjs                   # 入れ子: 手計算、拒む設定、Lean = engine
pnpm test:e2e -- e2e/layout-lean-nest.spec.mjs        # 入れ子: Lean = Chromium / Firefox / WebKit
```

`models/lean/oracle.mjs` が実行ファイルをビルドして走らせる。テストは Lean がないときだけ理由を書いて飛ばし、ビルドの失敗はエラーにする。`L1_ORACLE=<実行ファイル>` で別の oracle(わざと誤りを入れた版)を
渡せる。誤りを入れた版(§9.7 4.b を外す、縮めるときに shrink を basis に掛けない)は、どちらの比較でも落ちることを確かめた。壊した oracle の全一覧は ADR-0018 の「第二段」の節にある。
