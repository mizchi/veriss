// One input for both the static proof and the final browser DOM.
export const content = '<section class="story"><div class="cover" data-veriss="skeleton: placeholder">リリースノート</div><div class="summary" data-veriss="skeleton: placeholder">レイアウトの更新</div></section>';
export const header = '<header>更新情報</header>';
export const footer = '<footer id="next-article">次の記事へ →</footer>';
export const css = `*{box-sizing:border-box;margin:0}body{background:#fff;color:#203132;font:16px/24px sans-serif}
header,footer,.cover,.summary{white-space:nowrap;padding-left:12px}
header,footer{height:44px;padding-top:8px}header{font-weight:bold}footer{background:#e6efe9;color:#235241}
.story{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
.cover{height:16vw;background:#275963;color:white;padding-top:12px}
.summary{height:36px;background:#eff3f4;padding-top:4px}
@media(min-width:600px){.summary{height:58px}}`;
export const viewport = {min: 320, max: 800, height: {min: 240, max: 600}};
export const boxes = Object.fromEntries(['header', 'footer', '.cover', '.summary'].map(selector =>
  [selector, {minInlineSize: 128, intrinsicBlockSize: 24, wrap: 'nowrap'}]));
