# ADR-0024: vanilla-extract の .css.ts を実行せずに読む

状態: 採用

## 背景

vanilla-extract は、`.css.ts` のモジュールを bundler の plugin がビルド時に実行して CSS を作る。フレームワークに依らないので、
React でも Solid でも使われる(2026-12 の npm の週間ダウンロードは 386 万、測定)。コンポーネントは `import * as styles from
'./Card.css'` で class 名を受け取り、`className={styles.root}`(Solid では `class`)に書く。これまでは動的な class として
Unknown だった。

## 決定

- **実行しない**: plugin と同じくモジュールを実行すれば、どの API も正しく読める。しかし lint のたびに利用者のコード(と、それが
  import するもの)を動かすことになり、静的な検査器という前提が変わる。そこで `.css.ts` を構文木のまま評価する。読むのは
  `style()`、`style([...])` の合成、`styleVariants()`(関数を渡さないもの)、`globalStyle()` で、値はリテラル、module の定数と
  そのメンバー、ほかの `.css.ts` の export に限る。
- **CSS は vanilla-extract 自身に作らせる**: 宣言のオブジェクトから CSS を作る部分(プロパティ名の変換、px を付けない
  プロパティの一覧、`@media` の規則を最後に置き、条件ごとにまとめる順序)は、自分で写すとずれる。実際に、px を付けない一覧は
  React のものと違い(`aspectRatio` に px を付ける)、`@media` の順序は条件の先後関係で決まる。そこで、評価したオブジェクトを
  `@vanilla-extract/css/transformCss`(公開された入口)に渡す。利用者のプロジェクトに入っているものを `.css.ts` の場所から
  読む(vanilla-extract を使うプロジェクトには必ず入っている)。読めなければ Unknown。veriss-react の依存には加えない。
- **順序**: モジュールは bundler と同じく、import したものを先に、import の順に評価する。その中では文の順に `cssObjs` を積む。
- **分からないもの**: 値が分からない宣言(`createTheme` の `vars`、`createVar`)は、その宣言だけを落として名前を挙げる
  (`U_VANILLA_EXTRACT`)。ほかの API(`recipe`、`keyframes`、`fontFace`、関数つきの `styleVariants`)の値と、このモジュールの
  class を含まない `globalStyle`(ページ全体を整えるもの)も Unknown。コンポーネントの側では、分からない export を class に
  使ったところを Unknown にする。
- **コンポーネントからの読み方**: `styles.root`、名前付きの import、`width[props.size]`(リテラルの union の props で、値ごとの状態)。
  `file` と `resolveModule` を渡したときだけ読む(CLI からは、`file` を渡す変更(#205)の後に `nodeModuleResolver` を既定にする)。

## 確かめ方

`packages/react-adapter/test/vanilla-extract.test.mjs` で、同じ fixture を vanilla-extract の esbuild plugin でビルドし、出た CSS と
adapter の CSS を、class 名を export の名前に置き換えて文字列で比べる(Unknown にしたテーマの宣言だけを除く)。

## 見送ったもの

- `createTheme` / `createThemeContract` / `createVar` の値(リテラルで与えたテーマは静的に読める)。
- `@vanilla-extract/recipes` の `recipe()`(週 137 万 DL、測定)。
- `@vanilla-extract/sprinkles`。
