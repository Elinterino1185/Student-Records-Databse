import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MailCheck,
  RefreshCw,
  Send,
} from 'lucide-react';
import { AccessRequest, CAMPUS_BANNER_URL } from '../types';
import { SchoolSeal } from './SchoolSeal';

type AuthSubView = 'login' | 'forgot' | 'register';

interface SignInGateProps {
  mode: 'signin' | 'verify_email' | 'unauthorized';
  userEmail?: string | null;
  userName?: string | null;
  accessRequest?: AccessRequest | null;
  signingIn?: boolean;
  requestSubmitting?: boolean;
  authError?: string | null;
  onClearAuthError?: () => void;
  onSignIn: () => void;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (displayName: string, email: string, password: string) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onResendVerification?: () => Promise<void>;
  onCheckVerification?: () => Promise<void>;
  onSignOut: () => void;
  onRequestAccess: () => void;
}

function formatAuthError(rawError: string): {
  message: string;
  needsEmailProvider?: boolean;
  needsAuthorizedDomain?: boolean;
} {
  const lower = rawError.toLowerCase();
  if (lower.includes('operation-not-allowed')) {
    return {
      message:
        'Email/Password sign-in is not enabled yet in Firebase Authentication.',
      needsEmailProvider: true,
    };
  }
  if (lower.includes('unauthorized-domain')) {
    return {
      message: rawError,
      needsAuthorizedDomain: true,
    };
  }
  if (
    lower.includes('invalid-credential') ||
    lower.includes('wrong-password') ||
    lower.includes('user-not-found')
  ) {
    return {
      message: 'Incorrect email or password. Try again or click Forgot password.',
    };
  }
  if (lower.includes('invalid-email')) {
    return { message: 'Please enter a valid email address.' };
  }
  if (lower.includes('email-already-in-use')) {
    return {
      message:
        'An account with this email already exists. Try signing in or use Forgot password.',
    };
  }
  if (lower.includes('weak-password')) {
    return { message: 'Password must be at least 6 characters.' };
  }
  if (lower.includes('too-many-requests')) {
    return {
      message:
        'Too many attempts from this device. Wait a minute or reset your password.',
    };
  }
  return { message: rawError };
}

