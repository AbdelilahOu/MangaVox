import { Button as SdkButton, type ButtonProps as SdkButtonProps } from "@ui-sdk/solid/button";
import { omit } from "solid-js";

import { mergeClass } from "./utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = SdkButtonProps & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

const BASE_CLASSES =
  "inline-flex items-center justify-center gap-2 rounded-control font-medium transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-disabled:cursor-not-allowed data-disabled:opacity-50 data-pending:cursor-wait data-pending:opacity-75";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-accent-foreground hover:bg-accent-hover shadow-panel border border-transparent",
  secondary:
    "bg-surface-elevated text-foreground border border-border hover:border-border-strong hover:bg-ink-700/70",
  ghost:
    "bg-transparent text-foreground-muted hover:text-foreground hover:bg-surface-elevated border border-transparent",
  danger:
    "bg-danger text-accent-foreground hover:bg-danger-hover shadow-panel border border-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-9 px-4 text-sm",
  lg: "h-11 px-5 text-base",
};

export function Button(props: ButtonProps) {
  const rest = omit(props, "variant", "size", "class");
  const variant = () => props.variant ?? "secondary";
  const size = () => props.size ?? "md";

  return (
    <SdkButton
      {...rest}
      class={mergeClass(
        [BASE_CLASSES, VARIANT_CLASSES[variant()], SIZE_CLASSES[size()]],
        props.class,
      )}
    />
  );
}
