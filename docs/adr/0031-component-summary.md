# ADR-0031: コンポーネントごとに要約を推論し、親子の関係を照合する

状態: 採用(段階 4)

## 背景

コンポーネントの検査は、子のコンポーネントを次のどちらかで扱ってきた。

- 子の中身を親の検査に展開する(ADR 0022 の合成、veriss-tsrx の同じ module の子)。正確だが、子の状態が親の状態に
  掛け合わさり、子の検査を親ごとにやり直す。import した子や、親が渡す children には使えない。
- 子を境界(`<!--isle-boundary:…-->`)にして Unknown にする。

`{children}` を描くコンポーネントは、どの adapter でも `{children}` を短い placeholder の文字として読み、verified にしていた
(isle の `examples/children/Frame.tsrx`、veriss-react の `{children}`)。中身が 600px の箱でも verified になるので健全でない。
渡す側も children を Unknown にしていたので、渡した markup はどちらの側でも検査されていなかった。

`docs/layout-contract-ir.md` の契約 IR は、親が割り当てる幅の範囲(`requires`)を人が宣言し、子の中身を展開した木の上で
照合する。子の要約を取り込むことは「今後」に残っている。

求めることは二つある。

1. コンポーネントを一つずつ推論する。親の検査は子の中身を読み直さず、子の要約だけを使う。
2. 親子の関係の正しさを追跡する。親が子に与える幅が子の前提を満たすか、親が渡す children が子の用意した場所に収まるかを
   検査し、結果がどの子の要約に依存しているかを残す。

## 決定

### 要約

コンポーネントを単独で解析した結果から、要約を推論する。要約は JSON にできる不変のデータで、ソースを読まずに親の検査に使える。

```ts
interface ComponentSummary {
  version: 1; kind: 'summary';
  component: string; file: string;
  fingerprint: string;           // ソース、解析の option、依存した要約の fingerprint から作る
  host: {                        // 親が根に割り当てる inline の幅(CSS px)ごとの判定
    analyzed: LayoutRange;
    verified: LayoutRange[];
    violated: (LayoutRange & { reason: SummaryReason })[];
    unknown: (LayoutRange & { reason: SummaryReason })[];
  };
  root: { display: string; fills: boolean };   // 根が割り当てを埋めるか(下の「置かれ方」)
  slots: SummarySlot[];          // children を描く場所
  assumptions: string[];
  dependencies: SummaryDependency[];
}
interface SummaryReason { code: string; box: string; line?: number; choices?: Record<string, string> }
interface SummarySlot {
  name: 'children'; path: string;
  // 場所の inline の幅を、host の幅の区分的な一次関数で持つ
  inline: (LayoutRange & { size: LayoutAffine })[];
  sizedByContent: boolean;       // 場所の幅が中身の大きさで変わるなら true(下の「場所」)
}
interface SummaryDependency { component: string; file: string; fingerprint: string }
```

### 推論

根を host の幅 `h` で置き、`h` を `host.analyzed`(既定は 0 から検査する viewport の最大まで)にわたって解析する。
既存の解析は、検査ごとに「使える幅」と「必要な幅」を `h` の一次関数として区間ごとに持つ(`LayoutSummary.checks` の
`available` と `required`)。すべての状態のすべての検査で `available(h) ≥ required(h)` が成り立つ `h` の集合が `verified` で、
端点は有理数で正確に求める。成り立たない区間は `violated`、解析が Unknown の区間は `unknown` にし、どれも理由(検査のコードと
box、ソースの行、状態の選択)を付ける。`analyzed` の外は判定しない(親がそこへ割り当てれば Unknown)。

例: 96px、`minmax(0, 1fr)`、96px の 3 列で gap 8px、左右の padding 12px の行。中央の列の文字が 16px を要るので、
`verified` は [248px, 1200px]、[24px, 232px) は `E_LAYOUT_TRACKS` で `violated` になる。

要約は props の値によらず、起こりうるすべての状態から作る。親が渡さない値の状態での違反も、要約では違反として残る。
健全さは保つが、親の側で誤検出になりうる(「見送ったもの」)。

### 置かれ方

要約は、根が割り当てられた幅を埋める置かれ方(`fills: true`)を前提に推論する。根が block-level で inline の大きさが
`auto`、inline の margin がないときと、根が inline-level でも親が grid や flex の item として blockify するときがこれに当たる。
親の検査は、子の根を置く位置がこの前提を満たすかを確かめる。満たさないとき(block の流れに inline の根を置く、`fit-content`、
`position: absolute` で縮める)は Unknown(`U_LAYOUT_CHILD_SIZE`)。

### 親の照合

親を検査するときは、子のタグを、割り当てを埋める空の箱に置き換える。子の中身は親の木に入れない。親の解析がその箱に割り当てる
幅 `a(v)` は viewport の幅 `v` の区分的な一次関数なので、親のすべての状態と viewport の区間で、`a(v)` が子の `verified` に
入ることを確かめる。

- `violated` に入る `v` があれば `E_LAYOUT_CHILD_HOST`(error)。親のタグの行に出し、反例の viewport、割り当てた幅、
  子の理由(子のファイルと行、コード)を示す。
- `unknown` か `analyzed` の外に入れば `U_LAYOUT_CHILD_HOST`。
- 親の配置が子の内在的な大きさに依存するとき(`auto` の track、内容で決まる flex-basis、shrink-to-fit)は、子の要約の
  min-content と max-content で判定する(「子の中身の幅」の節)。要約にそれがなければ `U_LAYOUT_CHILD_SIZE`。
- 子の高さは、要約が高さを持つ(`root.block`)とき、子の箱にその高さを与えて親の block 軸を検査する(「子の高さ」の節)。
  持たないとき、親の block 軸の検査のうち子の高さに依存するもの(後に続く箱の `noshift`、block の溢れ)は Unknown で、幅の
  判定は高さを切った解析から取る(「block 軸」の節)。

### 場所と children

`{children}` を描く位置を、子の解析では大きさのない箱(場所)にする。placeholder の文字としては読まない。場所の幅は、子の解析が
`h` の一次関数として求めて `slots` に書く。

- 子を単独で検査した結果は、場所の幅が中身によらない(`sizedByContent: false`)なら、子自身の箱について判定できる。
  「渡される children は場所の幅に収まること」を義務として報告し(info の `OBLIGATION`)、その義務は使う側で検査する。
  中身の大きさで場所や子の配置が変わるなら Unknown(`U_LAYOUT_SLOT_SIZE`)。
