import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { trackEvent } from "@/lib/analytics";
import { Eye, EyeOff, AlertCircle, ArrowRight, LogIn, Mail, Lock, RefreshCw, ShieldAlert, Clock } from "lucide-react";

const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const LOGIN_LOCKOUT_STORAGE_KEY = "learnmyway_login_lockout_v1";

interface LoginLockoutState {
  failedAttempts: number;
  lockedUntil: number | null;
}

function readLockoutState(): LoginLockoutState {
  if (typeof window === "undefined") {
    return { failedAttempts: 0, lockedUntil: null };
  }
  try {
    const raw = localStorage.getItem(LOGIN_LOCKOUT_STORAGE_KEY);
    if (!raw) return { failedAttempts: 0, lockedUntil: null };
    const parsed = JSON.parse(raw) as Partial<LoginLockoutState>;
    const lockedUntil = typeof parsed.lockedUntil === "number" ? parsed.lockedUntil : null;
    if (lockedUntil && lockedUntil <= Date.now()) {
      // Lockout expired — reset cleanly so the next 5-attempt sequence begins fresh
      localStorage.removeItem(LOGIN_LOCKOUT_STORAGE_KEY);
      return { failedAttempts: 0, lockedUntil: null };
    }
    return {
      failedAttempts: typeof parsed.failedAttempts === "number" ? parsed.failedAttempts : 0,
      lockedUntil,
    };
  } catch {
    return { failedAttempts: 0, lockedUntil: null };
  }
}

function saveLockoutState(state: LoginLockoutState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOGIN_LOCKOUT_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function clearLockoutState(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LOGIN_LOCKOUT_STORAGE_KEY);
  } catch {}
}

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function isNetworkAuthError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed")
  );
}

function formatLoginError(message: string): string {
  const lower = message.toLowerCase();
  if (isNetworkAuthError(message)) {
    return "Cannot reach the authentication server right now. Please check your internet connection or verify that the Supabase project is active.";
  }
  if (lower.includes("invalid login credentials")) {
    return "Invalid email or password.";
  }
  if (lower.includes("email not confirmed")) {
    return "Your email has not been verified yet. Please check your inbox for the confirmation link.";
  }
  return message;
}

