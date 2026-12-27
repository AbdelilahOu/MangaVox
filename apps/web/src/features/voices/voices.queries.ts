import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";

import { orpc } from "~/utils/orpc";

import { getVoicesRefetchInterval } from "./voices.helpers";

export function useVolumeDetailQuery(volumeId: () => string) {
  return useQuery(() => ({
    ...orpc.volumes.getVolume.queryOptions({
      input: { volumeId: volumeId() },
    }),
    enabled: volumeId().trim().length > 0,
    refetchInterval: (query) => getVoicesRefetchInterval(query.state.data),
  }));
}

export function useVoiceCatalogQuery() {
  return useQuery(() => ({
    ...orpc.voices.listVoices.queryOptions(),
  }));
}

export function useVolumeCharactersQuery(volumeId: () => string) {
  return useQuery(() => ({
    ...orpc.voices.listVolumeCharacters.queryOptions({
      input: { volumeId: volumeId() },
    }),
    enabled: volumeId().trim().length > 0,
  }));
}

export function useMyQuotaQuery() {
  return useQuery(() => ({
    ...orpc.quotas.getMyQuota.queryOptions(),
  }));
}

export function useAutoCastMutation(volumeId: () => string) {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.voices.autoCastVolumeCharacters.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.voices.listVolumeCharacters.queryKey({
          input: { volumeId: volumeId() },
        }),
      });
    },
  }));
}

export function useAssignCharacterVoiceMutation(volumeId: () => string) {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.voices.assignCharacterVoice.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.voices.listVolumeCharacters.queryKey({
          input: { volumeId: volumeId() },
        }),
      });
    },
  }));
}

export function useStartChapterAudioMutation(volumeId: () => string) {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.tts.startChapterAudio.mutationOptions(),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: orpc.volumes.getVolume.queryKey({
            input: { volumeId: volumeId() },
          }),
        }),
        queryClient.invalidateQueries({
          queryKey: orpc.volumes.listVolumes.queryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: orpc.quotas.getMyQuota.queryKey(),
        }),
      ]);
    },
  }));
}
