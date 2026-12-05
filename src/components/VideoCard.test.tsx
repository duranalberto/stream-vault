import { act, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VideoCard } from "../components/VideoCard";
import { clearPreloadCache } from "../lib/thumbnails";
import type { CatalogVideo } from "../types/catalog";

const thumbBase =
  "https://d2mcml34hdlt3o.cloudfront.net/videos/2026-07-31-16-51-33/thumbnails/4b3ed2ebf747";

const video: CatalogVideo = {
  id: "2026-07-31-16-51-33",
  title: "Splatoon 3 - Tower Control - Sturgeon Shipyard - 2 July 2026",
  description: "Gameplay of Splatoon 3.",
  publishedAt: "2026-09-26",
  tags: ["gameplay", "Splatoon 3", "Tower Control", "Online", "Rosalina", "Daisy"],
  durationMs: 357_800,
  playbackUrl:
    "https://d2mcml34hdlt3o.cloudfront.net/videos/2026-07-31-16-51-33/master.m3u8",
  thumbnails: {
    generation: "4b3ed2ebf747",
    format: "jpg",
    width: 640,
    height: 360,
    frames: [
      { timeMs: 0, source: "default", url: `${thumbBase}/0.jpg` },
      { timeMs: 89_450, source: "default", url: `${thumbBase}/1.jpg` },
      { timeMs: 178_900, source: "override", url: `${thumbBase}/2.jpg` },
      { timeMs: 268_350, source: "default", url: `${thumbBase}/3.jpg` },
      { timeMs: 357_800, source: "default", url: `${thumbBase}/4.jpg` },
    ],
  },
};

// jsdom never loads images, so preloads would never resolve: fake a
// successful load + decode for every off-screen Image.
class LoadingImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  decoding = "auto";
  decode = () => Promise.resolve();
  set src(_url: string) {
    void Promise.resolve().then(() => this.onload?.());
  }
}

function renderCard(v: CatalogVideo = video) {
  return render(
    <ChakraProvider value={defaultSystem}>
      <MemoryRouter>
        <div>
          <VideoCard video={v} />
        </div>
      </MemoryRouter>
    </ChakraProvider>,
  );
}

const activeFrame = (container: HTMLElement) =>
  container.querySelector('img[data-active="true"]')?.getAttribute("data-frame-index");

const frameImages = (container: HTMLElement) =>
  container.querySelectorAll("img[data-frame-index]");

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

