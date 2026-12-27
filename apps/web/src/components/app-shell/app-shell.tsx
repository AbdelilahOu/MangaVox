import { For, type ParentProps, Show } from "solid-js";

import {
  Button,
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui";

export interface AppShellNavItem {
  to: string;
  label: string;
}

export interface AppShellUser {
  name?: string | null;
  email?: string | null;
}

export type AppShellProps = ParentProps<{
  user?: AppShellUser | null;
  navItems?: AppShellNavItem[];
  currentPath?: string;
  onSignOut?: () => void;
}>;

const DEFAULT_NAV_ITEMS: AppShellNavItem[] = [
  { to: "/dashboard", label: "Library" },
  { to: "/upload", label: "Upload" },
];

export function AppShell(props: AppShellProps) {
  const navItems = () => props.navItems ?? DEFAULT_NAV_ITEMS;
  const isActive = (to: string) => {
    if (!props.currentPath) {
      return false;
    }
    return props.currentPath === to || props.currentPath.startsWith(`${to}/`);
  };

  return (
    <div class="flex min-h-svh flex-col bg-canvas text-foreground">
      <header class="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
        <div class="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div class="flex items-center gap-6">
            <a
              href="/dashboard"
              class="inline-flex items-center gap-2 font-display text-base font-bold tracking-tight text-foreground"
            >
              <span
                aria-hidden="true"
                class="inline-block size-2.5 rounded-panel bg-accent shadow-panel"
              />
              <span>MangaVox</span>
            </a>

            <nav aria-label="Primary" class="flex items-center gap-1">
              <For each={navItems()}>
                {(item) => (
                  <a
                    href={item.to}
                    aria-current={isActive(item.to) ? "page" : undefined}
                    class={
                      isActive(item.to)
                        ? "rounded-control bg-surface-elevated px-3 py-1.5 text-sm font-medium text-foreground"
                        : "rounded-control px-3 py-1.5 text-sm font-medium text-foreground-muted transition-colors hover:bg-surface-elevated hover:text-foreground"
                    }
                  >
                    {item.label}
                  </a>
                )}
              </For>
            </nav>
          </div>

          <div class="flex items-center gap-2">
            <Show
              when={props.user}
              fallback={
                <Button
                  variant="primary"
                  size="sm"
                  render={(buttonProps) => <a {...buttonProps} href="/login" />}
                >
                  Sign In
                </Button>
              }
            >
              {(user) => (
                <Menu
                  onAction={(value) => {
                    if (value === "sign-out") {
                      props.onSignOut?.();
                    }
                  }}
                >
                  <MenuTrigger aria-label="Account menu">
                    <span class="max-w-36 truncate">
                      {user().name || user().email || "Account"}
                    </span>
                  </MenuTrigger>
                  <MenuContent align="end">
                    <Show when={user().email}>
                      {(email) => (
                        <MenuGroup>
                          <MenuGroupLabel class="truncate">{email()}</MenuGroupLabel>
                        </MenuGroup>
                      )}
                    </Show>
                    <MenuSeparator />
                    <MenuItem value="sign-out" class="text-danger data-highlighted:text-danger">
                      Sign Out
                    </MenuItem>
                  </MenuContent>
                </Menu>
              )}
            </Show>
          </div>
        </div>
      </header>

      <main class="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-8 sm:px-6">
        {props.children}
      </main>
    </div>
  );
}