export default function Login() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [unconfirmedEmail, setUnconfirmedEmail] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState("");

  // 5-attempt / 5-minute lockout sequence state (persisted across refreshes)
  const [lockoutState, setLockoutState] = useState<LoginLockoutState>(readLockoutState);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const initial = readLockoutState();
    return initial.lockedUntil ? Math.max(0, Math.ceil((initial.lockedUntil - Date.now()) / 1000)) : 0;
  });

  const isLocked = remainingSeconds > 0;

  // Safely redirect if already logged in (via effect, not during render)
  useEffect(() => {
    if (user) {
      setLocation("/dashboard");
    }
  }, [user, setLocation]);

  // Live 1-second countdown while sign-in is locked
  useEffect(() => {
    if (!lockoutState.lockedUntil) {
      setRemainingSeconds(0);
      return;
    }

    const updateTimer = () => {
      const diffSec = Math.ceil((lockoutState.lockedUntil! - Date.now()) / 1000);
      if (diffSec <= 0) {
        // Lockout finished — unlock and start a fresh 5-attempt sequence
        clearLockoutState();
        setLockoutState({ failedAttempts: 0, lockedUntil: null });
        setRemainingSeconds(0);
        setErrorMessage("");
      } else {
        setRemainingSeconds(diffSec);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [lockoutState.lockedUntil]);

  if (user) {
    return null;
  }

  const recordFailedAttempt = (baseMessage: string) => {
    const current = readLockoutState();
    const nextAttempts = current.failedAttempts + 1;

    if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
      const lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
      // Reset failedAttempts to 0 so after the 5-minute lock expires, the next 5-attempt cycle starts cleanly
      const nextState: LoginLockoutState = { failedAttempts: 0, lockedUntil };
      saveLockoutState(nextState);
      setLockoutState(nextState);
      setRemainingSeconds(Math.ceil(LOCKOUT_DURATION_MS / 1000));
      setErrorMessage("");
    } else {
      const remainingTries = MAX_LOGIN_ATTEMPTS - nextAttempts;
      const nextState: LoginLockoutState = { failedAttempts: nextAttempts, lockedUntil: null };
      saveLockoutState(nextState);
      setLockoutState(nextState);
      setErrorMessage(
        `${baseMessage} ${remainingTries} ${remainingTries === 1 ? "attempt" : "attempts"} remaining before a 5-minute lockout.`
      );
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    // Prevent submission while locked out
    const latestState = readLockoutState();
    if (latestState.lockedUntil && latestState.lockedUntil > Date.now()) {
      setLockoutState(latestState);
      setRemainingSeconds(Math.ceil((latestState.lockedUntil - Date.now()) / 1000));
      return;
    }

    setErrorMessage("");
    setUnconfirmedEmail(false);
    setResendMessage("");

    if (!email.trim()) {
      setErrorMessage("Please enter your email address.");
      return;
    }
    if (!password) {
      setErrorMessage("Please enter your password.");
      return;
    }

    setLoading(true);

    try {
      const trimmedEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("email not confirmed")) {
          setUnconfirmedEmail(true);
          setErrorMessage(formatLoginError(error.message));
        } else if (isNetworkAuthError(error.message)) {
          setErrorMessage(formatLoginError(error.message));
        } else {
          // Wrong credentials — count toward the 5-attempt lockout sequence
          recordFailedAttempt(formatLoginError(error.message));
        }
        setLoading(false);
        return;
      }

      if (data.session) {
        clearLockoutState();
        setLockoutState({ failedAttempts: 0, lockedUntil: null });
        setRemainingSeconds(0);
        trackEvent("user_login", {
          user_id: data.user?.id || null,
          user_name: data.user?.user_metadata?.full_name || trimmedEmail.split("@")[0],
          page_path: "/login",
        });
        setLocation("/dashboard");
      }
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : "Unable to sign in. Please try again.";
      setErrorMessage(formatLoginError(rawMsg));
    } finally {
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (resending || !email.trim()) return;
    setResending(true);
    setResendMessage("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim().toLowerCase(),
        options: {
          emailRedirectTo: `${window.location.origin}/dashboard`,
        },
      });
      if (error) {
        setResendMessage(formatLoginError(error.message));
      } else {
        setResendMessage("Confirmation email resent! Please check your inbox and spam folder.");
      }
    } catch (err: unknown) {
      setResendMessage(
        formatLoginError(err instanceof Error ? err.message : "Failed to resend confirmation email.")
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-6 md:p-8 shadow-2xl space-y-6">
          <div className="text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-violet-500/20 border border-violet-500/30 text-violet-300 mb-3">
              <LogIn className="w-6 h-6" />
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white">Student Log In</h1>
            <p className="text-slate-400 text-sm mt-1">
              Sign in to your LearnMyWay dashboard
            </p>
          </div>

          {isLocked && (
            <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-sm space-y-2 animate-in fade-in duration-200">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
                <div className="space-y-1">
                  <p className="font-bold text-amber-100">Sign-In Temporarily Locked</p>
                  <p className="text-xs text-amber-200/90 leading-relaxed">
                    You entered incorrect credentials {MAX_LOGIN_ATTEMPTS} times in a row. Please wait before trying again.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-black/30 border border-amber-500/25 font-mono text-base font-bold text-amber-300">
                <Clock className="w-4 h-4" />
                <span>Try again in {formatCountdown(remainingSeconds)}</span>
              </div>
            </div>
          )}

          {!isLocked && errorMessage && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              {unconfirmedEmail && (
                <div className="pl-7 space-y-1.5">
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={resending}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-xs font-semibold text-red-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resending ? "animate-spin" : ""}`} />
                    {resending ? "Resending..." : "Resend verification email"}
                  </button>
                  {resendMessage && (
                    <p className="text-xs text-emerald-300">{resendMessage}</p>
                  )}
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            {/* Email Address */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="email"
                  required
                  disabled={isLocked || loading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full bg-white/5 border border-white/15 rounded-xl pl-10 pr-4 py-2.5 text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/60 focus:border-violet-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-violet-400 hover:text-violet-300 transition-colors"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  disabled={isLocked || loading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full bg-white/5 border border-white/15 rounded-xl pl-10 pr-10 py-2.5 text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/60 focus:border-violet-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer disabled:opacity-40"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading || isLocked}
              className="w-full py-3 rounded-xl font-bold text-sm tracking-wide bg-gradient-to-r from-violet-500 to-indigo-500 hover:from-violet-400 hover:to-indigo-400 text-white shadow-lg shadow-violet-500/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 mt-2"
            >
              {isLocked ? (
                <>
                  <Clock className="w-4 h-4" />
                  <span>Locked ({formatCountdown(remainingSeconds)})</span>
                </>
              ) : loading ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  Signing in...
                </span>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="pt-2 text-center text-xs text-slate-400 border-t border-white/10 space-y-2">
            <p>
              Don't have an account yet?{" "}
              <Link href="/register" className="text-violet-400 hover:text-violet-300 font-semibold underline">
                Sign up
              </Link>
            </p>
            <p>
              Just browsing?{" "}
              <Link href="/" className="text-slate-400 hover:text-white underline">
                Continue as guest
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
