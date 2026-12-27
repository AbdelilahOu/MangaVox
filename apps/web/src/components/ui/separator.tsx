import { Separator as SdkSeparator } from "@ui-sdk/solid/separator";
import { omit } from "solid-js";

import { mergeClass } from "./utils";

export type SeparatorProps = Parameters<typeof SdkSeparator>[0];

export function Separator(props: SeparatorProps) {
  const rest = omit(props, "class");
  return (
    <SdkSeparator
      {...rest}
      class={mergeClass(
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch",
        props.class,
      )}
    />
  );
}