beforeEach(() => {
  clearPreloadCache();
  // Testing Library only advances fake timers it recognises as Jest's; this
  // lets user-event's async wrapper drain under Vitest's fake timers.
  vi.stubGlobal("jest", { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
  vi.stubGlobal("Image", LoadingImage);
  mockReducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("VideoCard", () => {
  it("renders the title, date and a m:ss duration badge, without the description", () => {
    renderCard();
    expect(screen.getByRole("heading", { name: /tower control/i })).toBeInTheDocument();
    expect(screen.getByText(/^26 Sept? 2026$/)).toBeInTheDocument();
    expect(screen.queryByText(/gameplay of splatoon 3/i)).not.toBeInTheDocument();
    expect(screen.getByText("5:57")).toBeInTheDocument();
  });

  it("links to the watch route, named by the video title", () => {
    renderCard();
    const link = screen.getByRole("link", { name: video.title });
    expect(link).toHaveAttribute("href", "/video/2026-07-31-16-51-33");
  });

  it("shows the poster frame with size attributes and the title as alt", () => {
    const { container } = renderCard();
    const imgs = frameImages(container);
    expect(imgs).toHaveLength(1);
    const poster = imgs[0];
    expect(poster).toHaveAttribute("src", `${thumbBase}/0.jpg`);
    expect(poster).toHaveAttribute("alt", video.title);
    expect(poster).toHaveAttribute("width", "640");
    expect(poster).toHaveAttribute("height", "360");
    expect(poster).toHaveAttribute("loading", "lazy");
  });

  it("hides the gameplay tag and shows up to three tags plus a count", () => {
    renderCard();
    expect(screen.queryByText("gameplay")).not.toBeInTheDocument();
    expect(screen.getByText("Splatoon 3")).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(screen.queryByText("Rosalina")).not.toBeInTheDocument();
    expect(screen.getByText("+2")).toBeInTheDocument();
  });

  it("shows a placeholder and no image when thumbnails are missing", () => {
    const { container } = renderCard({ ...video, thumbnails: undefined });
    expect(screen.getByTestId("thumbnail-placeholder")).toBeInTheDocument();
    expect(screen.getByText(/preview coming soon/i)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("5:57")).toBeInTheDocument();
  });

  it("hides the duration badge when the duration is unknown", () => {
    renderCard({ ...video, durationMs: null });
    expect(screen.queryByText("5:57")).not.toBeInTheDocument();
  });

  it("falls back to the placeholder when the poster fails to load", () => {
    const { container } = renderCard();
    fireEvent.error(frameImages(container)[0]);
    expect(screen.getByTestId("thumbnail-placeholder")).toBeInTheDocument();
  });

  it("loads the other frames on hover, then autoplays through them", async () => {
    vi.useFakeTimers();
    const user = userEvent.setup({ delay: null });
    const { container } = renderCard();
    const link = screen.getByRole("link");

    await user.hover(link);
    expect(frameImages(container)).toHaveLength(5);
    expect(frameImages(container)[1]).toHaveAttribute("alt", `${video.title} at 1:29`);
    expect(activeFrame(container)).toBe("0");

    await advance(250);
    expect(activeFrame(container)).toBe("1");
    await advance(900);
    expect(activeFrame(container)).toBe("2");
    await advance(900 * 3);
    expect(activeFrame(container)).toBe("0");

    await user.unhover(link);
    await advance(2000);
    expect(activeFrame(container)).toBe("0");
  });

  it("only scrubs on the indicator strip at the bottom of the image", async () => {
    vi.useFakeTimers();
    const user = userEvent.setup({ delay: null });
    const { container } = renderCard();
    const link = screen.getByRole("link");
    const strip = screen.getByTestId("scrub-strip");
    // 520 px wide strip with 10 px insets: a 500 px bar, 100 px per segment.
    strip.getBoundingClientRect = () =>
      ({ left: 0, top: 300, width: 520, height: 36, right: 520, bottom: 336 }) as DOMRect;

    await user.hover(link);
    await advance(0);

    // Moving over the image above the strip does not pick frames.
    fireEvent.pointerMove(link, { clientX: 480, pointerType: "mouse" });
    expect(activeFrame(container)).toBe("0");

    fireEvent.pointerMove(strip, { clientX: 470, pointerType: "mouse" });
    expect(activeFrame(container)).toBe("4");
    // The last frame is the end of the video: labelled "End", not "5:57" twice.
    expect(screen.getByText("End")).toBeInTheDocument();
    fireEvent.pointerMove(strip, { clientX: 260, pointerType: "mouse" });
    expect(activeFrame(container)).toBe("2");
    expect(screen.getByText("2:58 · Editor pick")).toBeInTheDocument();

    // Autoplay stays paused while the pointer is on the strip…
    await advance(3000);
    expect(activeFrame(container)).toBe("2");

    // …and resumes from the picked frame once the pointer moves back up.
    // (React derives leave events from pointerout + relatedTarget.)
    const image = frameImages(container)[0];
    fireEvent.pointerOut(strip, { pointerType: "mouse", relatedTarget: image });
    await advance(900);
    expect(activeFrame(container)).toBe("3");
  });

  it("starts the preview on keyboard focus and resets on blur", async () => {
    vi.useFakeTimers();
    const user = userEvent.setup({ delay: null });
    const { container } = renderCard();

    await user.tab();
    expect(screen.getByRole("link")).toHaveFocus();
    await advance(250);
    expect(activeFrame(container)).toBe("1");

    await user.tab();
    expect(activeFrame(container)).toBe("0");
  });

  it("does not autoplay when reduced motion is requested", async () => {
    mockReducedMotion(true);
    vi.useFakeTimers();
    const user = userEvent.setup({ delay: null });
    const { container } = renderCard();

    await user.hover(screen.getByRole("link"));
    await advance(3000);
    expect(activeFrame(container)).toBe("0");
  });

  it("ignores touch pointers", () => {
    const { container } = renderCard();
    fireEvent.pointerEnter(screen.getByRole("link"), { pointerType: "touch" });
    expect(frameImages(container)).toHaveLength(1);
  });
});