- 親が children を渡すときは、渡した markup を、幅 `slot(a(v))` の host に置いて解析する。一次関数を合成したものも区分的な
  一次関数で、連続なので、その像の区間の幅はどれも実際に起こる。指摘は親のファイルの行に出す。渡した markup の持ち主は親
  (isle の runtime の決定と同じ)。

### 追跡

検査の結果は、使った要約を `dependencies`(コンポーネント、ファイル、fingerprint)として持つ。子を通した指摘は、親のタグから
子の理由までの道筋(`via`)を持つ。要約の fingerprint は、子のソース、解析の option、子が依存した要約の fingerprint から作るので、
子が変わると親の結果が古いことが分かる。要約は module の依存グラフを葉から順に作る。循環は Unknown。

### 展開との関係

子を要約で扱うことを既定にする。要約で `U_LAYOUT_CHILD_SIZE` になり、子が同じ module で展開できるとき(veriss-tsrx の値の方言、
Vue の `--compose`)だけ、展開にして検査し直す。展開は子の状態を親の状態に掛け合わせるが、内在的な大きさまで分かる。

### 既存の契約との関係

`host: fill <min>px <max>px` を書いたコンポーネントは、その範囲が推論した `verified` に含まれることを検査する。含まれなければ、
これまでどおりその範囲の中の違反として報告される。要約の `verified` が一つの区間なら `ContractIR` の `requires.inlineSize` に
写せるので、版をまたいだ refinement の照合(`createRefinementObligationIR`)にも使える。

## 検証

- 推論した `verified` の端点の前後(±1px)と区間の中の数点で、子を 3 ブラウザーに描き、溢れるのが `violated` の側だけで
  あることを確かめる(`e2e/`)。対照として、端点を 1px 内側にずらした予測が外れることも見る。
- 親が狭すぎる幅を割り当てる例で、`E_LAYOUT_CHILD_HOST` の反例の viewport で子が溢れることを 3 ブラウザーで再現する。
- children を渡す例で、場所の幅に収まらない markup が、反例の viewport で溢れることを再現する。
- 同じ例を展開(ADR 0022、veriss-tsrx の値の方言)でも検査し、要約での判定が展開での判定より強くならない(展開で Unknown か
  違反のものを要約で verified にしない)ことを照合する。

### 段階 1 で測ったこと

- `inferSummary`(`veriss/component-summary`)の 4 例を 3 ブラウザーに描いた(`e2e/layout-component-summary.spec.mjs`)。
  96px / minmax(0,1fr) / 96px の行(verified は [248, 1200])、同じ行で中央の箱が 16px と 40px の 2 状態([272, 1200])、
  3fr / 7fr で 50px の箱([500/3, 1200])、gap 7.5px の 3 列で 33.25px の箱([499/4, 1200])。端の ±1px と端を挟む整数、各区間の
  1/4・1/2・3/4 の点で、箱が親の content box から inline 方向にはみ出すのは violated の幅だけだった(Chromium・Firefox・WebKit)。
  verified の端を 1px 内側か外側へずらした予測は、どの例でも標本のどこかで外れた。
- 単体テスト(`packages/veriss/test/component-summary.test.mjs`)では、上の例の violated が [0, 24) `E_LAYOUT_BOX_EDGES`、
  [24, 232) `E_LAYOUT_TRACKS`、[232, 248) `E_LAYOUT_CONTENT` に分かれること、表の [0, 300) の Unknown、報告の誤りか Unknown の
  区間が verified と重ならないことを確かめた。

### 段階 1 で決めたこと

- host の幅は、根の親(body)の content box の幅、親がなければ viewport から host inset を引いた幅。根の割り当て
  (`allocatedInlineSize`)は inline の margin を除くので使わない。これが viewport の幅 `v` の `v + c` で、どの状態でも同じ `c`
  でなければ、すべての幅を Unknown(`U_SUMMARY_HOST`)にする。
- viewport の幅が host の幅の代わりになるのは、CSS が viewport を読まないときだけ。adapter が host の範囲で根を置いた(adapter-core
  の `host` option か、根に書いた `host: fill <min>px <max>px`。どちらも viewport を読む CSS を `U_LAYOUT_HOST` にする)か、
  `inferSummary` に渡した `css` が viewport を読まないとき。どちらでもなければ、すべての幅を Unknown(`U_SUMMARY_VIEWPORT`)にする。
- 区間ごとの判定は、どれかの状態で違反なら violated、そうでなく Unknown があれば unknown。範囲のない Unknown(adapter の
  Unknown を含む)は違反のない幅をすべて Unknown にする。範囲のある誤りの診断も、検査の行がなくても violated にする。範囲のない
  誤りは `E_LAYOUT_*` だけをすべての幅の違反にし、それ以外(構文、HTML の構造など)は幅の判定に使わない。
- 理由の `line` は、診断が行を持つときだけ付ける。box の path から source の行を引くのは段階 4 で adapter が行う。
  `choices` は adapter の値(真偽値を含む)をそのまま入れる。
- adapter の findings(`E_SCOPE_*`、`E_CONTRACT_*`、shift、200% のテキスト)は host の幅の判定に入れない。どれも置かれる幅で
  変わらないコンポーネント自体の誤りで、要約とは別に、子自身の検査で報告される。

### 段階 2 で決めたこと

- 子のタグは、親の木では `childPlaceholder` の箱(`<div class="__childN">名前</div>`、box contract `overflow: visible`)にする。
  大きさの契約のない文字を持つ block の箱なので、親の配置が子の min-content や max-content(auto の track、内容で決まる
  flex-basis、shrink-to-fit)や高さ(block sizing)を問う経路は、どれも既存の「大きさのない文字」の Unknown になる。それを
  `U_LAYOUT_CHILD_SIZE` に読み替える(高さなら `axis: 'block'`)。空の箱にしないのは、空の箱の内容の幅は 0 で、子がその大きさで
  あるかのように親を検査してしまうから。
- 子に割り当てる幅 `a(v)` は、箱の `allocatedInlineSize`。箱の `inlineSize` がそれと違う(親の CSS が箱に幅や margin を
  付けた)か、要約の `root.fills` が false なら、その区間は `U_LAYOUT_CHILD_SIZE`。`a(v)` が viewport の高さに依存すれば
  `U_LAYOUT_CHILD_HOST`。
- `checkChildren`(`veriss/component-summary`)は、`a(v)` が要約の violated に入る `v` を `E_LAYOUT_CHILD_HOST`、unknown か
  `analyzed` の外に入る `v` を `U_LAYOUT_CHILD_HOST` にする。区間ごとに、整数の反例の viewport(なければ有理数)、割り当てた幅、
  `via`(子の component、file、fingerprint、理由のコードと box と行、host の区間)を付ける。箱の中の指摘は落とす。
