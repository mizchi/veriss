# ADR-0025: L1 の入れ子と、形式モデルを意味とするスタイル言語への道筋

- 状態: 第一段を実装(Lean の定義と定理、oracle、engine と 3 ブラウザーとの照合)。言語の構文は未定
- 日付: 2026-12-20
- 関係: [ADR-0014](0014-component-style-language.md)、[ADR-0015](0015-checkable-style-languages-and-portable-layout.md)、[ADR-0018](0018-coordinate-subset.md)

## 背景

ADR-0014 と ADR-0015 は、CSS から安全な部分を切り出してスタイル言語を作る案を比べた。どの案も、切り出す前に CSS の意味を
決める必要があり、実質的に CSS 全体の形式化になる。ここで止まっていた。

向きを逆にする。言語の意味を形式モデル(`models/lean` の L1)で定義し、CSS は出力先にする。出力する CSS は lowering が
選ぶので、ブラウザーと照合する範囲は出力の像だけで済む。CSS 全体を形式化しなくてよい。

ADR-0018 の L1 は、1 段の容器(Grid と row の Flex)と中身のない項目に限られていた。言語の項として使うには、項目が別の容器を
持てる入れ子が要る。

## 判断

L1 に入れ子を足す。大きさは親から子へ上からだけ決まる。

- 項目は子の容器を持てる(`Node = leaf | grid Grid (List Node) | flex Flex (List Node)`、`models/lean/L1/Nest.lean`)。
  子は項目の内容 box(border box から padding と border を除いたもの)に置く。
- 子の flex 容器の高さは、項目の内容 box の高さにする。伸ばされた項目の交差軸の大きさは確定している
  (CSS Flexbox §9.8、CSS Grid §6.6 / §11.3)。子の grid 容器は行が `px` なので高さを使わない。
- 子の中身は項目の大きさに戻らない。L1 は中身で決まる大きさを使わないので、ブラウザーでもそうなる。
  - トラックは `px` か `minmax(0, fr)`、flex の項目には `min-width` を書く。
  - 折り返す flex 容器の高さ `auto` の項目は、行の高さを中身で決める(§9.4 step 7)。そこに子を置くときは高さを書く。
    書かない設定と、子の容器が自分の高さを書く設定は、oracle が L1 の外として拒む。

### 定理

`layout_roots_grid` と `layout_roots_flex`: 容器の項目の箱は、子が何であっても入れ子のない L1 の配置と同じになる。
子を変えても、その項目と兄弟の箱は動かない。`sorry` はなく、`#print axioms` は `propext`・`Classical.choice`・`Quot.sound`
だけ。

定理そのものは定義からすぐに出る。CSS の中身で決まる大きさは、この性質を一般には満たさない。照合で確かめているのは、
lowering が出す CSS でブラウザーと engine がこの性質を守ることである。

## 照合

| 照合 | 場所 | 結果(2026-12-20、手元) |
|---|---|---|
| 手で計算した 1 件、L1 の外として拒む 2 件 | `tests/lean-nest.test.mjs` | 一致 |
| Lean = engine。ランダムな入れ子 60 個 × 8 幅 | 同上 | 2646 箱(うち子 1704 箱)が厳密に一致。Unknown は 1 設定 |
| Lean = Chromium・Firefox・WebKit。深さ 1〜3 × 60 個 × 5 幅 | `e2e/layout-lean-nest.spec.mjs` | 0.05px(位置は WebKit の丸めの分を足す)以内で一致 |

比較が空振りでないことは、誤りを入れた oracle で確かめた。

- 子を border box に置く版(padding と border を無視する): 単体テストと e2e の両方で落ちる。
- 子の flex 容器の高さを 0 にする版: `layout_roots_flex` が証明できなくなり、ビルドが止まる。
  定理を外してビルドすると、e2e で落ちる。

`models/lean` を使うテストは、ほかの Lean のテストと同じく Lean のない環境(今の CI)では飛ばす。

## 次の段

1. 構文を載せる。意味は `Node` なので、構文(ADR-0014 案 C のテンプレート言語か、ADR-0015 案 D の TS の値)は後から選べる。
   lowering は `models/layout/nest.mjs` の `nestedCSS` / `nestedHTML` を出発点にする。
2. 中身で決まる大きさのうち、上下限を宣言できるもの(文字の長さと行数。ADR-0015 案 B の `text`、ADR-0019 / 0020)を
   項目の大きさの区間として足す。高さが下から上へ流れる経路は、ここで初めて入る。
3. 入れ子についての性質を足す。たとえば、子の固定の大きさの和が項目の内容 box に収まるなら、子は項目からはみ出さない。
4. CI に Lean を入れる。