export function SignInGate({
  mode,
  userEmail,
  userName,
  accessRequest,
  signingIn,
  requestSubmitting,
  authError,
  onClearAuthError,
  onSignIn,
  onEmailSignIn,
  onEmailRegister,
  onPasswordReset,
  onResendVerification,
  onCheckVerification,
  onSignOut,
  onRequestAccess,
}: SignInGateProps) {
  const [bannerFailed, setBannerFailed] = useState(false);
  const [subView, setSubView] = useState<AuthSubView>('login');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const [resetSending, setResetSending] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  const switchSubView = (next: AuthSubView) => {
    setSubView(next);
    setLocalError(null);
    setResetSentTo(null);
    setPassword('');
    setConfirmPassword('');
    onClearAuthError?.();
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim() || !password) {
      setLocalError('Enter both your email address and password.');
      return;
    }
    try {
      await onEmailSignIn(email, password);
    } catch {
      // handled via authError prop
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearAuthError?.();
    if (!fullName.trim()) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }
    try {
      await onEmailRegister(fullName, email, password);
    } catch {
      // handled via authError prop
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSentTo(null);
    onClearAuthError?.();

    const targetEmail = email.trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setLocalError('Enter the email address associated with your account.');
      return;
    }

    setResetSending(true);
    try {
      await onPasswordReset(targetEmail);
      setResetSentTo(targetEmail);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to send password reset email.';
      setLocalError(formatAuthError(msg).message);
    } finally {
      setResetSending(false);
    }
  };

  const handleResendVerifyClick = async () => {
    if (!onResendVerification) return;
    setVerifyBusy(true);
    setVerifyFeedback(null);
    try {
      await onResendVerification();
      setVerifyFeedback(`Verification email re-sent to ${userEmail}. Check your inbox and spam folder.`);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Unable to resend verification email.'
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCheckVerifyClick = async () => {
    if (!onCheckVerification) return;
    setVerifyBusy(true);
    setVerifyFeedback(null);
    try {
      await onCheckVerification();
      setVerifyFeedback(
        'Email is still awaiting verification. Open the link sent to your inbox first, then click again.'
      );
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Could not refresh verification status.'
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  const activeErrorRaw = localError || authError || '';
  const activeError = activeErrorRaw ? formatAuthError(activeErrorRaw) : null;

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm bg-[#0e1722] text-white placeholder-slate-500 border border-[#2f455c] rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-400 transition-colors';

  return (
    <div className="min-h-screen bg-[#111d2a] grid lg:grid-cols-12 items-stretch">
      {/* Left Institutional Panel */}
      <div className="lg:col-span-7 relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#0b1521] text-white">
        {!bannerFailed ? (
          <img
            src={CAMPUS_BANNER_URL}
            alt="Tinawagan National High School campus courtyard"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-85"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0a131d] via-[#12263a] to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a131d]/95 via-[#0a131d]/65 to-[#0a131d]/40" />

        <div className="relative z-10 p-10 flex items-center gap-3.5">
          <SchoolSeal size="md" className="ring-1 ring-white/25" />
          <div>
            <p className="font-display font-semibold text-base tracking-tight text-white">
              Tinawagan National High School
            </p>
            <p className="text-xs text-slate-200">
              Office of the School Registrar · Tigaon, Camarines Sur
            </p>
          </div>
        </div>

        <div className="relative z-10 p-10 max-w-xl">
          <h1 className="font-display text-4xl font-semibold tracking-tight leading-tight text-balance text-white mb-4">
            Permanent Scholastic Records Archive
          </h1>
          <p className="text-base text-slate-200 leading-relaxed mb-8">
            Centralized repository for learner permanent tenure data, bulk PDF, folder, Excel and CSV ingestion, fast archive lookup, and official printable certification reports.
          </p>
          <div className="grid grid-cols-3 gap-6 border-t border-white/20 pt-6 text-sm">
            <div>
              <p className="font-semibold text-white">Batch Import</p>
              <p className="text-slate-300 text-xs mt-1">PDF, folders, Excel &amp; CSV auto-fill</p>
            </div>
            <div>
              <p className="font-semibold text-white">Instant Lookup</p>
              <p className="text-slate-300 text-xs mt-1">Search by LRN, name or section</p>
            </div>
            <div>
              <p className="font-semibold text-white">Print Ready</p>
              <p className="text-slate-300 text-xs mt-1">DepEd-aligned forms &amp; lists</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-in / Forgot Password / Access Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center items-center p-8 sm:p-12 bg-[#162434]">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-3 mb-7 lg:mb-8">
            <SchoolSeal size="lg" className="border border-[#25374a]" />
            <div className="lg:hidden">
              <p className="font-display font-semibold text-base text-slate-100 leading-snug">
                Tinawagan National High School
              </p>
              <p className="text-xs text-slate-400">Office of the School Registrar</p>
            </div>
          </div>

          {mode === 'signin' && subView === 'login' && (
            <>
              <h2 className="font-display text-2xl font-semibold text-slate-100 tracking-tight mb-1.5">
                Registrar Sign In
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed mb-6">
                Sign in with your school email and password or authorized Google account.
              </p>

              {activeError && (
                <div className="mb-5 p-3.5 rounded-md border border-rose-500/40 bg-rose-950/60 flex items-start gap-2.5 text-sm text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <p>{activeError.message}</p>
                    {activeError.needsEmailProvider && (
                      <p className="text-xs text-rose-300 leading-relaxed">
                        Open{' '}
                        <a
                          href="https://console.firebase.google.com/project/manifest-classifier-43zd3/authentication/providers"
                          target="_blank"
                          rel="noreferrer"
                          className="underline font-semibold"
                        >
                          Firebase Sign-in Providers
                        </a>
                        , click <strong>Add new provider</strong> → <strong>Email/Password</strong>, toggle <strong>Enable</strong>, and click <strong>Save</strong>.
                      </p>
                    )}
                    {activeError.needsAuthorizedDomain && (
                      <p className="text-xs text-rose-300 leading-relaxed">
                        Open{' '}
                        <a
                          href="https://console.firebase.google.com/project/manifest-classifier-43zd3/authentication/settings"
                          target="_blank"
                          rel="noreferrer"
                          className="underline font-semibold"
                        >
                          Firebase Authentication Settings
                        </a>
                        , go to <strong>Authorized domains</strong>, and add{' '}
                        <code className="font-mono bg-rose-500/20 px-1 rounded">
                          {typeof window !== 'undefined' ? window.location.hostname : 'localhost'}
                        </code>
                        .
                      </p>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-medium text-slate-300 mb-1">
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="registrar@deped.gov.ph"
                    className={inputClass}
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchSubView('forgot')}
                      className="text-xs font-medium text-cyan-300 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className={`${inputClass} pr-10`}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-300 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-school-900 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {signingIn ? 'Signing in...' : 'Sign In'}
                </button>
              </form>

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center" aria-hidden="true">
                  <div className="w-full border-t border-[#25374a]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-[#162434] px-3 text-slate-400">or</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-200 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-school-900 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Continue with Google
              </button>

              <p className="mt-5 text-xs text-center text-slate-400">
                New staff member?{' '}
                <button
                  type="button"
                  onClick={() => switchSubView('register')}
                  className="font-semibold text-cyan-300 hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </p>

              <p className="mt-5 text-xs text-slate-400 leading-relaxed border-t border-[#25374a] pt-4">
                Student records are protected under school data privacy controls. Only the Head Registrar and approved staff members may view or modify learner records.
              </p>
            </>
          )}

          {mode === 'signin' && subView === 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => switchSubView('login')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 mb-5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </button>

              <div className="flex items-center gap-2.5 mb-2">
                <KeyRound className="w-5 h-5 text-cyan-300 shrink-0" />
                <h2 className="font-display text-2xl font-semibold text-slate-100 tracking-tight">
                  Reset Password
                </h2>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed mb-6">
                Enter your registered email address and we will send a password reset link.
              </p>

              {activeError && (
                <div className="mb-5 p-3.5 rounded-md border border-rose-500/40 bg-rose-950/60 flex items-start gap-2.5 text-sm text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{activeError.message}</span>
                </div>
              )}

              {resetSentTo ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-md border border-emerald-500/35 bg-emerald-950/40 text-emerald-200 text-sm flex items-start gap-3">
                    <MailCheck className="w-5 h-5 shrink-0 mt-0.5 text-emerald-400" />
                    <div>
                      <p className="font-semibold">Reset link sent</p>
                      <p className="text-xs text-emerald-300 mt-1 leading-relaxed">
                        A password reset link was sent to <strong>{resetSentTo}</strong>. Check your inbox (and spam folder), follow the link to choose a new password, then sign in below.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchSubView('login')}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] transition-colors cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="reset-email" className="block text-xs font-medium text-slate-300 mb-1">
                      Registered Email Address
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="registrar@deped.gov.ph"
                      className={inputClass}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={resetSending}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {resetSending ? 'Sending Reset Link...' : 'Send Reset Link'}
                  </button>
                </form>
              )}
            </>
          )}

          {mode === 'signin' && subView === 'register' && (
            <>
              <button
                type="button"
                onClick={() => switchSubView('login')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 mb-5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </button>

              <h2 className="font-display text-2xl font-semibold text-slate-100 tracking-tight mb-1.5">
                Create Staff Account
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed mb-6">
                Register an account to request access from the Tinawagan NHS Head Registrar.
              </p>

              {activeError && (
                <div className="mb-5 p-3.5 rounded-md border border-rose-500/40 bg-rose-950/60 flex items-start gap-2.5 text-sm text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <p>{activeError.message}</p>
                    {activeError.needsEmailProvider && (
                      <p className="text-xs text-rose-300 leading-relaxed">
                        Enable <strong>Email/Password</strong> in{' '}
                        <a
                          href="https://console.firebase.google.com/project/manifest-classifier-43zd3/authentication/providers"
                          target="_blank"
                          rel="noreferrer"
                          className="underline font-semibold"
                        >
                          Firebase Sign-in Providers
                        </a>{' '}
                        first.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-slate-300 mb-1">
                    Full Name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Maria Santos"
                    className={inputClass}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-300 mb-1">
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@deped.gov.ph"
                    className={inputClass}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="reg-password" className="block text-xs font-medium text-slate-300 mb-1">
                    Password (min. 6 characters)
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Choose a password"
                      className={`${inputClass} pr-10`}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-300 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-confirm" className="block text-xs font-medium text-slate-300 mb-1">
                    Confirm Password
                  </label>
                  <input
                    id="reg-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className={inputClass}
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] transition-colors disabled:opacity-60 cursor-pointer mt-1"
                >
                  {signingIn ? 'Creating Account...' : 'Create Account'}
                </button>
              </form>
            </>
          )}

          {mode === 'verify_email' && (
            <>
              <h2 className="font-display text-2xl font-semibold text-slate-100 tracking-tight mb-2">
                Verify Your Email
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed mb-5">
                Signed in as <span className="font-medium text-slate-100">{userName || userEmail}</span> ({userEmail}). Before accessing school records, verify your email address via the link sent to your inbox.
              </p>

              {activeError && (
                <div className="mb-4 p-3.5 rounded-md border border-rose-500/40 bg-rose-950/60 flex items-start gap-2.5 text-sm text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{activeError.message}</span>
                </div>
              )}

              {verifyFeedback && (
                <div className="mb-4 p-3.5 rounded-md border border-cyan-500/35 bg-cyan-500/10 text-xs text-cyan-300 leading-relaxed">
                  {verifyFeedback}
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={handleCheckVerifyClick}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${verifyBusy ? 'animate-spin' : ''}`} />
                  I&apos;ve Verified My Email
                </button>
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={handleResendVerifyClick}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-300 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Resend Verification Email
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </>
          )}

          {mode === 'unauthorized' && (
            <>
              <h2 className="font-display text-2xl font-semibold text-slate-100 tracking-tight mb-2">
                Access Approval Required
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed mb-5">
                Signed in as <span className="font-medium text-slate-100">{userName || userEmail}</span> ({userEmail}). Your account has not yet been authorized to access Tinawagan National High School student records.
              </p>

              {authError && (
                <div className="mb-5 p-3.5 rounded-md border border-rose-500/40 bg-rose-950/60 flex items-start gap-2.5 text-sm text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              {accessRequest?.status === 'pending' ? (
                <div className="p-4 rounded-md border border-amber-500/35 bg-amber-950/40 text-amber-200 text-sm mb-6 flex items-start gap-3">
                  <Clock className="w-5 h-5 shrink-0 mt-0.5 text-amber-300" />
                  <div>
                    <p className="font-semibold">Request pending approval</p>
                    <p className="text-amber-300 mt-1 text-xs leading-relaxed">
                      The Head Registrar can approve your request from Settings → Staff Access. Sign out and back in once approved.
                    </p>
                  </div>
                </div>
              ) : accessRequest?.status === 'declined' ? (
                <div className="p-4 rounded-md border border-rose-500/40 bg-rose-950/60 text-rose-200 text-sm mb-6 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-300" />
                  <div>
                    <p className="font-semibold">Access request declined</p>
                    <p className="text-rose-200 mt-1 text-xs leading-relaxed">
                      Contact the Tinawagan NHS Head Registrar if you believe this is an error.
                    </p>
                  </div>
                </div>
              ) : accessRequest?.status === 'approved' ? (
                <div className="p-4 rounded-md border border-emerald-500/35 bg-emerald-950/40 text-emerald-200 text-sm mb-6 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-400" />
                  <p className="text-xs leading-relaxed">
                    Your access appears approved. Please refresh the page to enter the database.
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onRequestAccess}
                  disabled={requestSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0e7c8f] rounded-md hover:bg-[#1293a8] transition-colors mb-4 disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {requestSubmitting ? 'Submitting Request...' : 'Request Registrar Access'}
                </button>
              )}

              <button
                type="button"
                onClick={onSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-300 bg-[#162434] border border-[#2f455c] rounded-md hover:bg-[#111d2a] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