- adapter-core の `summaries` option は、境界(`<!--isle-boundary:component X line=N-->`)を箱に置き換え、adapter がその子のために
  出した Unknown(`child` を持つもの)を外し、結果に `dependencies` を載せる。親が class で子の根を飾る境界(`root-class`、Vue)は
  置き換えない。要約は親の CSS なしで作ったから。
- veriss-tsrx の値の方言は、要約のある子を境界にし、`U_LAYOUT_CHILD_SIZE` になった同じ module の子だけを展開し直す(`expanded`)。
  children を渡す子は段階 3 まで、これまでどおり展開するか Unknown(段階 3 で要約の経路にした)。

### 段階 2 で測ったこと

- `e2e/layout-component-summary-parent.spec.mjs`: 要約で verified が [248, 1200] の子を、`100px minmax(0,1fr)` gap 8px の親に
  置いた(`a(v) = v - 108`)。viewport [200, 1200] で `E_LAYOUT_CHILD_HOST` は [200, 340)(子の `E_LAYOUT_TRACKS`)と [340, 356)
  (子の `E_LAYOUT_CONTENT`)。子の実際の markup を入れて、反例の viewport(200、340)と 355 で子の中の箱が親の content box から
  はみ出し、356、357、800 ではみ出さないことを、Chromium・Firefox・WebKit で確かめた。対照として、`minmax(248px,1fr)` の親
  (要約で verified)は同じ幅のどこでも子がはみ出さなかった。
- 健全さ(`packages/tsrx-adapter/test/summaries.test.mjs`): 7 通りの親(fr の track を 3 つの viewport の範囲、auto の track、
  flex、padding の block を 2 つの範囲)を、展開と要約の両方で検査した。展開で violated か Unknown のものは、要約でも verified に
  ならなかった(状態は 7 通りとも一致。auto の track と flex は要約で `U_LAYOUT_CHILD_SIZE` になり、展開し直した)。

### 段階 3 で決めたこと

- 場所は `slotPlaceholder`(`<div class="__slotN">children</div>`、box contract `overflow: visible`)。子の箱と同じく、大きさの
  契約のない文字を持つ block の箱にする。空の箱にしないのは段階 2 と同じ理由で、内容で幅が決まる経路(auto の track、内容で
  決まる flex-basis、shrink-to-fit)を幅 0 として検査してしまうから。その経路の Unknown を `U_LAYOUT_SLOT_SIZE` に読み替える。
- `checkSlots` は、場所の親が block の container でない(flex か grid なら、渡した要素はそれぞれが item になり、場所の箱とは
  違う並び方になる)か、場所の箱が割り当てられた幅を満たさないときも `U_LAYOUT_SLOT_SIZE` にする。それ以外は、場所の
  `allocatedInlineSize` を義務(info の `OBLIGATION`)として報告する。義務は status を変えない。
- `inferSummary` は、状態ごとの場所の箱の sizes の行から `slots[].inline`(host の幅 `h` の区間と `size` の一次関数)を作る。
  `U_LAYOUT_SLOT_SIZE` があるか、解析が箱の大きさを出す前に止まった状態があれば `sizedByContent: true`。
- `checkChildren` は、子に `content`(渡した markup の要約)があれば、`a(v)` が場所の区間に入る範囲で `slot(a(v))` を合成し、
  渡した markup の要約の violated と unknown と `analyzed` の外を、段階 2 と同じ方法で逆像にする。指摘のコードは渡した markup の
  理由のコード(`E_LAYOUT_ITEM_SIZE` など)、行はその理由の行、`via` に子の場所(component、fingerprint、場所の path)を入れる。
  場所が `sizedByContent` なら `U_LAYOUT_SLOT_SIZE`、要約に場所がなければ(children を描かない要約で、children を渡した)
  `U_LAYOUT_SLOT_SIZE`。
- adapter-core では、adapter は場所を `<!--isle-boundary:slot children line=N-->`、要約のある子に渡す markup を子の境界の直後の
  `<!--isle-children:ID-->…<!--/isle-children:ID-->` で書く。渡した markup は、親の状態ごとに親の CSS で、host を 0 から
  viewport の最大までとして別に解析し、その要約を `content` にする。親の track を読む markup は、親の状態ごとの markup が
  違うので、状態ごとに検査される。
- 要約が analyzed のどの幅でも Unknown のときは、子の根の大きさが読めていなくても、その要約の理由で `U_LAYOUT_CHILD_HOST` にする
  (「根が幅を満たさない(display: none)」は、根の大きさを読めなかったときの既定値で、理由として誤っていた)。
- veriss-tsrx の値の方言と React は、`{children}`(React は `{props.children}` も)を場所にする。それ以外の値の `{expression}` は
  これまでどおり placeholder の文字。tsrx は、要約のある子に JSX の children を渡す形を、この経路にする。children を属性や
  spread で渡す形は要約の経路にしない(これまでどおり展開か Unknown)。
- host option だけを与えて viewport を与えない解析は、最初の解析が viewport なしで失敗していた。host の範囲を viewport にもする。

### 置き換えた箱と author の規則

子の箱と場所の箱は DOM にない。実際には、子の箱の位置には子の根の要素(div とは限らない)が、場所の位置には渡した要素が
直接入る。author の selector が箱に当たると、検査が実物と食い違う。

- 箱はカスタム要素にする(`<veriss-child class="__childN">`、`<veriss-slot class="__slotN">`)。解析では、規則の前から
  `display: block` の箱として扱う。author が書く selector が、タグや class で当たらないようにするため。
- selector の検査(scope の `E_SCOPE_*`、`W_CSS_SELECTOR_UNMATCHED`、`W_CSS_SELECTOR_RELATION`)は、箱を component の要素として
  数えない。箱を置いても、元の境界の印(`<!--isle-boundary:component X-->`、`<!--isle-boundary:children-->`)は箱の隣に
  残す。境界の先に別の component の要素があることは、この印で検査される(段階 2 では子の印を消していて、
  `E_SCOPE_REACHES` が出なくなっていた)。
- それでも規則が箱に当たる(`*`、`:not()`、`main > *` のような構造の selector。状態や疑似要素の規則も含める)とき、
  engine は当たった規則と宣言を `placeholderRules` に出す。宣言のうち一つでも配置を変えうるものがあれば、子の箱は
  `U_LAYOUT_CHILD_SIZE`(その子の要約と渡した children は判定しない)、場所の箱は `U_LAYOUT_SLOT_SIZE`(義務は出さない)。
