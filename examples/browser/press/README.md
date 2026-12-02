# PRISM PRESS

A Svelte 5 screen-print studio for three night couriers. Each delivery slip maps the selected route from the print shop through a waypoint to its destination. The destination signs on the map select the delivery. Press the waypoint postmark and the arrival stamp on the map to move the parcel along its streets. The time punches below the map control the same trip. Solid ink marks the travelled section, a broken line marks the remaining section, and the clock interpolates the leg's schedule. A finished delivery receives an arrival stamp. Each route has a shelf slot for its ink and punched stop. Earlier ink-only proofs reopen at the print shop. The high-contrast, diagonal motion was inspired by the [official Persona 5 Royal screenshots](https://p5r.jp/phantom_life/) and [launch trailer](https://store.steampowered.com/app/1687950/Persona_5_Royal/). The studio, illustrations and typography were designed for this example.

Each route forks at its waypoint. Click a street or use the switchboard to take the movable bridge or the elevated bypass. Picking up a second parcel adds four minutes at the waypoint. Crossings close at 22:21 and reopen at 22:30. On the theatre route with two parcels, the direct road reaches the bridge at 22:22 and the theatre at 22:36. The bypass arrives at the 22:31 deadline. A numeric track from `veriss/motion` encodes each ride as a change in distance and each wait as a hold. The timetable drives the map, clock, queueing, arrival forecast and saved ticket. Changing plans after the fork replays the selected leg from the waypoint. The schedule strip clips the painted intervals and moves its cursor with a transform to keep layout stable.

From the repository root:

```sh
pnpm install --frozen-lockfile
node --test tests/press.test.mjs
node tools/rule-catalog/build-page.mjs _site
python3 -m http.server --directory _site 8000
# http://localhost:8000/examples/press/
pnpm exec playwright test -c playwright.layout.config.mjs -g 'Prism Press'
```

When editing the studio, run `node --watch-path=examples/browser/press tools/rule-catalog/build-page.mjs _site` alongside the HTTP server. Each save recompiles the Svelte components and reruns the checks. Refresh after a successful build. A failing print-button contract prints its state, diagnostic and witness width.

- The Pages build passes the production `PrintAction.svelte` to `analyzeSvelte`. Both branches must fit a host 240–720 CSS px wide under a 184 px inline text bound and a 24 px one-line height contract. The browser test measures both Japanese labels. Changing the button to a fixed 700 px width produces a counterexample.
- Both CSS animations are bound from the same timing and keyframe definitions that veriss checks. Only transform and opacity animate, within a clipped decoration. Reduced motion skips both animations and snaps the parcel to the punched stop.
- During every edit, print or recall, the app compares document-space anchor positions and sizes against their pre-action rectangles until both the CSS effects and any courier movement finish. A resize invalidates that sample. The separate native CLS measurement uses veriss/runtime for the lifetime of the page, with the browser's recent-input exclusion. When an entry includes attribution, the panel lists the selectors of the shifted elements. Browsers without the layout-shift API report 未対応.
- The canvas graphics and the rest of the app are exercised in Playwright. CI tries all nine combinations at 320, 760 and 1280 px in Chromium, Firefox and WebKit. The browser tests also interrupt travel, recall a punched ticket and open an earlier ink-only proof. In 校正結果, use 反例を試す to shift the print button. A dashed outline marks its measured starting rectangle and a solid outline marks its rectangle at peak displacement. A new stable run or viewport resize clears the comparison.
