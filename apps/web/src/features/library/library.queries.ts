import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";

import { orpc } from "~/utils/orpc";

import { getLibraryRefetchInterval } from "./library.helpers";

export function useLibraryVolumesQuery() {
  return useQuery(() => ({
    ...orpc.volumes.listVolumes.queryOptions(),
    refetchInterval: (query) => getLibraryRefetchInterval(query.state.data),
  }));
}

export function useDeleteVolumeMutation() {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.volumes.deleteVolume.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.volumes.listVolumes.queryKey(),
      });
    },
  }));
}

export function useDeleteChapterMutation() {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.volumes.deleteChapter.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.volumes.listVolumes.queryKey(),
      });
    },
  }));
}

export function useRetryChapterParseMutation() {
  const queryClient = useQueryClient();

  return useMutation(() => ({
    ...orpc.analysis.retryChapterParse.mutationOptions(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.volumes.listVolumes.queryKey(),
      });
    },
  }));
}