- 「配置を変えない」と見なす宣言は保守的に決める(`movesPlaceholder`)。塗りだけのもの(color、background の各
  longhand、box-shadow、text-shadow、text-decoration、outline の色と style、border の色、cursor、caret-color、accent-color、
  pointer-events、user-select、opacity、カスタムプロパティ)、margin・padding・border の幅を 0 にするもの、border-style を
  none にするもの、box-sizing。これらは、箱が規則の前から持つ値か、幅も padding も border もない箱では効かない値。それ以外
  (display、大きさ、0 でない margin、font、direction、疑似要素の content など)は、すべて配置を変えうるとする。
- 子の要約を同じページの CSS で推論していても、例外にはしない。箱のタグと子の根のタグが違うので、当たる規則も違う。
  `*{margin:0}` や `*{box-sizing:border-box}` のような reset は、上の規則で Unknown にならない。`*{font:inherit}` や
  `*{min-width:0}` のような reset は Unknown になる。

### 受け継ぐ値

子の根は、置かれた場所から値を受け継ぐ(font-size、line-height、white-space、direction など)。要約は、推論したときの
文脈(body)で受け継いだ値を前提にしているので、親が違う値を与えると、要約の判定は実物に当てはまらない。

- engine は、body と、子と場所の箱について、受け継ぐ値を `inheritedContext` に出す。対象は、engine が計算する継承される
  プロパティのうち、塗りだけのもの(color、fill、stroke、caret-color、pointer-events、cursor、color-scheme)を除いたすべてと、
  祖先の `lang`。viewport の幅で値が変われば `varied`。
- `inferSummary` は、body の値を `root.inherits` に、場所の箱の値を `slots[].inherits` に書く。状態のあいだで違うか、
  分からなければ null。どちらも fingerprint に入る。
- `checkChildren` は、子の箱の位置の値が `root.inherits` と一つでも違えば(片方にしかない値、null、varied も違いとする)、
  その子を `U_LAYOUT_CHILD_SIZE` にし、違いを `inherited` と message に書く。その子の要約と渡した children は判定しない。
  値を前提に合わせて読み替えること(font-size の比で文字の幅を拡大するなど)はしない。
- ただし `list-style-type` と `list-style-position` は、list item の marker だけが読む。要約の `root.listItems` が false の
  子(どの状態にも `li`、`summary`、CSS の `display: list-item`、子のコンポーネント、渡した children がない)では、この 2 つの
  違いを違いとしない。`list-style: none` の `ul` の `li` に `<p>` だけの子を置く形が Unknown にならない。Chromium、Firefox、
  WebKit で、`li` のない子の箱は親の `list-style` で変わらず、`li` があれば marker の分だけ動くことを測った
  (`tools/browser-diff.cjs`)。子のコンポーネントと children は中に list item を持ちうるので false にしない。
- 渡した children は、場所の `inherits` を body に `!important` で与えた文脈で解析する(adapter-core)。CSS で書けない値
  (engine の内部の印、lang)は与えない。そのうえで、渡した markup の要約の `root.inherits` が場所の `inherits` と違えば
  `U_LAYOUT_SLOT_SIZE`。
- 値は文字列のまま比べる。`medium` と `16px` のように、同じ大きさでも書き方が違えば違いとして扱う(Unknown に倒れる)。

### 段階 3 で測ったこと

- `e2e/layout-component-summary-slot.spec.mjs`: 場所の幅が `h - 32` の frame を、`100px minmax(0,1fr)` gap 8px の親に置き
  (`a(v) = v - 108`)、248px の行(120px の列 2 つと gap 8px)を渡した。viewport [200, 1200] で、指摘は [200, 388)。実際の
  markup を描いて、200、300、387 で渡した箱が親の content box からはみ出し、388、389、800 ではみ出さないことを、Chromium・
  Firefox・WebKit で確かめた。対照として、40px の箱を渡すと verified で、同じ幅のどこでもはみ出さなかった。
- 健全さ(`packages/tsrx-adapter/test/children-slot.test.mjs`): 10 通り(渡す markup の幅と親の padding を、境界の両側の
  viewport の範囲で。grid の行。場所が grid、inline-block、flex の frame)を、要約の経路と、同じ markup を手で展開した
  source の両方で検査した。展開で violated の 4 通りは要約でも violated、展開で verified の 3 通りは要約でも verified。場所が
  grid、inline-block、flex の 3 通りは、展開では verified だが要約では Unknown(場所の幅が中身による)。展開で violated か
  Unknown のものを要約で verified にしたものはなかった。
- isle の `examples/children`: `Frame.tsrx` を単独で(assumeText、viewport [320, 1200])検査すると verified で、`OBLIGATION`
  (children は viewport - 16px に収まること、5 行目)が出た。要約は host [16, 1200] で verified、[0, 16) で `.body` の
  `E_LAYOUT_BOX_EDGES`。`Page.tsrx` に Frame の要約を渡すと、2 つの `<Frame>` の children はどちらも指摘なしで、残る Unknown は
  要約のない `<Toggle>` だけ。Toggle の要約も渡すと、Toggle は `.controls` が grid で children が item になるので
  `U_LAYOUT_SLOT_SIZE`(Unknown)。

### 段階 4 で決めたこと

- veriss-tsrx の `analyzeTsrx` は、`resolve`(file → source)と `file` を受けると、その module が import する `.tsrx` を
  解決し、component のグラフを作る(`src/modules.mjs`、`summarizeModules`)。名前つきの import、別名、default export
  (`export default function`、`export default X`)、`export { a as b }`、`export { a } from`、`export * from`、
  `import * as NS` の `<NS.X>` を、component の定義に対応付ける。相対の指定子だけを解決し、拡張子のない指定子は `.tsrx` を
  足して試す。package からの import と、resolver が source を返さない import は、これまでどおり `U_TSRX_CHILD_COMPONENT`。
- グラフの辺は「component → その本体で描くタグが指す component」。強連結成分(Tarjan)で循環を見つけ、葉から順に、
  各 component を `host: {min: 0, max: viewport の最大}` で解析して `inferSummary` する。解析には、その component の
  タグと、同じ module の子が展開されたときに描くタグの要約を渡す。同じ module の子も、グラフの要約で検査する。展開に戻る
  のは、これまでどおり `U_LAYOUT_CHILD_SIZE` のときだけ(別の module の子は展開できないので Unknown のまま)。
