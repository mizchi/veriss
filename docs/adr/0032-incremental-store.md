# ADR-0032: 差分だけを計算し直す store を adapter の共通の層に置く

状態: 提案(段階 2: Vue の adapter と CLI、段階 3: React、Solid、Svelte の adapter と CLI、段階 4: tsrx の adapter と isle の vite plugin)

## 背景

adapter(React、Solid、Vue、Svelte、tsrx)は、どれも同じ流れで検査する。

1. source を読み、コンポーネントが描く子を調べる(import の解決、タグと子の対応)。
2. 子の要約(ADR 0031)を葉から作る。要約一つにつき解析を 4 回する(幅、高さ、min-content、max-content)。
3. 状態ごとの markup を作り、解析する。

ここには二つの無駄がある。`examples/vue-app` を段階 5 の要約つきで検査したときの実測は次のとおり。

- **一回の実行の中**: analyzeHTML の 316 回の呼び出しのうち 84 回は、同じ入力の繰り返しだった(5.4 秒のうち 1.5 秒)。
  繰り返しはすべて、一つの要約を作る 4 回の解析の中にある(文字のフォントを知る下準備の解析が、4 回とも同じ入力になる)。
  ファイルをまたいだ繰り返しはなかった。App.vue から見た BookCard と BookList.vue から見た BookCard は、page の CSS
  (entry から辿った graph の global な style)が違うので、別の計算である。
- **実行をまたぐとき**: isle の vite plugin や watch では、一つのファイルを直すたびに全部を解析し直す。直したファイルと、
  それを描く親のほかは、結果が変わらない。

一方、ADR 0022 の合成(`--compose`)では、App.vue の 144 回の解析の入力はすべて違っていた。状態ごとの解析をまるごと memo
しても速くならない。差分で効くのは、コンポーネントの単位(要約)と、実行をまたぐ再利用である。

## 決定

adapter-core に、veriss を import しない store(`src/incremental.mjs`)を置く。考え方は rustc や rust-analyzer の salsa と同じ。

- **入力**(`set(key, value)`): ファイルの source など、外から与える値。同じ値を入れ直しても何も変わらない。
- **派生**(`derived(name, compute)`): 入力と他の派生から計算する純粋な関数。計算のあいだに読んだ入力と派生を依存として記録する。
- 入力が変わったら、派生は、前回の計算で読んだもののどれかが変わったときにだけ計算し直す。
- 計算し直した結果が前と等しければ(`equals`、要約なら fingerprint)、その派生を読んだものは計算し直さない(early cutoff)。
  子のコンポーネントを直しても要約が変わらなければ、親は解析し直さない。
- 循環は error にし、途中の値は残さない。例外を投げた計算も残さず、次に読まれたときにもう一度計算する。

健全さは、派生がすべての読み取りを store を通して行うことにかかっている。ファイルや global を直接読むと、その変化は依存に
残らず、古い値が返る。そのため、派生の外で入力を読むこと(`inc.input()`)は error にする。

### 確かめ方

`packages/adapter-core/test/incremental.test.mjs`。

- 振る舞い: 一度だけ計算する、変わった入力を読んだものだけ計算し直す、等しい値では計算し直さない、子の変化が親に伝わる、
  early cutoff、分岐で依存が入れ替わる、循環、例外。
- 健全さ: 乱数で作った依存グラフ(分岐と、情報を落とす剰余を含む)に乱数で編集を加え、store から読んだ値が、同じ入力から
  最初から計算した値と常に一致することを 200 通りで確かめる。
- この property test が空振りしていないことは、実装を壊した版(入力の変化を見ない、依存を記録しない、常に backdate する、
  検証のたびに changedAt を戻す)のどれでも落ちることで確かめた。

## 段階 2 の結果

