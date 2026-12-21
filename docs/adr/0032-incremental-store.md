# ADR-0032: 差分だけを計算し直す store を adapter の共通の層に置く

状態: 提案(段階 2: Vue の adapter と CLI)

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

## 段階

1. 純粋な層とその検査(この ADR)。
2. `summarizeGraph` が store を受け取り、要約を `file#name` と option ごとの派生にする。adapter は source を store の入力として
   読む(`nodeOf` と `analyze` に `read` を渡す)。CLI はファイルをまたいで一つの store を使う。
3. React、Solid、Svelte の adapter を同じ形にする(`readFile` と `store`)。
4. isle の vite plugin と watch で、実行をまたいで store を保つ。
5. 一つの要約の 4 回の解析で、下準備の解析を共有する。
