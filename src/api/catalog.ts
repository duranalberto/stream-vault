import type {
  Catalog,
  CatalogVideo,
  FetchedCatalog,
  ThumbnailFrame,
  Thumbnails,
} from "../types/catalog";
import { CATALOG_LOCAL, CATALOG_REMOTE_URL, toSameOrigin } from "./constants";

export class CatalogError extends Error {
  override name = "CatalogError";
}

type Raw = unknown;

const isObject = (v: Raw): v is Record<string, Raw> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isNonEmptyString = (v: Raw): v is string =>
  typeof v === "string" && v.length > 0;

const isFiniteNumber = (v: Raw): v is number =>
  typeof v === "number" && Number.isFinite(v);

const isHttpsUrl = (v: Raw): v is string => {
  if (!isNonEmptyString(v)) return false;
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
};

/**
 * Parse the optional `thumbnails` object. Never throws: anything unusable
 * yields `undefined` and the card shows its placeholder instead. Unknown
 * fields are ignored, and `generation`/`format` are only copied (URLs are
 * always taken from `frame.url`, never built).
 */
export function parseThumbnails(value: Raw): Thumbnails | undefined {
  if (!isObject(value)) return undefined;
  const { width, height, frames } = value;
  if (!isFiniteNumber(width) || width <= 0) return undefined;
  if (!isFiniteNumber(height) || height <= 0) return undefined;
  if (!Array.isArray(frames)) return undefined;

  const valid: ThumbnailFrame[] = [];
  for (const f of frames) {
    if (!isObject(f) || !isFiniteNumber(f.timeMs) || f.timeMs < 0) continue;
    if (!isHttpsUrl(f.url)) continue;
    valid.push({
      timeMs: f.timeMs,
      source: f.source === "override" ? "override" : "default",
      url: f.url,
    });
  }
  if (valid.length === 0) return undefined;
  valid.sort((a, b) => a.timeMs - b.timeMs);

  return {
    generation: typeof value.generation === "string" ? value.generation : "",
    format: typeof value.format === "string" ? value.format : "",
    width,
    height,
    frames: valid,
  };
}

function parseVideo(value: Raw, index: number): CatalogVideo {
  if (!isObject(value)) {
    throw new CatalogError(`catalog.videos[${index}] is not an object`);
  }
  const v = value;

  if (!isNonEmptyString(v.id)) {
    throw new CatalogError(`catalog.videos[${index}].id is missing`);
  }
  if (!isNonEmptyString(v.title) || !isNonEmptyString(v.playbackUrl)) {
    throw new CatalogError(
      `catalog.videos[${index}].title/playbackUrl missing`,
    );
  }
  if (typeof v.publishedAt !== "string" || Number.isNaN(Date.parse(v.publishedAt))) {
    throw new CatalogError(`catalog.videos[${index}].publishedAt is missing/invalid`);
  }
  if (!Array.isArray(v.tags)) {
    throw new CatalogError(`catalog.videos[${index}].tags is missing/invalid`);
  }

  const video: CatalogVideo = {
    id: v.id,
    title: v.title,
    // The contract allows "" (and we tolerate a missing description).
    description: typeof v.description === "string" ? v.description : "",
    publishedAt: v.publishedAt,
    tags: v.tags.filter(isNonEmptyString),
    // The contract allows null when the length is unknown.
    durationMs:
      isFiniteNumber(v.durationMs) && v.durationMs >= 0 ? v.durationMs : null,
    playbackUrl: v.playbackUrl,
  };
  const thumbnails = parseThumbnails(v.thumbnails);
  if (thumbnails) video.thumbnails = thumbnails;
  return video;
}

/**
 * Parse the catalog leniently, as the catalog contract asks: unknown fields
 * are ignored and a single malformed video is skipped (with a warning)
 * instead of rejecting the whole catalog. It still throws when the payload
 * itself is unusable, or when every video in a non-empty list is malformed,
 * so the caller can fall back to the bundled catalog.
 */
export function parseCatalog(raw: Raw): Catalog {
  if (!isObject(raw)) {
    throw new CatalogError("catalog is not an object");
  }
  const c = raw;

  if (!isFiniteNumber(c.version)) {
    throw new CatalogError("catalog.version is missing/invalid");
  }
  if (!Array.isArray(c.videos)) {
    throw new CatalogError("catalog.videos is not an array");
  }

  const videos: CatalogVideo[] = [];
  const problems: string[] = [];
  c.videos.forEach((v, i) => {
    try {
      videos.push(parseVideo(v, i));
    } catch (err) {
      if (!(err instanceof CatalogError)) throw err;
      problems.push(err.message);
    }
  });

  if (problems.length > 0) {
    if (videos.length === 0) {
      throw new CatalogError(`every catalog video is invalid: ${problems[0]}`);
    }
    console.warn(`Skipped ${problems.length} invalid catalog video(s):`, problems);
  }

  return {
    version: c.version,
    updatedAt:
      typeof c.updatedAt === "string" && !Number.isNaN(Date.parse(c.updatedAt))
        ? c.updatedAt
        : null,
    videos,
  };
}

async function fetchRemote(timeoutMs = 8000) {
  try {
    const res = await fetch(toSameOrigin(CATALOG_REMOTE_URL), {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new CatalogError(`remote catalog returned ${res.status}`);
    }
    const raw = (await res.json()) as Raw;
    return { data: parseCatalog(raw), source: "remote" as const };
  } catch (err) {
    if (err instanceof CatalogError) {
      throw err;
    }
    throw new CatalogError(`remote catalog fetch failed: ${(err as Error)?.message ?? err}`);
  }
}

export async function fetchCatalog(): Promise<FetchedCatalog> {
  try {
    const remote = await fetchRemote();
    return { videos: remote.data.videos, source: remote.source };
  } catch {
    const local = parseCatalog(CATALOG_LOCAL);
    return { videos: local.videos, source: "local" };
  }
}
