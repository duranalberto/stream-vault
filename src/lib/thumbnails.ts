import type { CatalogVideo, ThumbnailFrame } from "../types/catalog";

export function posterFrame(video: CatalogVideo): ThumbnailFrame | undefined {
  return video.thumbnails?.frames[0];
}

/** The frame under a horizontal position over the card (0 = left, 1 = right). */
export function frameIndexAtRatio(count: number, ratio: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor(ratio * count)));
}

// One fetch + decode per URL for the whole session. Thumbnail URLs are
// immutable (a regeneration produces new URLs), so caching by URL is safe.
const cache = new Map<string, Promise<void>>();

/**
 * Fetch and decode an image off-screen so swapping it in later never shows a
 * half-painted or blank frame. Resolves when it is ready; rejects on error
 * (a failed URL is forgotten so a later hover can try again).
 */
export function preloadImage(url: string): Promise<void> {
  let p = cache.get(url);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        // decode() keeps the main thread free; fall back to onload if absent.
        if (typeof img.decode === "function") {
          img.decode().then(resolve, resolve);
        } else {
          resolve();
        }
      };
      img.onerror = () => reject(new Error(`failed to load ${url}`));
      img.src = url;
    });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

/** Test hook: forget every preloaded image. */
export function clearPreloadCache(): void {
  cache.clear();
}