- 循環に入る component は `U_SUMMARY_CYCLE`、module が parse できない・component が見つからない子は、その理由で、
  どの幅でも Unknown の要約(`unknownSummary`、`veriss/component-summary`)にする。親では `U_LAYOUT_CHILD_HOST` になり、
  `via` に理由が載る。どの幅でも Unknown の要約は、受け継ぐ値の前提を比べずに、この理由で報告する。
- 要約の option は呼ぶ側の option をそのまま使い、fingerprint に入れる(関数、読み込んだ font の計測、渡された要約を除く。
  font は名前と file、host の範囲を足す)。子の要約の `fingerprint` は `dependencies` に入るので、葉が変われば上の要約の
  fingerprint もすべて変わる。
- 子の要約の前提(`assumptions`)は、親の `coverage.assumptions` に `<Child> (by its summary): …` として載る。
- CLI(`veriss-tsrx`)は、渡したファイルの import をディスクから読む。
- `.ts` からの値の import は、これまでどおり不明な値。状態の上限も同じ。

### 段階 4 で測ったこと

- 健全さ(`packages/tsrx-adapter/test/modules.test.mjs`): 子(96px / minmax(0,1fr) / 96px の行)を別の module に置いた
  親 8 通りを、同じ component を一つの module にまとめて展開した source と比べた。展開で violated の 3 通りは violated、
  verified の 2 通りは verified、展開で Unknown の 2 通り(auto の track、flex)は Unknown。親の `font-size: 40px` は、展開では
  verified だが、要約では受け継ぐ値の違いで Unknown。展開で violated か Unknown のものを verified にしたものはなかった。
- 新しい幾何の判定はないので、e2e は足していない。

### block 軸

viewport の高さを与えた検査(CLI の既定は 480〜900px)では、親の block sizing が子や場所の高さを問うところで layout が
止まり、状態の判定が `U_LAYOUT_CHILD_SIZE`(`axis: 'block'`)だけになる。幅の判定まで失わないように、次のとおりにする。

- 高さありの解析で、`axis: 'block'` の `U_LAYOUT_CHILD_SIZE` か `U_LAYOUT_SLOT_SIZE` があり、大きさの行が一つもない(layout が
  止まった)状態だけを、viewport の高さを外して(block sizing なしで)もう一度解析する。
- その解析から inline 軸の判定をすべて取る。`E_LAYOUT_CHILD_HOST`、children の検査、幅の checks、selector の検査。
- block 軸の判定はしない。高さありの解析の `axis: 'block'` の Unknown をそのまま残し、report に `blockAxis: {status: 'unknown'}`
  を付ける。Unknown が残るので、状態の status は unknown のまま(error の finding は、ほかの Unknown と同じく報告する)。

子の要約は、検査する component に viewport の高さを与えても、高さを外して作る(fingerprint の option にも高さを入れない)。
要約は幅だけを述べるので、子の場所の高さによる block 軸の Unknown で、要約がどの幅でも Unknown になるのを避ける。

高さを切った解析は、高さで inline 軸が変わる形を見られない。次のどれかが CSS か markup(style 属性)の文字列にあれば、
高さを切った解析を使わず、状態は高さありの解析のまま(すべて Unknown)にし、理由を `U_LAYOUT_CHILD_SIZE` の文に足す。
文字列に現れれば当てはまるとみなすので、当たるかどうか判らないものも Unknown に倒れる。

- 幅のある scrollbar の profile(`inlineSize` か `thinInlineSize` が 0 より大きい)。box や page が高さで溢れると縦の
  scrollbar が出て、幅が減る。overlay(幅 0)の profile だけなら当たらない。
- `::-webkit-scrollbar`。Chromium と WebKit は overlay の環境でも幅を取る scrollbar を描く。
- viewport か container の高さによる長さ(`vh`、`svh`、`lvh`、`dvh`、`vb`、`vmin`、`vmax`、`cqh`、`cqb`、`cqmin`、`cqmax`)。
- `aspect-ratio`(property と media の特性)。高さから幅が決まる。
- `horizontal-tb` でない `writing-mode`。inline 軸が縦になる。
- 高さ、`block-size`、`orientation` を読む `@media` と `@container`。
- 段組(`columns`、`column-count`、`column-width`)。高さで段の数が変わる。
- 置換要素(img、video、canvas、svg、iframe、object、embed、picture)がある markup での、% か `stretch` の高さ。比率を持つ
  置換要素の幅が、block sizing の決める高さに従う。

### 子の高さ

要約は、根の border box の高さを、host の幅 h ごとに持つ(`root.block`)。高さは、block sizing をした 2 つ目の解析
(`inferSummary` の `blocks`)から読む。幅の判定(`host`)は、これまでどおり block sizing をしない解析から取る。

- 一片は `{range, size: {coefficient, constant}}`(h の一次関数)か、`{range, reason}`(Unknown)。範囲(min, max)では持たない。
  範囲を与えると、後ろの箱の位置も範囲になり、それを扱えない検査が多いので、決まらないところは Unknown にする。
- Unknown にするところ: 高さが viewport の高さに従う(行に高さの係数がある、高さの範囲で行が分かれる)。根に block の margin
  がある、または page が根より高い(html の高さが根と違う)。解析に Unknown がある(`U_A11Y_*` を除く)。状態ごとに高さが
  違う。CSS か markup に、高さで変わりうる形がある(「block 軸」の節の一覧。`heightDependent` として veriss に移した)。
- 親では、子の箱(`veriss-child`)の文字に、高さを `intrinsicBlockSize` の profile(幅ごとの段)として与える(`blockProfile`)。
  文字の幅は子の箱の幅、つまり割り当て a(v) なので、合成は engine が行う。幅の契約は与えない(子の中身の幅を問う配置は
  Unknown のまま)。profile は段の幅を含む側から新しい高さを取るので、境目が前の片に含まれる形や、小数で正確に書けない
  境目は表せない。そのときは高さを与えない(これまでどおり Unknown)。
- 要約の高さは、根を auto の高さで置いたときのもの。親が子の箱に別の高さを与える(grid や flex の item として伸ばす、固定の
  高さ)ときは、子はその高さで置かれ、要約はその形を述べないので、その範囲は `U_LAYOUT_CHILD_SIZE`(`axis: 'block'`)。
- 幅の判定で、block sizing をしない解析が Unknown のところ(明示の高さや行の track は block sizing なしで判定しない)は、
  block sizing をした解析の判定を取る。高さで変わりうる形があるときは取らない。根を置かない解析(明示の高さで止まる)では、
  根の表示と `fills`、場所も、block sizing をした解析から取る。

