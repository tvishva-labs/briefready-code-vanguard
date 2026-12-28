import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail, Sparkles, X } from "lucide-react";
import { useAuth } from "../context/AuthContext.tsx";
import { GUEST_ANALYSIS_LIMIT } from "../data/limits.ts";

export type GuestLimitModalReason = "limit" | "test_lab_live";

interface GuestLimitModalProps {
  open: boolean;
  reason?: GuestLimitModalReason;
  onClose: () => void;
}

type ModalView = "choices" | "signin" | "signup";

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

export function GuestLimitModal({ open, reason = "limit", onClose }: GuestLimitModalProps) {
  const { signInWithEmail, createAccountWithEmail, signInWithGoogle } = useAuth();
  const [view, setView] = useState<ModalView>("choices");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"email" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const authInFlightRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setView("choices");
      setError(null);
      setBusy(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && busy === null) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const headline =
    reason === "test_lab_live"
      ? "Sign in to run Test Lab live."
      : `You've used your ${GUEST_ANALYSIS_LIMIT} free analyses. Sign in to continue.`;

  const subtitle =
    reason === "test_lab_live"
      ? "Test Lab live runs are for signed-in users only. Saved mode and self-checks stay open to guests."
      : "Your current request, results, and saved guest projects stay intact after you sign in.";

  const handleGoogle = async () => {
    if (authInFlightRef.current) return;
    setError(null);
    authInFlightRef.current = true;
    setBusy("google");
    try {
      await signInWithGoogle();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      authInFlightRef.current = false;
      setBusy(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (authInFlightRef.current) return;
    setError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }
    authInFlightRef.current = true;
    setBusy("email");
    try {
      if (view === "signin") {
        await signInWithEmail(cleanEmail, password);
      } else {
        await createAccountWithEmail(cleanEmail, password);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed. Please try again.");
    } finally {
      authInFlightRef.current = false;
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/78 px-4 py-6 backdrop-blur-md animate-card-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-limit-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && busy === null) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-3 -z-10 rounded-[2rem] blur-2xl"
          style={{
            background:
              "radial-gradient(ellipse at 50% 30%, rgba(0,245,212,0.22) 0%, rgba(37,99,255,0.14) 55%, rgba(139,92,246,0.16) 100%)",
          }}
        />
        <div className="glass-panel relative overflow-hidden rounded-3xl border border-[#00F5D4]/30 p-6 sm:p-7 shadow-[0_28px_90px_rgba(0,0,0,0.75)]">
          <button
            type="button"
            onClick={onClose}
            disabled={busy !== null}
            aria-label="Close popup"
            className="absolute right-4 top-4 rounded-full p-1.5 text-[#94A8CE] hover:bg-white/10 hover:text-white transition-colors disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex flex-col items-center text-center mb-5 pr-4 pl-4">
            <div
              className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#00F5D4]/50 bg-[#072B33]/80 shadow-[0_0_24px_rgba(0,245,212,0.25)]"
              aria-hidden="true"
            >
              <Sparkles className="h-5 w-5 text-[#00F5D4]" />
            </div>
            <h2
              id="guest-limit-modal-title"
              className="text-lg sm:text-xl font-bold tracking-tight text-white"
            >
              {headline}
            </h2>
            <p className="mt-1.5 text-xs font-light leading-relaxed text-[#B8C4E0]">
              {subtitle}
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

          {view === "choices" ? (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setError(null);
                  setView("signin");
                }}
                className="cta-mint w-full inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                Sign in
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleGoogle()}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-full border border-white/20 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white hover:bg-white/[0.12] hover:border-white/35 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy === "google" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <GoogleIcon />
                )}
                Continue with Google
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setError(null);
                  setView("signup");
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-[#00F5D4]/45 bg-[#040B1D]/80 px-5 py-2.5 text-sm font-medium text-[#5EFCE0] hover:bg-[#00F5D4]/12 hover:border-[#00F5D4] transition-colors disabled:opacity-60 cursor-pointer"
              >
                Create an account
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={onClose}
                className="w-full inline-flex items-center justify-center rounded-full px-5 py-2 text-xs font-medium text-[#94A8CE] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                Maybe later
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
              <div>
                <label htmlFor="modal-auth-email" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Email address
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F91B5]"
                    aria-hidden="true"
                  />
                  <input
                    id="modal-auth-email"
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

              <div>
                <label htmlFor="modal-auth-password" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F91B5]"
                    aria-hidden="true"
                  />
                  <input
                    id="modal-auth-password"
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

              <button
                type="submit"
                disabled={busy !== null}
                className="cta-mint w-full inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {busy === "email" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {view === "signin" ? "Sign in" : "Create an account"}
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleGoogle()}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-full border border-white/20 bg-white/[0.06] px-5 py-2 text-xs font-medium text-white hover:bg-white/[0.12] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy === "google" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <GoogleIcon />
                )}
                Continue with Google
              </button>

              <div className="flex items-center justify-between pt-1 text-xs text-[#94A8CE]">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => {
                    setError(null);
                    setView(view === "signin" ? "signup" : "signin");
                  }}
                  className="text-[#5EFCE0] hover:text-white transition-colors cursor-pointer"
                >
                  {view === "signin" ? "Create an account" : "Sign in"}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={onClose}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Maybe later
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
