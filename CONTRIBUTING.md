# Contributing

Use Node.js 24 or later and the pnpm version in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
tools/gate.sh
```

The gate runs the unit tests. The root font calibration uses the Linux fonts recorded by CI and can fail on macOS.
To run the browser tests for one pattern, install the three browsers and select its spec.

```sh
pnpm exec playwright install chromium firefox webkit
pnpm test:e2e e2e/layout-inline-row.spec.mjs
```

Add a reproducer for a layout fix and compare new warning conditions with Chromium, Firefox, and WebKit.
[AGENTS.md](AGENTS.md) describes the layout model's reporting rules and [the checklist](docs/static-check-checklist.md)
records the measured behavior. [The handoff](docs/handoff.md) documents CI, evals, and fuzzing.

The MoonBit text-metrics build output is committed. Run `pnpm build:text-metrics` if the MoonBit source changes.
Run `pnpm build:oracle` to build the independent cascade oracle.

## Release checks

Update the matching version section in [CHANGELOG.md](CHANGELOG.md) and check that the published packages and
their peer dependencies agree on the version. The tarball tests exercise installation and package entry points.

```sh
node --test tests/veriss-package.test.mjs tests/checker-packages.test.mjs
```

A version tag invokes [the release workflow](.github/workflows/release.yml), which tests and packs the packages,
publishes them with Trusted Publishing, and creates the GitHub Release from the matching changelog section.
For a package's first npm release, follow the bootstrap instructions in that workflow.
