# Video card preview thumbnails: design and implementation plan

Status: proposal (not implemented). Interactive design: https://claude.ai/artifact/VUkjXpHU9zEYpfWb3o4fDz

## 0. Blocking issue found while reviewing (fix first)

`parseCatalog` in `src/api/catalog.ts` is stricter than the catalog contract:

| Field | Contract | Current parser | Effect today |
|---|---|---|---|
| `description` | may be `""` | rejects empty string | **Live catalog v17 has a video with `description: ""`, so the whole remote catalog is rejected and the site silently falls back to the bundled `catalog.json` (v9, no thumbnails).** |
| `durationMs` | `number \| null` | rejects `null` | Same whole-catalog fallback when it happens |
| `updatedAt` | `string \| null` | rejects `null` | Same |
| unknown fields | must be ignored | ignored (ok) | – |

Until this is fixed, no thumbnails can show in production, whatever the card does.

Fix: validate per video and **drop a bad video instead of throwing for the whole catalog** (log it with `console.warn`); allow `description: ""`, `durationMs: null`, `updatedAt: null`.

## 1. UX decisions

### Poster (default image)
- `thumbnails.frames[0]` (first frame, `timeMs` 0). It's what the doc recommends and it's stable; editors who want a different poster can override frame 0.
- Rendered as a real `<img>` with `width={thumbnails.width} height={thumbnails.height}`, CSS `aspect-ratio: width / height`, `object-fit: cover`, `decoding="async"`.
- First row of cards (index < 3) `loading="eager"`, the first card also `fetchPriority="high"`; the rest use `loading="lazy"`.

### Preview interaction: "autoplay on hover, scrub on move" (hybrid)
| Trigger | Behavior |
|---|---|
| `pointerenter` / `focus` | Start preloading + decoding frames 1–4 (`new Image()` + `img.decode()`), about 250 KB total, cached forever (`immutable`). |
| +250 ms hover intent | Crossfade to frame 2 (index 1). Sweeping the mouse across the grid never triggers swaps or flicker. |
| every 900 ms | Advance index 1 → 2 → 3 → 4 → 0 → 1…, 250 ms opacity crossfade (`ease-out`). A frame that hasn't decoded yet is skipped, so a black or blank image never shows. |
| pointer on the indicator strip (bottom 36 px of the image) | Scrub: the segment under the pointer is shown (`index = min(4, floor(ratio * 5))` over the bar), 90 ms fade, bar thickens. Autoplay pauses while the pointer stays on the strip and resumes when it moves back up. Moving over the rest of the image never scrubs. |
| `pointerleave` / `blur` | Clear timers, fade back to the poster (250 ms). |
| Subtle zoom | Image layer `scale(1.04)` over 4 s while hovered, back in 300 ms. |
| `prefers-reduced-motion: reduce` | No autoplay, no zoom, no fades. Scrub still works because the user drives it. |
| Touch / `(hover: none)` | Poster only; a tap opens the video. No scroll-triggered autoplay in v1. |

Why these numbers: 250 ms is the usual hover-intent threshold (it filters out pass-through movement without feeling laggy). 900 ms per frame is long enough to read a frame of busy gameplay UI and short enough that all 5 frames show in about 4.5 s, about as long as people hover a card. A 250 ms crossfade hides the jump between frames that are minutes apart, without smearing the two images together.

Only one card previews at a time (hover is exclusive; focus and hover share the same state).

### Card redesign (media-first)
```
┌──────────────────────────────┐
│                              │  16:9 thumbnail, flush to card edges
│        poster / frame        │  bottom scrim (black 60% → 0) for legibility
│ [1:29 · Editor pick]  [5:57] │  frame chip (hover only) · duration badge (always)
│ ▬▬ ▬▬ ▬▬ ▬▬ ▬▬               │  5-segment position bar (hover/focus only)
├──────────────────────────────┤
│ Title, 2 lines max, 16/600   │  min-height 2 lines so rows align
│ 26 Sep 2026                  │  13px muted
│ [Splatoon 3] [Turf War] [+1] │  up to 3 tags + overflow count, gameplay hidden
└──────────────────────────────┘
```
- Remove the fixed `h="280px"` and the "Watch →" text; the whole card is the link, and the thumbnail says "video".
- Duration badge uses `m:ss` / `h:mm:ss` (`formatTime` from the doc), the convention for video thumbnails. The video page keeps the long form.
- "Editor pick" in the chip when the current frame has `source === "override"`.
- Hover: teal border + soft shadow (existing visual language). Keyboard: `:focus-visible` teal outline, offset 3 px.
- No thumbnails, or the poster fails to load: neutral `bg.muted` 16:9 box with a video icon and "Preview coming soon"; the duration badge stays.
- Catalog loading: skeleton grid of 6 cards with the final size, instead of the spinner, so there's no layout shift.