場所(`{children}`)を持つ子の高さは、渡した children の高さで決まる。block sizing をした解析で場所の箱に `block-size: 100vh`
を与え、viewport の高さ(0 から 100000px)を children の高さ s の代わりにする(`slotHeights`)。engine は根の高さを (h, s) の
一次関数として、s の範囲ごとに分けて返すので、要約はそれを s の範囲ごとの片(`childrenHeight`、`size.children`)として持つ。
h と s をまたぐ制約で分かれる片は Unknown。親が渡した children は、それ自身の要約(幅と高さ)を場所の幅で読み、s を決め、
子の高さを h ごとに合成する。何も渡さなければ s = 0。children の要約の高さは、body の高さ(複数の箱を並べる)で、
html と同じ高さのとき(margin が外へ出ない)だけ持つ。場所の箱の style 属性は veriss のものなので、author の規則として
数えない。

### 子の中身の幅

要約は、根の min-content と max-content の幅を持つ(`root.intrinsic: {min, max, children}`、決まらなければ null)。
`veriss-adapter-core` の `intrinsic` option で、body を inline-grid にして列を `min-content`(または `max-content`)にした
解析を 2 つ行い、body の content box の幅(根の margin box の幅のうち広いもの)を読む。どの viewport の幅でも、どの状態でも
同じ 1 つの値のときだけ持つ。解析に Unknown があれば(`U_A11Y_*` を除く) null。この解析では場所に何も置かない(場所の
箱は、flex や grid の容器では gap を持つ item になり、何も渡されない形と違う)。

- 親では、子の箱の文字に `minInlineSize` と `maxInlineSize` の契約として与える(`contentWidths`)。engine が、`auto` の
  track、grid の暗黙の列、内容で決まる flex item、shrink-to-fit の経路でそれを使う。max-content が決まらない(`assumeText` の
  文字)ときは min-content だけを与え、max-content を問う経路は Unknown のまま。
- 根が割り当ての幅を満たさない子(`fills` が偽、margin を持つ根など)は、これまでどおり `U_LAYOUT_CHILD_SIZE`。
- 場所を持つ子(`children` が真)に親が children を渡すときは、子の中身の幅は渡したものに依存するので与えない(Unknown)。
  何も渡さなければ要約の値をそのまま使う。

children に依存する中身の幅(Toggle のように、場所を grid の item として置く子)は、今回は扱わない。2 つの形を比べた。

- 要約を「children の幅の関数」として持つ形。高さでは場所の箱の高さを viewport の高さで表し、engine に (h, s) の一次関数を
  求めさせた。min-content には、それに当たる変数が engine にない(場所に `100vw` の幅を与えると shrink-to-fit が Unknown)。
  何点かで測って `max(f(0), c + B)` の形を当てはめることはできるが、形の証明にならない(固定の幅の列では成り立たない)。
- children ごとに子を解析し直す形。渡された children の幅を場所の契約にして、子の要約を作り直す。健全だが、Toggle では
  これでも決まらない。Toggle の場所は grid 容器の直下にあり、渡した要素がそれぞれ item になる。場所の箱は 1 つの item しか
  表せないので、場所の扱いが `U_LAYOUT_SLOT_SIZE`(「each as an item of its own」)で止まる。決めるには、場所の箱ではなく
  渡した markup そのもの(と、それを書いた親の CSS)を子の中に置いて解析することになり、これは展開と同じ。

そのため、次の段では「children ごとに解析し直す」側を、場所に渡した markup を子の markup に入れて解析する形で入れる
(要約は親と children の組ごとに作り、cache の鍵に children の fingerprint を入れる)。関数として持つ形は、engine に
内在的な幅の変数が入るまで見送る。

### accessibility

要約の `host` は配置の判定だけを持つ。accessibility の検査(`E_A11Y_*`、`U_A11Y_*`)の結果は、別の欄 `accessibility` に
host の幅ごとの判定と理由として持つ。範囲を持たないものは、すべての幅の判定にする。ページは子の要約で検査し、子自身の検査は
回さないので、要約に入れないものはどの報告にも届かない(以前は範囲を持たないものを入れず、親の暗い背景の上で孫のコントラストが
成り立たない形を、ページで verified にしていた)。

- 配置が Unknown の幅では、accessibility の検査は置かれなかった箱を見ていないので、`accessibility` も Unknown にする。
  block sizing をした解析(`blocks`)があれば、配置と同じく、そちらの判定を取る(target size は箱の高さが要る)。
- 親は、子に与える幅 a(v) を `accessibility` とも照合する。違反と Unknown は子のタグの行に出し、`via` に子の理由と host の
  範囲を入れる。コードは、親が取り消せない違反だけ子のものを使う。コントラスト(子の `root.paint` がその場所で成り立つとき)と
  target size(親の target は間隔を狭めるだけ)。ほかの違反は置かれる場所で変わりうる(list の外の li、別の場所の label や
  id)ので、`U_A11Y_CHILD`(Unknown)にする。Unknown は子の理由のコードのまま出す。理由が配置のもので、`host` の Unknown と同じ幅のものは、`host` の行がすでに出すので出さない。
  渡した children の要約の `accessibility` も、場所の幅で同じように照合する。
- 子のタグ(と場所の箱)にかかる accessibility の結果は、箱の文字についてのもので、子の markup についてのものではない。色
  (コントラスト)のものは捨てる。それ以外(親の箱が覆う、切る、固定の箱が隠すなど)は、子の文字や操作を隠しうるが、箱は
  それを持たないので、`U_A11Y_CHILD` の Unknown にする。これまでは、違反を捨て、Unknown を `U_LAYOUT_CHILD_SIZE` にして
  いたので、親の固定の header が子の button を隠す形を verified にしていた。
- 子のコントラストは、子を単独で解析したときの文脈で測る。要約は、その前提を `root.paint` に持つ。根の背後の層(内側から
  最初の不透明な背景まで、何も変えない層を除いたもの)、根が受け継ぐ `color`、UA の canvas を仮定したか、より外側に opacity
  や filter があるか。engine は accessibility の検査をするとき、body、子のタグ、場所の箱、body の子のそれぞれについて、背後の
  層と自分の層を `paintContext` に出す。
- 親では、子のタグの背後の層と受け継ぐ color を同じ形にして比べ、違えば `U_A11Y_CHILD`(Unknown)にして違いを書く。前提が
  分からない要約(accessibility の検査をせずに作った、状態で違う)も Unknown。子のすべての根が、不透明な背景を自分で塗り(画像、
  opacity、filter なし)、受け継ぐものと違う color を自分で決め、位置を決めた箱を持たず、CSS に受け継いだ色を読む color
  (`currentcolor`、`inherit`、相対色、`var()`)がなければ、前提は親に依存しない(`independent`)。そのときは、背後に opacity、
  filter、読めない規則がないことだけを確かめる。
