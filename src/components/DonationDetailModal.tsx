import { useState } from 'react';
import { Clock, Flag, MapPin, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { createFoodRequest, submitListingReport } from '../services/foodloopService';
import { formatDistance, formatShortDate, getCountdownInfo, haversineKm } from '../lib/validation';
import { getCategoryDefaultImage, type Donation } from '../types';
import { SmartImage } from './SmartImage';

interface DonationDetailModalProps {
  donation: Donation;
  onClose: () => void;
}

export function DonationDetailModal({ donation, onClose }: DonationDetailModalProps) {
  const { user, profile, userLocation, setAuthModalOpen, showToast, setPage } = useApp();
  const [qty, setQty] = useState(Math.min(donation.remainingQuantity, Math.max(1, Math.ceil(donation.remainingQuantity / 2))));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Inaccurate expiry or safety concern');
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  const countdown = getCountdownInfo(donation.expiresAt);
  const distKm = userLocation
    ? haversineKm(userLocation.lat, userLocation.lng, donation.approxLat, donation.approxLng)
    : null;
  const isOwner = user?.uid === donation.donorId;
  const ratio = qty / Math.max(1, donation.quantity);
  const estServings = Math.max(1, Math.round(donation.servings * ratio));

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) {
      setAuthModalOpen(true);
      return;
    }
    if (isOwner) {
      showToast('You cannot request your own donation.', 'info');
      return;
    }
    setSubmitting(true);
    try {
      await createFoodRequest({
        donation,
        receiverId: user.uid,
        receiverName: profile.organization || profile.displayName,
        requestedQuantity: Number(qty),
        notes,
      });
      showToast('Request sent! The donor will review and approve it shortly.', 'success');
      onClose();
      setPage('dashboard');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to send request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setReporting(true);
    try {
      await submitListingReport({
        reporterId: user.uid,
        donationId: donation.id,
        reason: reportReason,
        details: reportDetails,
      });
      showToast('Report submitted for safety review. Thank you.', 'success');
      setReportOpen(false);
      setReportDetails('');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not submit report.', 'error');
    } finally {
      setReporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="fl-animate-in relative w-full max-w-2xl rounded-2xl bg-white dark:bg-[#141D17] border border-stone-200 dark:border-stone-800 overflow-hidden max-h-[92vh] flex flex-col">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="overflow-y-auto">
          <div className="h-56 sm:h-64 w-full relative overflow-hidden">
            <SmartImage
              src={donation.imageUrl || getCategoryDefaultImage(donation.category)}
              alt={donation.foodName}
              fallbackTitle={donation.foodName}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 text-white">
              <p className="text-xs font-medium text-emerald-200">
                {donation.category} · {donation.dietary === 'veg' ? 'Vegetarian' : 'Non-Vegetarian'} · {donation.donorType}
              </p>
              <h2 className="font-display text-2xl font-bold leading-tight mt-0.5">{donation.foodName}</h2>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-stone-600 dark:text-stone-300">
              <span className="font-semibold text-stone-900 dark:text-stone-100">{donation.donorName}</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#166534] dark:text-emerald-400" />
                {donation.neighborhood}
                {distKm !== null ? ` (${formatDistance(distKm)})` : ''}
              </span>
              <span
                className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                  countdown.isUrgent ? 'text-[#ea580c] dark:text-orange-400' : 'text-stone-700 dark:text-stone-300'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {countdown.label}
              </span>
            </div>

            {donation.description && (
              <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">{donation.description}</p>
            )}

            <div className="grid sm:grid-cols-2 gap-3 text-sm border-y border-stone-200 dark:border-stone-800 py-4">
              <div>
                <p className="text-xs text-stone-500 dark:text-stone-400">Available quantity</p>
                <p className="font-semibold text-stone-900 dark:text-stone-100 tabular-nums mt-0.5">
                  {donation.remainingQuantity} / {donation.quantity} {donation.unit} (~{donation.servings} total servings)
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500 dark:text-stone-400">Safe consumption deadline</p>
                <p className="font-medium text-stone-900 dark:text-stone-100 tabular-nums mt-0.5">
                  {formatShortDate(donation.expiresAt)}
                </p>
              </div>
              {donation.pickupWindow && (
                <div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">Pickup availability</p>
                  <p className="text-stone-800 dark:text-stone-200 mt-0.5">{donation.pickupWindow}</p>
                </div>
              )}
              {donation.storageConditions && (
                <div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">Storage conditions</p>
                  <p className="text-stone-800 dark:text-stone-200 mt-0.5">{donation.storageConditions}</p>
                </div>
              )}
              {donation.allergens && (
                <div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">Allergens</p>
                  <p className="text-stone-800 dark:text-stone-200 mt-0.5">{donation.allergens}</p>
                </div>
              )}
              {donation.ingredients && (
                <div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">Ingredients</p>
                  <p className="text-stone-800 dark:text-stone-200 mt-0.5">{donation.ingredients}</p>
                </div>
              )}
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#166534] dark:text-emerald-400 shrink-0" />
              Exact pickup street address and phone number are revealed only after the donor approves your request.
            </p>

            {!isOwner && donation.remainingQuantity > 0 && !countdown.isExpired && (
              <form onSubmit={handleRequest} className="space-y-4 pt-1">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                      Quantity needed ({donation.unit})
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={donation.remainingQuantity}
                      value={qty}
                      onChange={(e) => setQty(Math.max(1, Math.min(donation.remainingQuantity, Number(e.target.value) || 1)))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm tabular-nums text-stone-900 dark:text-stone-100"
                    />
                    <p className="text-[11px] text-stone-500 mt-1 tabular-nums">Estimated ~{estServings} servings</p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                      Note for donor (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Who is this for or pickup timing note"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-xl bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
                  >
                    {submitting ? 'Sending Request…' : user ? 'Request Food' : 'Sign In to Request Food'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Report listing
                  </button>
                </div>
              </form>
            )}

            {isOwner && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
                This is your donation. Manage incoming requests and edits in My Dashboard.
              </div>
            )}

            {reportOpen && (
              <form onSubmit={handleReport} className="rounded-xl border border-orange-200 dark:border-orange-900 bg-orange-50/50 dark:bg-orange-950/20 p-4 space-y-3">
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">Report Suspicious Listing</p>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
                >
                  <option>Inaccurate expiry or safety concern</option>
                  <option>Misleading food description or photo</option>
                  <option>Donor unreachable / invalid location</option>
                  <option>Other safety concern</option>
                </select>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Share brief details for our safety review"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={reporting}
                    className="px-4 py-1.5 rounded-lg bg-[#ea580c] text-white text-xs font-medium cursor-pointer"
                  >
                    {reporting ? 'Submitting…' : 'Submit Report'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="px-3 py-1.5 text-xs text-stone-600 dark:text-stone-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
