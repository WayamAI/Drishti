import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { AppIcon } from "@/components/AppIcon";
import { api, ApiError } from "@/lib/apiClient";
import { field } from "@/lib/authForm";

/**
 * Always reports success, even for an unknown address — the API itself
 * returns `{ ok: true }` unconditionally (OWASP forgot-password guidance),
 * so there is nothing more specific this screen could honestly say.
 */
export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await api.post("/api/auth/forgot-password", { email: email.trim() });
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError("Too many attempts. Wait a few minutes and try again.");
      } else if (err instanceof ApiError && err.isNetworkError) {
        setError("Can't reach the server. Check that the API is running.");
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-page px-6">
      <div className="w-full max-w-sm">
        <h1 className="font-display text-display-xl text-primary">Reset your password</h1>
        <p className="mt-1 text-body-md text-tertiary">
          Enter your email and we'll send a reset link if an account exists.
        </p>

        {sent ? (
          <div
            role="status"
            className="mt-6 flex items-start gap-2 rounded-lg bg-feedback-info-background px-3 py-2.5 text-body-sm text-feedback-info"
          >
            <AppIcon name="info" size="sm" className="mt-0.5 flex-shrink-0 text-feedback-info-icon" />
            <span>If that address has an account, a reset link is on its way. Check your inbox.</span>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-caption uppercase tracking-[0.08em] text-quaternary">
                Email address
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@drishti.ai"
                className={field}
              />
            </div>

            {error && (
              <div className="rounded-lg bg-feedback-error-background px-3 py-2 text-body-md text-feedback-error" role="alert">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="!mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-action-primary text-label-md text-on-color outline-none transition-colors hover:bg-action-primary-hover focus-visible:ring-2 focus-visible:ring-active disabled:cursor-not-allowed disabled:bg-action-primary-disabled"
            >
              {submitting ? "Sending…" : "Send reset link"}
            </button>
          </form>
        )}

        <Link to="/login" className="mt-6 inline-block text-body-sm text-tertiary hover:text-primary hover:underline">
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