- 場所に渡した children も同じ。子の要約は場所の箱の背後(`slots[].paint`)を持つ。親で子の前提が等しく成り立つか、子が
  場所の背後に不透明な背景を自分で塗っているときだけ、それを children の要約の前提と比べる。ほかは Unknown。
- 前提は要約の本体に入るので fingerprint にも入る。
- 子のタグと場所の箱(`veriss-child`、`veriss-slot`)は、子の根や children のタグを持たない。子の種類を決める検査(ul と ol
  の子は li、dl の子は dt と dd、role が子の role を決めるもの)は、それらの箱を違反に数えず、ほかに外れた子がなければ
  `U_A11Y_CHILD`(Unknown)にする。以前は、li を根に持つ子を ul に置くと違反にしていた。

### 段階 5 で決めたこと

段階 4 のグラフを、ほかの adapter でも作る。共通の部分は adapter-core の `summarizeGraph` に置いた。adapter は、
component が描くタグとそれが指す component(`nodeOf`)と、1 つの component の解析(`analyze`)を渡す。要約の作り方
(幅だけの解析、block sizing をした解析、min-content と max-content の解析)と、循環(`U_SUMMARY_CYCLE`)は tsrx と同じ。

#### 規則の届く範囲

要約は、子を解析したときの CSS で作る。親の CSS に、子の要素に当たる規則で、そこで当たっていなかったもの、または祖先や
兄弟で当たり方が変わるものがあれば、要約は親では成り立たない。そこで要約に `markup` を持たせる。

- `markup.elements`: 子とその子孫の component が描く要素のタグと class。
- `markup.rules`: 子を解析した CSS の規則(complex selector ごと)。規則は、囲む at-rule、selector、宣言で名前(`key`)を
  付け、2 つの stylesheet で同じ規則は同じ名前になる。

親は、自分の CSS の規則で、主語(最後の compound)が子の要素に当たりうるものを探す。当たりうるかは、主語のタグと class
だけで決め、id、属性、擬似 class は当たるものとして扱う。子の要約にない規則は、どれでも当たりうるものにする。要約にある規則
は、combinator か構造の擬似 class(`:has`、`:nth-*`、`:first-child`、`:root`、`:is`、`:where`、`:not` など)を持つ
ものだけを当たりうるものにする。あれば子のタグを `U_SUMMARY_SCOPE`(Unknown)にする。

渡した children は、親の CSS で解析する。子の markup を通って children に当たる規則(親の CSS の、祖先で当たり方が変わる
規則)と、子の規則で親にないものが children の要素に当たりうるなら、`U_SUMMARY_SCOPE` にする。これで段階 3 で残した、
子の global な CSS が渡した children に当たる穴を塞ぐ。要約に `markup.rules` がない(CSS を渡さずに作った)ときは、
children があれば Unknown。

#### 名前つきの slot

slot の境界は名前を持つ(`<!--isle-boundary:slot NAME-->`、既定の slot は `children`)。要約は slot を名前ごとに持ち
(`slots[].name`)、親が名前ごとに渡した markup(`<!--isle-children:K slot=NAME-->`)を、同じ名前の slot の幅で照合する。子に
その名前の slot がなければ `U_LAYOUT_SLOT_SIZE`。何も渡さない slot は照合しない(箱は幅も高さも持たない)。高さの profile は
渡した markup を 1 つしか取らないので、slot が 2 つ以上ある子に markup を渡すと、高さは Unknown になる(`blockProfile` が
null)。

#### React と Solid

- `analyzeReact` に `file` を渡すと、同じ module の関数と、`resolveModule` で読める相対 import の component をグラフにする
  (名前つき、default、別名、re-export、`export *`、`forwardRef` と `memo`)。package の import、読めない import、styled の
  component、`X.Y` の形のタグは、これまでどおり `U_REACT_COMPONENT`。
- グラフの module が import する普通の stylesheet(`import './x.css'`、`.module.css` は除く)は、すべてページの CSS にする。
  bundle はそれらをまとめて配るので、どの component の解析でも当たる。読めない stylesheet は `U_REACT_STYLESHEET`(Unknown)。
  vanilla-extract の `./x.css`(`x.css.ts` に解決される)は stylesheet ではない。
- 要約のある子のタグは箱に置き換え、JSX の children(と `{children}`、`{props.children}` で描く場所)は段階 3 と同じく
  場所で照合する。`className`、`class`、`classList`、`style`、spread、`children` の属性を渡すタグは
  `U_REACT_COMPONENT` のままにする。React には子を展開する経路がなく、渡した class や style は子の根に当たる(親の規則が
  子の根に当たる形)ので、展開に戻せない。Unknown にした。
- children 以外の prop で markup を渡すタグ(render prop、名前つきの slot にあたる `header={<X/>}`)も `U_REACT_COMPONENT`
  のままにする。子の要約は、その prop を文字の placeholder として解析していて、渡した markup を見ていない。React の
  名前つきの slot は prop の名前で、子のどこに描かれるかは子の式で決まるので、場所として読まなかった。
- CLI(`veriss-solid`、`veriss-linaria`)は、ファイルから相対 import を読む resolver を渡す。

#### Vue

- `analyzeVue` に `file` を渡すと(CLI は渡す)、`<script setup>` が相対 path で import する `.vue` をグラフにする。
  `summaries: false` で切れる。`compose: true`(`--compose`)は、これまでどおりすべての子を展開する。
- 要約が既定で、展開(ADR-0022)は `--compose` で選ぶ予備にした。要約で照合しないのは次の 2 つで、どちらも Unknown。
  - タグから子の根に何かが渡る形(Vue の fallthrough)。`class`、`style`、props でない属性、`v-show`、`v-bind="obj"`、
    ほかの directive、`data-veriss`。子の props や `inheritAttrs` が読めないときも。親の class は子の根に付き、親の
    scoped な規則もそこに当たるが、要約はそれなしで作った。`U_VUE_COMPONENT` に理由を書き、`--compose` を勧める。
    `defineModel()` は prop `modelValue`(名前を渡せばその名前)を宣言するものとして読み、`v-model` は渡る属性にしない。
  - 親の layout が子の大きさを問う形(`U_LAYOUT_CHILD_SIZE`)。
  tsrx は、問われた同じ module の子を自動で展開する。Vue でも自動で展開する形を試した(問われた子を展開して解き直し、
  また問われたらすべてを展開する)。`examples/vue-app` の `App.vue` では、子が次々に問われてすべて展開になり、
  検査が 1 秒未満から 190 秒になった(`--compose` と同じ遅さ、同じ結果)。展開の状態の数は子の状態の積なので、既定には
  しなかった。
