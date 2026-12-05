import { Box, Flex, Text } from "@chakra-ui/react";
import { useState } from "react";
import { FaRegCirclePlay } from "react-icons/fa6";
import type { CatalogVideo } from "../types/catalog";
import { formatTime } from "../lib/format";
import { PREVIEW_TIMING, type CardPreview } from "../hooks/useCardPreview";

const DEFAULT_RATIO = "16 / 9";

function Badge({ children, side }: { children: string; side: "left" | "right" }) {
  return (
    <Text
      as="span"
      position="absolute"
      bottom="16px"
      {...(side === "left" ? { left: "10px" } : { right: "10px" })}
      px="7px"
      py="2px"
      borderRadius="sm"
      bg="blackAlpha.800"
      color="white"
      fontSize="xs"
      fontWeight="semibold"
      lineHeight="1.4"
      fontVariantNumeric="tabular-nums"
      pointerEvents="none"
    >
      {children}
    </Text>
  );
}

/** The last frame sits at the very end (timeMs === durationMs): say "End"
 * rather than repeating the duration shown in the badge next to it. */
function frameLabel(timeMs: number, durationMs: number | null): string {
  return durationMs !== null && timeMs >= durationMs ? "End" : formatTime(timeMs);
}

export interface VideoThumbnailProps {
  video: CatalogVideo;
  preview: CardPreview;
  /** Above the fold: load the poster eagerly (and the very first one at high priority). */
  priority?: "high" | "eager" | "lazy";
}

/**
 * 16:9 media area of a video card: the poster, the hover preview frames
 * (mounted only after the first hover/focus), a legibility scrim, the frame
 * timestamp, the duration badge and a 5-segment position bar. Falls back to a
 * neutral placeholder when there are no thumbnails or the poster fails.
 */
export function VideoThumbnail({ video, preview, priority = "lazy" }: VideoThumbnailProps) {
  const thumbnails = video.thumbnails;
  const [posterFailed, setPosterFailed] = useState(false);
  const duration = video.durationMs === null ? null : formatTime(video.durationMs);
  const ratio = thumbnails ? `${thumbnails.width} / ${thumbnails.height}` : DEFAULT_RATIO;

  if (!thumbnails || posterFailed) {
    return (
      <Flex
        position="relative"
        aspectRatio={ratio}
        bg="bg.muted"
        color="fg.muted"
        direction="column"
        align="center"
        justify="center"
        gap={2}
        data-testid="thumbnail-placeholder"
      >
        <FaRegCirclePlay size={28} aria-hidden="true" focusable="false" />
        <Text fontSize="sm" fontWeight="medium">
          Preview coming soon
        </Text>
        {duration && <Badge side="right">{duration}</Badge>}
      </Flex>
    );
  }

  const { frames, width, height } = thumbnails;
  const { index, active, scrubbing, primed, reducedMotion, markFailed } = preview;
  const current = frames[index] ?? frames[0];
  const fadeMs = reducedMotion ? 0 : scrubbing ? PREVIEW_TIMING.scrubFadeMs : PREVIEW_TIMING.fadeMs;
  const zoomed = active && !reducedMotion;

  return (
    <Box position="relative" aspectRatio={ratio} bg="gray.900" overflow="hidden">
      <Box
        position="absolute"
        inset={0}
        style={{
          transform: `scale(${zoomed ? PREVIEW_TIMING.zoomScale : 1})`,
          transition: `transform ${zoomed ? PREVIEW_TIMING.zoomMs : 300}ms ease-out`,
        }}
      >
        {frames.map((frame, i) => {
          if (i > 0 && !primed) return null;
          const shown = i === index;
          return (
            <img
              key={frame.url}
              src={frame.url}
              alt={i === 0 ? video.title : `${video.title} at ${formatTime(frame.timeMs)}`}
              aria-hidden={shown ? undefined : true}
              width={width}
              height={height}
              decoding="async"
              {...(i === 0
                ? {
                    loading: priority === "lazy" ? "lazy" : "eager",
                    fetchPriority: priority === "high" ? "high" : "auto",
                  }
                : {})}
              onError={() => (i === 0 ? setPosterFailed(true) : markFailed(i))}
              data-frame-index={i}
              data-active={shown ? "true" : undefined}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                opacity: shown ? 1 : 0,
                transition: `opacity ${fadeMs}ms ease-out`,
              }}
            />
          );
        })}
      </Box>

      <Box
        position="absolute"
        insetX={0}
        bottom={0}
        h="45%"
        bgGradient="to-t"
        gradientFrom="blackAlpha.600"
        gradientTo="transparent"
        pointerEvents="none"
      />

      <Box
        aria-hidden="true"
        opacity={active ? 1 : 0}
        transition="opacity 150ms ease"
      >
        <Badge side="left">
          {frameLabel(current.timeMs, video.durationMs) +
            (current.source === "override" ? " · Editor pick" : "")}
        </Badge>
        {/* Scrub strip: the only area that picks frames by pointer position.
            It covers the indicator bar and the timestamp labels; the bar
            thickens while the pointer is on it. */}
        <Flex
          data-testid="scrub-strip"
          position="absolute"
          insetX={0}
          bottom={0}
          h={`${PREVIEW_TIMING.scrubZonePx}px`}
          px={`${PREVIEW_TIMING.scrubInsetPx}px`}
          pb="7px"
          align="flex-end"
          gap="4px"
          {...preview.scrubHandlers}
        >
          {frames.map((frame, i) => (
            <Box
              key={frame.url}
              flex="1"
              h={scrubbing ? "5px" : "3px"}
              borderRadius="full"
              bg={i === index ? "white" : "whiteAlpha.500"}
              boxShadow="0 0 2px rgba(0, 0, 0, 0.5)"
              transition="background 150ms ease, height 120ms ease"
            />
          ))}
        </Flex>
      </Box>

      {duration && <Badge side="right">{duration}</Badge>}
    </Box>
  );
}
