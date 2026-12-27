import type { JSX } from "@solidjs/web";

export type PartClass<State = never> = JSX.ClassValue | ((state: State) => JSX.ClassValue);

export function mergeClass<State>(
  base: JSX.ClassValue,
  incoming?: PartClass<State>,
): PartClass<State> {
  if (typeof incoming === "function") {
    return (state: State) => [base, incoming(state)];
  }
  return incoming ? [base, incoming] : base;
}
