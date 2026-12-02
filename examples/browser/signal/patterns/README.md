# Signal Atlas

NIGHT RELAY の観測窓で Anime.js Editor の公開作例にある6種類の動きを再構成する。各シーンは URL のフラグメントから開ける。再生・停止、スライダーとスクロールは同じ 0〜1400ms の時間軸を使う。[移植元のショーケース](https://animejs.com/editor)

| フラグメント | 再現する動き | 検査対象 |
| --- | --- | --- |
| `#type` | 3本の文字帯を170msずつ遅らせて表示 | 3つのCSSトラック |
| `#contour` | SVGの等高線を中心から広げながら面を3D回転 | 8つのCSSトラック |
| `#layout` | カードが確保済みの2枠を交換し、108%まで行き過ぎて戻る | 2つのCSSトラック |
| `#scroll` | 観測窓のスクロール量から前後の帯を送る | 2つのCSSトラックと実スクロール |
| `#instances` | Three.js の35個のインスタンスに高さと色の波を伝える | 変換行列を正射影して描くCanvas 2Dの出力 |
| `#object` | 周波数とゲインを補間し、受信機を分解表示 | JavaScriptオブジェクトを描いたCanvas 2Dの出力 |

CSSの4例は、出荷する各キーフレーム・遅延・継続時間・イージングを後続要素のある検査用DOMで解析する。キーフレーム内で許す宣言は `transform` と `opacity`。ページ全体のCLSは Layout Instability API で別に測る。未対応のブラウザーでは「未対応」と表示する。操作部の位置・寸法は再生中に毎フレーム測り、途中で元の位置に戻っても最大変位を保持する。

```sh
node tools/rule-catalog/build-page.mjs _site
node --test tests/editor-patterns.test.mjs
pnpm exec playwright test -c playwright.layout.config.mjs -g 'Signal Atlas'
```

E2Eは360・768・1280pxで6例を再生し、0・700・1400・700msの各表示と、逆シークで描画が一致することを確認する。CSSの遅延・カードの行き過ぎ・実スクロールの往復・再生中の切替・モーション軽減設定も照合する。検出の対照例では操作部を一時的に24px移動して元に戻す。
