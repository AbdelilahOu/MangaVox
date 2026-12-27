import {
  createMenuController,
  Menu as SdkMenu,
  MenuContent as SdkMenuContent,
  MenuGroup as SdkMenuGroup,
  MenuGroupLabel as SdkMenuGroupLabel,
  MenuItem as SdkMenuItem,
  type MenuProps as SdkMenuProps,
  MenuSeparator as SdkMenuSeparator,
  MenuShortcut as SdkMenuShortcut,
  MenuTrigger as SdkMenuTrigger,
} from "@ui-sdk/solid/menu";
import { omit } from "solid-js";

import { mergeClass } from "./utils";

export type MenuProps = SdkMenuProps;
export type MenuTriggerProps = Parameters<typeof SdkMenuTrigger>[0];
export type MenuContentProps<Payload = unknown> = Parameters<typeof SdkMenuContent<Payload>>[0];
export type MenuItemProps = Parameters<typeof SdkMenuItem>[0];
export type MenuSeparatorProps = Parameters<typeof SdkMenuSeparator>[0];
export type MenuGroupProps = Parameters<typeof SdkMenuGroup>[0];
export type MenuGroupLabelProps = Parameters<typeof SdkMenuGroupLabel>[0];
export type MenuShortcutProps = Parameters<typeof SdkMenuShortcut>[0];

export function Menu(props: MenuProps) {
  return <SdkMenu {...props} />;
}

export function MenuTrigger(props: MenuTriggerProps) {
  const rest = omit(props, "class");
  return (
    <SdkMenuTrigger
      {...rest}
      class={mergeClass(
        "inline-flex h-9 items-center justify-center gap-2 rounded-control border border-border bg-surface-elevated px-3.5 text-sm font-medium text-foreground transition-colors hover:border-border-strong hover:bg-ink-700/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-open:border-border-strong cursor-pointer",
        props.class,
      )}
    />
  );
}

export function MenuContent<Payload = unknown>(props: MenuContentProps<Payload>) {
  const rest = omit(props, "class");
  return (
    <SdkMenuContent
      sideOffset={props.sideOffset ?? 6}
      {...rest}
      class={mergeClass(
        "min-w-48 rounded-overlay border border-border bg-surface-elevated p-1.5 text-foreground shadow-overlay origin-(--transform-origin) transition-[opacity,scale] duration-120 data-starting-style:scale-96 data-starting-style:opacity-0 data-ending-style:scale-96 data-ending-style:opacity-0 motion-reduce:transition-none",
        props.class,
      )}
    />
  );
}

export function MenuItem(props: MenuItemProps) {
  const rest = omit(props, "class");
  return (
    <SdkMenuItem
      {...rest}
      class={mergeClass(
        "flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-sm text-foreground-muted outline-none transition-colors select-none cursor-pointer data-highlighted:bg-ink-700 data-highlighted:text-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50",
        props.class,
      )}
    />
  );
}

export function MenuSeparator(props: MenuSeparatorProps) {
  const rest = omit(props, "class");
  return <SdkMenuSeparator {...rest} class={mergeClass("my-1 h-px bg-border", props.class)} />;
}

export function MenuGroup(props: MenuGroupProps) {
  const rest = omit(props, "class");
  return <SdkMenuGroup {...rest} class={mergeClass("flex flex-col", props.class)} />;
}

export function MenuGroupLabel(props: MenuGroupLabelProps) {
  const rest = omit(props, "class");
  return (
    <SdkMenuGroupLabel
      {...rest}
      class={mergeClass(
        "px-2.5 py-1 text-xs font-medium text-foreground-subtle select-none",
        props.class,
      )}
    />
  );
}

export function MenuShortcut(props: MenuShortcutProps) {
  const rest = omit(props, "class");
  return (
    <SdkMenuShortcut
      {...rest}
      class={mergeClass("ms-auto font-mono text-xs text-foreground-subtle", props.class)}
    />
  );
}

export { createMenuController };
