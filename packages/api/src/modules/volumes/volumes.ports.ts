export type MediaPutOptions = {
  contentType: string;
  customMetadata?: Record<string, string>;
};

export type MediaObject = {
  body: ReadableStream<Uint8Array> | Uint8Array;
  contentType: string;
  size: number;
  etag?: string;
};

export interface MediaStoragePort {
  put(key: string, data: ArrayBuffer | Uint8Array, options: MediaPutOptions): Promise<void>;
  get(key: string): Promise<MediaObject | null>;
  delete(key: string): Promise<void>;
  deleteMany(keys: readonly string[]): Promise<void>;
  deletePrefix?(prefix: string): Promise<void>;
}
