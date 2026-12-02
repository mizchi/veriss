# CSS の変更が効く幅を調べる

同じ HTML と指定した ID について、2 枚の CSS が作るボーダーボックスの有無・位置・寸法を比較する。
[操作できる例](https://mizchi.github.io/veriss/examples/diff/) と [入力一式](../examples/browser/diff/comparison.json) がある。

```sh
node packages/veriss/bin/veriss.mjs diff examples/browser/diff/comparison.json
# インストールしたパッケージでは veriss diff comparison.json --json
```

入力 JSON の `html` は HTML ファイル、`before` と `after` は CSS ファイルか適用順の配列。
`targets` は同じ DOM 内の一意な ID の配列（例 `["save"]`）。
`viewport` は幅の閉区間と固定の高さ（例 `{"min":360,"max":450,"height":140}`）。
`boxes` は通常の内容寸法契約か、それを記述した JSON ファイル。ファイル名はすべて入力 JSON からの相対パス。
任意の `candidates` に `{name, css}` を並べると、各修正候補を同じ基準版と比較する。

サンプルでは横並びに必要な幅は 408px（184px のボタン 2 個、列間 16px、左右の余白各 12px）。

| 比較先 | 通常の配置検査 | 基準版と「保存」の矩形が違う幅 |
|---|---|---|
| 切り替えを 400px に早めた版 | 400px でツールバーの内側に 8px 足りない | [400, 408) |
| 列間を 8px にした候補 | 全域で収まる | [400, 408) で横・縦、[408, 450] で横 |
| 切り替えを 408px に戻した候補 | 全域で収まる | 全域で一致 |

## API と判定の範囲

```js
import {diffLayout} from 'veriss/diff';
const report = diffLayout(html, {before, after, boxes, targets: ['save'], viewport: {min:360,max:450,height:140}});
```

`changed` の各行は対象 ID、変わるフィールド、厳密な有理数の区間と開閉端、反例幅での両矩形・配置検査の不足量を持つ。
`equal` は指定した ID の矩形が全幅で一致したことを表す。CSS の両版に同じ配置違反がある場合もあるので、各版の `before.status` と `after.status` を別に読める。
CLI 終了コードは基準版と変更版の比較に対応し、一致が 0、差ありが 1、判定不能・入力エラーが 2。候補の結果は終了コードに影響しない。

既存の LayoutIR が出す区分アフィン式を、スクロール位置 0、オーバーレイスクロールバー、指定した高さで比較する。
各幅区間の端点と式が交差する点を分割し、有理数で比較するので、境界の一点と小数幅も区別できる。
矩形のない位置は、自身か祖先が `display:none` で消えている根拠を要求する。未計測のインライン断片、曖昧な ID、未対応 CSS、計算上限は `unknown` になる。
保証の対象は既定状態のレイアウト座標。色・影・変形後の描画、ブラウザーの丸めや JS の操作は別途確認する。状態や高さを変えるときは入力を分ける。

## 反例幅で撮影する

```sh
pnpm exec playwright install chromium
node tools/capture-layout-diff.mjs examples/browser/diff/comparison.json /tmp/veriss-vrt
```

リポジトリ付属の撮影ツールが新しいディレクトリに PNG の組と `captures.json` を書き出す。
各変更区間から最初に含まれる整数幅を取り、同じビューポートを重複排除する。
整数幅のない区間は厳密な反例をレポートに残す。撮影には整数の幅と高さが必要。
この撮影条件は既存の VRT に追加できる。色だけの差や `unknown` の評価には既存の撮影条件を使う。
