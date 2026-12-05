import { describe, expect, it, vi } from "vitest";
import { CatalogError, parseCatalog, parseThumbnails, fetchCatalog } from "./catalog";
import rawFixture from "../test/fixtures/catalog.json";

const baseVideo = {
  id: "ok",
  title: "t",
  description: "d",
  publishedAt: "2026-01-01",
  tags: ["gameplay"],
  durationMs: 1000,
  playbackUrl: "https://x/master.m3u8",
};

describe("parseCatalog", () => {
  it("parses the real catalog fixture", () => {
    const catalog = parseCatalog(rawFixture);
    expect(catalog.version).toBe(17);
    expect(catalog.videos).toHaveLength(7);
    const first = catalog.videos.find((v) => v.id === "2026-07-31-16-51-33")!;
    expect(first.id).toBe("2026-07-31-16-51-33");
    expect(first.playbackUrl).toBe(
      "https://d2mcml34hdlt3o.cloudfront.net/videos/2026-07-31-16-51-33/master.m3u8",
    );
    expect(first.tags).toContain("gameplay");
    expect(first.tags).toContain("Splatoon 3");
    expect(first.durationMs).toBe(357_800);
    expect(first.thumbnails?.width).toBe(640);
    expect(first.thumbnails?.height).toBe(360);
    expect(first.thumbnails?.frames).toHaveLength(5);
    expect(first.thumbnails?.frames[0]).toEqual({
      timeMs: 0,
      source: "default",
      url: "https://d2mcml34hdlt3o.cloudfront.net/videos/2026-07-31-16-51-33/thumbnails/4b3ed2ebf747/0.jpg",
    });
  });

  it("accepts an empty description, a null duration and a null updatedAt", () => {
    const catalog = parseCatalog({
      version: 1,
      updatedAt: null,
      videos: [{ ...baseVideo, description: "", durationMs: null }],
    });
    expect(catalog.updatedAt).toBeNull();
    expect(catalog.videos[0].description).toBe("");
    expect(catalog.videos[0].durationMs).toBeNull();
    expect(catalog.videos[0].thumbnails).toBeUndefined();
  });

  it("ignores unknown fields", () => {
    const catalog = parseCatalog({
      version: 1,
      updatedAt: "2026-01-01",
      somethingNew: true,
      videos: [{ ...baseVideo, rating: 5 }],
    });
    expect(catalog.videos[0]).not.toHaveProperty("rating");
  });

  it("drops malformed thumbnails without dropping the video", () => {
    const catalog = parseCatalog({
      version: 1,
      updatedAt: "2026-01-01",
      videos: [{ ...baseVideo, thumbnails: { width: 640, frames: "nope" } }],
    });
    expect(catalog.videos).toHaveLength(1);
    expect(catalog.videos[0].thumbnails).toBeUndefined();
  });

  it("rejects a non-object payload", () => {
    expect(() => parseCatalog([])).toThrow(CatalogError);
    expect(() => parseCatalog("nope")).toThrow(CatalogError);
    expect(() => parseCatalog(null)).toThrow(CatalogError);
  });

  it("rejects a missing videos array", () => {
    expect(() =>
      parseCatalog({ version: 1, updatedAt: "2026-01-01", videos: "no" }),
    ).toThrow(CatalogError);
  });

  it("skips a video with a missing playbackUrl and keeps the rest", () => {
    const bad = {
      version: 1,
      updatedAt: "2026-01-01",
      videos: [
        {
          id: "x",
          title: "t",
          description: "d",
          publishedAt: "2026-01-01",
          tags: [],
          durationMs: 0,
        },
      ],
    };
    expect(() => parseCatalog(bad)).toThrow(/playbackUrl/);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mixed = parseCatalog({ ...bad, videos: [...bad.videos, baseVideo] });
    expect(mixed.videos.map((v) => v.id)).toEqual(["ok"]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("rejects the catalog when every video is malformed", () => {
    const bad = {
      version: 1,
      updatedAt: "2026-01-01",
      videos: [
        {
          id: "x",
          title: "t",
          description: "d",
          publishedAt: "2026-01-01",
          tags: "not-an-array",
          durationMs: 0,
          playbackUrl: "https://x/master.m3u8",
        },
      ],
    };
    expect(() => parseCatalog(bad)).toThrow(/tags/);
  });
});

describe("fetchCatalog", () => {
  it("returns the remote catalog when fetch succeeds", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => rawFixture,
    });
    const result = await fetchCatalog();
    expect(result.source).toBe("remote");
    expect(result.videos).toHaveLength(7);
    expect(globalThis.fetch).toHaveBeenCalledOnce();
  });

  it("falls back to the local catalog when the remote fetch fails", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline"));
    const result = await fetchCatalog();
    expect(result.source).toBe("local");
    expect(result.videos).toHaveLength(7);
  });

  it("falls back when the remote returns a non-2xx status", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({}),
    });
    const result = await fetchCatalog();
    expect(result.source).toBe("local");
    expect(result.videos).toHaveLength(7);
  });
});

describe("parseThumbnails", () => {
  const frame = (timeMs: number, url = `https://cdn.example/${timeMs}.jpg`) => ({
    timeMs,
    source: "default",
    url,
  });

  it("keeps valid frames, sorted by time, and copies source", () => {
    const t = parseThumbnails({
      generation: "g1",
      format: "webp",
      width: 640,
      height: 360,
      frames: [frame(2000), { ...frame(1000), source: "override" }, frame(0)],
    });
    expect(t?.frames.map((f) => f.timeMs)).toEqual([0, 1000, 2000]);
    expect(t?.frames[1].source).toBe("override");
    expect(t?.format).toBe("webp");
  });

  it("drops frames with a non-https url or a bad time", () => {
    const t = parseThumbnails({
      width: 640,
      height: 360,
      frames: [frame(0), frame(1, "http://insecure/1.jpg"), frame(2, "relative.jpg"), { url: "https://x/y.jpg" }],
    });
    expect(t?.frames).toHaveLength(1);
  });

  it("returns undefined when nothing usable is left", () => {
    expect(parseThumbnails(undefined)).toBeUndefined();
    expect(parseThumbnails({ width: 0, height: 360, frames: [frame(0)] })).toBeUndefined();
    expect(parseThumbnails({ width: 640, height: 360, frames: [] })).toBeUndefined();
  });
});
