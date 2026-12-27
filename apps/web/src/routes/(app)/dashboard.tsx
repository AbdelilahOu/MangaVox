import { useQuery } from "@tanstack/solid-query";

import { useSession } from "~/lib/auth-client";
import { orpc } from "~/utils/orpc";

export default function Dashboard() {
  const session = useSession();

  return (
    <section class="space-y-4">
      <div>
        <h1 class="font-display text-2xl font-bold tracking-tight text-foreground">Library</h1>
        <p class="mt-1 text-sm text-foreground-muted">
          Welcome back, {session().data?.user.name || "Reader"}.
        </p>
      </div>
      <div class="rounded-overlay border border-border bg-surface p-4 shadow-panel">
        <PrivateData />
      </div>
    </section>
  );
}

function PrivateData() {
  const privateData = useQuery(() => orpc.privateData.queryOptions());
  return <p class="text-sm text-foreground-muted">API: {privateData.data?.message}</p>;
}
