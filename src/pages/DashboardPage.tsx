import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  Bell,
  Check,
  ExternalLink,
  LogOut,
  MapPin,
  Moon,
  Navigation,
  Printer,
  ShieldCheck,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  acceptDeliveryTask,
  approveFoodRequest,
  authorizeUserForPickupAddress,
  createOrUpdateProfile,
  createRescueDrive,
  fetchPrivatePickupContact,
  markNotificationRead,
  rejectFoodRequest,
  selectCollectionMethod,
  submitReview,
  updateDeliveryProgress,
  verifyHandoverAndComplete,
} from '../services/foodloopService';
import { formatShortDate, getHeroBadge } from '../lib/validation';
import { FOOD_CATEGORIES, type DonationPrivateContact, type FoodRequest } from '../types';
import { LiveTrackerModal } from '../components/LiveTrackerModal';
import { LocationPickerMap } from '../components/LocationPickerMap';
import { PlacesAddressInput } from '../components/PlacesAddressInput';

type DashTab = 'donor' | 'receiver' | 'volunteer' | 'notifications';

export function DashboardPage() {
  const {
    user,
    profile,
    setProfile,
    setAuthModalOpen,
    signOutUser,
    theme,
    toggleTheme,
    donations,
    publicProfiles,
    donorRequests,
    receiverRequests,
    openVolunteerTasks,
    volunteerRequests,
    deliveries,
    notifications,
    unreadCount,
    showToast,
    setPage,
  } = useApp();

  const [tab, setTab] = useState<DashTab>(profile?.role || 'donor');
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [slotInputs, setSlotInputs] = useState<Record<string, string>>({});
  const [destInputs, setDestInputs] = useState<Record<string, { address: string; lat?: number; lng?: number }>>({});
  const [openDestMapId, setOpenDestMapId] = useState<string | null>(null);
  const [privateContacts, setPrivateContacts] = useState<Record<string, DonationPrivateContact>>({});
  const [trackingId, setTrackingId] = useState<string | null>(null);
  const [certOpen, setCertOpen] = useState(false);

  // Rescue Together drive creation state
  const [driveTitle, setDriveTitle] = useState('');
  const [driveDesc, setDriveDesc] = useState('');
  const [driveTarget, setDriveTarget] = useState(100);
  const [driveCat, setDriveCat] = useState('Cooked meals');
  const [creatingDrive, setCreatingDrive] = useState(false);

  // Review state
  const [reviewReq, setReviewReq] = useState<FoodRequest | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  // Active live GPS watch ref for volunteers
  const watchRef = useRef<{ watchId: number; requestId: string; lastSent: number } | null>(null);
  const [sharingDeliveryId, setSharingDeliveryId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (watchRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchRef.current.watchId);
        watchRef.current = null;
      }
    };
  }, []);

  const stopLiveSharing = async (requestId: string) => {
    if (watchRef.current && watchRef.current.requestId === requestId && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchRef.current.watchId);
      watchRef.current = null;
    }
    setSharingDeliveryId(null);
    try {
      const del = deliveries.find((d) => d.requestId === requestId);
      if (del && del.status !== 'delivered' && del.status !== 'cancelled') {
        await updateDeliveryProgress(requestId, del.status, null, false);
      }
      showToast('Live location sharing stopped.', 'info');
    } catch {
      // ignore if already closed
    }
  };

  const startLiveSharing = (requestId: string) => {
    if (!('geolocation' in navigator)) {
      showToast('Geolocation is not supported in this browser.', 'error');
      return;
    }
    if (watchRef.current) {
      navigator.geolocation.clearWatch(watchRef.current.watchId);
      watchRef.current = null;
    }
    const del = deliveries.find((d) => d.requestId === requestId);
    if (!del) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (watchRef.current && now - watchRef.current.lastSent < 5000) return;
        if (watchRef.current) watchRef.current.lastSent = now;
        void updateDeliveryProgress(
          requestId,
          del.status === 'assigned' ? 'en_route_dropoff' : del.status,
          { lat: pos.coords.latitude, lng: pos.coords.longitude },
          true
        );
      },
      () => {
        showToast('Location permission denied. Live sharing could not start.', 'error');
        setSharingDeliveryId(null);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );

    watchRef.current = { watchId, requestId, lastSent: 0 };
    setSharingDeliveryId(requestId);
    showToast('Live location sharing enabled for this active delivery.', 'success');
  };

  const myDonations = useMemo(
    () => (user ? donations.filter((d) => d.donorId === user.uid) : []),
    [donations, user]
  );

  const availableVolunteersCount = useMemo(
    () => publicProfiles.filter((p) => p.role === 'volunteer' && p.volunteerAvailable !== false).length,
    [publicProfiles]
  );

  const categoryChartData = useMemo(() => {
    return FOOD_CATEGORIES.map((cat) => ({
      name: cat.split(' ')[0],
      count: myDonations.filter((d) => d.category === cat).length,
    })).filter((item) => item.count > 0);
  }, [myDonations]);

  const badge = getHeroBadge(profile?.mealsShared ?? 0);
  const trackingDelivery = deliveries.find((d) => d.requestId === trackingId) || null;

  const revealAddress = async (donationId: string) => {
    const contact = await fetchPrivatePickupContact(donationId);
    if (!contact) {
      showToast('Pickup address is not yet shared with your account. Ask the donor to authorize access.', 'info');
      return;
    }
    setPrivateContacts((prev) => ({ ...prev, [donationId]: contact }));
  };

  const handleToggleVolunteerAvailability = async () => {
    if (!user || !profile) return;
    const next = !(profile.volunteerAvailable ?? true);
    try {
      const updated = await createOrUpdateProfile({
        uid: user.uid,
        displayName: profile.displayName,
        email: profile.email,
        phone: profile.phone,
        role: profile.role,
        organization: profile.organization,
        city: profile.city,
        dietaryPref: profile.dietaryPref,
        volunteerAvailable: next,
      });
      setProfile(updated);
      showToast(next ? 'You are now visible as available for deliveries.' : 'Volunteer availability paused.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update availability.', 'error');
    }
  };

  const handleCreateDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !driveTitle.trim()) return;
    setCreatingDrive(true);
    try {
      await createRescueDrive({
        creatorId: user.uid,
        ngoName: profile.organization || profile.displayName,
        title: driveTitle.trim(),
        description: driveDesc.trim(),
        category: driveCat,
        targetMeals: Math.max(10, Number(driveTarget) || 50),
        deadline: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
      });
      setDriveTitle('');
      setDriveDesc('');
      showToast('Rescue Together drive published on Home!', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not create drive.', 'error');
    } finally {
      setCreatingDrive(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <h1 className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50">My Dashboard</h1>
        <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto">
          Sign in to manage food donations, approve pickup requests, access QR/OTP handover passes, track deliveries, and view notifications.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="px-6 py-3 rounded-xl bg-[#166534] hover:bg-[#15803d] text-white text-sm font-semibold cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  const pendingDonorReqs = donorRequests.filter((r) => r.status === 'Requested');
  const activeDonorReqs = donorRequests.filter((r) =>
    ['Donor Approved', 'Collection Method Selected', 'Ready for Pickup', 'In Transit'].includes(r.status)
  );
  const completedDonorReqs = donorRequests.filter((r) => r.status === 'Completed');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8 pb-20">
      {/* Header + Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
            {profile?.organization || profile?.displayName || 'Your Dashboard'}
          </h1>
          <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">
            {profile?.role === 'receiver' ? 'NGO / Receiver' : profile?.role === 'volunteer' ? 'Volunteer' : 'Food Donor'}
            {profile?.city ? ` · ${profile.city}` : ''} · {badge.title}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle light or dark mode"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {theme === 'light' ? 'Dark' : 'Light'}
          </button>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" />
            Edit Profile
          </button>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Role Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/80 w-fit">
        {(
          [
            { id: 'donor', label: 'Donor' },
            { id: 'receiver', label: 'Receiver / NGO' },
            { id: 'volunteer', label: 'Volunteer' },
            { id: 'notifications', label: `Notifications${unreadCount > 0 ? ` (${unreadCount})` : ''}` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-white dark:bg-[#141D17] text-[#166534] dark:text-emerald-400 shadow-sm'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* DONOR TAB */}
      {tab === 'donor' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total donations', val: myDonations.length },
              { label: 'Active listings', val: myDonations.filter((d) => d.status === 'Available' || d.status === 'Requested').length },
              { label: 'Pending requests', val: pendingDonorReqs.length },
              { label: 'Reward points', val: profile?.points ?? 0 },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-5"
              >
                <p className="text-xs text-stone-500 dark:text-stone-400">{k.label}</p>
                <p className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50 tabular-nums mt-1">
                  {k.val.toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          {/* Impact Story & Certificate */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display font-bold text-lg text-stone-900 dark:text-stone-100">
                    Your Impact Story
                  </h2>
                  <p className="text-sm text-stone-600 dark:text-stone-400 mt-1 tabular-nums">
                    You have shared {profile?.mealsShared ?? 0} meals, rescued {Number(profile?.foodSavedKg ?? 0).toFixed(1)} kg of food, and earned the <strong>{badge.title}</strong> badge.
                  </p>
                </div>
                <Award className="w-8 h-8 text-[#ea580c] shrink-0" />
              </div>
              <div className="h-2 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                <div
                  className="h-full bg-[#166534] dark:bg-emerald-500"
                  style={{ width: `${Math.min(100, ((profile?.mealsShared ?? 0) / badge.nextAt) * 100)}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                <span className="tabular-nums">{profile?.mealsShared ?? 0} / {badge.nextAt} meals to next tier</span>
                <button
                  type="button"
                  onClick={() => setCertOpen(true)}
                  className="text-[#166534] dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                >
                  View Appreciation Certificate
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-6">
              <h2 className="font-display font-bold text-sm text-stone-900 dark:text-stone-100 mb-3">
                Donations by Category
              </h2>
              {categoryChartData.length === 0 ? (
                <div className="h-36 flex items-center justify-center text-xs text-stone-500">
                  Publish your first donation to view analytics.
                </div>
              ) : (
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={categoryChartData}>
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={24} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#166534" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Pending Requests Queue */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-xl text-stone-900 dark:text-stone-100">
                Pending Requests ({pendingDonorReqs.length})
              </h2>
              <button
                type="button"
                onClick={() => setPage('donate')}
                className="text-xs font-semibold text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                + Publish New Donation
              </button>
            </div>
            {pendingDonorReqs.length === 0 ? (
              <p className="text-sm text-stone-500 dark:text-stone-400">No pending requests awaiting approval.</p>
            ) : (
              <div className="space-y-3">
                {pendingDonorReqs.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                        {r.receiverName} requested {r.requestedQuantity} {r.unit} (~{r.requestedServings} servings)
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                        {r.foodName} · {formatShortDate(r.createdAt)}
                        {r.notes ? ` · Note: "${r.notes}"` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={actionBusy === `approve-${r.id}`}
                        onClick={async () => {
                          setActionBusy(`approve-${r.id}`);
                          try {
                            await approveFoodRequest(r);
                            showToast('Request approved and quantity reserved.', 'success');
                          } catch (err: unknown) {
                            showToast(err instanceof Error ? err.message : 'Approval failed.', 'error');
                          } finally {
                            setActionBusy(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> {actionBusy === `approve-${r.id}` ? 'Approving…' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy === `reject-${r.id}`}
                        onClick={async () => {
                          setActionBusy(`reject-${r.id}`);
                          try {
                            await rejectFoodRequest(r);
                            showToast('Request declined.', 'info');
                          } catch (err: unknown) {
                            showToast(err instanceof Error ? err.message : 'Could not decline request.', 'error');
                          } finally {
                            setActionBusy(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 disabled:opacity-60 text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" /> {actionBusy === `reject-${r.id}` ? 'Declining…' : 'Decline'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Approved Handovers */}
          {activeDonorReqs.length > 0 && (
            <div className="space-y-4">
              <h2 className="font-display font-bold text-xl text-stone-900 dark:text-stone-100">
                Approved &amp; In-Progress Handovers
              </h2>
              <div className="space-y-3">
                {activeDonorReqs.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                          {r.foodName} — {r.receiverName}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          Status: {r.status} · Method: {r.collectionMethod === 'none' ? 'Awaiting choice' : r.collectionMethod}
                          {r.volunteerName ? ` · Volunteer: ${r.volunteerName}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {r.volunteerId && (
                          <button
                            type="button"
                            disabled={actionBusy === `share-${r.id}`}
                            onClick={async () => {
                              setActionBusy(`share-${r.id}`);
                              try {
                                await authorizeUserForPickupAddress(r.donationId, r.volunteerId!);
                                showToast(`Exact pickup address shared with ${r.volunteerName}.`, 'success');
                              } catch (err: unknown) {
                                showToast(err instanceof Error ? err.message : 'Could not share address.', 'error');
                              } finally {
                                setActionBusy(null);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[#166534] disabled:opacity-60 text-[#166534] dark:text-emerald-400 text-xs font-medium cursor-pointer"
                          >
                            {actionBusy === `share-${r.id}` ? 'Sharing…' : 'Share Address w/ Volunteer'}
                          </button>
                        )}
                        {deliveries.some((d) => d.requestId === r.id) && (
                          <button
                            type="button"
                            onClick={() => setTrackingId(r.id)}
                            className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium cursor-pointer"
                          >
                            Track Delivery
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                      <input
                        type="text"
                        placeholder="Enter 6-digit OTP or scan QR token"
                        value={otpInputs[r.id] || ''}
                        onChange={(e) => setOtpInputs((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-xs font-mono tabular-nums w-64"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await verifyHandoverAndComplete({
                              request: r,
                              enteredCode: otpInputs[r.id] || '',
                            });
                            showToast('Handover verified! Points and impact stats updated.', 'success');
                          } catch (err: unknown) {
                            showToast(err instanceof Error ? err.message : 'Verification failed.', 'error');
                          }
                        }}
                        className="px-4 py-2 rounded-lg bg-[#166534] text-white text-xs font-medium cursor-pointer"
                      >
                        Verify Handover
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {completedDonorReqs.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-display font-semibold text-base text-stone-900 dark:text-stone-100">
                Completed Donations ({completedDonorReqs.length})
              </h3>
              <div className="divide-y divide-stone-200 dark:divide-stone-800 border-y border-stone-200 dark:border-stone-800">
                {completedDonorReqs.map((r) => (
                  <div key={r.id} className="py-3 flex justify-between text-sm">
                    <span className="text-stone-800 dark:text-stone-200">{r.foodName} → {r.receiverName}</span>
                    <span className="text-xs text-stone-500 tabular-nums">~{r.requestedServings} meals</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* RECEIVER TAB */}
      {tab === 'receiver' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <h2 className="font-display font-bold text-xl text-stone-900 dark:text-stone-100">
              Your Food Requests &amp; Collection
            </h2>
            {receiverRequests.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-8 text-center space-y-3">
                <p className="text-sm text-stone-600 dark:text-stone-400">You have not requested any food yet.</p>
                <button
                  type="button"
                  onClick={() => setPage('explore')}
                  className="px-4 py-2 rounded-lg bg-[#166534] text-white text-xs font-medium cursor-pointer"
                >
                  Explore Available Food
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {receiverRequests.map((r) => {
                  const contact = privateContacts[r.donationId];
                  const del = deliveries.find((d) => d.requestId === r.id);
                  return (
                    <div
                      key={r.id}
                      className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs text-stone-500 dark:text-stone-400">
                            {r.donorName} · {r.status}
                          </p>
                          <h3 className="font-display font-semibold text-lg text-stone-900 dark:text-stone-100">
                            {r.foodName}
                          </h3>
                          <p className="text-xs text-stone-600 dark:text-stone-400 tabular-nums mt-0.5">
                            {r.requestedQuantity} {r.unit} (~{r.requestedServings} servings)
                          </p>
                        </div>
                        {r.status === 'Completed' && (
                          <button
                            type="button"
                            onClick={() => setReviewReq(r)}
                            className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium cursor-pointer"
                          >
                            Leave Review
                          </button>
                        )}
                      </div>

                      {/* TWO EQUALLY VISIBLE COLLECTION OPTIONS */}
                      {r.status === 'Donor Approved' && r.collectionMethod === 'none' && (
                        <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-stone-200 dark:border-stone-800">
                          <div className="rounded-xl border border-stone-200 dark:border-stone-700 p-4 space-y-3">
                            <h4 className="font-display font-semibold text-sm text-stone-900 dark:text-stone-100">
                              Option A: Self-Pickup (Free)
                            </h4>
                            <p className="text-xs text-stone-600 dark:text-stone-400">
                              Collect directly from the donor using OpenStreetMap directions and your unique QR/OTP pass.
                            </p>
                            <input
                              type="text"
                              placeholder="Preferred slot (e.g. Today 6:30 PM)"
                              value={slotInputs[r.id] || ''}
                              onChange={(e) => setSlotInputs((prev) => ({ ...prev, [r.id]: e.target.value }))}
                              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-xs"
                            />
                            <button
                              type="button"
                              disabled={actionBusy === `self-${r.id}`}
                              onClick={async () => {
                                setActionBusy(`self-${r.id}`);
                                try {
                                  await selectCollectionMethod({
                                    request: r,
                                    method: 'self-pickup',
                                    pickupSlot: slotInputs[r.id] || 'Next available window',
                                  });
                                  showToast('Self-Pickup selected! Your QR/OTP handover pass is ready.', 'success');
                                } catch (err: unknown) {
                                  showToast(err instanceof Error ? err.message : 'Could not save pickup choice.', 'error');
                                } finally {
                                  setActionBusy(null);
                                }
                              }}
                              className="w-full py-2 rounded-lg bg-[#166534] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                            >
                              {actionBusy === `self-${r.id}` ? 'Saving…' : 'Choose Self-Pickup'}
                            </button>
                          </div>

                          <div className="rounded-xl border border-stone-200 dark:border-stone-700 p-4 space-y-3">
                            <h4 className="font-display font-semibold text-sm text-stone-900 dark:text-stone-100">
                              Option B: Volunteer Delivery (Free)
                            </h4>
                            {availableVolunteersCount === 0 ? (
                              <p className="text-xs text-orange-700 dark:text-orange-400 font-medium">
                                Volunteer delivery is currently unavailable. Please select Self-Pickup.
                              </p>
                            ) : (
                              <>
                                <p className="text-xs text-stone-600 dark:text-stone-400">
                                  {availableVolunteersCount} volunteer{availableVolunteersCount === 1 ? '' : 's'} currently available. Request delivery to your destination.
                                </p>
                                <PlacesAddressInput
                                  value={destInputs[r.id]?.address || ''}
                                  onChange={(val) =>
                                    setDestInputs((prev) => ({ ...prev, [r.id]: { ...prev[r.id], address: val } }))
                                  }
                                  onSelect={(res) =>
                                    setDestInputs((prev) => ({
                                      ...prev,
                                      [r.id]: { address: res.address, lat: res.lat, lng: res.lng },
                                    }))
                                  }
                                  placeholder="Enter delivery destination"
                                />
                                <button
                                  type="button"
                                  onClick={() => setOpenDestMapId((prev) => (prev === r.id ? null : r.id))}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                  {openDestMapId === r.id ? 'Hide Map Picker' : 'Confirm Location on Map'}
                                </button>
                                {openDestMapId === r.id && (
                                  <LocationPickerMap
                                    heightClass="h-[220px]"
                                    initialCoords={
                                      destInputs[r.id]?.lat !== undefined && destInputs[r.id]?.lng !== undefined
                                        ? { lat: destInputs[r.id]!.lat!, lng: destInputs[r.id]!.lng! }
                                        : null
                                    }
                                    confirmedLabel={destInputs[r.id]?.address}
                                    onConfirm={(loc) => {
                                      setDestInputs((prev) => ({
                                        ...prev,
                                        [r.id]: { address: loc.address, lat: loc.lat, lng: loc.lng },
                                      }));
                                      showToast('Delivery location confirmed.', 'success');
                                    }}
                                  />
                                )}
                                <button
                                  type="button"
                                  disabled={actionBusy === `del-${r.id}`}
                                  onClick={async () => {
                                    const dest = destInputs[r.id];
                                    setActionBusy(`del-${r.id}`);
                                    try {
                                      await selectCollectionMethod({
                                        request: r,
                                        method: 'volunteer-delivery',
                                        destinationAddress: dest?.address || profile?.city || 'Receiver destination',
                                        destinationLat: dest?.lat,
                                        destinationLng: dest?.lng,
                                      });
                                      showToast('Volunteer Delivery requested! Nearby volunteers have been alerted.', 'success');
                                    } catch (err: unknown) {
                                      showToast(err instanceof Error ? err.message : 'Could not request volunteer delivery.', 'error');
                                    } finally {
                                      setActionBusy(null);
                                    }
                                  }}
                                  className="w-full py-2 rounded-lg border border-[#166534] disabled:opacity-60 text-[#166534] dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                                >
                                  {actionBusy === `del-${r.id}` ? 'Requesting…' : 'Request Volunteer Delivery'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Approved Pickup Address + QR/OTP Pass */}
                      {['Donor Approved', 'Collection Method Selected', 'Ready for Pickup', 'In Transit'].includes(r.status) && (
                        <div className="pt-3 border-t border-stone-200 dark:border-stone-800 grid sm:grid-cols-12 gap-5 items-center">
                          <div className="sm:col-span-8 space-y-2.5 text-sm">
                            {contact ? (
                              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3.5 text-xs space-y-1">
                                <p className="font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                                  <ShieldCheck className="w-3.5 h-3.5" /> Verified Pickup Address
                                </p>
                                <p className="text-stone-800 dark:text-stone-200">{contact.exactAddress}</p>
                                {contact.contactPhone && <p className="text-stone-600 dark:text-stone-400">Phone: {contact.contactPhone}</p>}
                                <a
                                  href={`https://www.openstreetmap.org/?mlat=${contact.exactLat}&mlon=${contact.exactLng}#map=16/${contact.exactLat}/${contact.exactLng}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#166534] dark:text-emerald-400 font-semibold underline pt-1"
                                >
                                  Open OpenStreetMap Directions <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void revealAddress(r.donationId)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#166534] text-[#166534] dark:text-emerald-400 text-xs font-medium cursor-pointer"
                              >
                                <MapPin className="w-3.5 h-3.5" /> Reveal Approved Pickup Address
                              </button>
                            )}

                            {r.handoverOtp && (
                              <p className="text-xs text-stone-600 dark:text-stone-300">
                                Handover OTP: <span className="font-mono text-base font-bold text-stone-900 dark:text-white tracking-wider">{r.handoverOtp}</span>
                              </p>
                            )}

                            {del && (
                              <button
                                type="button"
                                onClick={() => setTrackingId(r.id)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                <Navigation className="w-3.5 h-3.5" /> Track Live Delivery
                              </button>
                            )}
                          </div>

                          {r.qrToken && (
                            <div className="sm:col-span-4 flex flex-col items-center gap-1.5 p-3 rounded-xl bg-white border border-stone-200 w-fit mx-auto">
                              <QRCodeSVG value={r.qrToken} size={108} />
                              <span className="text-[11px] font-mono text-stone-600">QR Smart Pass</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Rescue Together Drive Creator */}
          <form
            onSubmit={handleCreateDrive}
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-6 space-y-4"
          >
            <div>
              <h3 className="font-display font-bold text-lg text-stone-900 dark:text-stone-100">
                Start a Rescue Together Drive
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Allow multiple local donors to pledge meals toward your NGO&apos;s community target.
              </p>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                maxLength={140}
                value={driveTitle}
                onChange={(e) => setDriveTitle(e.target.value)}
                placeholder="Drive title (e.g. Weekend Shelter Meals)"
                className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm"
              />
              <input
                type="number"
                min={10}
                max={10000}
                value={driveTarget}
                onChange={(e) => setDriveTarget(Number(e.target.value) || 50)}
                placeholder="Target meals"
                className="px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm tabular-nums"
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                maxLength={400}
                value={driveDesc}
                onChange={(e) => setDriveDesc(e.target.value)}
                placeholder="Brief details for donors"
                className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm"
              />
              <select
                value={driveCat}
                onChange={(e) => setDriveCat(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm"
              >
                {FOOD_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={creatingDrive}
              className="px-5 py-2 rounded-lg bg-[#166534] text-white text-xs font-semibold cursor-pointer"
            >
              {creatingDrive ? 'Publishing…' : 'Publish Rescue Drive'}
            </button>
          </form>
        </div>
      )}

      {/* VOLUNTEER TAB */}
      {tab === 'volunteer' && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-lg text-stone-900 dark:text-stone-100">Volunteer Availability</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Toggle your availability so receivers know when free volunteer delivery is possible.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleVolunteerAvailability()}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                profile?.volunteerAvailable !== false
                  ? 'bg-[#166534] text-white'
                  : 'border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
              }`}
            >
              {profile?.volunteerAvailable !== false ? 'Available for Tasks' : 'Set Available'}
            </button>
          </div>

          <div className="space-y-4">
            <h3 className="font-display font-bold text-xl text-stone-900 dark:text-stone-100">
              Open Delivery Tasks ({openVolunteerTasks.length})
            </h3>
            {openVolunteerTasks.length === 0 ? (
              <p className="text-sm text-stone-500 dark:text-stone-400">No open volunteer delivery tasks right now.</p>
            ) : (
              <div className="space-y-3">
                {openVolunteerTasks.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">{t.foodName}</p>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        From {t.donorName} → {t.receiverName} · ~{t.requestedServings} servings
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await acceptDeliveryTask({
                            request: t,
                            volunteerId: user.uid,
                            volunteerName: profile?.displayName || 'Volunteer',
                          });
                          showToast('Delivery accepted! Donor notified to share exact pickup address.', 'success');
                        } catch (err: unknown) {
                          showToast(err instanceof Error ? err.message : 'Unable to accept task.', 'error');
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-[#166534] text-white text-xs font-semibold cursor-pointer"
                    >
                      Accept Delivery
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <h3 className="font-display font-bold text-xl text-stone-900 dark:text-stone-100">
              Your Assigned Deliveries ({volunteerRequests.length})
            </h3>
            {volunteerRequests.map((r) => {
              const del = deliveries.find((d) => d.requestId === r.id);
              const isSharing = sharingDeliveryId === r.id;
              return (
                <div
                  key={r.id}
                  className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">{r.foodName}</p>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        {r.donorName} → {r.receiverName} · Status: {del?.status || r.status}
                      </p>
                    </div>
                    {del && del.status !== 'delivered' && del.status !== 'cancelled' && (
                      <div className="flex flex-wrap items-center gap-2">
                        {!isSharing ? (
                          <button
                            type="button"
                            onClick={() => startLiveSharing(r.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium cursor-pointer"
                          >
                            <Navigation className="w-3.5 h-3.5" /> Share Live Location
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void stopLiveSharing(r.id)}
                            className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-medium cursor-pointer"
                          >
                            Stop Sharing GPS
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void revealAddress(r.donationId)}
                          className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium cursor-pointer"
                        >
                          Pickup Address
                        </button>
                        <button
                          type="button"
                          onClick={() => setTrackingId(r.id)}
                          className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium cursor-pointer"
                        >
                          Open Route Map
                        </button>
                      </div>
                    )}
                  </div>
                  {privateContacts[r.donationId] && (
                    <p className="text-xs text-emerald-800 dark:text-emerald-300">
                      Pickup: {privateContacts[r.donationId].exactAddress}
                    </p>
                  )}
                  {r.destinationAddress && (
                    <p className="text-xs text-stone-600 dark:text-stone-400">
                      Drop-off: {r.destinationAddress}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* NOTIFICATIONS TAB */}
      {tab === 'notifications' && (
        <div className="space-y-3">
          <h2 className="font-display font-bold text-xl text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#166534] dark:text-emerald-400" />
            Notifications
          </h2>
          {notifications.length === 0 ? (
            <p className="text-sm text-stone-500 dark:text-stone-400">You have no notifications yet.</p>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-stone-800 border-y border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] rounded-2xl overflow-hidden">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex items-start justify-between gap-4 ${
                    n.read ? 'opacity-70' : ''
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">{n.title}</p>
                    <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">{n.message}</p>
                    <p className="text-[11px] text-stone-400 mt-1">{formatShortDate(n.createdAt)}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      disabled={actionBusy === `read-${n.id}`}
                      onClick={async () => {
                        setActionBusy(`read-${n.id}`);
                        try {
                          await markNotificationRead(n.id);
                        } catch (err: unknown) {
                          showToast(err instanceof Error ? err.message : 'Could not update notification.', 'error');
                        } finally {
                          setActionBusy(null);
                        }
                      }}
                      className="text-xs text-[#166534] dark:text-emerald-400 font-medium whitespace-nowrap disabled:opacity-50 cursor-pointer"
                    >
                      {actionBusy === `read-${n.id}` ? 'Saving…' : 'Mark read'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Live Delivery Tracker Modal */}
      {trackingDelivery && (
        <LiveTrackerModal delivery={trackingDelivery} onClose={() => setTrackingId(null)} />
      )}

      {/* Appreciation Certificate Modal */}
      {certOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <div className="fl-animate-in w-full max-w-lg rounded-2xl bg-white text-stone-900 border-8 border-[#166534]/15 p-8 text-center space-y-4">
            <Award className="w-10 h-10 mx-auto text-[#166534]" />
            <p className="text-xs uppercase tracking-widest text-stone-500">FoodLoop Certificate of Appreciation</p>
            <h3 className="font-display text-2xl font-bold">{profile?.organization || profile?.displayName}</h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Recognized as a <strong>{badge.title}</strong> for sharing{' '}
              <strong className="tabular-nums">{profile?.mealsShared ?? 0}</strong> verified meals and rescuing{' '}
              <strong className="tabular-nums">{Number(profile?.foodSavedKg ?? 0).toFixed(1)} kg</strong> of surplus food on FoodLoop.
            </p>
            <div className="pt-4 flex items-center justify-center gap-3 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#166534] text-white text-xs font-medium cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
              <button
                type="button"
                onClick={() => setCertOpen(false)}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Completion Review Modal */}
      {reviewReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSubmittingReview(true);
              try {
                await submitReview({
                  authorId: user.uid,
                  authorName: profile?.organization || profile?.displayName || 'Community Member',
                  authorRole: profile?.role || 'receiver',
                  donationId: reviewReq.donationId,
                  targetUserId: reviewReq.donorId,
                  rating: reviewRating,
                  comment: reviewComment,
                });
                showToast('Thank you for your feedback!', 'success');
                setReviewReq(null);
                setReviewComment('');
              } catch (err: unknown) {
                showToast(err instanceof Error ? err.message : 'Could not submit review.', 'error');
              } finally {
                setSubmittingReview(false);
              }
            }}
            className="fl-animate-in w-full max-w-md rounded-2xl bg-white dark:bg-[#141D17] border border-stone-200 dark:border-stone-800 p-6 space-y-4"
          >
            <h3 className="font-display font-bold text-lg text-stone-900 dark:text-stone-100">
              Review Handover
            </h3>
            <p className="text-xs text-stone-500">Share your experience with {reviewReq.donorName}.</p>
            <select
              value={reviewRating}
              onChange={(e) => setReviewRating(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>{n} star{n === 1 ? '' : 's'}</option>
              ))}
            </select>
            <textarea
              rows={3}
              maxLength={400}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="How was the food quality and pickup experience?"
              className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewReq(null)} className="px-4 py-2 text-xs text-stone-600 cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReview}
                className="px-4 py-2 rounded-lg bg-[#166534] disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
              >
                {submittingReview ? 'Submitting…' : 'Submit Review'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
