import {
  Field as SdkField,
  FieldDescription as SdkFieldDescription,
  FieldError as SdkFieldError,
  FieldGroup as SdkFieldGroup,
  FieldLabel as SdkFieldLabel,
  FieldLegend as SdkFieldLegend,
  FieldSet as SdkFieldSet,
} from "@ui-sdk/solid/field";
import { omit } from "solid-js";

import { mergeClass } from "./utils";

export type FieldProps = Parameters<typeof SdkField>[0];
export type FieldLabelProps = Parameters<typeof SdkFieldLabel>[0];
export type FieldDescriptionProps = Parameters<typeof SdkFieldDescription>[0];
export type FieldErrorProps = Parameters<typeof SdkFieldError>[0];
export type FieldSetProps = Parameters<typeof SdkFieldSet>[0];
export type FieldLegendProps = Parameters<typeof SdkFieldLegend>[0];
export type FieldGroupProps = Parameters<typeof SdkFieldGroup>[0];

export function Field(props: FieldProps) {
  const rest = omit(props, "class");
  return <SdkField {...rest} class={mergeClass("flex flex-col gap-1.5", props.class)} />;
}

export function FieldLabel(props: FieldLabelProps) {
  const rest = omit(props, "class");
  return (
    <SdkFieldLabel
      {...rest}
      class={mergeClass(
        "text-sm font-medium text-foreground-muted data-disabled:opacity-50 data-invalid:text-danger",
        props.class,
      )}
    />
  );
}

export function FieldDescription(props: FieldDescriptionProps) {
  const rest = omit(props, "class");
  return (
    <SdkFieldDescription
      {...rest}
      class={mergeClass("text-xs text-foreground-subtle", props.class)}
    />
  );
}

export function FieldError(props: FieldErrorProps) {
  const rest = omit(props, "class");
  return <SdkFieldError {...rest} class={mergeClass("text-xs text-danger", props.class)} />;
}

export function FieldSet(props: FieldSetProps) {
  const rest = omit(props, "class");
  return (
    <SdkFieldSet {...rest} class={mergeClass("flex flex-col gap-4 border-0 p-0", props.class)} />
  );
}

export function FieldLegend(props: FieldLegendProps) {
  const rest = omit(props, "class");
  return (
    <SdkFieldLegend
      {...rest}
      class={mergeClass("font-display text-base font-semibold text-foreground", props.class)}
    />
  );
}

export function FieldGroup(props: FieldGroupProps) {
  const rest = omit(props, "class");
  return <SdkFieldGroup {...rest} class={mergeClass("flex flex-col gap-4", props.class)} />;
}
