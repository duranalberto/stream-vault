# StreamVault — Agent Instructions

> Keep this file **≤ 110 lines / ≤ 5 KB**. Paired with 1-line `CLAUDE.md` (`@AGENTS.md`).
> See `docs/README.md` for selective doc routing.

## Mission & Core Boundaries

- **Purpose:** Static VOD web client for browsing and playing curated gameplay videos (Vite + React 19 + TypeScript + Chakra UI v3 + `@videojs/react` / `hls.js` + `react-router-dom`).
- **Upstream Contract (`@stream-vault`):** Consumes remote `catalog.json` and HLS streams (`videos/<videoId>/master.m3u8`) published by sibling repo `aws-serverless-vod` over CloudFront, with bundled root `catalog.json` as offline/error fallback.
- **Core Layout:**
  - `src/api/` — remote catalog fetch, timeout, payload validation (`parseCatalog`), `/cdn/*` same-origin rewrite (`toSameOrigin`)
  - `src/types/` — `Catalog`, `CatalogVideo`, `Thumbnails`, `ThumbnailFrame` contracts
  - `src/components/`, `src/pages/` — Chakra UI v3 views (`/`, `/video/:id` lazy-loaded player, 404)
  - `src/hooks/`, `src/lib/` — `useCatalog`, `useCardPreview`, pure filter/formatting/toast helpers
  - `src/test/` — Vitest + Testing Library (`jsdom`) setup and fixtures

## Non-Negotiable Rules

1. **CloudFront Catalog Contract:** Preserve compatibility with `aws-serverless-vod` (`catalog.json` schema and HLS/thumbnail paths). Never construct thumbnail URLs manually — use `frame.url` from `thumbnails.frames`.
2. **CDN Same-Origin Proxy:** Dev (`vite`) and preview (`vite preview`) proxy `/cdn/*` to CloudFront (`vite.config.ts`). Production builds (`base: "/stream-vault/"`) hit CloudFront directly over HTTPS (`Access-Control-Allow-Origin: *`).
3. **Host Runtime (`native` tier):** Runs natively on macOS via `mise.toml` (`node = "22"`, Node 20+ required). Do not introduce Dockerfiles or Dev Containers unless OS dependencies change.
4. **Tests Next to Source:** Keep unit/component tests co-located as `src/**/*.test.{ts,tsx}` and verify changes pass tests, lint, and typecheck/build.

## Environment & Commands

Run natively on host (managed by `mise`, Node 20+):

```bash
# Install deps:    npm install
# Dev server:      npm run dev
# Test (once):     npm test            # vitest run
# Test (watch):    npm run test:watch  # vitest
# Lint:            npm run lint        # oxlint
# Typecheck/Build: npm run build       # tsc -b && vite build
# Preview build:   npm run preview     # vite preview (with /cdn proxy)
```

## Task → Doc Routing (Read Selectively)

Do not read `docs/` in bulk. Read only the row matching the task (and skip `docs/archive/` if present):

| Read | When the task |
| :--- | :--- |
| `docs/README.md` | needs to locate docs or understand doc layout |
| `docs/DEPLOYING_GITHUB_PAGES.md` | changes `base`, static hosting, 404 SPA fallback, or `.github/workflows/deploy.yml` |
| `docs/PREVIEW_THUMBNAILS_PLAN.md` | touches video card hover preview thumbnails or `parseCatalog` resilience |
| `../GROUP.md` | modifies the `catalog.json` / HLS / thumbnail contract with `aws-serverless-vod` |

## Context Discipline

- Search with `rg` scoped to `src/` or `docs/`; never read `package-lock.json`, `node_modules/`, or `dist/` whole.
- Follow `.workspace/standards/git.md` (Conventional Commits enforced by `.git/hooks/commit-msg`, `<type>/<kebab-slug>` branches).
