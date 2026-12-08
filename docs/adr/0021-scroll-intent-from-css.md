# ADR-0021: スクロールの意図は CSS の overflow で表す(scrollIntent の既定を css にする)

状態: 採用

## 背景

箱の内容がその箱を越える義務(`E_LAYOUT_TRACKS`・`E_LAYOUT_ITEM_SIZE` など)は、箱の overflow 方針の契約(横は `overflow`、縦は
`overflowBlock`。`fit` / `scroll` / `clip` / `visible`)で緩める。これまでの既定は `fit` で、CSS の overflow 値だけでは義務を
解除しなかった([layout-checking.md](../layout-checking.md#overflow-の契約))。契約は、内容が溢れてよいことを作者が宣言する場所であり、
CSS の `overflow: auto` を書いたことと「スクロールさせるつもりがある」ことを分けて扱う、という考え方である。この考え方は、
コンポーネントの契約を sidecar に書く前身(isle)から引き継いだ。

実際の使われ方は、この既定と合わなかった。

- コンポーネントの lint の評価で、タブの行を `overflow-x: auto` に直しても `E_LAYOUT_TRACKS` が出続けた。そのとき CSS の
  auto/scroll を意図とみなすオプション `scrollIntent: 'css'` を足し、lint と CLI(adapter-core)、ブラウザーとの差分照合、
  ツール(`tools/subset-coverage.mjs` など)のすべてがそれを渡すようになった。既定のままで使う入口は、コアの API を直接呼ぶ場合だけだった。
- 管理画面の実例の監査では、高さの決まった `overflow-y: auto|scroll` の箱で内容が長いと、毎回 `E_LAYOUT_TRACKS` になった。
  消すには箱ごとに `boxes: {sel: {overflowBlock: 'scroll'}}` が要り、実際のアプリではスクロールする箱のすべてに契約が必要になる。
- ブラウザーでは、そのような箱の内容はスクロールで届く。何も失われない(Chromium・Firefox・WebKit でホイールで末尾まで
  スクロールし、最後の子が見えることを確かめた。`e2e/layout-scroll-intent.spec.mjs`)。

契約による区別が守りたかったものは、契約がなくても別の規則が見ている。

- 入れ子のスクロール: `W_LAYOUT_NESTED_SCROLL`(integrity、警告)。緩めた義務から求めるので、CSS で緩めても出る。
- 届かないスクロール: キーボードで届かないスクロール領域は `E_A11Y_SCROLL_FOCUS`、末尾が覆われるものは `E_A11Y_SCROLL_END_COVERED`。
- 切り取り: `overflow: hidden` / `clip` は緩めない(`E_LAYOUT_TRACKS` のまま。契約で緩めれば `W_LAYOUT_CLIPPED`)。
- スクロールしない容器: `W_LAYOUT_SCROLL_NEVER`。

## 決定

`scrollIntent` の既定を `'css'` にする。

- 軸の computed overflow が `auto` / `scroll` の箱は、その軸の内容がスクロールで届くとみなし、その軸で内容が content box を
  越える義務を報告しない。`overflow-y: auto` だけを書いた箱は overflow-x も auto に計算されるので、横も同じになる。
- 箱に明示した契約(`overflow` / `overflowBlock`)は CSS より優先する。`fit` を書けば、CSS が auto でも内容が収まることを要求する。
  `scroll` / `clip` / `visible` と CSS の食い違いは、これまでどおり `E_LAYOUT_OVERFLOW_POLICY`。
- `scrollIntent: 'contract'` で以前の動き(契約だけが意図を表す)に戻せる。
- `hidden` / `clip` は切り取りなので、これまでどおり報告する。

## 結果

- 高さの決まったスクロールする箱は、契約なしで verified になる。`report.checks` には `enforced: false` の義務として残るので、
  `safe-grid/1` の取り込みは、契約で緩めたときと同じく溢れうるものとして扱う。
- 以前の `scrollIntent: 'css'` には、明示した `fit` 契約まで CSS で緩めてしまう誤りがあった。契約を優先する形に直した。
- 項目が自分の grid area を越える義務(`E_LAYOUT_ITEM_SIZE`)は、容器の契約だけで緩める(変えていない)。スクロールしても
  隣の項目と重なるからである。
