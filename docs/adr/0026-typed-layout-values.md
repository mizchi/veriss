# ADR-0026: 入れ子の L1 を書く型付きの値

- 状態: 試作を実装(`models/style/layout.ts`)。JSX や各ライブラリとの結び付けは未実装
- 日付: 2026-12-20
- 関係: [ADR-0015](0015-checkable-style-languages-and-portable-layout.md) 案 D、[ADR-0025](0025-nested-l1.md)

## 背景

ADR-0025 で、言語の意味を Lean の入れ子の L1(`Node`)で定義し、CSS を出力先にすると決めた。その上に載せる構文として、
ADR-0015 の案 C(テンプレート言語)と案 D(TypeScript の型付きの値)などを比べ、案 D を選んだ。
案 D は compiler が要らず、どの UI ライブラリからも使え、Web 以外のホストにも同じ値を渡せる。

## 判断

`grid(props, cells)`、`cell(props, child?)`、`flex(props, items)`、`item(props, child?)`、`fr(n)` で入れ子の L1 を書く。
`toConfig(root)` は入れ子の L1 の設定(Lean の oracle の入力)を返す。CSS と HTML は `models/layout/nest.mjs` が出力する。

L1 で決められない書き方は型で拒む。

| 拒む書き方 | 理由 | 今の veriss での対応 |
|---|---|---|
| grid に flex の item、flex に grid の cell を入れる | 親の display で意味のない宣言になる | `W_LAYOUT_DECLARATION_INERT` |
| 寄せた cell に幅を、寄せた item に高さを書かない | 中身で大きさが決まる(L1 の外) | Unknown |
| flex に高さを書く | 入れ子の flex は項目の高さを使う。root の高さは `toConfig` に渡す | - |
| 折り返す flex の、高さ `auto` の item に子を置く | 行の高さが中身で決まり、子の大きさが親に戻る | oracle が拒む |
| root の flex に高さを渡さない | 交差軸の大きさが決まらない | - |
| 長さに `px` と `fr` 以外を使う | L1 の外 | - |

型で書けない数の条件(grid の線がトラックの中にあること、長さが負でないこと)は、`toConfig` が `RangeError` を投げる。

## 確かめたこと

- `tsc -p models/style` が `models/style/types.check.ts` を通る。このファイルは、受け付ける例と、拒む 8 件を `@ts-expect-error`
  付きで並べる。tsc は誤りのない行の `@ts-expect-error` を誤りにするので、8 件はどれも実際に拒まれている
  (指示を外すと型エラーがちょうど 8 個になることも手元で確かめた)。
- 値から作った設定が、手で書いた設定と同じになり、Lean の oracle で手計算どおりの箱になる(`tests/style-layout.test.mjs`)。
- 設定から CSS への lowering は、ADR-0025 の照合(engine と 3 ブラウザー)で確かめている。

TypeScript は root の devDependencies に `typescript@7.1.2` として足した。実行は Node 24 の型の除去で `.ts` をそのまま読む。

## 次の段

1. JSX と結び付ける。値を要素に渡し、class 名と CSS を出力する(React・Solid・Vue のどれでも同じ値を使う)。
2. 文字の上下限(ADR-0015 案 B の `text`、ADR-0019 / 0020)を item の大きさの区間として足す。
3. 値を Web 以外のホストのレイアウトエンジン(ADR-0015 の crater、Yoga)に渡す。
