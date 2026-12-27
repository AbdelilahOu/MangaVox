import { audioTimingSchema, type AudioTiming } from "@MangaVox/api/modules/tts/tts.schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";

import { orpc } from "~/utils/orpc";

import { getReaderRefetchInterval } from "./reader.helpers";

export function useChapterPlaybackQuery(chapterId: () => string) {
  return useQuery(() => ({
    ...orpc.playback.getChapterPlaybackManifest.queryOptions({
      input: { chapterId: chapterId() },
    }),
    enabled: chapterId().trim().length > 0,
    refetchInterval: (query) => getReaderRefetchInterval(query.state.data),
  }));
}

async function fetchBubbleTiming(timingUrl: string): Promise<AudioTiming> {
  const response = await fetch(timingUrl, {
    credentials: "include",
    headers: {
      accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to load bubble timing (${response.status})`);
  }

  const raw: unknown = await response.json();
  return audioTimingSchema.parse(raw);
}

export function useBubbleTimingQuery(timingUrl: () => string | null) {
  return useQuery(() => {
    const url = timingUrl();
    return {
      queryKey: ["reader", "bubbleTiming", url] as const,
      queryFn: () => {
        if (!url) {
          throw new Error("Timing URL is required");
        }
        return fetchBubbleTiming(url);
      },
      enabled: typeof url === "string" && url.trim().length > 0,
      staleTime: Number.POSITIVE_INFINITY,
    };
  });
}

export function useUpdateReadingDirectionMutation(chapterId: () => string) {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.playback.updateVolumeReadingDirection.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.playback.getChapterPlaybackManifest.queryKey({
          input: { chapterId: chapterId() },
        }),
      });
    },
  }));
}

export function useRetryPageParseMutation(chapterId: () => string) {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.analysis.retryPageParse.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.playback.getChapterPlaybackManifest.queryKey({
          input: { chapterId: chapterId() },
        }),
      });
    },
  }));
}

export function useRetryBubbleAudioMutation(chapterId: () => string) {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.tts.retryBubbleAudio.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.playback.getChapterPlaybackManifest.queryKey({
          input: { chapterId: chapterId() },
        }),
      });
    },
  }));
}
