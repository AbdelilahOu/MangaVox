import { useNavigate } from "@solidjs/router";
import { Show } from "solid-js";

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
import { authClient, useSession } from "~/lib/auth-client";

export default function UserMenu() {
  const navigate = useNavigate();
  const session = useSession();

  return (
    <div class="inline-flex items-center">
      <Show when={session().isPending}>
        <div
          role="status"
          aria-label="Loading account"
          class="h-9 w-24 animate-pulse rounded-control border border-border bg-surface-elevated"
        />
      </Show>

      <Show when={!session().isPending && !session().data}>
        <Button
          variant="primary"
          size="sm"
          render={(buttonProps) => <a {...buttonProps} href="/login" />}
        >
          Sign In
        </Button>
      </Show>

      <Show when={!session().isPending ? session().data : null}>
        {(sessionData) => (
          <Menu
            onAction={(value) => {
              if (value === "sign-out") {
                void authClient.signOut({
                  fetchOptions: {
                    onSuccess: () => {
                      navigate("/", { replace: true });
                    },
                  },
                });
              }
            }}
          >
            <MenuTrigger aria-label="Account menu">
              <span class="max-w-36 truncate">
                {sessionData().user.name || sessionData().user.email || "Account"}
              </span>
            </MenuTrigger>
            <MenuContent align="end">
              <Show when={sessionData().user.email}>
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
  );
}
