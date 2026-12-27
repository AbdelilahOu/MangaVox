import { Show } from "solid-js";

import { calculateQuotaPercent, formatNumber, type UserQuotaSummary } from "./voices.helpers";

export interface QuotaMeterCardProps {
  quota: UserQuotaSummary | undefined;
  isPending: boolean;
  isError: boolean;
}

function getBarColorClass(percent: number): string {
  if (percent >= 95) {
    return "bg-danger";
  }
  if (percent >= 80) {
    return "bg-bubble";
  }
  return "bg-accent";
}

export function QuotaMeterCard(props: QuotaMeterCardProps) {
  const percent = () =>
    props.quota
      ? calculateQuotaPercent(props.quota.monthlyCharUsed, props.quota.monthlyCharLimit)
      : 0;

  return (
    <section
      aria-label="Monthly TTS quota"
      class="rounded-overlay border border-border bg-surface p-5 shadow-panel"
    >
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div class="flex items-center gap-2">
            <h2 class="font-display text-sm font-semibold tracking-tight text-foreground">
              Monthly TTS Character Quota
            </h2>
            <Show when={props.quota?.hasByokKey}>
              <span class="rounded-panel border border-success/35 bg-success/15 px-2 py-0.5 font-mono text-[11px] font-medium text-success">
                BYOK active
              </span>
            </Show>
          </div>
          <p class="mt-0.5 text-xs text-foreground-subtle">
            Unchanged dialogue is cached in R2 by content hash and never billed twice.
          </p>
        </div>

        <Show
          when={props.quota}
          fallback={
            <Show
              when={props.isPending}
              fallback={
                <span class="text-xs text-foreground-subtle">
                  {props.isError ? "Quota unavailable" : "No quota data"}
                </span>
              }
            >
              <div class="h-5 w-40 animate-pulse rounded-control bg-surface-elevated" />
            </Show>
          }
        >
          {(quota) => (
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-right">
              <span class="font-mono text-sm font-semibold text-foreground">
                {formatNumber(quota().monthlyCharUsed)} / {formatNumber(quota().monthlyCharLimit)}{" "}
                chars
              </span>
              <span class="text-xs text-foreground-muted">
                {formatNumber(quota().monthlyCharRemaining)} remaining
              </span>
            </div>
          )}
        </Show>
      </div>

      <Show when={props.quota}>
        {(quota) => (
          <div class="mt-3 space-y-1.5">
            <div
              role="progressbar"
              aria-label="Monthly TTS characters used"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent()}
              class="h-2 w-full overflow-hidden rounded-full bg-surface-elevated"
            >
              <div
                class={`h-full rounded-full transition-[width] duration-300 ${getBarColorClass(percent())}`}
                style={{ width: `${percent()}%` }}
              />
            </div>

            <div class="flex items-center justify-between text-[11px] text-foreground-subtle">
              <span>{percent()}% used</span>
              <span>
                {formatNumber(quota().monthlyPageUsed)} / {formatNumber(quota().monthlyPageLimit)}{" "}
                pages parsed this period
              </span>
            </div>
          </div>
        )}
      </Show>
    </section>
  );
}
