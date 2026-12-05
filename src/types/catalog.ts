export interface ThumbnailFrame {
  /** Where this frame comes from in the video, in milliseconds. */
  timeMs: number;
  /** `default` = automatically spaced; `override` = picked by an editor. */
  source: "default" | "override";
  /** Absolute image URL. Use it as given; never build it yourself. */
  url: string;
}

export interface Thumbnails {
  /** Id of this set of images; changes whenever the previews are regenerated. */
  generation: string;
  /** Image format ("jpg" today). Never used to build URLs. */
  format: string;
  width: number;
  height: number;
  /** Sorted by ascending `timeMs`; the catalog always sends 5. */
  frames: ThumbnailFrame[];
}

export interface CatalogVideo {
  id: string;
  title: string;
  /** May be "". */
  description: string;
  publishedAt: string;
  tags: string[];
  /** Video length in milliseconds, or null when unknown. */
  durationMs: number | null;
  playbackUrl: string;
  /** Preview images; missing while they are being generated. */
  thumbnails?: Thumbnails;
}

export interface Catalog {
  version: number;
  updatedAt: string | null;
  videos: CatalogVideo[];
}

export type CatalogSource = "remote" | "local";

export interface FetchedCatalog {
  videos: CatalogVideo[];
  source: CatalogSource;
}
