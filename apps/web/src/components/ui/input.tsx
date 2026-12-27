import {
  createInputController,
  Input as SdkInput,
  InputClear as SdkInputClear,
  InputGroup as SdkInputGroup,
} from "@ui-sdk/solid/input";
import { omit } from "solid-js";

import { mergeClass } from "./utils";

export type InputProps = Parameters<typeof SdkInput>[0];
export type InputGroupProps = Parameters<typeof SdkInputGroup>[0];
export type InputClearProps = Parameters<typeof SdkInputClear>[0];

const INPUT_CLASSES =
  "w-full h-9 rounded-control border border-border bg-surface px-3 text-sm text-foreground placeholder:text-foreground-subtle transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent data-disabled:cursor-not-allowed data-disabled:opacity-50 data-invalid:border-danger in-data-[slot=input-group]:h-full in-data-[slot=input-group]:border-0 in-data-[slot=input-group]:bg-transparent in-data-[slot=input-group]:focus-visible:outline-none";

const INPUT_GROUP_CLASSES =
  "flex h-9 w-full items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 text-sm text-foreground transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-0 has-[input:focus-visible]:outline-accent data-disabled:opacity-50";

const INPUT_CLEAR_CLASSES =
  "inline-flex size-6 shrink-0 items-center justify-center rounded-panel text-foreground-subtle transition-colors hover:bg-surface-elevated hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent cursor-pointer";

export function Input(props: InputProps) {
  const rest = omit(props, "class");
  return <SdkInput {...rest} class={mergeClass(INPUT_CLASSES, props.class)} />;
}

export function InputGroup(props: InputGroupProps) {
  const rest = omit(props, "class");
  return <SdkInputGroup {...rest} class={mergeClass(INPUT_GROUP_CLASSES, props.class)} />;
}

export function InputClear(props: InputClearProps) {
  const rest = omit(props, "class");
  return <SdkInputClear {...rest} class={mergeClass(INPUT_CLEAR_CLASSES, props.class)} />;
}

export { createInputController };
