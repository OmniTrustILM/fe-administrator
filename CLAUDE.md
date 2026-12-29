# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run start                 # Vite dev server
npm run build                 # Production build → build/
npm run test:vitest           # Unit tests (also :watch, :cov → coverage-vitest/)
npm run test:playwright       # Component tests (Playwright CT)
npm run test:all              # All tests
npm run lint                  # Biome check (lint + format)
npm run format                # Biome format --write
npm run typecheck             # Typecheck; plain `tsc --noEmit` fails on known config deprecations
npm run generate-types        # Types from the remote OpenAPI spec (generate-types-local for a local one)

npx vitest run src/utils/myfile.spec.ts                                          # one unit test file
npx playwright test -c playwright-ct.config.ts src/components/MyComponent.spec.tsx   # one CT file
```

## Architecture

- **State:** Redux Toolkit + Redux Observable in `src/ducks/`. Each domain has `feature.ts` (slice:
  state, reducers, actions, selectors) and `feature-epics.ts` (RxJS side effects). Every async
  operation has `action`, `actionSuccess` and `actionFailure`; an epic listens for `action`, calls the
  API and dispatches one of the other two. Slices combine in `src/ducks/reducers.ts`; `AppState` and
  the combined epic come from `src/ducks/index.ts`.
- **API:** `src/api.ts` instantiates the OpenAPI-generated clients. The base URL is
  `window.__ENV__.API_URL`, defaulting to `/api`; the "utils" backend client is configured by
  `updateBackendUtilsClients()`. `src/types/openapi/` is generated: never edit it by hand.
- **Routing:** `HashRouter`, every route in `src/components/AppRouter.tsx`. Pages live in
  `src/components/_pages/` as list/detail/form.
- **Imports:** use the Vite aliases `components/`, `ducks/`, `types/`, `utils/` (each under `src/`),
  never relative paths.

### Testing Strategy

- **Unit tests (Vitest):** For utilities (`src/utils/**/*.spec.ts`) and Redux slices/epics (`src/ducks/**/*.spec.ts`). Environment: happy-dom.
- **Component tests (Playwright CT):** For React components (`src/**/*.spec.tsx`). Multi-browser (Chromium, Firefox, WebKit). Test server runs on port 3100.

**Writing component tests:**

- CT runs no epics, and a store built in the Node test body never reaches the browser. Preload
  through a `*WithStore.tsx` wrapper that creates the store once
  (`useState(() => createMockStore(preloadedState))`): a store rebuilt on every render drops state the
  test has dispatched into it.
- Most reducers in `ducks/test-reducers.ts` are stubs. For a slice's real reducer, build one with
  `overlaySliceReducer` (`utils/test-helpers.tsx`) at module scope and pass it to `useRecordingStore`
  with a stable preload. The store rebuilds on any identity change, and the preload merges only at
  top level, so spread `testInitialState.<slice>`.
- Import a component from its own module, never through a barrel: a name reachable both ways fails
  the run with `Identifier 'X' has already been declared`.
- `npm run typecheck` skips specs. Check edited specs with
  `npx tsc --noEmit -p tsconfig.json --ignoreDeprecations 6.0`, filtered to your files (specs carry
  existing errors).
- Assert the requirement itself (a contrast test asserts the ratio against its threshold), and
  confirm a regression test fails with only the fix reverted.
- Sonar S2699 ignores `expect.poll`: follow it with a plain `expect`. New tests use no forced clicks or
  fixed waits: `dispatchEvent` for `aria-disabled` controls, `toBeDisabled()` for natively disabled
  ones, a fake clock instead of waiting.

### Styling

Tailwind CSS 4 with Preline UI components. The main CSS entry is `src/tailwindcss.css`.

### Theming

Light, dark and system themes, defaulting to system. Colour comes only from semantic tokens, defined
in three tiers in `src/tailwindcss.css`:

1. **Primitives**: the `@theme` palette (`--color-blue-*`, `--color-gray-*`). Never used by components.
2. **Semantic custom properties**: declared under `:root` (light) and again under `.dark` (dark),
   e.g. `--surface-raised`.
3. **`@theme inline`**: maps each onto a `--color-*` Tailwind token. `inline` makes the utility emit
   `var(--surface-raised)` rather than a literal, which is what lets toggling `.dark` flip the theme.

Use `bg-surface-raised text-content border-divider`. Never write `bg-white`, `text-gray-700` or a
`dark:` colour utility; a `dark:` on a non-colour property (`border-divider dark:border`) is fine.
Hand-written CSS uses `var(--surface-raised)`, never `var(--color-surface-raised)`: `@theme inline`
does not emit the semantic `--color-*` names, so that name silently resolves to nothing.

| Group | Tokens |
|---|---|
| Surfaces | `surface`, `surface-raised`, `surface-sunken`, `surface-hover`, `surface-active`, `surface-inverse`, `surface-header` |
| Content | `content`, `content-muted`, `content-subtle`, `content-hint`, `content-inverse`, `content-on-brand` |
| Lines | `divider`, `outline` |
| Brand | `brand`, `brand-solid`, `brand-solid-hover`, `brand-hover`, `brand-subtle` |
| Status | `success`, `danger`, `warning`, `info`, each with a `-surface` and `-solid` variant (`danger` and `warning` also have `-fill`/`-fill-hover`) |

`code-color` has no utility, only `var(--code-color)`. The `node-*` tokens are for
`components/FlowChart` alone.

**Foreground and fill are separate tokens.** `brand` is for text, links and icons, with `brand-hover`
as its hover. `brand-solid`/`brand-solid-hover` is the button fill, the same in both themes so white
text keeps contrast; `brand-hover` as a fill hover fails contrast. Status tokens: plain for text and
icons, `-surface` for tinted backgrounds, `-solid` for non-text indicators (status dots, chart
series). A solid `danger` or `warning` button uses `-fill`/`-fill-hover`, because white text on
`-solid` fails AA. `content-inverse` is light in both themes, matching the always-dark
`surface-inverse`.

**Badges.** A badge with text stays on the default `-surface` fill; `fill="solid"` is only for
icon-only indicators such as `StatusCircle`. Never put a raw status hex on a `Badge`: map the status to
a `BadgeColor` (see `getCertificateStatusBadgeColor`).

**Colours passed as JS props.** Recharts, reactflow (`components/FlowChart`) and `JsonViewer` pick a
palette from `useTheme().resolvedTheme`. Chart series and status dots instead use one theme-invariant
colour that clears 3:1 against `surface-raised` in both themes. `src/utils/chart-contrast.ts` holds the
rule and its spec enforces it, so a new status colour must sit in that mid-luminance band.

**Runtime.** `src/utils/theme.ts` (framework-free) owns resolution, persistence and DOM application.
The modes are `system`, `light` and `dark`. Branding swaps the palettes in the stylesheet, not the
modes; the runtime reads only its `defaultTheme`.

- `initialMode()` picks the user's stored choice, then the operator default, then `system`.
  `resolveTheme()` consults the OS only for `system`, kept live by a `matchMedia` listener.
- `readStoredMode()` returns `undefined`, not `system`: "never chose" must differ from "chose
  System", or the operator default could never apply. Persist the mode in `setMode`/`cycleMode`,
  never in an effect on `mode`, which would pin the user to the operator default.
- `useTheme()` (store-free `components/ThemeProvider`) throws outside its provider, so a CT harness
  rendering a theme-consuming component needs a `ThemeProvider`. `ConnectedThemeProvider` feeds it
  branding and withholds it while the read is in flight or has failed, since a failed read looks like
  "not branded".
- The operator default is cached in `localStorage` (`theme-operator-default`), written only from a
  live branding response. An inline script in `index.html` duplicates the resolution to theme the
  page before first paint; keep it in step with `theme.ts` by hand.
- `components/ThemeToggle` cycles System → Light → Dark.

**Accessibility.** `src/utils/theme-tokens.spec.ts` asserts AA contrast (4.5:1) for every
text/background pair in both themes, and 3:1 for `outline` and each `-solid` against `surface-raised`.
`content-hint` is the one deliberate exception, asserted separately: it is the placeholder colour,
below 4.5:1 so an empty field doesn't read as filled. Apply it as `placeholder-content-hint` (never
`content-subtle` with an opacity modifier), and only on a control with its own accessible name (a
`label` or `aria-label`). A placeholder that is a standing instruction, as on the read-only attribute
file field, keeps `content-subtle`.

### Charts

A dashboard count axis sets `allowDecimals={false}`, takes its domain from `countAxisDomain`
(`src/utils/chart-axis.ts`) and has no `tickFormatter`. Rounding fractional tick labels instead
produces duplicates such as `0 1 1 2 2`.

### Code Style

Biome enforces linting and formatting: 4-space indent, 140-char line width, single quotes, trailing commas everywhere, semicolons required. Suppress rules only with a justified `biome-ignore` comment.

- Delete unused code. Never `_`-prefix it or use Biome's `--unsafe` fix for `noUnusedVariables`;
  parameters a signature requires (`_action`) stay.
- Narrowing a type doesn't make a runtime guard redundant: keep `?.`, `??` and null checks on store,
  API and router values.
- An effect that fetches or dispatches never depends on an object or array prop's identity: a literal
  refires it every render (React error #185). Depend on primitives or a serialised key (see
  `PagedList`) and memoise config at the call site.
- Prefer string-literal unions or enums to a bare `string` or `number`.
- Comments explain why, never what. No `TODO`s, changelog narration, commented-out code or bare
  issue references; keep one that names the regression or upstream defect the code depends on.

### SonarCloud

Every PR is analysed (see [Tests and Sonar](#tests-and-sonar)) and must add no new issues.
SonarCloud results outrank a local scan, whose profile omits rules.

- Fix the code rather than marking an issue. A deliberate construct gets
  `// NOSONAR(<rule>): <reason>` on the flagged line (see `components/ProgressBar`).
