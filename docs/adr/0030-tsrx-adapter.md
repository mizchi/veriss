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
- **target は option にし、最初は `solid` だけを読む**(後の追記で `react` と `isle` を値の方言で読むようにした)。ほかは `U_TSRX_TARGET` の Unknown にし、成功にしない。`@tsrx/react`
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
  (`@tsrx/solid` の peer)と 2.0.5、2.0.6 の SSR で測った。key 付きでは index も accessor で、`i === 0` はどの item でも
  偽になる(2.0.6 で測定)ので、マークアップが index を読むときも同じ Unknown にする。key のない `@for` と、key があって
  もマークアップが item と index を読まない(handler だけが読む)ものは読む。
- **key がなく index だけある `@for` が、マークアップで item を読むとき**(`U_TSRX_FOR_INDEXED_ITEM`)。`@tsrx/solid` は
  これを `<For keyed={false}>` と書き、Solid 2.0 は item を accessor、index を数として渡す。`{item.title}` は空で描かれ、
  `i === 0` は 1 件目で真になる(solid-js 2.0.6 で測定)。分割代入した item(`const { title } of items`)は target が memo
  を通して読むので描かれる(key 付きでも同じ。2.0.6 で測定)が、ほかの形は測っていないので、どちらの Unknown でも分割
  代入は item を読むものとして扱う。
- これらの検査は、検査する component の中の `@for` だけを見る(同じ module のほかの component のものは見ない)。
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

## 追記: 2 つの方言(値の方言を足した)

key 付きの `@for` が item を読めないのは、`@tsrx/solid` だけの問題ではなかった。Solid 2.0 の公式 compiler でも同じに
なる(2026-12-20 に再現)。

- 版: `@solidjs/compiler` 2.0.5(`.tsrx` を TSRX の frontend で直接読む。`syntax: "auto"` で file 名から決まる)、
  `solid-js` と `@solidjs/web` 2.0.6、`esbuild` 0.28.2。
- 手順: 次の component を `transform(source, {filename: 'C.tsrx', generate: 'ssr', hydratable: false})` で変換し、
  esbuild で型を落として、`@solidjs/web` の `renderToString` で items を 0、1、2 件にして描く。

  ```tsx
  export default function C({ items }: { items: { id: string; title: string }[] }) @{
    <ul>
      @for (const item of items; index i; key item.id) { <li class={i === 0 ? 'first' : 'rest'}>{item.title}</li> }
    </ul>
  }
  ```
- 結果: 1 件で `<ul><li class="rest"></li></ul>`、2 件で `<li class="rest"></li>` が 2 つ。`{item.title}` は空で、
  1 件目でも `i === 0` が偽になる。item も index も accessor のまま読まれている。

TSRX → Solid 2.0 の変換の不具合で、Solid の target を使う利用者にとっては、`U_TSRX_FOR_KEYED_ITEM` は正しい判定である。
一方で、言語としての TSRX の意味では、item は値、index は数で、React の target(`@tsrx/react`)はその意味で描く。
isle の target もこの意味で作る。そこで方言を 2 つにした。

- **値の方言**(`target: 'react'` か `'isle'`): `@tsrx/core` の AST から直接展開する(`src/values.mjs`)。props は型から
  決まる(boolean と literal の union は値ごと、配列は 0、1、2 件。省略できる配列は、渡されない状態も加える。空の配列とは別の markup を選びうるからである)。`@if` / `@else if` / `@else`、`@switch`、三項演算子は、
  値が分かれば分岐を一つ選び、分からなければ式の文字列を key にした状態の choice にする(veriss-react と同じ規則。
  同じ式は同じ choice になる)。`@for` は各 item をそれぞれの index(0、1、…)で展開し、item は分からない値として
  field を placeholder にする。item の field で決まる分岐は、すべての item で同じとする(仮定として出す)。`@try` は本体、
  `@pending`、`@catch` をそれぞれ状態にする。
- **solid の方言**(`target: 'solid'`): 今までどおり `@tsrx/solid` の出力を veriss-solid で読む。
- `target` を渡さないときは module の import で決める(`isle` か `react` を import していればその target、ほかは
  solid)。CLI では `--target solid|react|isle`(`--target=isle` とも書ける)で指定でき、指定した target が import による
  選択より優先する。import のない component を値の方言で読むときに使う。
- **scope の class** は、どちらの方言でも推測で作り直さない。`@tsrx/solid` で compile した出力の各要素の
  `tsrx-<hash>` を、source map で `.tsrx` の要素の位置へ戻して使う。scope を決めるのは `@tsrx/core` の
  pre-pass(target に共通)で、同じ component で値の方言と solid の方言の class が一致することをテストで確かめている。

確かめ方: `examples/tsrx/test/values.test.mjs` で、`fixtures/Board.tsrx`(key 付きの `@for` で item を読む、index で
class と文字を変える、`@if` / `@else if`、`@switch`、boolean の属性、scope 付きの `<style>`)の 18 状態を、それぞれ
`@tsrx/react` 0.5.21 の出力を `react-dom/server` 19.1.10 の `renderToStaticMarkup` で描いたものと 1 つずつ比べる。
正規化はテストの先頭に書いた 5 つだけ(comment、class と属性の順序、空の属性値、静的に分からない属性値、
分からない値の文字は items の title を `…` にして描く)。

