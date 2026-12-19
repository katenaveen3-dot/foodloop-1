import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { createOrUpdateProfile } from '../services/foodloopService';
import type { UserRole } from '../types';

export function AuthOnboardingModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    user,
    isEmailVerified,
    profile,
    setProfile,
    signInWithGoogle,
    signOutUser,
    showToast,
  } = useApp();
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('donor');
  const [organization, setOrganization] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [dietaryPref, setDietaryPref] = useState<'all' | 'veg' | 'non-veg'>('all');
  const [saving, setSaving] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setRole(profile.role);
      setOrganization(profile.organization || '');
      setPhone(profile.phone || '');
      setCity(profile.city || '');
      setDietaryPref(profile.dietaryPref || 'all');
    } else if (user) {
      setDisplayName(user.displayName || '');
    }
  }, [user, profile]);

  if (!authModalOpen) return null;

  const handleGoogle = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!displayName.trim()) {
      showToast('Please enter your name.', 'error');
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
      showToast(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSaving(false);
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
          <div className="space-y-6">
            <div>
              <h2 id="auth-modal-title" className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
                Join FoodLoop
              </h2>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                Sign in with your Google account to donate surplus food, request verified meals, volunteer for deliveries, and receive live notifications.
              </p>
            </div>

            {authError && (
              <p className="text-xs text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 px-3 py-2 rounded-lg">
                {authError}
              </p>
            )}

            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogle}
              className="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white font-medium text-sm transition-colors cursor-pointer"
            >
              <span>{signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}</span>
            </button>

            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              FoodLoop is completely free. Your exact street address and contact details remain private and are shared only after you approve a pickup or assign a volunteer.
            </p>
          </div>
        ) : !isEmailVerified ? (
          <div className="space-y-5">
            <div>
              <h2 id="auth-modal-title" className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
                Verify Your Account
              </h2>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                This signed-in account ({user.email || 'no email'}) does not have a verified email yet. Sign out and continue with Google to access FoodLoop immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full py-3 rounded-xl bg-[#166534] hover:bg-[#15803d] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Sign Out &amp; Use Google Sign-In
            </button>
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
              className="w-full py-3 rounded-xl bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {saving ? 'Saving Profile…' : 'Save & Continue'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
