import {
  createDialogController,
  Dialog as SdkDialog,
  DialogBackdrop as SdkDialogBackdrop,
  DialogClose as SdkDialogClose,
  DialogContent as SdkDialogContent,
  DialogDescription as SdkDialogDescription,
  type DialogProps as SdkDialogProps,
  DialogShortcut as SdkDialogShortcut,
  DialogTitle as SdkDialogTitle,
  DialogTrigger as SdkDialogTrigger,
  DialogViewport as SdkDialogViewport,
} from "@ui-sdk/solid/dialog";
import { omit } from "solid-js";

import { mergeClass } from "./utils";

export type DialogProps = SdkDialogProps;
export type DialogTriggerProps = Parameters<typeof SdkDialogTrigger>[0];
export type DialogBackdropProps = Parameters<typeof SdkDialogBackdrop>[0];
export type DialogViewportProps = Parameters<typeof SdkDialogViewport>[0];
export type DialogContentProps<Payload = unknown> = Parameters<typeof SdkDialogContent<Payload>>[0];
export type DialogTitleProps = Parameters<typeof SdkDialogTitle>[0];
export type DialogDescriptionProps = Parameters<typeof SdkDialogDescription>[0];
export type DialogCloseProps = Parameters<typeof SdkDialogClose>[0];
export type DialogShortcutProps = Parameters<typeof SdkDialogShortcut>[0];

export function Dialog(props: DialogProps) {
  return <SdkDialog {...props} />;
}

export function DialogTrigger(props: DialogTriggerProps) {
  const rest = omit(props, "class");
  return (
    <SdkDialogTrigger
      {...rest}
      class={mergeClass(
        "inline-flex h-9 items-center justify-center gap-2 rounded-control border border-border bg-surface-elevated px-4 text-sm font-medium text-foreground transition-colors hover:border-border-strong hover:bg-ink-700/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer",
        props.class,
      )}
    />
  );
}

export function DialogBackdrop(props: DialogBackdropProps) {
  const rest = omit(props, "class");
  return (
    <SdkDialogBackdrop
      {...rest}
      class={mergeClass(
        "fixed inset-0 bg-ink-950/75 backdrop-blur-xs transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0",
        props.class,
      )}
    />
  );
}

export function DialogViewport(props: DialogViewportProps) {
  const rest = omit(props, "class");
  return (
    <SdkDialogViewport
      {...rest}
      class={mergeClass(
        "fixed inset-0 flex items-center justify-center overflow-y-auto p-4",
        props.class,
      )}
    />
  );
}

export function DialogContent<Payload = unknown>(props: DialogContentProps<Payload>) {
  const rest = omit(props, "class");
  return (
    <SdkDialogContent
      {...rest}
      class={mergeClass(
        "m-auto w-full max-w-lg rounded-overlay border border-border bg-surface-elevated p-6 text-foreground shadow-overlay transition-[opacity,scale] duration-150 data-starting-style:scale-96 data-starting-style:opacity-0 data-ending-style:scale-96 data-ending-style:opacity-0 motion-reduce:transition-none",
        props.class,
      )}
    />
  );
}

export function DialogTitle(props: DialogTitleProps) {
  const rest = omit(props, "class");
  return (
    <SdkDialogTitle
      {...rest}
      class={mergeClass("font-display text-lg font-semibold text-foreground", props.class)}
    />
  );
}

export function DialogDescription(props: DialogDescriptionProps) {
  const rest = omit(props, "class");
  return (
    <SdkDialogDescription
      {...rest}
      class={mergeClass("mt-1 text-sm text-foreground-muted", props.class)}
    />
  );
}

export function DialogClose(props: DialogCloseProps) {
  const rest = omit(props, "class");
  return (
    <SdkDialogClose
      {...rest}
      class={mergeClass(
        "inline-flex h-9 items-center justify-center gap-2 rounded-control border border-border bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:border-border-strong hover:bg-ink-700/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer",
        props.class,
      )}
    />
  );
}

export function DialogShortcut(props: DialogShortcutProps) {
  const rest = omit(props, "class");
  return (
    <SdkDialogShortcut
      {...rest}
      class={mergeClass("ms-auto font-mono text-xs text-foreground-subtle", props.class)}
    />
  );
}

export { createDialogController };
