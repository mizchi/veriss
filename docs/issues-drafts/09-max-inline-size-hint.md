# 09: Unknown の直し方が CLI から渡せない「maxInlineSize contract」を指す

> `U_LAYOUT_FLEX  not checked: .title: its content has text without a max-content width (.title; give it a maxInlineSize
> contract)`。Svelte の利用者は `maxInlineSize` の契約を渡す手段を持たない(API の `boxes` オプションの名前で、CLI にも
> テンプレートの属性にもない)。

出典: `examples/svelte-app` を作る中のつまずき(`examples/svelte-app/REPORT.md` の friction log)。

実際に効いた手段:
- 静的なテキスト: `--font Family=file.ttf` で測る(`Reading list` の見出し、`Mark read` のボタン)。
- 動的なテキスト(`{expression}`): `data-text-max-length` と `data-text-one-line`(または `white-space: nowrap`)を付ける
  (タグのチップ)。
- または箱に px の幅を与える。

案: adapter(lint)を通した出力では、このヒントを「`--font` で測るか、動的なテキストなら `data-text-max-length` と
`data-text-one-line` を付ける」と言い換える。API を直接使うとき(`analyzeHTML` の `boxes`)は今のままでよい。
