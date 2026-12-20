# ADR-0027: 入れ子の L1 に、中身で高さが決まる auto の行を足す

- 状態: 実装(`models/lean/L1/Nest.lean`、oracle、engine と 3 ブラウザーとの照合)
- 日付: 2026-12-20
- 関係: [ADR-0025](0025-nested-l1.md)(入れ子の L1)、[ADR-0026](0026-typed-layout-values.md)(型付きの値)

## 背景

ADR-0025 の入れ子の L1 では、大きさは親から子へ上からだけ決まる。grid の行は `px` だけなので、「行の高さを中身に合わせる」
(`grid-template-rows: auto`)が書けない。普通の UI でいちばんよく使う書き方の一つで、スタイル言語として足りない所だった。

## 判断

grid の行に `auto` を足す。高さが下から上へ流れる経路は、この行だけにする。

- `auto` の行の高さは、その行だけに置かれた item の寄与の最大(item がなければ 0。CSS Grid §12.4〜12.5 の max-content の寄与)。
  寄与は、書いた高さの border box か、高さ `auto` なら中身の高さに padding と border を足したもので、上下の margin を足す。
- 中身の高さ(`Node.height`)は幅によらない値に限る。
  - 葉に宣言した中身の高さ(`content: {height}`。文字の 1 行なら line-height)
  - grid は行と gap の和
  - 折り返さない flex は item の外側の交差軸の大きさの最大(§9.4 step 8、1 行)
- 幅で変わるものは `none` にし、oracle が L1 の外として拒む。
  - 折り返す flex の高さ(行の数が幅で変わる)
  - `auto` の行と別の行にまたがる item(寄与を 1 つの行に割り当てられない)
- `auto` の行を持つ grid には `align-content: start` を書く。既定の `normal` では、確定した高さの余りで `auto` の行が伸びる
  (§12.3 の stretch auto tracks)。lowering が出す CSS を選べるので、伸ばさない形に固定する。

どの値も幅によらない定数なので、配置は今までどおり W の区分線形な式のままである。

### 定理

- `layout_roots_grid_heights`: 子の中身の高さが同じなら、grid の item の箱は同じ。子はそれ以外で親に効かない。
- `layout_roots_grid_fixed`: `auto` の行がなければ、grid の item の箱は入れ子のない L1 の配置と同じ(ADR-0025 の性質がそのまま残る)。
- `layout_roots_flex`: flex の item の箱は子によらない(変わらず)。

どれも `sorry` なし、`#print axioms` は `propext`・`Classical.choice`・`Quot.sound` だけ。

## 照合

| 照合 | 場所 | 結果(2026-12-20、手元) |
|---|---|---|
| 手で計算した 1 件、L1 の外として拒む 2 件 | `tests/lean-nest.test.mjs` | 一致 |
| Lean = engine。`auto` の行と中身の高さを持つランダムな入れ子 60 個 × 8 幅 | 同上 | 3016 箱(うち子 2070 箱)が厳密に一致。Unknown は 1 設定 |
| Lean = Chromium・Firefox・WebKit。深さ 1〜3、`auto` の行あり・なし | `e2e/layout-lean-nest.spec.mjs` | すべて一致 |

ランダムな入れ子 60 個のうち 29 個が `auto` の行を持つ(行は 57 本)。生成器(`models/layout/nest.mjs` の `randomNested`)は、
oracle が拒む組み合わせを避けるために `Node.height` の規則を JS に写した `contentHeight` を使う。照合の参照は Lean のほうである。

手で計算した 1 件は、最初の期待値が間違っていた。`auto` の行の中の高さ `auto` の item は、行の高さまで引き伸ばされる
(固有の高さの 26px ではなく、行の 32px から margin を引いた 28px)。Lean の値が正しかった。

比較が空振りでないことは、誤りを入れた oracle で確かめた。

- 寄与から margin を落とす版: e2e の `auto` の行の 3 件が落ちる。
- 折り返さない flex の高さに padding と border を足さない版: e2e の 1 件が落ちる。

## 言語への影響

ADR-0026 の型付きの値では、まだ `auto` の行を書けない。次に足すもの:

- `grid({rows: [auto, 40]})` のような行の指定と、`slot` の文字の契約から中身の高さ(1 行なら line-height)を出す経路。
- 型で拒んでいる「折り返す行の高さ `auto` の item の slot」は、そのまま拒む(行の高さが幅で変わるので、この段の外)。
