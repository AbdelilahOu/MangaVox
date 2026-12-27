import type {
  MediaObject,
  MediaPutOptions,
  MediaStoragePort,
} from "@MangaVox/api/modules/volumes/volumes.ports";

const R2_DELETE_BATCH_SIZE = 1000;

export function createR2MediaStorage(bucket: R2Bucket): MediaStoragePort {
  const deleteMany = async (keys: readonly string[]): Promise<void> => {
    if (keys.length === 0) {
      return;
    }

    for (let i = 0; i < keys.length; i += R2_DELETE_BATCH_SIZE) {
      const batch = keys.slice(i, i + R2_DELETE_BATCH_SIZE);
      await bucket.delete(batch);
    }
  };

  return {
    async put(
      key: string,
      data: ArrayBuffer | Uint8Array,
      options: MediaPutOptions,
    ): Promise<void> {
      await bucket.put(key, data, {
        httpMetadata: {
          contentType: options.contentType,
        },
        customMetadata: options.customMetadata,
      });
    },

    async get(key: string): Promise<MediaObject | null> {
      const object = await bucket.get(key);
      if (!object) {
        return null;
      }

      return {
        body: object.body,
        contentType: object.httpMetadata?.contentType ?? "application/octet-stream",
        size: object.size,
        etag: object.httpEtag,
      };
    },

    async delete(key: string): Promise<void> {
      await bucket.delete(key);
    },

    deleteMany,

    async deletePrefix(prefix: string): Promise<void> {
      let cursor: string | undefined;

      do {
        const listed = await bucket.list({ prefix, cursor });
        const keys = listed.objects.map((obj) => obj.key);
        if (keys.length > 0) {
          await deleteMany(keys);
        }
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);
    },
  };
}