- Suggested rewrites that are wrong here:
  - S7772 `node:buffer`: breaks the Vite build; `buffer` is the browser polyfill.
  - S7741: keep `typeof` on `window`, `document` and other environment globals; a direct reference
    throws where they're undefined.
  - S6819: an element inside a real `<button>` can't become a `<button>`. These sites also carry a
    `biome-ignore` for `useSemanticElements`.

## Git & Pull Requests

- Do NOT put a PR number or issue number in the PR title. Describe the change itself. (Referencing the issue in the PR body, e.g. "Closes #NNNN", is fine.)
- DO write the PR description by hand. Describe only what the change does, factual and properly markdown formatted. No AI or assistant attribution, no follow-up/task/plan sections, and no unrelated context such as links to other pull requests. An empty body stays empty — nothing backfills it.

## CI Workflows

Container builds and the Helm chart call reusable workflows from `OmniTrustILM/.github` at `@main` on purpose, so
changes there reach every repo without a version bump here.

| Workflow | Trigger | Reusable workflow | Result |
|---|---|---|---|
| `publish_docker.yaml` | push to `main`, tags | `containers-build-and-push.yml` | `ilm/frontend-administrator` |
| `test_docker_image.yaml` | pull request | `containers-test.yml` | builds and scans, pushes nothing |
| `build_preview_docker.yml` | `workflow_dispatch` | `containers-build-and-push.yml` | `ilm-preview/frontend-administrator` |
| `test_chart.yaml` | pull request | `charts-test.yml` | tests the chart and installs it with an image built from the PR |
| `publish_chart.yaml` | push to `main` that changes the chart, tags | `charts-publish.yml` | `ilm-helm/fe-administrator` |

