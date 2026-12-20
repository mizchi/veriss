# ADR-0030: TSRX のコンポーネントを target の compiler の出力で検査する(veriss-tsrx)

状態: 採用

## 背景

[TSRX](https://github.com/tsrx-org/tsrx)(TypeScript Render Extensions、MIT)は、TypeScript にテンプレートを文として書く
拡張で、`@if` / `@else`、`@for (… of …; index i; key …) {} @empty {}`、`@switch` / `@case` / `@default`、
`@try` / `@pending` / `@catch` を専用の構文で持つ。`<style>` は書いた位置の兄弟とその下にだけ当たる。parser と analyzer
(`@tsrx/core`)が framework に依らない AST を作り、target ごとの compiler(`@tsrx/solid`、`@tsrx/react`、`@tsrx/ripple`)が
各 framework のコードへ変換する。isle を TSRX の target として作り直すことにしたので(isle の ADR 0010)、veriss で `.tsrx` を
検査できるようにする。

## 決定

- **target の compiler の出力を、その target を読む adapter で読む。** `.tsrx` を `@tsrx/solid` で compile すると Solid 2.0 の
  TSX になる(`@if` は `<Show>`、`@for` は `<For>`(key は `keyed`)、`@switch` は `<Switch>` / `<Match>`、`@try` は
  `<Errored>` / `<Loading>`、scope 付きの `<style>` は scope の各要素の `tsrx-<hash>` class と、それを選ぶ CSS)。これを
  veriss-solid の 2.0 の方言で読む。TSRX の構文を自前で読む実装にしなかったのは、状態と scope の class を target が描く
  ものに一致させるため。scope の規則(`<style>` を持つ要素自身は scope の外)と hash を推測で再現せず、compiler の結果を使う。
- **位置は source map で `.tsrx` に戻す。** compiler の出力はテンプレートを 1 行に書くので、行だけでは戻せない。
  veriss-react の `expandReact` に `lineMap`({line, column} を元の位置へ写す関数)を足し、`data-veriss-src-line`、
  template のエラー、`<Loading>` / `<Errored>` の状態名の位置に使う。
- **target は option にし、最初は `solid` だけを読む。** ほかは `U_TSRX_TARGET` の Unknown にし、成功にしない。`@tsrx/react`
  の出力は `class` と `className` が混ざり、`@switch` を即時関数の `switch` 文にするので、veriss-react がそのまま読めない
  (2026-12-20、0.5.21 で確かめた)。
- **component** は default export、なければ export した関数が一つのときそれ、ほかは `component` で名前を受ける。
- **scope の hash** は file 名と CSS から決まる(測定)。CLI は絶対 path を渡すので、base name で compile して、出力が
  checkout の場所に依らないようにする。
- **compile できない `.tsrx`** は compile error にする。acorn の `SyntaxError`(`loc` が {line, column})と、TSRX の規則の
  エラー(`code` が `TSRXnnnn`、`loc` が {start, end})の両方を、その行で返す。
- **依存は完全に固定する**(`@tsrx/core` 0.13.3、`@tsrx/solid` 0.4.21)。TSRX は beta で、出力の形が版で変わりうる。上げると
  きは `examples/tsrx` の fidelity テストを通す。

## Unknown にしたもの

- **key 付きの `@for` が、マークアップで item を読むとき**(`U_TSRX_FOR_KEYED_ITEM`)。`@tsrx/solid` 0.4.21 は
  `<For keyed={(item) => item.id}>{(item, i) => <li>{item.title}</li>}</For>` と書くが、Solid 2.0 は `keyed` に関数を渡した
  `<For>` の子へ item を accessor として渡すので、`item.title` は undefined になり、文字が空で描かれる。solid-js 2.0.0-rc.3
  (`@tsrx/solid` の peer)と 2.0.5 の SSR で測った。key のない `@for` と、key があってもマークアップが item を読まない
  (handler だけが読む)ものは読む。
- **`@catch`**。target が error の束縛を `<Errored>` の fallback の中の文として書くので、veriss-solid の
  「fallback の関数が JSX を返す以外のことをする」Unknown になる。
- veriss-solid が 2.0 で読まないもの(子コンポーネント、`<Dynamic>`、`<Portal>` など)は、code を `U_TSRX_*` に言い換えて
  そのまま出す。

## 確かめ方

`examples/tsrx/test/` で、`fixtures/*.tsrx` を `@tsrx/solid` で compile し、Solid 2.0.5 の SSR(babel-preset-solid 2 の
`generate: 'ssr'` と `@solidjs/web` の `renderToString`)で props の組をすべて描く。描いたマークアップの集合と、展開した状態の
集合が等しいことを確かめる(class、属性、構造。文字は有無だけを比べる)。key 付きの `@for` が item を空で描く測定もテストに
残す。`@pending` の状態は同期の SSR では描かれないので、fixture には入れていない。ブラウザーでの e2e は置いていない。
レイアウトの判定は veriss-solid と同じ経路で、TSRX に固有なのは状態と class の作り方だけなので、SSR との比較で足りるとした。

## 見送ったもの

- `@tsrx/react` と `@tsrx/ripple` の target。react は上のとおり veriss-react の読み方を広げる必要がある。ripple は対応する
  adapter がない。
- 一つの file にある複数の component をまとめて検査すること(今は `component` で一つを選ぶ)。
- scope 付きの CSS の中で見つかった誤りの位置を `.tsrx` の `<style>` の行へ戻すこと。今は CSS の誤りに行が付かない。
