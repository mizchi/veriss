# 07: 複数行の動的テキストに「切れ目のない長い語が来る」契約がない

> カードの題名 `{title}` に URL が来ると、`overflow-wrap: normal` のままではカードが押し広げられる。`data-text-max-length` は
> 1 行のテキスト(`white-space: nowrap` か `data-text-one-line`)にしか使えないので、複数行で折り返す題名にはこの心配を
> 書く手段がなく、veriss-svelte は何も言わない。

出典: `examples/svelte-app` の mutant `card-min-width` / `card-min-width-unclamped`(`examples/svelte-app/REPORT.md`)。
列を `1fr` にし、`min-width: 0` と `overflow-wrap: anywhere` を外すと、Chromium の 768px でページが 1221px に広がる。
veriss-svelte は `U_LAYOUT_GRID_FR`(not checked)を出すだけ。`minmax(0, 1fr)` の列のまま `overflow-wrap` だけを外すと、
何も出ない(placeholder のテキストに長い語がないため)。

既存の手がかり: 静的なテキストなら `--font` で測られ、`W_LAYOUT_LONG_WORD` が出る。動的なテキスト(`{expression}`)は
placeholder で、語の長さが分からない。

案:
- `data-text-max-word="40"`(または `data-text-max-length` を 1 行の制約なしでも受け付け、「最悪の場合は切れ目のない 1 語」と
  解釈する): その長さの切れ目のない語が来ても箱が広がらないか、`overflow-wrap: anywhere` / `break-word` / `word-break` で
  折れるかを検査する。
- それとは別に、`overflow-wrap: normal` のまま `{expression}` を折り返す箱で、その箱の幅が中身で決まる(`1fr`、`auto`、
  `min-width: auto` の flex item)ときに、「長い語で広がりうる」という warning を出すかを検討する(誤検知の量を eval で測る)。