要約は store の派生 `summary` になり、キーは「component、要約が名乗るファイルの表記、option(fingerprint の option、page の
CSS、css)、子の要約の内容」である。子が等しい要約に作り直されれば、親のキーは変わらない。adapter は、検査するファイルの
ほかは `readFile` を通してだけ読む(Vue の adapter では `test/incremental.test.mjs` が直接の読み取りがないことを検査する)。

`examples/vue-app` の App.vue を、一つの store で続けて検査したときの実測(CPU 時間)。結果は store なしの検査と一致した。

| 実行 | CPU | 作り直した要約 |
|---|---|---|
| 最初(store は空) | 1.2 秒 | 6 |
| 何も変えずにもう一度 | 0.1 秒 | 0 |
| AppHeader.vue にコメントを足す | 0.2 秒(store なしで 0.8 秒) | 1 |
| BookCard.vue に rule を足す | 0.6 秒(store なしで 0.9 秒) | 2(BookCard と BookList) |

一回の CLI の実行の中では、上の理由で要約の再利用は起きず、解析の回数は変わらない(316 回)。

制約: font のファイルは入力ではない。一つの store は一組の font のファイルのためのもので、font を変えるなら store を作り直す。

## 段階 3 の結果

Svelte の adapter は Vue と同じ形にした。graph が読む .svelte のファイルを store の入力にし、`veriss-svelte` は一回の実行で
一つの store を使う。

React の adapter(と、それを通る Solid の adapter)は、import を `resolveModule` で解決する。`store` を渡すと、
`resolveModule` が返したファイルの text を store から読み直す。`nodeModuleResolver({store})` は、解決の候補のファイルも
store から読む。そのため、要約を作る途中で解決する import(子が import する CSS Module など)の先に後からファイルを作っても、
refresh の後に読む。`resolveModule` がないときは、CSS Module を import 元の隣から store を通して読む。読む範囲は store が
ないときと同じ。`veriss-solid` は一回の実行で一つの store と `nodeModuleResolver({store})` を使う。React には CLI がない。

store の中の要約を作り直すのは、その要約を最初に作った検査の `analyze` になる。React の adapter はその検査の graph に
module の text を持つので、作り直しで古い text を読まないように、`analyze` は store から module を読む。

`analyzeReact` は `maxStates`、`eachCounts`、`sourceLines`、`theme`、`dynamicValues`、`jsx` を layout の option とは別に
受け取る。これらも要約を変えるので、`summarizeGraph` の `variant` として要約のキーに入れる。Solid 1 と 2(`jsx`)の
要約は別のキーになる。関数を含む値はキーにできないので、その要約は store に置かず、呼ばれるたびに作る。

`resolveModule` も関数だが、こちらは答えで比べる(#290)。要約を作る間に解決した import と答え(ファイル。store に text が
なければその text も)を要約と一緒に残し、いまの検査の `resolveModule` が同じ import に同じ答えを返すときだけ、その要約を使う。
違えば同じキーの隣に別の要約を作る。隣り合う要約のうち、前の refresh から一度も使われていないものは refresh で捨てる。関数の同一性をキーにしないのは、`nodeModuleResolver({store})` を検査のたびに作る
使い方で、要約が一度も再利用されなくなるため。

