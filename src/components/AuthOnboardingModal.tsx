import { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, MailCheck, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { createOrUpdateProfile } from '../services/foodloopService';
import type { UserRole } from '../types';

type AuthView = 'signin' | 'register' | 'reset';

export function AuthOnboardingModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    user,
    isEmailVerified,
    profile,
    setProfile,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshUserVerification,
    signOutUser,
    showToast,
  } = useApp();

  const [authView, setAuthView] = useState<AuthView>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('donor');
  const [organization, setOrganization] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [dietaryPref, setDietaryPref] = useState<'all' | 'veg' | 'non-veg'>('all');

  const [saving, setSaving] = useState(false);
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setRole(profile.role);
      setOrganization(profile.organization || '');
      setPhone(profile.phone || '');
      setCity(profile.city || '');
      setDietaryPref(profile.dietaryPref || 'all');
    } else if (user) {
      setDisplayName((prev) => prev || user.displayName || '');
    }
  }, [user, profile]);

  useEffect(() => {
    if (authModalOpen) {
      setAuthError(null);
      setAuthSuccess(null);
      setProfileError(null);
    }
  }, [authModalOpen, authView]);

  if (!authModalOpen) return null;

  const handleGoogle = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    setSigningInGoogle(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setAuthError('Please enter a valid email address.');
      return;
    }

    if (authView === 'reset') {
      setSubmittingAuth(true);
      try {
        await sendPasswordReset(trimmedEmail);
        setAuthSuccess(`Password reset instructions have been sent to ${trimmedEmail}. Check your inbox and spam folder.`);
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'Could not send reset email.');
      } finally {
        setSubmittingAuth(false);
      }
      return;
    }

    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters long.');
      return;
    }

    if (authView === 'register') {
      if (!displayName.trim()) {
        setAuthError('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setSubmittingAuth(true);
    try {
      if (authView === 'register') {
        await registerWithEmail(trimmedEmail, password, displayName.trim());
        setPassword('');
        setConfirmPassword('');
      } else {
        const res = await signInWithEmail(trimmedEmail, password);
        setPassword('');
        if (res.emailVerified) {
          // Existing user profile loads via onAuthStateChanged; modal stays open only if onboarding needed
        }
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    if (!user) return;
    if (!displayName.trim()) {
      setProfileError('Please enter your full name.');
      return;
    }
    setSaving(true);
    try {
      const saved = await createOrUpdateProfile({
        uid: user.uid,
        displayName: displayName.trim(),
        email: user.email ?? undefined,
        phone: phone.trim(),
        role,
        organization: organization.trim(),
        city: city.trim(),
        dietaryPref,
        volunteerAvailable: role === 'volunteer',
      });
      setProfile(saved);
      setAuthModalOpen(false);
      showToast('Profile saved. Welcome to FoodLoop!', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to save profile.';
      setProfileError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckVerification = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    setCheckingVerify(true);
    try {
      const verified = await refreshUserVerification();
      if (!verified) {
        setAuthError('Email is still not verified. Please click the verification link sent to your inbox, then check again.');
      }
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    setResendingVerify(true);
    try {
      await resendVerificationEmail();
      setAuthSuccess('A fresh verification link has been sent to your email.');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setResendingVerify(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="fl-animate-in relative w-full max-w-lg rounded-2xl bg-white dark:bg-[#141D17] border border-stone-200 dark:border-stone-800 p-6 sm:p-8 max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={() => setAuthModalOpen(false)}
          aria-label="Close dialog"
          className="absolute top-4 right-4 w-9 h-9 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {!user ? (
          <div className="space-y-5">
            <div>
              <h2 id="auth-modal-title" className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
                {authView === 'register'
                  ? 'Create Your FoodLoop Account'
                  : authView === 'reset'
                    ? 'Reset Your Password'
                    : 'Sign In to FoodLoop'}
              </h2>
              <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                {authView === 'register'
                  ? 'Join for free to donate surplus food, request meals, and coordinate deliveries safely.'
                  : authView === 'reset'
                    ? 'Enter the email address for your account and we will send a password reset link.'
                    : 'Access your donations, requests, QR/OTP handover passes, and private messages.'}
              </p>
            </div>

            {authView !== 'reset' && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/70">
                <button
                  type="button"
                  onClick={() => setAuthView('signin')}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authView === 'signin'
                      ? 'bg-white dark:bg-[#141D17] text-[#166534] dark:text-emerald-400 shadow-sm'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthView('register')}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authView === 'register'
                      ? 'bg-white dark:bg-[#141D17] text-[#166534] dark:text-emerald-400 shadow-sm'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            {authError && (
              <p className="text-xs text-orange-800 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 px-3.5 py-2.5 rounded-xl leading-relaxed">
                {authError}
              </p>
            )}

            {authSuccess && (
              <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 rounded-xl leading-relaxed">
                {authSuccess}
              </p>
            )}

            <form onSubmit={handleEmailAuth} className="space-y-3.5">
              {authView === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name or contact person"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  maxLength={160}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
                />
              </div>

              {authView !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Password *
                    </label>
                    {authView === 'signin' && (
                      <button
                        type="button"
                        onClick={() => setAuthView('reset')}
                        className="text-xs font-medium text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      autoComplete={authView === 'register' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authView === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {authView === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Confirm Password *
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submittingAuth || signingInGoogle}
                className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                {submittingAuth && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {authView === 'register'
                    ? submittingAuth
                      ? 'Creating Account…'
                      : 'Create Account'
                    : authView === 'reset'
                      ? submittingAuth
                        ? 'Sending Link…'
                        : 'Send Password Reset Link'
                      : submittingAuth
                        ? 'Signing In…'
                        : 'Sign In'}
                </span>
              </button>
            </form>

            {authView === 'reset' ? (
              <button
                type="button"
                onClick={() => setAuthView('signin')}
                className="w-full py-2 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
              >
                Back to Sign In
              </button>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-stone-200 dark:bg-stone-800" />
                  <span className="text-[11px] uppercase tracking-wider text-stone-400">or</span>
                  <div className="h-px flex-1 bg-stone-200 dark:bg-stone-800" />
                </div>

                <button
                  type="button"
                  disabled={signingInGoogle || submittingAuth}
                  onClick={handleGoogle}
                  className="w-full flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 hover:border-[#166534] bg-white dark:bg-[#0D130F] disabled:opacity-60 text-stone-800 dark:text-stone-100 font-medium text-sm transition-colors cursor-pointer"
                >
                  {signingInGoogle && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{signingInGoogle ? 'Opening Google Sign-In…' : 'Continue with Google'}</span>
                </button>
              </>
            )}

            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              FoodLoop is completely free. Your exact street address and contact details remain private and are shared only after you approve a pickup or assign a volunteer.
            </p>
          </div>
        ) : !isEmailVerified ? (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center shrink-0">
                <MailCheck className="w-5 h-5 text-[#166534] dark:text-emerald-400" />
              </div>
              <div>
                <h2 id="auth-modal-title" className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
                  Verify Your Email
                </h2>
                <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  We sent a verification link to <strong>{user.email || 'your email'}</strong>. Click that link to protect your account and unlock posting, requesting, and deliveries.
                </p>
              </div>
            </div>

            {authError && (
              <p className="text-xs text-orange-800 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 px-3.5 py-2.5 rounded-xl">
                {authError}
              </p>
            )}

            {authSuccess && (
              <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 rounded-xl">
                {authSuccess}
              </p>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={checkingVerify}
                onClick={() => void handleCheckVerification()}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {checkingVerify && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{checkingVerify ? 'Checking Verification…' : "I've Verified My Email"}</span>
              </button>

              <button
                type="button"
                disabled={resendingVerify}
                onClick={() => void handleResendVerification()}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {resendingVerify && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{resendingVerify ? 'Sending…' : 'Resend Verification Email'}</span>
              </button>

              <button
                type="button"
                onClick={() => void signOutUser()}
                className="w-full py-2 text-xs font-medium text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
              >
                Sign Out / Switch Account
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-5">
            <div>
              <h2 id="auth-modal-title" className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
                {profile ? 'Update Your Profile' : 'Complete Your Profile'}
              </h2>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                Choose your primary role on FoodLoop. You can switch dashboard views anytime.
              </p>
            </div>

            {profileError && (
              <p className="text-xs text-orange-800 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 px-3.5 py-2.5 rounded-xl">
                {profileError}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/70">
              {(
                [
                  { id: 'donor', label: 'Donor' },
                  { id: 'receiver', label: 'NGO / Receiver' },
                  { id: 'volunteer', label: 'Volunteer' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRole(r.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    role === r.id
                      ? 'bg-white dark:bg-[#141D17] text-[#166534] dark:text-emerald-400 shadow-sm'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Restaurant, Hotel, NGO, or Household Name
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Optional organization name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Private contact only"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    City / Neighborhood
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Midtown, Bengaluru"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Food Preference
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['all', 'veg', 'non-veg'] as const).map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      onClick={() => setDietaryPref(pref)}
                      className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        dietaryPref === pref
                          ? 'border-[#166534] bg-emerald-50 dark:bg-emerald-950/40 text-[#166534] dark:text-emerald-300'
                          : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                      }`}
                    >
                      {pref === 'all' ? 'All Food' : pref === 'veg' ? 'Vegetarian' : 'Non-Veg'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{saving ? 'Saving Profile…' : 'Save & Continue'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
