"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Field } from "@/components/ui";
import { apiFetch } from "@/lib/api/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const normalizedEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Enter a valid work email address.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      await apiFetch("/auth/forgot-password", {
        method: "POST",
        body: { email: normalizedEmail },
      });
      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to process your request. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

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

        <div className="auth-form">
          <h1>Reset password</h1>
          <p className="lead">
            Enter the email address associated with your account.
          </p>

          {sent ? (
            <>
              <div className="notice info" role="status">
                <strong>Check your inbox.</strong> If an account exists for
                that email, a password reset link will be sent. The link
                expires in 30 minutes.
              </div>
              <div style={{ marginTop: 20, display: "flex", gap: 8 }}>
                <Link href="/login" className="btn btn-primary">
                  Back to sign in <Icon name="arrowRight" />
                </Link>
              </div>
            </>
          ) : (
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

              <Field label="Work email" error={error}>
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  placeholder="name@company.com"
                  autoComplete="username"
                  maxLength={150}
                  required
                  disabled={loading}
                />
              </Field>

              <button
                className="btn btn-primary auth-submit"
                type="submit"
                disabled={loading}
              >
                {loading ? "Sending request..." : "Request reset"}
                {!loading && <Icon name="arrowRight" />}
              </button>

              <div className="auth-links">
                <Link href="/login">← Back to sign in</Link>
              </div>
            </form>
          )}

          <div className="auth-note">
            Password recovery links are securely generated and delivered by
            CloudGuard.
          </div>
        </div>
      </div>

      <aside className="auth-aside">
        <div>
          <div className="eyebrow">ACCOUNT ACCESS</div>
          <h2>Secure account recovery.</h2>
          <p>
            Password reset requests are validated and processed by the
            authentication service. Reset links expire automatically and can
            only be used once.
          </p>
        </div>
        <div className="auth-footer">
          CLOUDGUARD IOT · ACCOUNT SECURITY
        </div>
      </aside>
    </div>
  );
}
