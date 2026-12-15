# AGENTS.md

## What this is
A Servoy NG2 web component package: a dashboard layout built on [gridstack](https://gridstackjs.com)
(`gridstack` + its Angular wrapper `gridstack/dist/angular`, currently 12.x). Servoy loads the built
library through `META-INF/MANIFEST.MF` (`NG2-Components`, `Entry-Point: dist`). Every component also
needs a Servoy `.spec` contract.

## Layout
- `project/src/<widget>/<widget>.ts` + `.html` — the Angular component. Exported from `project/src/public-api.ts`.
- `<widget>/<widget>.spec` (root) — Servoy design-time contract. Keep in sync with the component's
  `input()`/`model()`/`output()`; every spec model property needs one unless tagged `serveronly`.
- `<widget>/<widget>_server.js` (root) — server-side scope script. Live.
- `<widget>/<widget>.js` + `.html` (root) — unused NG1 stubs, ignore them.
- `META-INF/MANIFEST.MF` — add the component class to `NG2-Components` and a `Name: <widget>/<widget>.spec` /
  `Web-Component: True` block per component.
- `project/assets/` — packaged as `dist/assets`. `widgetlayout/gridstack.min.css` is a vendored copy of
  the gridstack stylesheet and is not synced with `node_modules`: refresh it when upgrading gridstack.
- `project/dummy/` — empty app that only exists as build target for the tests.

## Component conventions
- Standalone component, `ChangeDetectionStrategy.OnPush`, extends `ServoyBaseComponent<T>`; override
  `svyOnInit()` / `svyOnChanges(changes)` and call `super`.
- Signal `input()`/`model()`/`output()`, no decorators. Template state that is mutated lives in a `signal()`.
- Gridstack is driven through `GridstackComponent` / `GridstackItemComponent`: the template `@for` over
  `displayWidgets()` is the only owner of the layout, so never call `grid.load()` yourself.
- `GridstackComponent.grid` is created asynchronously: access it through the guarded `grid` getter.
- Object/array Servoy types extend `ICustomObjectValue`; use `this.servoyApi()` for runtime calls.

## Commands (pnpm, version pinned in `packageManager`)
- `pnpm install` — no `.npmrc`, no `legacy-peer-deps`.
- `pnpm run build` / `build_debug` — library build (`@angular/build:library`) into `dist/`.
- `pnpm run make_release` — build + `scripts/build.js` zips `widgetlayout/`, `META-INF/` and `dist/` into `svywidget.zip`.
- `pnpm run lint` — ESLint flat config, same rules as bootstrap components.
- `pnpm test` — Vitest (jsdom), `test:watch`, `test:ui`.
- `pnpm run test:browser` — `*.browser.spec.ts` in headless Chromium (`pnpm exec playwright install chromium` once).
- `pnpm run coverage:all` — jsdom + browser coverage, merged; used by `.github/workflows/runTest.yml`.
- `buildDraftRelease.yml` builds the prerelease zip on push to `master`/`20**`/`v20**`.
- Release: keep `package.json`, `project/package.json` and `META-INF/MANIFEST.MF` `Bundle-Version` in sync by hand.

## Tests
- Replace `GridstackComponent` and `GridstackItemComponent` with mocks via `overrideComponent`; jsdom cannot run the real grid.
- Behaviour that needs the real gridstack goes in `*.browser.spec.ts`, guarded with `describe.runIf(isBrowser)`.
- Never `vi.stubGlobal('window' | 'document', ...)`; spy on single methods and restore them.
- Set signal inputs with `fixture.componentRef.setInput`.

## Style
- Self-explaining names; comment only a non-obvious why, on one line. Every function gets a short doc header.
