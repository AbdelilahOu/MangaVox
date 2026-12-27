import { useLocation, useNavigate } from "@solidjs/router";
import { createEffect, type ParentProps, Show } from "solid-js";

import { AppShell } from "~/components/app-shell";
import Loader from "~/components/loader";
import { authClient, useSession } from "~/lib/auth-client";

export default function AppLayout(props: ParentProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const session = useSession();

  createEffect(
    () => !session().isPending && !session().data,
    (shouldRedirect) => {
      if (shouldRedirect) {
        navigate("/login", { replace: true });
      }
    },
  );

  const handleSignOut = () => {
    authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          navigate("/", { replace: true });
        },
      },
    });
  };

  return (
    <Show when={!session().isPending && session().data} fallback={<Loader />}>
      {(activeSession) => (
        <AppShell
          user={activeSession().user}
          currentPath={location.pathname}
          onSignOut={handleSignOut}
        >
          {props.children}
        </AppShell>
      )}
    </Show>
  );
}
