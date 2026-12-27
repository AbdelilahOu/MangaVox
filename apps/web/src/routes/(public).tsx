import type { ParentProps } from "solid-js";

import { Button } from "~/components/ui";

export default function PublicLayout(props: ParentProps) {
  return (
    <div class="flex min-h-svh flex-col bg-canvas text-foreground">
      <header class="border-b border-border bg-surface/90 backdrop-blur">
        <div class="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <a
            href="/"
            class="inline-flex items-center gap-2 font-display text-base font-bold tracking-tight text-foreground"
          >
            <span
              aria-hidden="true"
              class="inline-block size-2.5 rounded-panel bg-accent shadow-panel"
            />
            <span>MangaVox</span>
          </a>

          <nav aria-label="Public navigation" class="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              render={(buttonProps) => <a {...buttonProps} href="/dashboard" />}
            >
              Library
            </Button>
            <Button
              variant="primary"
              size="sm"
              render={(buttonProps) => <a {...buttonProps} href="/login" />}
            >
              Sign In
            </Button>
          </nav>
        </div>
      </header>

      <main class="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-10 sm:px-6">
        {props.children}
      </main>
    </div>
  );
}