値の方言で Unknown にしたもの: 展開しない子コンポーネント(`U_TSRX_CHILD_COMPONENT`。下の追記)、spread(`U_TSRX_SPREAD`)、式の
`style`(`U_TSRX_STYLE`)、静的に分からない class(`U_TSRX_DYNAMIC_CLASS`)、setup の `const` / `let` / 関数宣言
以外の文(`U_TSRX_STATEMENT`。値を変えうる)、名前に代入した `<style>` と `apply`(`U_TSRX_STYLE_APPLY`。scope の
map が運ばない class を付ける)、text でない値を描く式など評価しない式(`U_TSRX_EXPRESSION`)、`maxStates` を超えた
状態(`U_TSRX_LIMIT`。props の組み合わせと子の組み合わせを作る途中で打ち切り、打ち切ったら出す)。

値の方言の評価は、値が分からないときに分かったことにしない。計算しない演算子(`delete` など)は分からない値にする。
効果のある式(呼び出し、`new`、代入、`++`、`delete`。中に書いた関数の本体は除く)が setup の初期化式やマークアップに
あると、その後の `let` / `var` の束縛と、配列や object の値(props の配列も)を分からない値に戻す。呼ばれた関数が
`xs.push` で配列を伸ばしたり `let` に代入したりしうるからである。`const` の primitive はそのまま。マークアップは
描く途中で評価されるので、マークアップに効果のある式があれば、マークアップ全体をこの戻した値で読む。ripple の target は
まだ読まない(`U_TSRX_TARGET`)。

## 追記: 同じ module の子コンポーネントを展開する(値の方言)

isle の例(`Nested.tsrx`)のように、TSRX では 1 つの module に親と子の component を並べて書く。値の方言では、同じ module で
定義した component(関数宣言と、関数を束縛した `const`。export の有無は問わない)を使った箇所を、その子の markup に展開
する。

- props は、呼び出し側で評価した値を子の引数に、JavaScript と同じ規則で束縛する(渡していない prop は undefined、既定値は
  undefined のときに使う)。呼び出し側の式に三項演算子があれば、その分岐ごとに子を展開する。
- 子の中の分岐は親の状態の choice と一緒に扱う。親から渡した分からない値は、親での名前(式の文字列)のまま子に入るので、
  親と子が同じ値を調べれば同じ choice になる(`on={user === 'admin'}` と親の `@if (user === 'admin')`)。子が自分で
  調べる分からない値(isle の `track` の値など)は、使った箇所(呼び出しの位置と、`@for` の何件目か)ごとに別の choice
  にする。同じ子を 2 回使えば、それぞれの分岐の組み合わせがすべて状態になる。
- 子の `<style>` の scope の class は、今までと同じく compiler の出力から要素の位置で取る。子の要素の位置は子の中なので、
  そのまま子の要素に付く(`<style>` を持つ要素には付かない)。
- 子が描く途中で呼び出しや代入をすると、親の配列や `let` を変えうる。マークアップに効果のある式があるときと同じく、
  使った子(とその子)の setup とマークアップに効果のある式があれば、親のマークアップ全体を戻した値で読む。

- **読む `<style>` は、検査する component と、そこに展開した子のものだけにする**(どちらの方言でも。solid の方言は子を
  展開しないので、検査する component のものだけ)。compiler は module の全 `<style>` を 1 つの CSS にまとめ、各規則を
  その `<style>` の `tsrx-<hash>` で scope する。ほかの component の規則は検査する markup に当たりえないので、読むと
  `W_CSS_SELECTOR_UNMATCHED` の誤報になる。CSS を最上位の規則ごとに分け、読まない `<style>` の hash だけを持つ規則を
  空白にする(改行は残す)。どの hash も持たない規則(`:global`)は、module の CSS が読み込まれればどこにでも当たるので
  残す。どの `<style>` かは、`@tsrx/core` の parse が各 `<style>` に付ける `metadata.styleScopeHash` で決める。
  この hash は file 名から作られるので、parse も compile と同じ base name で行う(full path で parse すると hash が
  食い違い、検査する component 自身の規則まで消えていた)。
- **selector の警告は、その規則を書いた `<style>` の行に出す。** 警告の selector から scope の class を除いたものを、
  読む `<style>` の中から探す(selector が名指す hash の `<style>` を先に探す)。今までは source の中で最初に現れた
  文字列の行に出していたので、別の component に同じ class があるとその行になっていた。
- compiler は、静的に何にも当たらないと分かる規則を `/* (unused) … */` の comment にして出力する。中の規則がすべて
  消えて何も残らない規則は、丸ごと `/* (empty) … */` にする。解析はこれらの規則を見ないので、veriss-tsrx はその
  comment から、消えた規則を `W_CSS_SELECTOR_UNMATCHED` として報告する(static-check-checklist の K3)。class が
  動的なときなど compiler が残した規則は、今までどおり検査する。

次は今までどおり `U_TSRX_CHILD_COMPONENT` にし、子の markup は子自身の検査に任せる: import した component(別の
module)と `<UI.Card>` の形、children を渡す形と children を読む子(`{props.children}` など。渡した要素の展開は
していない)、spread で props を渡す形、再帰、深さが `maxDepth`(既定 8)を超えるもの。

確かめ方: `examples/tsrx/fixtures/Cards.tsrx`(子の `Card` が自分の `<style>` を持ち、さらに子の `Badge` を使う。
`@for` の index と親の prop を子へ渡し、既定値のある prop を省く)の 12 状態を、`@tsrx/react` の出力を react-dom/server
で描いたものと 1 つずつ比べ、一致することを確かめた。isle の `packages/isle/examples/nested/Nested.tsrx`(branch
rebuild/tsx)の 5 つの component は、子をすべて展開し、TSRX に由来する Unknown を出さない。残る Unknown は配置のもの
(行内の layout、文字の最小幅がない button、列の指定がない grid)で、box の契約か CSS を足す側の課題である。