- 子の `<slot>` は、名前が書かれていて fallback の中身がなければ、その名前の場所にする(既定の slot は `children`)。
  fallback がある、名前を bind する、展開した子の中にある `<slot>` は、これまでどおり `U_VUE_SLOT`。fallback は
  親が何も渡さないときに描かれるが、要約は場所を空の箱として作るので見ていない。
- 親は、タグの中の `<template #name>` を名前つきの slot に、残りを既定の slot に渡す。名前を式で決める `#[x]` は展開に
  戻す。
- グラフの component の、scoped でも module でもない `<style>` は、ページの CSS にする(Vite はすべてを注入する)。子の
  global な規則が親の要素や渡した markup に当たる形を、親の解析で見る。
- 子の要約は、その子の CSS が読み込まれる位置で作る。Vite の build で測ると、CSS は module の評価順(import 先が先)に、
  各 module の中は `<style>` を書いた順に並ぶ(子の plain、子の scoped、親の plain、親の scoped)。子より前に読み込まれる
  module の plain な `<style>` は子の CSS の前(`pageCSS`)に、後に読み込まれるもの(親など)は後(`laterCSS`)に置く
  (`summarizeGraph` の `nodeOptions`。store の key にも入る)。以前はグラフのすべての plain な `<style>` を子の CSS の前に
  置いていたので、親の plain な規則と子の scoped な規則が同じ詳細度のとき、実際とは逆に子が勝っていた。
- 親の scoped な規則で子の要素に当たりうるものは、段階 5 の届く範囲の検査で `U_SUMMARY_SCOPE` にする。主語の compound
  だけで判定し、scope の属性は見ないので、実際には子の根にしか当たらない scoped な規則も Unknown になる(精度を落とす
  が健全)。

#### Svelte

- `analyzeSvelte` に `file` を渡すと(CLI は渡す)、相対 path で import する `.svelte` をグラフにする。`summaries: false`
  で切れる。
- 子の `{@render name()}`(`name?.()`、`props.name()` も)で、`name` が `$props()` の prop のものを、その名前の場所にする
  (`children` が既定)。この component の `{#snippet}` を描くものなど、ほかの `{@render}` は `U_SVELTE_RENDER` のまま。
  `<slot />` と `<slot name="x" />` も、fallback の中身がなければ場所にする。
- 親は、タグの中の `{#snippet header()}` と `slot="header"` の要素を名前つきの場所に、残りを `children` に渡す。snippet を
  属性で渡す形(`header={h}`)は、どの snippet かを読まないので、子の場所の名前と同じ属性があれば Unknown(`U_SVELTE_COMPONENT`)。
  名前つきの場所がある子に spread を渡すときも同じ。
- Svelte は子の根に何も渡さない(`class` もほかの prop と同じ)ので、fallthrough はない。ただし `--custom` の属性は子を包む
  要素に custom property を置き、子の中に受け継がれるので Unknown にした。
- scope: Svelte の CSS は component の要素にしか当たらない。`:global(…)` を含む規則だけが外に届く。analyzeStates に
  `scope.reach`(外に届く規則)を渡し、届く範囲の検査はページの CSS とそれだけを見る。要約も、外に届く規則の key
  (`markup.reaching`)を持ち、渡した children に当たりうる子の規則はそこから探す。`:global(…)` だけの規則は、グラフの
  ほかの component のものもページの CSS にする。

### 置かれた場所で変わるもの

子だけの解析では決まらず、要約に事実として持ち、親で照合するもの(#284〜#287)。

- `root.custom`: 子が親から受け継いで読む custom property の名前と、要約を作ったときの値。`var()` の値に読んだ名前を持たせて
  集めるので、間接の参照(`--c: var(--b)`)も入り、子が自分で書いた名前は入らない。親の値が違えば、箱を動かしうる宣言が
  読むものは `U_LAYOUT_CHILD_SIZE`、色だけのものは `U_A11Y_CHILD`。場所の祖先に子が書く値は `slots[].custom`。
- `placement`: ターゲットがあるか、24px 未満のものがあるか、根の箱の外へ描くか pointer を受ける箱の、辺ごとのはみ出し(px)。
  親の解析で代役の箱の contract(`placement`)にして、周りの箱と重なるところ・近いところだけ `U_A11Y_CHILD`。
  子のどこにターゲットがあるかは持たないので、近さは子の箱の端から測る(離れていれば verified のまま)。
  親の箱が子の上に重なるところも、子の文字と部品が見えないので `U_A11Y_CHILD`。
- `ids`: 描く id と、すべての状態で描くか。2 か所以上なら `E_A11Y_DUPLICATE_ID`、状態によるものは `U_A11Y_CHILD`。
- `:root` だけを主語にする規則は、子の要素に当たらない(`U_SUMMARY_SCOPE` にしない)。以前は `:root` に token を書く
  ページで、子の照合がすべて Unknown になっていた。

ランダムな親と子を展開と比べた(5 seed × 600 組、children は渡さない)。展開が verified でないのに要約で verified になった組は 0。
変更前の main は、token を `body` に書いた同じ種の 3 seed、1800 組で 224 組。

残っているもの: 親だけが `@property` で登録する名前は、子の要約を作るときの登録と比べていない。子の箱が上へはみ出すと、
ページの上端に置いて解析した `E_LAYOUT_CHILD_HOST` を、上に余白のある親でも報告する。

## 段階

1. veriss: 単独の解析から要約を推論する API(`inferSummary`)と型、ブラウザーとの照合。
2. veriss と adapter-core: 子のタグを箱に置き換え、要約と照合する(`E_LAYOUT_CHILD_HOST` など)。
3. 場所と children。
4. veriss-tsrx: 別の module の import を解決し、依存グラフを葉から要約する。isle の `isle check` と `isle layout` から使う。
5. ほかの adapter(React、Solid、Vue、Svelte)。

## 見送ったもの

- 渡した children に依存する子の中身の幅(「子の中身の幅」の節)。children を grid や flex の item として受ける子は Unknown。
- 子の高さを範囲で持つこと。状態ごとに高さが違う子は Unknown にしている。
- 親が渡す props で要約の状態を絞ること。状態ごとの要約を props の値で選べば、誤検出を減らせる。
- 要約の照合を Z3 で行うこと。1 次元の区分的な一次関数の比較なので、有理数で直接求める。
