import { Show } from "solid-js";

import {
  Button,
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/components/ui";

export type DeleteTarget =
  | {
      kind: "volume";
      volumeId: string;
      title: string;
      chapterCount: number;
    }
  | {
      kind: "chapter";
      chapterId: string;
      volumeTitle: string;
      chapterNumber: number;
      chapterTitle: string;
    };

export interface DeleteConfirmDialogProps {
  target: DeleteTarget | null;
  isPending: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (target: DeleteTarget) => void;
}

export function DeleteConfirmDialog(props: DeleteConfirmDialogProps) {
  const isOpen = () => props.target !== null;

  const heading = () => {
    const target = props.target;
    if (!target) {
      return "";
    }
    return target.kind === "volume"
      ? `Delete "${target.title}"?`
      : `Delete Chapter ${target.chapterNumber}?`;
  };

  const description = () => {
    const target = props.target;
    if (!target) {
      return "";
    }
    if (target.kind === "volume") {
      const chaptersNote =
        target.chapterCount === 0
          ? "This volume has no chapters yet."
          : target.chapterCount === 1
            ? "This will permanently delete 1 chapter and all of its private page images and parsed data."
            : `This will permanently delete all ${target.chapterCount} chapters, private page images, and parsed data in this volume.`;
      return `${chaptersNote} This action cannot be undone.`;
    }
    return `This will permanently delete "${target.chapterTitle}" from ${target.volumeTitle}, including all private page images and parsed dialogue. This action cannot be undone.`;
  };

  const confirmLabel = () => {
    const target = props.target;
    if (!target) {
      return "Delete";
    }
    if (props.isPending) {
      return "Deleting...";
    }
    return target.kind === "volume" ? "Delete volume" : "Delete chapter";
  };

  return (
    <Dialog
      open={isOpen()}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !props.isPending) {
          props.onClose();
        }
      }}
      dismissible={!props.isPending}
    >
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle>{heading()}</DialogTitle>
        <DialogDescription>{description()}</DialogDescription>

        <Show when={props.errorMessage}>
          {(message) => (
            <p
              role="alert"
              class="mt-3 rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              {message()}
            </p>
          )}
        </Show>

        <div class="mt-6 flex items-center justify-end gap-2">
          <DialogClose disabled={props.isPending}>Cancel</DialogClose>
          <Button
            variant="danger"
            size="md"
            disabled={props.isPending}
            onClick={() => {
              if (props.target) {
                props.onConfirm(props.target);
              }
            }}
          >
            {confirmLabel()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
