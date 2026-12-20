# ADR-0026: 入れ子の L1 を書く型付きの値

- 状態: 試作を実装(`models/style/layout.ts`、`render.ts`、`check.ts`)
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
| 折り返す flex の、高さ `auto` の item に子や `slot` を置く | 行の高さが中身で決まり、子の大きさが親に戻る | oracle が拒む |
| root の flex に高さを渡さない | 交差軸の大きさが決まらない | - |
| 長さに `px` と `fr` 以外を使う | L1 の外 | - |

型で書けない数の条件(grid の線がトラックの中にあること、長さが負でないこと)は、`toConfig` が `RangeError` を投げる。

## 確かめたこと

- `tsc -p models/style` が `models/style/types.check.ts` を通る。このファイルは、受け付ける例と、拒む件を `@ts-expect-error`
  付きで並べる。tsc は誤りのない行の `@ts-expect-error` を誤りにするので、どの件も実際に拒まれている
  (指示を外すと、型エラーの数が拒む件数とちょうど同じになることも手元で確かめた)。
- 値から作った設定が、手で書いた設定と同じになり、Lean の oracle で手計算どおりの箱になる(`tests/style-layout.test.mjs`)。
- 設定から CSS への lowering は、ADR-0025 の照合(engine と 3 ブラウザー)で確かめている。

TypeScript は root の devDependencies に `typescript@7.1.2` として足した。実行は Node 24 の型の除去で `.ts` をそのまま読む。

## UI ライブラリとの結び付け

`compile(root, className)` は CSS を、`render(sheet, h, slots)` は要素の木を作る。`h` は `h(type, props, ...children)` の形の
要素の工場(React の `createElement`、Vue と Preact の `h`、Solid の `solid-js/h`)で、ライブラリには依存しない。
中身は `slot(name)` を置いた item に入る。木にない名前の中身を渡すと例外にする(綴りを間違えた中身が黙って消えないように)。

L1 では、葉の item の中身は箱を変えない。トラックは `px` か `minmax(0, fr)`、flex の item には `min-width` を書き、
交差軸の大きさは行のものになるためである。例外は折り返す flex の高さ `auto` の item で、行の高さが中身で決まる。
そこに `slot` を置くことは、子の容器と同じく型で拒む。

確かめたこと:

- 葉に長い文字・折り返せない単語・500px の箱・大きな文字の段落を入れても、ランダムな入れ子 60 個 × 5 幅で、どの箱も Lean の値の
  ままだった(Chromium・Firefox・WebKit、`e2e/layout-lean-nest.spec.mjs`)。対照として、折り返す flex の高さ `auto` の葉に
  入れると箱が動く。
- `render` の出力は、その e2e が使う HTML(`nestedHTML` に同じ class と中身を渡したもの)と同じになる。React の
  `createElement` と `renderToStaticMarkup`、Vue の `h` と `renderToString` でも同じ markup になる(`tests/style-render.test.mjs`)。
  Solid の `h` は DOM が要るので、まだ試していない。

## 文字の契約と veriss での検査

L1 では中身が箱を変えないので、文字の上下限はレイアウトの式を変えない。変わるのは「この文字はこの箱に収まるか」という主張で、
それを viewport の幅の範囲全体で決める仕組み(フォントから導く文字幅、`boxes` の `text` と `wrap`。docs/layout-checking.md の
「フォントから導出するテキスト寸法」)は veriss にすでにある。Lean を広げずに、出力した CSS と HTML を veriss で検査する。

- `slot(name, text)`: `text` は `font` と、固定の文字列(`content`)か文字集合と最大の長さ(`characters`・`maxLength`)、
  `wrap`(`one-line`・`nowrap`・`normal`・`anywhere`)。長さだけの契約は型で拒む。
- `compile` は契約を veriss の `boxes` にし、その item の `font`(`nowrap` なら `white-space` も)を CSS に書く。
  契約で測るフォントと CSS のフォントが、作り方の上で食い違わない。
- `check(sheet, {viewport, fonts, slots})` は、root を viewport の幅いっぱいに置いたページとして veriss で解析する。
  固定の文字列を持つ slot に別の文字を渡すと例外にする。

確かめたこと:

- 1 行に収まるタイトルは verified、長いタイトルは `E_LAYOUT_CONTENT` で violated になり、範囲は viewport の幅 320〜449.36px
  (`tests/style-check.test.mjs`)。
- Chromium で、報告の範囲の端の両側(449px と 450px)と viewport の範囲の端で行数を数え、折り返す幅と報告の範囲が一致した
  (`e2e/layout-style-text.spec.mjs`)。この e2e は最初、`setContent` の about:blank でフォントが読み込まれず、代わりの
  フォントで 28px 早く収まって食い違った。http の origin から配り、フォントが読み込まれたことを assert するようにした。

## 次の段

1. 中身が大きさに戻る経路(高さ `auto` の行、折り返す行の `auto` の item)。文字の契約の高さ(行数 × line-height)を
   箱の高さの区間として Lean に入れる。今はそこを型で拒んでいる。
2. 値を Web 以外のホストのレイアウトエンジン(ADR-0015 の crater、Yoga)に渡す。
3. Solid の `h` と、client 側の描画(hydration)での確認。