### Accessibility
- Link accessible name = title (`aria-labelledby` pointing at the `<h3>`), so the stacked images don't repeat the title to screen readers.
- Poster `alt={title}`; preview frames `alt={`${title} at ${formatTime(timeMs)}`}` per the doc; inactive frames get `aria-hidden`.
- Segment bar and chip are decorative (`aria-hidden`).

## 2. Implementation steps

1. **Types** (`src/types/catalog.ts`): add `Thumbnails`, `ThumbnailFrame`, `thumbnails?: Thumbnails` on `CatalogVideo`; `durationMs: number | null`; `updatedAt: string | null`.
2. **Parser** (`src/api/catalog.ts`): the fixes in §0, plus a lenient `parseThumbnails(raw)` that returns `undefined` when anything is unusable (never throws): `width`/`height` positive numbers, `frames` an array of `{ timeMs: finite number, url: non-empty https string, source }`, keeping only valid frames sorted by `timeMs`, and at least 1. `generation`/`format` copied as-is; never used to build URLs.
3. **Format helpers** (`src/lib/format.ts`): add `formatTime(ms)` from the doc; make `formatDuration` accept `null` (return `""`) and hide the badge/line when null.
4. **Thumbnail helpers** (`src/lib/thumbnails.ts`): `posterFrame`, `frameAtRatio` (from the doc), `preloadFrames(urls): Promise<Set<string>>` with a module-level `Map<url, Promise>` so each frame is fetched and decoded once per session.
5. **Hook** (`src/hooks/useCardPreview.ts`): owns `activeIndex`, `isActive`, `isScrubbing`, `ready` (decoded URLs), and the timers; returns card handlers (`onPointerEnter/Leave`, `onFocus/Blur`) and scrub-strip handlers (`onPointerMove/Leave`). Reads `prefers-reduced-motion` and `(hover: hover)` via `matchMedia` and turns autoplay and the effects off accordingly. Timing constants exported from one place (`PREVIEW_TIMING = { intentMs: 250, dwellMs: 900, fadeMs: 250, scrubFadeMs: 90, scrubZonePx: 36, scrubInsetPx: 10 }`). Cleans up on unmount.
6. **`VideoThumbnail` component** (`src/components/VideoThumbnail.tsx`): poster `<img>` always mounted; frames 1–4 mounted only after the first activation (so no network until hover), stacked `position:absolute` with opacity transitions; scrim, chip, duration badge, segment bar; `onError` on the poster switches to the placeholder, and on a preview frame drops it from the cycle.
7. **`VideoCard` redesign** (`src/components/VideoCard.tsx`): media-first layout above; pass `index` from `HomePage` for eager/lazy loading.
8. **`HomePage`**: skeleton grid while loading; pass `index` to cards.
9. **Bundled fallback**: refresh `catalog.json` from the live catalog (v17, with thumbnails) and `src/test/fixtures/catalog.json`.
10. **Tests** (Vitest + Testing Library, fake timers):
    - parser: empty description accepted; `durationMs: null` accepted; a malformed `thumbnails` is dropped without rejecting the video; a malformed video is dropped without rejecting the catalog; unknown fields ignored.
    - `formatTime` cases (0, 89 450, 3 600 000+).
    - `VideoCard`: poster `src`/`alt`/`width`/`height`; placeholder when `thumbnails` is missing; no frame `<img>` before hover; after hover + 250 ms frame 2 is active; cycle advances every 900 ms; leave resets to the poster; focus behaves like hover; reduced motion means no autoplay; poster `onError` shows the placeholder.
11. **Verify**: `npm run lint`, `npm test`, `npm run build`; check in the browser at desktop and mobile widths (CLS, network panel shows only posters on load).

## 3. Out of scope (possible follow-ups)
- Chapter strip on the video page (5 frames with `m:ss`, click to seek, clamp the last frame before the end).
- Using `frames[0]` as the `<video poster>` on the player page.
- Periodic catalog refresh (to pick up a new `generation` without a reload).
