# 06: opacity で薄くしたテキストのコントラストが検査されない

> 既読のカードを `opacity: 0.45` で薄くすると、Chromium では文字が背景に対して 2.9:1 になるが、veriss-svelte は
> `U_A11Y_CONTRAST`(not checked)を出すだけで、`E_A11Y_CONTRAST` にならない。

出典: `examples/svelte-app` の mutant `read-opacity`(`examples/svelte-app/REPORT.md`)。

現状: `packages/veriss/src/color/index.mjs` の `backdrop()` は、テキストから祖先までのどこかに opacity が 1 未満の層があると
`opacity … blends the text with what lies behind it` を返し、コントラストを Unknown にする。合格にはしないので誤りではないが、
「薄く見せる」書き方としてよく使われるのに、決まる場合でも決めていない。

決まる場合: opacity の層 A の内側に不透明な背景があり(または内側に背景がなく)、A の外側の背景が不透明に決まるとき、
文字の画素は `α × (A の中で合成した文字) + (1 − α) × (外側の背景)`、背景の画素も同じ式で、どちらも決まる。入れ子の opacity は
内側から順に合成する。

やること:
- `backdrop()` で opacity の層を、内側の合成色と外側の不透明な背景から合成する(外側が決まらなければ今の Unknown のまま)。
- recommended のルールは実測と照合して入れるので、`e2e/` に opacity の層のコントラストを Chromium・Firefox・WebKit で測る
  spec を足し、`E_A11Y_CONTRAST` の判定と一致することを確かめる。
- 直すまでは、ガイド(`docs/guide/svelte.md`)のとおり、薄くするのは色(文字色と背景色)で書く。
