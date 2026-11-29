import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AppIcon } from "@/components/AppIcon";
import { api, ApiError } from "@/lib/apiClient";
import { field } from "@/lib/authForm";

/** Reached via the mailed link: /reset-password?token=... (see passwordResetService on the backend). */
export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await api.post("/api/auth/reset-password", { token, password });
      navigate("/login", { replace: true, state: { resetComplete: true } });
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        setError("This link has expired or already been used. Request a new one.");
      } else if (err instanceof ApiError && err.isNetworkError) {
        setError("Can't reach the server. Check that the API is running.");
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-page px-6">
        <div className="w-full max-w-sm text-center">
          <AppIcon name="warning" size="lg" className="mx-auto text-feedback-error-icon" />
          <h1 className="mt-4 font-display text-display-lg text-primary">Missing reset link</h1>
          <p className="mt-2 text-body-md text-tertiary">Open the link from your reset email, or request a new one.</p>
          <Link to="/forgot-password" className="mt-6 inline-block text-body-sm text-tertiary hover:text-primary hover:underline">
            Request a new link
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-page px-6">
      <div className="w-full max-w-sm">
        <h1 className="font-display text-display-xl text-primary">Set a new password</h1>
        <p className="mt-1 text-body-md text-tertiary">This link expires in 30 minutes and can only be used once.</p>

        <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
          <div>
            <label htmlFor="password" className="mb-1.5 block text-caption uppercase tracking-[0.08em] text-quaternary">
              New password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="At least 10 characters"
              className={field}
            />
          </div>
          <div>
            <label htmlFor="confirm" className="mb-1.5 block text-caption uppercase tracking-[0.08em] text-quaternary">
              Confirm password
            </label>
            <input
              id="confirm"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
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
            {submitting ? "Resetting…" : "Reset password"}
          </button>
        </form>
      </div>
    </div>
  );
}
