import { Box, Flex, Heading, Skeleton, Stack, TagRoot, Text } from "@chakra-ui/react";
import { useId } from "react";
import { Link as RouterLink } from "react-router-dom";
import type { CatalogVideo } from "../types/catalog";
import { formatDate } from "../lib/format";
import { isGameplayTag } from "../lib/filter";
import { useCardPreview } from "../hooks/useCardPreview";
import { VideoThumbnail, type VideoThumbnailProps } from "./VideoThumbnail";

const MAX_TAGS = 3;

export interface VideoCardProps {
  video: CatalogVideo;
  /** How eagerly to load the poster; the first row of the grid is above the fold. */
  priority?: VideoThumbnailProps["priority"];
}

export function VideoCard({ video, priority = "lazy" }: VideoCardProps) {
  const to = `/video/${encodeURIComponent(video.id)}`;
  const titleId = useId();
  const preview = useCardPreview(video.thumbnails?.frames);

  const tags = video.tags.filter((tag) => !isGameplayTag(tag));
  const shownTags = tags.slice(0, MAX_TAGS);
  const hiddenTags = tags.length - shownTags.length;

  return (
    <Box
      asChild
      display="flex"
      flexDirection="column"
      h="100%"
      bg="bg"
      borderWidth="1px"
      borderColor={preview.active ? "teal.500" : "border"}
      borderRadius="xl"
      overflow="hidden"
      boxShadow={preview.active ? "md" : "none"}
      transition="border-color 150ms ease, box-shadow 150ms ease"
      _hover={{ borderColor: "teal.500" }}
      _focusVisible={{ outline: "2px solid", outlineColor: "teal.600", outlineOffset: "3px" }}
    >
      <RouterLink to={to} aria-labelledby={titleId} {...preview.handlers}>
        <VideoThumbnail
          key={video.thumbnails?.generation}
          video={video}
          preview={preview}
          priority={priority}
        />
        <Stack gap={2} px={4} pt="14px" pb={4} flex="1">
          <Heading
            id={titleId}
            as="h3"
            fontSize="md"
            fontWeight="semibold"
            lineHeight="1.35"
            lineClamp={2}
            minH="2.7em"
          >
            {video.title}
          </Heading>
          <Text fontSize="sm" color="fg.muted">
            {formatDate(video.publishedAt)}
          </Text>
          {video.description !== "" && (
            <Text fontSize="sm" color="fg.muted" lineClamp={2}>
              {video.description}
            </Text>
          )}
          {shownTags.length > 0 && (
            <Flex wrap="wrap" gap="6px" pt="2px" mt="auto">
              {shownTags.map((tag) => (
                <TagRoot key={tag} size="sm" variant="subtle" colorPalette="teal">
                  {tag}
                </TagRoot>
              ))}
              {hiddenTags > 0 && (
                <TagRoot size="sm" variant="subtle" colorPalette="gray">
                  {`+${hiddenTags}`}
                </TagRoot>
              )}
            </Flex>
          )}
        </Stack>
      </RouterLink>
    </Box>
  );
}

/** Same footprint as a VideoCard, shown while the catalog loads. */
export function VideoCardSkeleton() {
  return (
    <Box borderWidth="1px" borderColor="border" borderRadius="xl" overflow="hidden" aria-hidden="true">
      <Skeleton aspectRatio="16 / 9" borderRadius="0" />
      <Stack gap="10px" px={4} pt="14px" pb={4}>
        <Skeleton h="16px" w="92%" />
        <Skeleton h="16px" w="60%" />
        <Skeleton h="12px" w="30%" />
      </Stack>
    </Box>
  );
}
