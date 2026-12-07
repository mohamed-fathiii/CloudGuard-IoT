"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Field } from "@/components/ui";
import { apiFetch } from "@/lib/api/client";

function ResetForm() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const rules = [
    { label: "At least 8 characters", ok: password.length >= 8 },
    { label: "One uppercase letter", ok: /[A-Z]/.test(password) },
    { label: "One number", ok: /[0-9]/.test(password) },
  ];

  const valid =
    rules.every((rule) => rule.ok) &&
    password === confirm &&
    password.length <= 128;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token) {
      setError("The reset link is missing its token. Request a new link.");
      return;
    }

    if (!valid) {
      setError(
        password !== confirm
          ? "Passwords do not match."
          : "Password does not meet all requirements.",
      );
      return;
    }

    setError("");
    setLoading(true);

    try {
      await apiFetch("/auth/reset-password", {
        method: "POST",
        body: { token, password },
      });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reset your password. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-form">
      <h1>Choose a new password</h1>
      <p className="lead">
        Enter and confirm your new CloudGuard account password.
      </p>

      {done ? (
        <>
          <div className="notice info" role="status">
            <strong>Password updated successfully.</strong> You can now sign
            in using your new password. For your security, previous sessions
            have been revoked.
          </div>
          <Link
            href="/login"
            className="btn btn-primary"
            style={{ marginTop: 20 }}
          >
            Back to sign in <Icon name="arrowRight" />
          </Link>
        </>
      ) : (
        <>
          {!token && (
            <div
              className="notice danger"
              role="alert"
              style={{ marginBottom: 16 }}
            >
              This reset link is missing its token. Request a new password
              reset link.
            </div>
          )}

          <form onSubmit={submit} noValidate>
            {error && (
              <div
                className="notice danger"
                role="alert"
                style={{ marginBottom: 16 }}
              >
                {error}
              </div>
            )}

            <Field label="New password">
              <input
                className="input"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError("");
                }}
                autoComplete="new-password"
                maxLength={128}
                required
                disabled={loading || !token}
              />
            </Field>

            <div className="password-rules">
              {rules.map((rule) => (
                <div key={rule.label} className={rule.ok ? "ok" : ""}>
                  <span>{rule.ok ? "✓" : "○"}</span>
                  {rule.label}
                </div>
              ))}
            </div>

            <div style={{ marginTop: 16 }}>
              <Field
                label="Confirm new password"
                error={
                  confirm && confirm !== password
                    ? "Passwords do not match."
                    : undefined
                }
              >
                <input
                  className="input"
                  type="password"
                  value={confirm}
                  onChange={(e) => {
                    setConfirm(e.target.value);
                    setError("");
                  }}
                  autoComplete="new-password"
                  maxLength={128}
                  required
                  disabled={loading || !token}
                />
              </Field>
            </div>

            <button
              className="btn btn-primary auth-submit"
              type="submit"
              disabled={!valid || !token || loading}
            >
              {loading ? "Updating password..." : "Update password"}
              {!loading && <Icon name="arrowRight" />}
            </button>

            <div className="auth-links">
              <Link href="/login">← Back to sign in</Link>
            </div>
          </form>
        </>
      )}

      <div className="auth-note">
        Reset links are single-use and expire after 30 minutes.
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="auth-page">
      <div className="auth-panel">
        <div className="auth-brand">
          <Logo />
          <div>
            <div className="brand-name">CLOUDGUARD</div>
            <div className="brand-sub">IoT Security Console</div>
          </div>
        </div>

        <Suspense
          fallback={
            <div className="state">
              <h3>Loading reset form…</h3>
            </div>
          }
        >
          <ResetForm />
        </Suspense>
      </div>

      <aside className="auth-aside">
        <div>
          <div className="eyebrow">ACCOUNT ACCESS</div>
          <h2>Secure password recovery.</h2>
          <p>
            Your new password is validated by the authentication service.
            Existing sessions are revoked after a successful password reset.
          </p>
        </div>
        <div className="auth-footer">
          CLOUDGUARD IOT · ACCOUNT SECURITY
        </div>
      </aside>
    </div>
  );
}
