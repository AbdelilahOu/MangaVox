import { useQuery } from "@tanstack/solid-query";

import { Button } from "~/components/ui";
import { orpc } from "~/utils/orpc";

export default function Home() {
  const healthCheck = useQuery(() => ({
    ...orpc.healthCheck.queryOptions(),
    deferStream: true,
  }));
  const isConnected = () => healthCheck.data === "OK";

  return (
    <div class="flex flex-1 flex-col justify-center gap-8 py-8">
      <section class="max-w-2xl space-y-4">
        <p class="font-mono text-xs uppercase tracking-widest text-bubble">Bring Your Own Manga</p>
        <h1 class="font-display text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
          Turn your manga pages into expressive voiced audio.
        </h1>
        <p class="text-base text-foreground-muted">
          Drop your own PDFs or page images, extract ordered panels and speech bubbles privately,
          and listen with synced bubble highlighting.
        </p>
        <div class="flex flex-wrap items-center gap-3 pt-2">
          <Button
            variant="primary"
            size="lg"
            render={(buttonProps) => <a {...buttonProps} href="/login" />}
          >
            Get Started
          </Button>
          <Button
            variant="secondary"
            size="lg"
            render={(buttonProps) => <a {...buttonProps} href="/dashboard" />}
          >
            Open Library
          </Button>
        </div>
      </section>

      <section class="max-w-sm rounded-overlay border border-border bg-surface p-4 shadow-panel">
        <h2 class="mb-2 text-xs font-medium uppercase tracking-wider text-foreground-subtle">
          API Status
        </h2>
        <div class="flex items-center gap-2">
          <div
            class={`size-2 rounded-full ${healthCheck.isPending ? "bg-bubble" : isConnected() ? "bg-success" : "bg-danger"}`}
          />
          <span class="text-sm text-foreground-muted">
            {healthCheck.isPending ? "Checking..." : isConnected() ? "Connected" : "Disconnected"}
          </span>
        </div>
      </section>
    </div>
  );
}