store を渡しても、読むものは store がないときと同じにする。ファイルのない module(エディターの中の text など)は、
`resolveModule` が返した text から要約を作り、その text をキーに入れる(#289)。store が読むのは通常のファイルだけで(#291)、
あるのに読めないファイルは、ないファイルと区別して `store.unreadable(file)` で答える。`nodeModuleResolver({store})` は
そのとき次の候補へ進まずに投げる(#292)。Vue・Svelte・tsrx の adapter は、読めないファイルを今までどおり、ないものとして扱う。

Solid の fixture と例の 19 ファイル、Svelte の 41 ファイルを CLI で検査し、store を使う場合と使わない場合の JSON 出力を比べた。
時間の欄を除いて一致した。実行時間は変わらない(Svelte の 41 ファイルで、どちらも 5.4 秒、3 回とも差は 0.05 秒以内)。
これらのファイルには、複数のファイルが描く子がほとんどない。

## 段階 4 の結果

要約を store に置く部分(`storedSummary`)を `summarizeGraph` から切り出し、自分で graph を作る tsrx の adapter
(`summarizeModules`)も同じ派生 `summary` を使う。キーには adapter の種類(`kind`)が入り、作り方の違う要約が同じキーにならない。
`analyzeTsrx` は `resolve` の代わりに `store` を受け取る。

isle では `createVerissCheck()`(`isle/check`)が store を一つ持つ検査を返す。vite plugin は描画のたびに検査を呼び、
そのたびに Vite が持つ module の text で store を refresh する。`examples/modules` を dev server で描画し、ファイルを直して
描画し直したときの実測(検査の CPU 時間)。結果は store なしの検査と一致した。

| 描画 | 検査の CPU | 作り直した要約 |
|---|---|---|
| 最初 | 0.9 秒 | 4(Card、Badge、Counter、Panel) |
| 何も変えずに読み込み直す | 0.03 秒 | 0 |
| Counter.tsrx の rule を直す | 0.3 秒 | 1 |
| Card.tsrx の rule を直す | 0.4 秒 | 3(Card、Badge、Badge を描く Panel) |

store なしでは、どの描画も 0.7〜1.4 秒かかる(同じ入力で測った値。マシンの負荷でぶれる)。2000px の見出しを Card に足すと、
store を使った検査が `E_LAYOUT_CHILD_HOST` を報告して描画を止める。

要約は module の text 全体を読み、fingerprint もそれを名乗る。そのため、同じ module の別のコンポーネントを直しても、
その module の要約はすべて作り直す(上の Card.tsrx の行の Badge)。コンポーネント単位に狭めるには、fingerprint と要約が読む
範囲を、そのコンポーネントの関数と style に絞る必要がある。

tsrx の adapter では、要約を module の text 全体ではなく、コンポーネントの slice(`componentSlice`)から作るようにした。
slice は、そのコンポーネントの宣言、何も宣言しない top-level の文(import、export の一覧、式)、それらが名前で辿れる宣言を
残し、ほかの宣言を空白にした text である。空白にする宣言は、改行を残し、最後の行だけを同じ長さの空白にする。残した文の
行と列は変わらない(先頭からの文字位置は変わる)。名前は、残した文のどこかに
書かれていれば辿ったことにする(property 名や影になる局所変数も含む)。読む範囲より多く残すことはあっても、少なくはしない。

slice は store の派生(`storedSummary` の `slice`)で、要約はそれを読む。同じ module の別のコンポーネントを直しても、
slice が変わらなければ要約は作り直さない。行の数が変われば、下にあるコンポーネントの slice も変わる(要約のメッセージが
行を名乗るので、作り直す)。要約は slice から作るので、結果は slice だけで決まる。slice の作り方が誤っていれば結果が誤るが、
古い値は返らない。store がないときも slice から作るので、store の有無で結果は変わらない。

veriss の .tsrx の 16 ファイルと isle の .tsrx の 16 ファイル(一つの module に複数のコンポーネントを持つ 5 ファイルを含む)を、
`isle`、`react`、`solid` の target で検査し、slice から作った場合と module 全体から作った場合の JSON 出力を比べた。時間の欄を
除いて一致した。

React と Solid の adapter も、子の要約を slice(`reactSlice`)から作るようにした。slice の骨組み(`sliceModule`)は
adapter-core に移し、tsrx の adapter と共有する。`summarizeGraph` は `slice` を受け取り、`analyze` に slice を 4 番目の
引数として渡す。React の adapter は、それまで子の module を store または検査の graph から読んでいたので、渡された slice を
読むように変えた。React の解析は、コンポーネントが何を描くかにかかわらず module の top-level の宣言を読む。Linaria と
StyleX の style、`createGlobalStyle`、それらが埋め込む定数を集め、同じ module のほかの関数が CSS Modules のクラスを読む
ことを、未使用の報告から外す根拠にする。そのため React の slice が空白にするのは、辿れない関数(関数宣言と、関数を値に
持つ const。`memo`、`forwardRef` を通したものも含む)のうち、CSS Modules の束縛を読まないものだけにした。

空白の作り方は、最初は改行以外のすべての文字を空白にしていた。この形では、空白にした宣言の中で値の桁が変わるだけで、
その下にあるコンポーネントの slice もずれて作り直しになった(Card の `width: 100` を `2000` に変えると、Badge も作り直した)。
最後の行だけを空白にする形に変え、空白にした宣言の中の編集は、行の数と最後の行の長さを変えなければ slice を変えなくなった。

veriss の examples と isle の .jsx/.tsx(47 ファイル、export されたコンポーネント 39 個)を、slice から作った場合、module
全体から作った場合、store を通した場合で検査し、結果(状態、finding、Unknown、状態の数)を比べた。3 つとも一致した。
これらのファイルで大文字で始まる関数と const の宣言 64 個のうち、12 個で slice が何かを空白にした。tsrx の 32 ファイルも、空白の作り方を変えた後に
上と同じ比較をして一致した。

## 段階 5 の結果

背景に書いた「繰り返しはすべて、一つの要約を作る 4 回の解析の中にある」は誤りだった。`examples/vue-app` を
`pnpm run check` と同じ option(`--font` つき)で検査し、analyzeHTML の入力を数え直した結果は次のとおり。

- 316 回の呼び出しのうち、入力の違うものは 232 通り。繰り返しの 84 回のうち、一つの要約の 4 回の解析の中で起きるのは 8 回だけ。
- 残りの多くは、同じコンポーネントの要約を二度作ることで起きる。要約はファイルを、検査するファイルからの相対パスで名乗る
  (App.vue からは `components/BookCard.vue`、BookList.vue からは `BookCard.vue`)。名乗りが違えば store のキーも要約の中身も
  違うので、要約は再利用されない。ただし、解析の入力は同じである。

そこで、解析の memo(`createAnalysisMemo`)を adapter-core に置いた。analyzeHTML の入力(markup と option)の内容を
キーにし、同じ入力の解析は一度だけ行う。解析は入力のほかを読まないので、内容をキーにした memo は古い値を返さない。
渡すときと取り出すときの両方で結果を複製し、呼び出し側が report を書き換えても memo の中身は変わらない。

- store は memo を一つ持ち(`store.analyses`)、要約の解析はすべてそれを使う。`refresh()` のたびに、直前の検査で
  使わなかった項目を捨てる。memo の大きさは一回の検査で使う分に収まる。
- store がないときは、要約ごとに memo を作る(4 回の解析の中の繰り返しだけを省く)。

同じ検査で、analyzeHTML の実行は 316 回から 236 回になった。残る 4 回の繰り返しは、store を通らない entry の解析にある。
実行時間は 5.0 秒前後から 4.3 秒前後になった(4 回ずつ測った。マシンの負荷で 8〜10 秒にぶれた回は除いた)。
出力は時間の欄を除いて一致した。

## 段階

1. 純粋な層とその検査(この ADR)。
2. `summarizeGraph` が store を受け取り、要約を `file#name` と option ごとの派生にする。adapter は source を store の入力として
   読む(`nodeOf` と `analyze` に `read` を渡す)。CLI はファイルをまたいで一つの store を使う。
3. React、Solid、Svelte の adapter を同じ形にする(`readFile` と `store`)。
4. isle の vite plugin と watch で、実行をまたいで store を保つ(tsrx の adapter と `createVerissCheck`)。
5. 要約の解析を、内容をキーにした memo で共有する(一つの要約の 4 回の解析の中と、同じコンポーネントの要約のあいだ)。
