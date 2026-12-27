import { useNavigate } from "@solidjs/router";
import { createSignal, onSettled, Show } from "solid-js";
import z from "zod";

import { Button, Field, FieldGroup, FieldLabel, Input, Separator } from "~/components/ui";
import { authClient } from "~/lib/auth-client";

const signInSchema = z.object({
  email: z.email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export interface SignInFormProps {
  onSwitchToSignUp: () => void;
}

export default function SignInForm(props: SignInFormProps) {
  const navigate = useNavigate();
  const [error, setError] = createSignal<string>();
  const [isSubmitting, setIsSubmitting] = createSignal(false);
  const [hydrated, setHydrated] = createSignal(false);
  onSettled(() => {
    setHydrated(true);
  });

  const submit = async (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    event.preventDefault();
    const result = signInSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!result.success) {
      setError(result.error.issues[0]?.message);
      return;
    }

    setIsSubmitting(true);
    setError();
    try {
      await authClient.signIn.email(result.data, {
        onSuccess: async () => {
          await authClient.useSession.get().refetch();
          const session = authClient.useSession.get();
          if (!session.data) {
            setError(
              session.error?.message || "Unable to load your session. Please sign in again.",
            );
            return;
          }
          navigate("/dashboard");
        },
        onError: ({ error: authError }) => {
          setError(authError.message);
        },
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section class="mx-auto mt-8 w-full max-w-md rounded-overlay border border-border bg-surface p-6 shadow-panel sm:p-8">
      <div class="mb-6 space-y-1.5 text-center">
        <h1 class="font-display text-2xl font-bold tracking-tight text-foreground">Welcome Back</h1>
        <p class="text-sm text-foreground-subtle">Sign in to access your private manga library.</p>
      </div>

      <form method="post" onSubmit={submit} class="space-y-5">
        <FieldGroup>
          <Field name="email">
            <FieldLabel>Email</FieldLabel>
            <Input type="email" autocomplete="email" placeholder="you@example.com" required />
          </Field>

          <Field name="password">
            <FieldLabel>Password</FieldLabel>
            <Input
              type="password"
              autocomplete="current-password"
              minlength={8}
              placeholder="At least 8 characters"
              required
            />
          </Field>
        </FieldGroup>

        <Show when={error()}>
          {(message) => (
            <p
              role="alert"
              class="rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger"
            >
              {message()}
            </p>
          )}
        </Show>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          class="w-full"
          disabled={!hydrated() || isSubmitting()}
        >
          {isSubmitting() ? "Submitting..." : "Sign In"}
        </Button>
      </form>

      <Separator class="my-5" />

      <div class="text-center">
        <Button type="button" variant="ghost" size="sm" onClick={props.onSwitchToSignUp}>
          Need an account? Sign Up
        </Button>
      </div>
    </section>
  );
}