### Preview image pipeline

A fork PR has no registry credentials, so a preview is relayed through three workflows:

1. `prepare_preview.yml` (`pull_request`, gated on the `preview` label) writes `pr-context.json`
   (`pr_number`, `head_sha`, `head_repo`, `head_branch`, `base_ref`). A fork runs this file from its
   own head, so its gate is an optimisation, not the authorisation.
2. `dispatch-preview-docker.yml` (`workflow_run`, has secrets) is the authorisation. It trusts only
   `pr_number` and re-reads the PR through the API: open, labelled `preview`, head repo and branch
   matching the run; a moved head SHA skips. Every dispatch input comes from that response, and the
   build is dispatched on the default branch, never `base_ref`.
3. `build_preview_docker.yml` (`workflow_dispatch`) builds `ref: <head_sha>`, which resolves for forks
   because their objects live in this repo's network, and reports a `Docker preview build` check on
   that commit.

The preview passes `sign: false`, `push-readme: false` and a single `pr-<number>-<sha>` tag rule: it
is not a release, must not overwrite the registry README, and must not publish `develop-*` tags. Trivy
gates it; a failed scan still leaves per-architecture digests in the registry but publishes no tag or
manifest.

### Tests and Sonar

`tests.yml` (`Tests`) runs Vitest and the Playwright CT suite on chromium in shards (`PW_SHARDED=1`
writes blob reports and raw V8 coverage, merged by `scripts/merge-playwright-coverage.js` with the
options in `scripts/playwright-coverage.js`). `cross_browser.yml` runs firefox and webkit on main.
`test (chromium)` is a required check: never rename it.

Sonar never runs tests or PR code. `sonar.yml` (`workflow_run` on `Tests`) calls the shared workflow
in `OmniTrustILM/.github`, which analyses the latest commit of a PR or of main once its whole `Tests`
run passed; a manual run is not analysed. Its inputs are the artifacts named `sonar-input*`, uploaded
by the `sonar-inputs` action in `Vitest` and `test (chromium)`.

The analysis installs no dependencies, so `Vitest` hands over the declaration files of `node_modules`,
too. Without them Sonar's TypeScript rules see `any` and report nothing. The shared workflow drops
them for PRs from forks.

## Environment Variables (Runtime)

Injected via `window.__ENV__` at runtime, not build time: `API_URL` (backend base URL), `LOGIN_URL`
and `LOGOUT_URL` (auth endpoints), `BASE_URL` (app base path in Docker deployments).
