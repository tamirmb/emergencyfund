import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { AuthCard, Button, Field } from "../components/ui";
import { authClient } from "../lib/auth-client";

function useAuthSubmit(action: (form: FormData) => Promise<{ error: { message?: string } | null }>) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await action(new FormData(event.currentTarget));
    setPending(false);
    if (result.error) {
      setError(result.error.message ?? "Something went wrong");
      return;
    }
    queryClient.removeQueries({ queryKey: ["me"] });
    await navigate({ to: "/" });
  }

  return { onSubmit, error, pending };
}

export function LoginPage() {
  const { onSubmit, error, pending } = useAuthSubmit((form) =>
    authClient.signIn.email({ email: String(form.get("email")), password: String(form.get("password")) }),
  );
  return (
    <AuthCard title="Welcome back" subtitle="Sign in to see your household's finances.">
      <form className="space-y-4" onSubmit={onSubmit}>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="text-center text-sm text-stone-500">
        New here?{" "}
        <Link to="/signup" className="font-medium text-brand">
          Create an account
        </Link>
      </p>
    </AuthCard>
  );
}

export function SignupPage() {
  const { onSubmit, error, pending } = useAuthSubmit((form) =>
    authClient.signUp.email({
      name: String(form.get("name")),
      email: String(form.get("email")),
      password: String(form.get("password")),
    }),
  );
  return (
    <AuthCard title="Create your account" subtitle="We'll set up a household for you. Invite your partner later.">
      <form className="space-y-4" onSubmit={onSubmit}>
        <Field label="Name" name="name" autoComplete="given-name" required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p className="text-center text-sm text-stone-500">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-brand">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
