import { createMemo, createSignal, For, Show } from "solid-js";

import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  Input,
  Separator,
} from "~/components/ui";
import {
  ACCEPTED_UPLOAD_ACCEPT,
  classifyUploadFiles,
  type SplitOptions,
  type SplitPage,
} from "~/lib/pdf-splitter";

import {
  deriveDefaultVolumeTitle,
  type ReadingDirection,
  runChapterUpload,
  type UploadApiClient,
  type UploadProgressState,
  type UploadResult,
} from "./upload-orchestrator";

export interface UploaderScreenProps {
  apiClient?: UploadApiClient;
  splitFiles?: (files: readonly File[], options?: SplitOptions) => Promise<SplitPage[]>;
  uploadConcurrency?: number;
}

const INITIAL_PROGRESS: UploadProgressState = {
  stage: "idle",
  completedPages: 0,
  totalPages: 0,
  percent: 0,
  message: "",
};

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploaderScreen(props: UploaderScreenProps) {
  let fileInputRef: HTMLInputElement | undefined;

  const [selectedFiles, setSelectedFiles] = createSignal<File[]>([]);
  const [fileError, setFileError] = createSignal<string | null>(null);
  const [isDragging, setIsDragging] = createSignal(false);

  const [volumeTitle, setVolumeTitle] = createSignal("");
  const [chapterTitle, setChapterTitle] = createSignal("Chapter 1");
  const [chapterNumberText, setChapterNumberText] = createSignal("1");
  const [readingDirection, setReadingDirection] = createSignal<ReadingDirection>("rtl");

  const [volumeTitleError, setVolumeTitleError] = createSignal<string | null>(null);
  const [chapterTitleError, setChapterTitleError] = createSignal<string | null>(null);
  const [chapterNumberError, setChapterNumberError] = createSignal<string | null>(null);

  const [progress, setProgress] = createSignal<UploadProgressState>(INITIAL_PROGRESS);
  const [uploadError, setUploadError] = createSignal<string | null>(null);
  const [uploadResult, setUploadResult] = createSignal<UploadResult | null>(null);

  const validClassification = createMemo(() => {
    const files = selectedFiles();
    if (files.length === 0) {
      return null;
    }
    const result = classifyUploadFiles(files);
    return result.ok ? result : null;
  });

  const isBusy = createMemo(() => {
    const stage = progress().stage;
    return (
      stage === "creating" ||
      stage === "splitting" ||
      stage === "registering" ||
      stage === "uploading" ||
      stage === "completing" ||
      stage === "queuing"
    );
  });

  const isQueued = createMemo(() => progress().stage === "queued" && uploadResult() !== null);

  const phaseStepIndex = createMemo(() => {
    const stage = progress().stage;
    if (stage === "creating" || stage === "splitting") {
      return 0;
    }
    if (stage === "registering" || stage === "uploading" || stage === "completing") {
      return 1;
    }
    if (stage === "queuing" || stage === "queued") {
      return 2;
    }
    return -1;
  });

  const applySelectedFiles = (incoming: readonly File[]) => {
    if (incoming.length === 0) {
      return;
    }

    const result = classifyUploadFiles(incoming);
    if (!result.ok) {
      setSelectedFiles([]);
      setFileError(result.error);
      return;
    }

    const normalized = result.kind === "pdf" ? [result.file] : result.files;
    setSelectedFiles(normalized);
    setFileError(null);
    setUploadError(null);

    if (volumeTitle().trim().length === 0) {
      const suggested = deriveDefaultVolumeTitle(normalized);
      if (suggested) {
        setVolumeTitle(suggested);
        setVolumeTitleError(null);
      }
    }
  };

  const handleFileInputChange = (
    event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement },
  ) => {
    const files = event.currentTarget.files ? Array.from(event.currentTarget.files) : [];
    applySelectedFiles(files);
    event.currentTarget.value = "";
  };

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault();
    if (!isBusy()) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    if (isBusy()) {
      return;
    }
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    applySelectedFiles(files);
  };

  const clearSelectedFiles = () => {
    setSelectedFiles([]);
    setFileError(null);
    setUploadError(null);
    if (fileInputRef) {
      fileInputRef.value = "";
    }
  };

  const resetAll = () => {
    clearSelectedFiles();
    setVolumeTitle("");
    setChapterTitle("Chapter 1");
    setChapterNumberText("1");
    setReadingDirection("rtl");
    setVolumeTitleError(null);
    setChapterTitleError(null);
    setChapterNumberError(null);
    setProgress(INITIAL_PROGRESS);
    setUploadError(null);
    setUploadResult(null);
  };

  const validateForm = (): {
    valid: boolean;
    chapterNumber: number;
  } => {
    let valid = true;

    const files = selectedFiles();
    const classified = classifyUploadFiles(files);
    if (!classified.ok) {
      setFileError(classified.error);
      valid = false;
    } else {
      setFileError(null);
    }

    const trimmedVolume = volumeTitle().trim();
    if (trimmedVolume.length === 0) {
      setVolumeTitleError("Enter a volume title.");
      valid = false;
    } else if (trimmedVolume.length > 200) {
      setVolumeTitleError("Volume title must be 200 characters or fewer.");
      valid = false;
    } else {
      setVolumeTitleError(null);
    }

    const trimmedChapter = chapterTitle().trim();
    if (trimmedChapter.length === 0) {
      setChapterTitleError("Enter a chapter title.");
      valid = false;
    } else if (trimmedChapter.length > 200) {
      setChapterTitleError("Chapter title must be 200 characters or fewer.");
      valid = false;
    } else {
      setChapterTitleError(null);
    }

    const parsedNumber = Number.parseInt(chapterNumberText().trim(), 10);
    if (
      !/^\d+$/.test(chapterNumberText().trim()) ||
      !Number.isSafeInteger(parsedNumber) ||
      parsedNumber < 1 ||
      parsedNumber > 10_000
    ) {
      setChapterNumberError("Chapter number must be an integer between 1 and 10000.");
      valid = false;
    } else {
      setChapterNumberError(null);
    }

    return { valid, chapterNumber: parsedNumber };
  };

  const startUpload = async () => {
    if (isBusy()) {
      return;
    }

    const { valid, chapterNumber } = validateForm();
    if (!valid) {
      return;
    }

    setUploadError(null);
    setUploadResult(null);

    try {
      const result = await runChapterUpload({
        files: selectedFiles(),
        form: {
          volumeTitle: volumeTitle().trim(),
          chapterTitle: chapterTitle().trim(),
          chapterNumber,
          readingDirection: readingDirection(),
        },
        apiClient: props.apiClient,
        splitFiles: props.splitFiles,
        uploadConcurrency: props.uploadConcurrency,
        onProgress: (nextState) => {
          setProgress(nextState);
        },
      });

      setUploadResult(result);
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Upload failed. Please try again.";
      setUploadError(message);
      setProgress((prev) => ({
        ...prev,
        stage: "error",
        message,
      }));
    }
  };

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    void startUpload();
  };

  return (
    <section class="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header class="space-y-1.5">
        <h1 class="font-display text-2xl font-bold tracking-tight text-foreground">
          Upload Manga Chapter
        </h1>
        <p class="text-sm text-foreground-muted">
          Drop your own manga PDF or page images. Pages are converted to WebP locally in your
          browser and stored privately in your library.
        </p>
      </header>

      <Show when={isQueued() ? uploadResult() : null}>
        {(result) => (
          <div
            role="status"
            aria-live="polite"
            class="flex flex-col gap-4 rounded-overlay border border-success/40 bg-surface p-6 shadow-panel"
          >
            <div class="space-y-1">
              <p class="text-xs font-semibold tracking-wider text-success uppercase">
                Queued for parsing
              </p>
              <h2 class="font-display text-lg font-semibold text-foreground">
                {volumeTitle()} — {chapterTitle()}
              </h2>
              <p class="text-sm text-foreground-muted">
                Uploaded {result().pageCount} WebP {result().pageCount === 1 ? "page" : "pages"}.
                Vision panel &amp; dialogue extraction has been queued.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                size="md"
                render={(buttonProps) => <a {...buttonProps} href="/dashboard" />}
              >
                Go to Library
              </Button>
              <Button variant="secondary" size="md" type="button" onClick={resetAll}>
                Upload Another Chapter
              </Button>
            </div>
          </div>
        )}
      </Show>

      <Show when={!isQueued()}>
        <form
          onSubmit={handleSubmit}
          novalidate
          class="flex flex-col gap-6 rounded-overlay border border-border bg-surface p-6 shadow-panel"
        >
          {/* Dropzone */}
          <div class="space-y-2">
            <div
              data-testid="upload-dropzone"
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              class={`flex flex-col items-center justify-center gap-3 rounded-control border-2 border-dashed px-6 py-8 text-center transition-colors ${
                isDragging()
                  ? "border-accent bg-accent-muted/30"
                  : fileError()
                    ? "border-danger bg-surface-elevated/40"
                    : "border-border-strong bg-surface-elevated/40 hover:border-foreground-subtle"
              }`}
            >
              <input
                ref={(el) => {
                  fileInputRef = el;
                }}
                id="manga-file-input"
                type="file"
                accept={ACCEPTED_UPLOAD_ACCEPT}
                multiple
                disabled={isBusy()}
                onChange={handleFileInputChange}
                class="sr-only"
                aria-label="Select manga PDF or page images"
              />
              <div class="space-y-1">
                <p class="font-display text-base font-semibold text-foreground">
                  Drop a manga PDF or page images here
                </p>
                <p class="text-xs text-foreground-subtle">
                  Supports a single <span class="font-mono">.pdf</span> or multiple{" "}
                  <span class="font-mono">PNG / JPEG / WebP</span> files (sorted naturally by
                  filename).
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isBusy()}
                onClick={() => fileInputRef?.click()}
              >
                Choose Files
              </Button>
            </div>

            <Show when={fileError()}>
              {(message) => (
                <p role="alert" class="text-xs text-danger">
                  {message()}
                </p>
              )}
            </Show>

            <Show when={validClassification()}>
              {(classified) => (
                <div class="flex flex-col gap-2 rounded-control border border-border bg-surface-elevated px-4 py-3">
                  <div class="flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <Show
                        when={classified().kind === "pdf"}
                        fallback={
                          <p class="text-sm font-medium text-foreground">
                            {selectedFiles().length}{" "}
                            {selectedFiles().length === 1 ? "page image" : "page images"} ready
                          </p>
                        }
                      >
                        <p class="truncate text-sm font-medium text-foreground">
                          {selectedFiles()[0]?.name}
                        </p>
                        <p class="font-mono text-xs text-foreground-subtle">
                          PDF · {formatByteSize(selectedFiles()[0]?.size ?? 0)}
                        </p>
                      </Show>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isBusy()}
                      onClick={clearSelectedFiles}
                    >
                      Clear
                    </Button>
                  </div>

                  <Show when={classified().kind === "images"}>
                    <ul class="flex flex-wrap gap-1.5 pt-1">
                      <For each={selectedFiles().slice(0, 6)}>
                        {(file) => (
                          <li class="max-w-44 truncate rounded-panel border border-border bg-surface px-2 py-0.5 font-mono text-xs text-foreground-muted">
                            {file.name}
                          </li>
                        )}
                      </For>
                      <Show when={selectedFiles().length > 6}>
                        <li class="rounded-panel border border-border bg-surface px-2 py-0.5 font-mono text-xs text-foreground-subtle">
                          +{selectedFiles().length - 6} more
                        </li>
                      </Show>
                    </ul>
                  </Show>
                </div>
              )}
            </Show>
          </div>

          <Separator />

          {/* Metadata form */}
          <FieldSet>
            <FieldLegend>Chapter Details</FieldLegend>
            <FieldGroup>
              <Field name="volume-title" invalid={Boolean(volumeTitleError())}>
                <FieldLabel>Volume Title</FieldLabel>
                <Input
                  value={volumeTitle()}
                  disabled={isBusy()}
                  placeholder="e.g. One Piece Vol. 1"
                  onValueChange={(value) => {
                    setVolumeTitle(value);
                    if (volumeTitleError()) {
                      setVolumeTitleError(null);
                    }
                  }}
                />
                <Show when={volumeTitleError()}>{(msg) => <FieldError>{msg()}</FieldError>}</Show>
              </Field>

              <div class="grid gap-4 sm:grid-cols-3">
                <Field
                  name="chapter-title"
                  invalid={Boolean(chapterTitleError())}
                  class="sm:col-span-2"
                >
                  <FieldLabel>Chapter Title</FieldLabel>
                  <Input
                    value={chapterTitle()}
                    disabled={isBusy()}
                    placeholder="e.g. Chapter 1: Romance Dawn"
                    onValueChange={(value) => {
                      setChapterTitle(value);
                      if (chapterTitleError()) {
                        setChapterTitleError(null);
                      }
                    }}
                  />
                  <Show when={chapterTitleError()}>
                    {(msg) => <FieldError>{msg()}</FieldError>}
                  </Show>
                </Field>

                <Field name="chapter-number" invalid={Boolean(chapterNumberError())}>
                  <FieldLabel>Chapter Number</FieldLabel>
                  <Input
                    type="number"
                    min="1"
                    max="10000"
                    value={chapterNumberText()}
                    disabled={isBusy()}
                    onValueChange={(value) => {
                      setChapterNumberText(value);
                      if (chapterNumberError()) {
                        setChapterNumberError(null);
                      }
                    }}
                  />
                  <Show when={chapterNumberError()}>
                    {(msg) => <FieldError>{msg()}</FieldError>}
                  </Show>
                </Field>
              </div>

              <div class="flex flex-col gap-1.5">
                <span
                  id="reading-direction-label"
                  class="text-sm font-medium text-foreground-muted"
                >
                  Reading Direction
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby="reading-direction-label"
                  class="grid grid-cols-2 gap-2"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={readingDirection() === "rtl" ? "true" : "false"}
                    disabled={isBusy()}
                    onClick={() => setReadingDirection("rtl")}
                    class={`flex flex-col items-start rounded-control border px-3.5 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${
                      readingDirection() === "rtl"
                        ? "border-accent bg-accent-muted/40 text-foreground"
                        : "border-border bg-surface-elevated/50 text-foreground-muted hover:border-border-strong"
                    }`}
                  >
                    <span class="text-sm font-medium">RTL (Right to Left)</span>
                    <span class="text-xs text-foreground-subtle">Standard Japanese manga</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={readingDirection() === "ltr" ? "true" : "false"}
                    disabled={isBusy()}
                    onClick={() => setReadingDirection("ltr")}
                    class={`flex flex-col items-start rounded-control border px-3.5 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${
                      readingDirection() === "ltr"
                        ? "border-accent bg-accent-muted/40 text-foreground"
                        : "border-border bg-surface-elevated/50 text-foreground-muted hover:border-border-strong"
                    }`}
                  >
                    <span class="text-sm font-medium">LTR (Left to Right)</span>
                    <span class="text-xs text-foreground-subtle">
                      Western comics &amp; webtoons
                    </span>
                  </button>
                </div>
                <FieldDescription>
                  Determines panel and speech-bubble reading order during vision parsing.
                </FieldDescription>
              </div>
            </FieldGroup>
          </FieldSet>

          {/* Progress indicator */}
          <Show when={isBusy()}>
            <div
              role="status"
              aria-live="polite"
              class="space-y-3 rounded-control border border-border bg-surface-elevated p-4"
            >
              <div class="flex items-center justify-between gap-2 text-sm">
                <span class="font-medium text-foreground">{progress().message}</span>
                <span class="font-mono text-xs text-foreground-subtle">{progress().percent}%</span>
              </div>

              <div
                role="progressbar"
                aria-label="Upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress().percent}
                class="h-2 w-full overflow-hidden rounded-panel bg-ink-950"
              >
                <div
                  class="h-full bg-accent transition-[width] duration-200"
                  style={{ width: `${progress().percent}%` }}
                />
              </div>

              <ol class="grid grid-cols-3 gap-2 text-xs">
                <li
                  class={
                    phaseStepIndex() >= 0 ? "font-medium text-foreground" : "text-foreground-subtle"
                  }
                >
                  1. Splitting
                </li>
                <li
                  class={
                    phaseStepIndex() >= 1 ? "font-medium text-foreground" : "text-foreground-subtle"
                  }
                >
                  2. Uploading
                </li>
                <li
                  class={
                    phaseStepIndex() >= 2 ? "font-medium text-foreground" : "text-foreground-subtle"
                  }
                >
                  3. Queuing
                </li>
              </ol>
            </div>
          </Show>

          {/* Error state with retry */}
          <Show when={uploadError()}>
            {(message) => (
              <div
                role="alert"
                class="flex flex-col gap-3 rounded-control border border-danger/50 bg-accent-muted/30 p-4"
              >
                <div class="space-y-1">
                  <p class="text-sm font-semibold text-danger">Upload failed</p>
                  <p class="text-xs text-foreground-muted">{message()}</p>
                </div>
                <div class="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => void startUpload()}
                  >
                    Retry Upload
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={resetAll}>
                    Reset
                  </Button>
                </div>
              </div>
            )}
          </Show>

          <div class="flex items-center justify-end gap-3">
            <Button
              variant="ghost"
              size="md"
              render={(buttonProps) => <a {...buttonProps} href="/dashboard" />}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={isBusy()}>
              {isBusy() ? "Uploading..." : "Split & Upload Chapter"}
            </Button>
          </div>
        </form>
      </Show>
    </section>
  );
}
