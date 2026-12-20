# ADR-0029: L1 を Taffy へ下ろし、grid を含めて Lean と同じ箱になることを確かめる

- 状態: 実装(`models/taffy/`、`tests/lean-taffy.test.mjs`)
- 日付: 2026-12-20
- 関係: [ADR-0025](0025-nested-l1.md)(入れ子)、[ADR-0026](0026-typed-layout-values.md) の「次の段」2(Web 以外のホスト)、
  [ADR-0027](0027-auto-rows.md)(`auto` の行)、[ADR-0028](0028-yoga-host.md)(Yoga。grid がない)

## 背景

ADR-0028 で Yoga を試したが、Yoga 3.2.1 には grid がない。L1 の半分は grid なので、grid を持つ Web 以外のエンジンとして
Taffy(Dioxus や Bevy が使う Rust のレイアウトエンジン。flex、grid、block を持つ)を選んだ。

## 判断

- 公式の crate(`taffy = "=0.17.0"`)を、Lean の oracle と同じ形の小さな CLI(`models/taffy/src/main.rs`)で呼ぶ。
  入力は Lean の oracle と同じ設定(`[{config, W}]`)、出力は item の border box を文書順に並べたもの。
  npm にある Taffy の wasm binding は第三者のラッパーなので使わない。ラッパーの変換を挟まずに crate そのものを確かめるため。
- Node からは `models/taffy/oracle.mjs` が `cargo build --release --locked` でビルドして呼ぶ。`TAFFY=1` か
  `TAFFY_REQUIRE=1`(CI の lean の job)のときだけ回し、それ以外は飛ばす。root のテスト(`tools/gate.sh`)が、Lean の入った
  手元で毎回 Rust をビルドしたり crate を取りに行ったりしないため。`TAFFY_REQUIRE=1` では cargo がないと落とす。
- Taffy は既定で辺を画素に丸めるので、`disable_rounding()` で切る。値は 32 bit の浮動小数なので、1e-3 の差まで同じとみなす。
- flex の item は、すべて border-box の大きさに直して渡し、min-width を `max(min, padding + border)` にする。
  - CSS は伸縮の解決中に item の content box を 0 で床打ちする(Flexbox §9.7 step 4c "floor its content-box size at zero")。
    Taffy はこの床を min の違反として数えない。そのため、item が中身の幅 0 まで縮みきる幅で配置が変わる。
  - border-box の min-width が padding + border なら、床は通常の min の違反になり、Taffy もそれを数える。
- grid には補正が要らない。

## 照合

`tests/lean-taffy.test.mjs`(CI の lean の job が `tests/lean-*.test.mjs` として回す)。6 種類のランダムな設定を
200 個ずつ、11 幅で比べる。種類は、grid、flex、max-width つきの flex、折り返す flex、深さ 3 の入れ子、`auto` の行のある入れ子。

| 照合 | 結果(2026-12-20、手元) |
|---|---|
| 補正と丸めの切り替えを入れた lowering | 62810 箱がすべて一致。Unknown は 0 |
| 補正なし(`TAFFY_RAW`) | 1265 箱でずれる(flex、max、入れ子、`auto`。grid ではずれない) |
| 丸めあり(`TAFFY_ROUND`) | 13672 箱でずれる |

試作の段階では 1000 個ずつ(7 種類、364,716 箱)で比べ、すべて一致した。

補正は、ずれを分類して見つけた。

- 補正なしで、ずれのあった幅を、Lean の結果で item がどの制約に当たっているかで分けた。min・max に当たる幅はすべて
  一致した。Taffy は §9.7 の固定の繰り返しを CSS どおりに行う。ずれたのは、中身の幅が 0 になる item のある幅だけだった。
- 例: 幅 37 の行に 3 つの item があり、どれも中身の幅 0 まで縮む。Lean(とブラウザー)は 3 つとも padding + border の幅になる。
  Taffy は 2 つ目に 7px の中身を残す。

Yoga(ADR-0028)との違い:

| | Yoga 3.2.1 | Taffy 0.17.0 |
|---|---|---|
| grid | なし | 補正なしで一致 |
| flex の縮める重み | border box の flex-basis(補正する) | CSS どおり |
| 0 < grow < 1、min・max の外の flex-basis、折り返す行の上下の margin | 違う(L1 の外にする) | CSS どおり |
| clamp された item | 固定の回数が違う(Unknown) | min・max は CSS どおり、中身の幅 0 の床だけ違う(補正する) |

## 手元の注意

手元の macOS で `xcode-select -p` が存在しない Xcode.app を指していると、cargo のリンクが xcrun で失敗する。
`DEVELOPER_DIR=/Library/Developer/CommandLineTools` を付けて回す。

## 残り

- 型付きの値(ADR-0026)の `toConfig` の出力を、そのまま Taffy に渡せる。Web 以外の描画先(Bevy、Dioxus など)で、
  同じ値が同じ箱になる根拠として使える。
- 中身の幅 0 の床の扱いは、Taffy の上流に報告した(DioxusLabs/taffy#1524、2026-12-20)。原因は `resolve_flexible_lengths` の min・max の違反を直す所で、border box を 0 で床打ちしていること。border-box で、書いた min-width が padding + border より小さい item だけに起きる。Chromium・Firefox・WebKit は同じ値になる。床を padding + border にする 1 行の修正を当てると、補正なしで 310,640 箱が Lean と一致した。上流で直れば、ここの補正は外せる。
