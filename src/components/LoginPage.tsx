import { useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
} from "lucide-react";
import { LoginBackdrop } from "./LoginBackdrop.tsx";
import { useAuth } from "../context/AuthContext.tsx";

type FormView = "signin" | "signup" | "reset";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function LoginPage() {
  const {
    signInWithEmail,
    createAccountWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    enterGuestMode,
  } = useAuth();

  const [view, setView] = useState<FormView>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"email" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const authInFlightRef = useRef(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (authInFlightRef.current) return;
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Please enter your email address.");
      return;
    }

    if (view !== "reset" && !password) {
      setError("Please enter your password.");
      return;
    }

    authInFlightRef.current = true;
    setBusy("email");
    try {
      if (view === "signin") {
        await signInWithEmail(cleanEmail, password);
      } else if (view === "signup") {
        await createAccountWithEmail(cleanEmail, password);
      } else {
        await sendPasswordReset(cleanEmail);
        setNotice("Password reset email sent. Check your inbox (and spam folder).");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed. Please try again.");
    } finally {
      authInFlightRef.current = false;
      setBusy(null);
    }
  };

  const handleGoogle = async () => {
    if (authInFlightRef.current) return;
    setError(null);
    setNotice(null);
    authInFlightRef.current = true;
    setBusy("google");
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      authInFlightRef.current = false;
      setBusy(null);
    }
  };

  const switchView = (next: FormView) => {
    setView(next);
    setError(null);
    setNotice(null);
  };

  return (
    <div className="briefready-canvas relative min-h-screen flex items-center justify-center px-4 py-12 text-[#F4F7FF] overflow-hidden">
      <LoginBackdrop />

      <main className="relative z-10 w-full max-w-md animate-card-in">
        {/* Subtle ambient cyan/violet halo behind the login card */}
        <div
          aria-hidden="true"
          className="login-card-halo pointer-events-none absolute -inset-4 -z-10 rounded-[2rem] blur-2xl"
          style={{
            background:
              "radial-gradient(ellipse at 35% 30%, rgba(0, 245, 212, 0.2) 0%, rgba(37, 99, 255, 0.14) 48%, rgba(139, 92, 246, 0.16) 78%, transparent 100%)",
          }}
        />
        {/* Faint animated outer border shimmer */}
        <div className="relative rounded-3xl p-[1px]">
          <div
            aria-hidden="true"
            className="login-border-aura pointer-events-none absolute inset-0 rounded-3xl opacity-60"
          />
          <div className="glass-panel relative overflow-hidden rounded-3xl border border-[#00F5D4]/25 p-7 sm:p-8 shadow-[0_28px_90px_rgba(0,0,0,0.72),0_0_56px_rgba(0,245,212,0.1)]">
            {/* Gentle top glass reflection */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#7CFFE9]/45 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 left-1/2 h-40 w-[130%] -translate-x-1/2 rounded-full bg-gradient-to-b from-white/[0.045] to-transparent blur-2xl"
            />
          {/* Logo & tagline */}
          <div className="flex flex-col items-center text-center mb-7">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#00F5D4]/60 bg-gradient-to-br from-[#072B33] to-[#0A1436] shadow-[0_0_28px_rgba(0,245,212,0.34)] mb-3.5"
              aria-hidden="true"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <rect x="4" y="5" width="16" height="3.2" rx="1.6" fill="#7CFFE9" />
                <rect x="4" y="10.4" width="12" height="3.2" rx="1.6" fill="#00F5D4" />
                <rect x="4" y="15.8" width="7.5" height="3.2" rx="1.6" fill="#2563FF" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">BriefReady</h1>
            <p className="mt-1 text-xs font-light text-[#B8C4E0]">
              Don&apos;t guess the client&apos;s needs. Clarify them.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-[#F43F5E]/50 bg-[#F43F5E]/12 px-3.5 py-2.5 text-xs text-[#FECDD3]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FB7185]" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-xl border border-[#4ADE80]/45 bg-[#4ADE80]/12 px-3.5 py-2.5 text-xs text-[#BBF7D0]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4ADE80]" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F91B5]"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy !== null}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-white/15 bg-[#050C1E]/90 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#6B7DA3] focus:border-[#00F5D4]/75 focus:outline-none focus:ring-2 focus:ring-[#00F5D4]/20 disabled:opacity-50"
                />
              </div>
            </div>

            {view !== "reset" && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="text-xs font-medium text-[#CBD5E1]">
                    Password
                  </label>
                  {view === "signin" && (
                    <button
                      type="button"
                      onClick={() => switchView("reset")}
                      className="text-xs text-[#5EFCE0] hover:text-white transition-colors cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F91B5]"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={view === "signup" ? "new-password" : "current-password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy !== null}
                    placeholder={view === "signup" ? "At least 6 characters" : "Enter your password"}
                    className="w-full rounded-xl border border-white/15 bg-[#050C1E]/90 pl-10 pr-11 py-2.5 text-sm text-white placeholder:text-[#6B7DA3] focus:border-[#00F5D4]/75 focus:outline-none focus:ring-2 focus:ring-[#00F5D4]/20 disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7F91B5] hover:text-white p-1 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* 1. Primary neon button */}
            <button
              type="submit"
              disabled={busy !== null}
              className="cta-mint w-full inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {busy === "email" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {view === "signin"
                ? "Sign in to BriefReady"
                : view === "signup"
                  ? "Create account"
                  : "Send reset email"}
            </button>
          </form>

          {view !== "reset" && (
            <div className="mt-3.5 space-y-3.5">
              {/* 2. Continue with Google */}
              <button
                type="button"
                onClick={() => void handleGoogle()}
                disabled={busy !== null}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-full border border-white/20 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white transition-all hover:bg-white/[0.12] hover:border-white/35 focus:outline-none focus:ring-2 focus:ring-[#00F5D4]/30 disabled:opacity-60 cursor-pointer"
              >
                {busy === "google" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <GoogleIcon />
                )}
                Continue with Google
              </button>

              {/* 3. OR divider */}
              <div className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-widest text-[#7F91B5]">
                <span className="h-px flex-1 bg-white/12" aria-hidden="true" />
                <span>OR</span>
                <span className="h-px flex-1 bg-white/12" aria-hidden="true" />
              </div>

              {/* 4. Continue without an account (Hackathon Judge Access) */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={enterGuestMode}
                  disabled={busy !== null}
                  className="group w-full inline-flex items-center justify-center gap-2 rounded-full border border-[#00F5D4]/60 bg-[#040B1D]/75 px-5 py-2.5 text-sm font-medium text-white transition-all duration-200 hover:border-[#00F5D4] hover:bg-[#00F5D4]/10 hover:shadow-[0_0_24px_rgba(0,245,212,0.28)] active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-[#00F5D4]/40 disabled:opacity-50 cursor-pointer"
                >
                  <span>Continue without an account</span>
                  <ArrowRight
                    className="h-4 w-4 text-[#00F5D4] transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
                <p className="text-center text-[11px] text-[#94A8CE]">
                  Just exploring? Jump straight into BriefReady. No sign-up required.
                </p>
              </div>

              {/* 5. New to BriefReady? Create an account */}
              <p className="pt-1 text-center text-xs text-[#94A8CE]">
                {view === "signin" ? (
                  <>
                    New to BriefReady?{" "}
                    <button
                      type="button"
                      onClick={() => switchView("signup")}
                      className="font-medium text-[#5EFCE0] hover:text-white transition-colors cursor-pointer"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => switchView("signin")}
                      className="font-medium text-[#5EFCE0] hover:text-white transition-colors cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </p>
            </div>
          )}

          {view === "reset" && (
            <p className="mt-4 text-center text-xs text-[#94A8CE]">
              <button
                type="button"
                onClick={() => switchView("signin")}
                className="font-medium text-[#5EFCE0] hover:text-white transition-colors cursor-pointer"
              >
                Back to sign in
              </button>
            </p>
          )}
          </div>
        </div>

        <p className="mt-4 text-center text-[11px] text-[#7F91B5]">
          Sign-in is optional. Only projects you explicitly save are stored on the server.
        </p>
      </main>
    </div>
  );
}
