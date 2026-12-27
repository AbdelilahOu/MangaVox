import type { AudioTiming, AudioWorkflowParams } from "./tts.schemas";

export type TtsSynthesizeInput = {
  text: string;
  voiceId: string;
  emotion?: string | null;
  modelId: string;
  apiKeyOverride?: string;
};

export type TtsSynthesizeResult = {
  audioBytes: Uint8Array;
  contentType: string;
  timing: AudioTiming;
};

export interface TtsPort {
  synthesizeWithTimestamps(input: TtsSynthesizeInput): Promise<TtsSynthesizeResult>;
}

export interface AudioWorkflowPort {
  enqueueChapterAudio(params: AudioWorkflowParams): Promise<{ instanceId: string }>;
}
