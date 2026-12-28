import { useState } from 'react';
import { LogOut, Send, Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import { AccessRequest, CAMPUS_BANNER_URL } from '../types';
import { SchoolSeal } from './SchoolSeal';

interface SignInGateProps {
  mode: 'signin' | 'unauthorized';
  userEmail?: string | null;
  userName?: string | null;
  accessRequest?: AccessRequest | null;
  signingIn?: boolean;
  requestSubmitting?: boolean;
  authError?: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onRequestAccess: () => void;
}

export function SignInGate({
  mode,
  userEmail,
  userName,
  accessRequest,
  signingIn,
  requestSubmitting,
  authError,
  onSignIn,
  onSignOut,
  onRequestAccess,
}: SignInGateProps) {
  const [bannerFailed, setBannerFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12 items-stretch">
      {/* Left Institutional Panel */}
      <div className="lg:col-span-7 relative hidden lg:flex flex-col justify-between overflow-hidden bg-school-950 text-white">
        {!bannerFailed ? (
          <img
            src={CAMPUS_BANNER_URL}
            alt="Tinawagan National High School campus courtyard"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-85"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-school-950 via-school-900 to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-school-950/95 via-school-950/55 to-school-950/35" />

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
            Centralized repository for learner permanent tenure data, bulk Excel and CSV ingestion, fast archive lookup, and official printable certification reports.
          </p>
          <div className="grid grid-cols-3 gap-6 border-t border-white/20 pt-6 text-sm">
            <div>
              <p className="font-semibold text-white">Batch Import</p>
              <p className="text-slate-300 text-xs mt-1">CSV, TSV &amp; Excel auto-mapping</p>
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

      {/* Right Sign-in / Access Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center items-center p-8 sm:p-12 bg-white">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-3 mb-8 lg:mb-10">
            <SchoolSeal size="lg" className="border border-slate-200" />
            <div className="lg:hidden">
              <p className="font-display font-semibold text-base text-slate-900 leading-snug">
                Tinawagan National High School
              </p>
              <p className="text-xs text-slate-500">Office of the School Registrar</p>
            </div>
          </div>

          {mode === 'signin' ? (
            <>
              <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight mb-2">
                Registrar Sign In
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-8">
                Sign in with your authorized Google account to access, import, edit, and print student permanent scholastic records.
              </p>

              {authError && (
                <div className="mb-5 p-3.5 rounded-md border border-red-200 bg-red-50 flex items-start gap-2.5 text-sm text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <p>{authError}</p>
                    {authError.includes('unauthorized-domain') && (
                      <p className="text-xs text-red-700 leading-relaxed">
                        To authorize this desktop app, open{' '}
                        <a
                          href="https://console.firebase.google.com/project/manifest-classifier-43zd3/authentication/settings"
                          target="_blank"
                          rel="noreferrer"
                          className="underline font-semibold"
                        >
                          Firebase Authentication Settings
                        </a>
                        , go to <strong>Authorized domains</strong>, and add{' '}
                        <code className="font-mono bg-red-100 px-1 rounded">
                          {typeof window !== 'undefined' ? window.location.hostname : 'localhost'}
                        </code>
                        .
                      </p>
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-school-900 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                {signingIn ? 'Signing in...' : 'Continue with Google'}
              </button>

              <p className="mt-6 text-xs text-slate-500 leading-relaxed border-t border-slate-200 pt-5">
                Student records are protected under school data privacy controls. Only the Head Registrar and approved staff members may view or modify learner records.
              </p>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight mb-2">
                Access Approval Required
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-5">
                Signed in as <span className="font-medium text-slate-900">{userName || userEmail}</span> ({userEmail}). Your account has not yet been authorized to access Tinawagan National High School student records.
              </p>

              {authError && (
                <div className="mb-5 p-3.5 rounded-md border border-red-200 bg-red-50 flex items-start gap-2.5 text-sm text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              {accessRequest?.status === 'pending' ? (
                <div className="p-4 rounded-md border border-amber-200 bg-amber-50 text-amber-900 text-sm mb-6 flex items-start gap-3">
                  <Clock className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
                  <div>
                    <p className="font-semibold">Request pending approval</p>
                    <p className="text-amber-800 mt-1 text-xs leading-relaxed">
                      The Head Registrar can approve your request from the School Info &amp; Staff page. Sign out and back in once approved.
                    </p>
                  </div>
                </div>
              ) : accessRequest?.status === 'declined' ? (
                <div className="p-4 rounded-md border border-red-200 bg-red-50 text-red-900 text-sm mb-6 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
                  <div>
                    <p className="font-semibold">Access request declined</p>
                    <p className="text-red-800 mt-1 text-xs leading-relaxed">
                      Contact the Tinawagan NHS Head Registrar if you believe this is an error.
                    </p>
                  </div>
                </div>
              ) : accessRequest?.status === 'approved' ? (
                <div className="p-4 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900 text-sm mb-6 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
                  <p className="text-xs leading-relaxed">
                    Your access appears approved. Please refresh the page to enter the database.
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onRequestAccess}
                  disabled={requestSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-school-900 rounded-md hover:bg-school-800 transition-colors mb-4 disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {requestSubmitting ? 'Submitting Request...' : 'Request Registrar Access'}
                </button>
              )}

              <button
                type="button"
                onClick={onSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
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
