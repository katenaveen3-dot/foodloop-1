import { useState } from 'react';
import { Crosshair, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  deleteDonationListing,
  publishDonation,
  updateDonationListing,
  uploadDonationImage,
} from '../services/foodloopService';
import { toLocalDateTimeInput } from '../lib/validation';
import {
  FOOD_CATEGORIES,
  GENERATED_IMAGES,
  getCategoryDefaultImage,
  type DietaryType,
  type DonorType,
  type FoodCategory,
} from '../types';
import { PlacesAddressInput } from '../components/PlacesAddressInput';
import { LocationPickerMap } from '../components/LocationPickerMap';
import { SmartImage } from '../components/SmartImage';

const PRESET_IMAGES = [
  { label: 'Cooked meals', url: GENERATED_IMAGES.cookedMeals },
  { label: 'Bakery', url: GENERATED_IMAGES.bakeryItems },
  { label: 'Produce', url: GENERATED_IMAGES.freshProduce },
  { label: 'Event trays', url: GENERATED_IMAGES.eventSurplus },
  { label: 'Dairy & pantry', url: GENERATED_IMAGES.dairyGroceries },
];

export function DonatePage() {
  const { user, profile, donations, requestUserLocation, setAuthModalOpen, showToast, setPage } = useApp();

  const defaultPrep = toLocalDateTimeInput(new Date());
  const defaultExpiry = toLocalDateTimeInput(new Date(Date.now() + 6 * 3600 * 1000));

  const [foodName, setFoodName] = useState('');
  const [category, setCategory] = useState<FoodCategory>('Cooked meals');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState<string>(GENERATED_IMAGES.cookedMeals);
  const [uploading, setUploading] = useState(false);

  const [quantity, setQuantity] = useState(10);
  const [unit, setUnit] = useState('boxes');
  const [servings, setServings] = useState(25);
  const [dietary, setDietary] = useState<DietaryType>('veg');

  const [preparedAt, setPreparedAt] = useState(defaultPrep);
  const [expiresAt, setExpiresAt] = useState(defaultExpiry);
  const [ingredients, setIngredients] = useState('');
  const [allergens, setAllergens] = useState('');
  const [storageConditions, setStorageConditions] = useState('Kept covered and temperature-controlled');
  const [pickupWindow, setPickupWindow] = useState('Today, next 4 hours');

  const [donorType, setDonorType] = useState<DonorType>('restaurant');
  const [donorName, setDonorName] = useState(profile?.organization || profile?.displayName || '');
  const [contactPhone, setContactPhone] = useState(profile?.phone || '');
  const [exactAddress, setExactAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  const [locating, setLocating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [listingBusyId, setListingBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const myListings = donations.filter((d) => user && d.donorId === user.uid);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    try {
      const url = await uploadDonationImage(file);
      setImageUrl(url);
      showToast('Food photo uploaded.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? `${err.message} Using selected category photo instead.`
          : 'Storage upload unavailable. Using selected category photo.',
        'info'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDetectLocation = async () => {
    setLocating(true);
    try {
      const c = await requestUserLocation();
      if (c) {
        setCoords(c);
        try {
          const res = await fetch(`/api/geocode?latlng=${c.lat},${c.lng}`);
          if (res.ok) {
            const data = (await res.json()) as { displayName?: string; neighborhood?: string };
            if (data.displayName) setExactAddress(data.displayName);
            if (data.neighborhood) setNeighborhood(data.neighborhood);
          }
        } catch {
          // Keep coords even if reverse geocoding proxy is unavailable
        }
        showToast('Current location detected. Confirm your pin on the map below.', 'success');
      }
    } finally {
      setLocating(false);
    }
  };

  const resolveManualAddress = async (addr: string): Promise<{ lat: number; lng: number } | null> => {
    try {
      const res = await fetch(`/api/geocode?address=${encodeURIComponent(addr)}`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        results?: Array<{ lat?: number; lng?: number; neighborhood?: string }>;
      };
      const first = data?.results?.[0];
      if (first && typeof first.lat === 'number' && typeof first.lng === 'number') {
        if (first.neighborhood && !neighborhood.trim()) {
          setNeighborhood(first.neighborhood);
        }
        return { lat: first.lat, lng: first.lng };
      }
    } catch {
      // fall through
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!user || !profile) {
      setAuthModalOpen(true);
      return;
    }
    if (!foodName.trim() || !exactAddress.trim()) {
      setErrorMsg('Please enter the food name and pickup address.');
      return;
    }
    if (new Date(expiresAt).getTime() <= Date.now()) {
      setErrorMsg('Safe-consumption deadline must be in the future.');
      return;
    }

    setPublishing(true);
    try {
      let resolvedCoords = coords;
      if (!resolvedCoords) {
        resolvedCoords = await resolveManualAddress(exactAddress);
      }
      if (!resolvedCoords) {
        setErrorMsg(
          'Please pick an address suggestion or click "Confirm Location" on the map below so FoodLoop can place an accurate neighborhood pin.'
        );
        setPublishing(false);
        return;
      }

      await publishDonation({
        donorId: user.uid,
        donorName: donorName.trim() || profile.organization || profile.displayName,
        donorType,
        foodName: foodName.trim(),
        category,
        description,
        imageUrl: imageUrl || getCategoryDefaultImage(category),
        quantity: Math.max(1, Number(quantity) || 1),
        unit: unit.trim() || 'items',
        servings: Math.max(1, Number(servings) || 1),
        dietary,
        preparedAt: new Date(preparedAt).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
        allergens,
        ingredients,
        storageConditions,
        pickupWindow,
        exactAddress: exactAddress.trim(),
        neighborhood: neighborhood.trim() || exactAddress.split(',').slice(-2).join(',').trim(),
        lat: resolvedCoords.lat,
        lng: resolvedCoords.lng,
        contactPhone: contactPhone.trim() || profile.phone || '',
        contactEmail: user.email || '',
      });

      showToast('Donation published! Nearby receivers can now see it on Explore Food.', 'success');
      setFoodName('');
      setDescription('');
      setIngredients('');
      setAllergens('');
      setPage('explore');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to publish donation.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12 pb-20">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
          Donate Surplus Food
        </h1>
        <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
          Share extra edible food quickly and safely. Your exact pickup address stays private until you approve a request.
        </p>
      </div>

      {!user && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-emerald-900 dark:text-emerald-200">
            Sign in or create a free account to publish donations and receive pickup requests.
          </p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#166534] text-white text-xs font-semibold cursor-pointer"
          >
            Sign In
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-6 sm:p-8 space-y-8"
      >
        {/* Food photo */}
        <div className="space-y-3">
          <label className="block text-sm font-semibold text-stone-900 dark:text-stone-100">
            Food Photo
          </label>
          <div className="grid sm:grid-cols-12 gap-4 items-start">
            <div className="sm:col-span-4 h-40 rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-700">
              <SmartImage src={imageUrl} alt="Donation preview" className="w-full h-full object-cover" />
            </div>
            <div className="sm:col-span-8 space-y-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-medium text-stone-800 dark:text-stone-200 hover:border-[#166534] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading photo…' : 'Upload Image (JPG/PNG/WebP, max 5 MB)'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
              <p className="text-xs text-stone-500 dark:text-stone-400">Or choose a matching category photograph:</p>
              <div className="flex flex-wrap gap-2">
                {PRESET_IMAGES.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setImageUrl(p.url)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                      imageUrl === p.url
                        ? 'border-[#166534] bg-emerald-50 dark:bg-emerald-950/40 text-[#166534] dark:text-emerald-300 font-medium'
                        : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Core food details */}
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Food Name *
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={foodName}
              onChange={(e) => setFoodName(e.target.value)}
              placeholder="e.g. Fresh Vegetable Biryani Trays"
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Food Category *
            </label>
            <select
              value={category}
              onChange={(e) => {
                const next = e.target.value as FoodCategory;
                setCategory(next);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            >
              {FOOD_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Description
            </label>
            <textarea
              rows={3}
              maxLength={1200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share packaging details, freshness notes, or pickup instructions."
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">Quantity *</label>
              <input
                type="number"
                required
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value) || 1)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">Unit *</label>
              <input
                type="text"
                required
                maxLength={40}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="boxes, kg, loaves"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">Est. Servings *</label>
              <input
                type="number"
                required
                min={1}
                value={servings}
                onChange={(e) => setServings(Number(e.target.value) || 1)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">Diet Type *</label>
              <div className="grid grid-cols-2 gap-1.5 h-[42px]">
                {(['veg', 'non-veg'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDietary(d)}
                    className={`rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                      dietary === d
                        ? 'border-[#166534] bg-emerald-50 dark:bg-emerald-950/40 text-[#166534] dark:text-emerald-300'
                        : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {d === 'veg' ? 'Veg' : 'Non-Veg'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Preparation Date &amp; Time *
            </label>
            <input
              type="datetime-local"
              required
              value={preparedAt}
              onChange={(e) => setPreparedAt(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Safe-Consumption Deadline *
            </label>
            <input
              type="datetime-local"
              required
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Ingredients
            </label>
            <input
              type="text"
              maxLength={400}
              value={ingredients}
              onChange={(e) => setIngredients(e.target.value)}
              placeholder="e.g. Basmati rice, mixed vegetables, mild spices"
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Allergen Information
            </label>
            <input
              type="text"
              maxLength={300}
              value={allergens}
              onChange={(e) => setAllergens(e.target.value)}
              placeholder="e.g. Dairy, nuts, gluten (or None)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Storage Conditions
            </label>
            <input
              type="text"
              maxLength={240}
              value={storageConditions}
              onChange={(e) => setStorageConditions(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Pickup Time Availability
            </label>
            <input
              type="text"
              maxLength={160}
              value={pickupWindow}
              onChange={(e) => setPickupWindow(e.target.value)}
              placeholder="e.g. Today 5:00 PM – 9:00 PM"
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
            />
          </div>
        </div>

        {/* Donor & Private Location */}
        <div className="pt-6 border-t border-stone-200 dark:border-stone-800 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-lg text-stone-900 dark:text-stone-100">
              Donor &amp; Pickup Location
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
              <ShieldCheck className="w-4 h-4 text-[#166534] dark:text-emerald-400" />
              Exact address kept private until approval
            </span>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">Donor Type</label>
              <select
                value={donorType}
                onChange={(e) => setDonorType(e.target.value as DonorType)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm capitalize"
              >
                <option value="restaurant">Restaurant</option>
                <option value="hotel">Hotel</option>
                <option value="supermarket">Supermarket</option>
                <option value="event">Event organizer</option>
                <option value="household">Household</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Donor / Business Name
              </label>
              <input
                type="text"
                maxLength={140}
                value={donorName}
                onChange={(e) => setDonorName(e.target.value)}
                placeholder={profile?.organization || profile?.displayName || 'Your name'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Private Contact Phone
              </label>
              <input
                type="tel"
                maxLength={40}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Shared after approval"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                Pickup Address *
              </label>
              <button
                type="button"
                disabled={locating}
                onClick={() => void handleDetectLocation()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
                {locating ? 'Detecting GPS…' : 'Detect My Location'}
              </button>
            </div>
            <PlacesAddressInput
              value={exactAddress}
              onChange={(val) => {
                setExactAddress(val);
              }}
              onSelect={(res) => {
                setExactAddress(res.address);
                setNeighborhood(res.neighborhood);
                setCoords({ lat: res.lat, lng: res.lng });
              }}
            />
            <LocationPickerMap
              initialCoords={coords}
              confirmedLabel={exactAddress}
              onConfirm={(loc) => {
                setCoords({ lat: loc.lat, lng: loc.lng });
                setExactAddress(loc.address);
                setNeighborhood(loc.neighborhood);
                showToast('Pickup location confirmed.', 'success');
              }}
            />
            {coords && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                Location pin locked ({neighborhood || 'neighborhood view'}). Only approximate coordinates are shown publicly.
              </p>
            )}
          </div>
        </div>

        {errorMsg && (
          <p className="text-sm text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 px-4 py-3 rounded-xl">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={publishing}
          className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {publishing ? 'Publishing Donation…' : 'Publish Donation'}
        </button>
      </form>

      {/* Manage donor's listings */}
      {myListings.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100">
            Your Listings
          </h2>
          <div className="divide-y divide-stone-200 dark:divide-stone-800 border-y border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] rounded-2xl overflow-hidden">
            {myListings.map((d) => (
              <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">{d.foodName}</p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    {d.remainingQuantity}/{d.quantity} {d.unit} · {d.status} · {d.neighborhood}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {d.status === 'Available' && (
                    <button
                      type="button"
                      disabled={listingBusyId === d.id}
                      onClick={async () => {
                        setListingBusyId(d.id);
                        try {
                          await updateDonationListing(d.id, { status: 'Cancelled' });
                          showToast('Listing cancelled.', 'info');
                        } catch (err: unknown) {
                          showToast(err instanceof Error ? err.message : 'Unable to cancel listing.', 'error');
                        } finally {
                          setListingBusyId(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 disabled:opacity-50 text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer"
                    >
                      {listingBusyId === d.id ? 'Updating…' : 'Cancel'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={listingBusyId === d.id}
                    onClick={async () => {
                      setListingBusyId(d.id);
                      try {
                        await deleteDonationListing(d.id);
                        showToast('Listing deleted.', 'info');
                      } catch (err: unknown) {
                        showToast(err instanceof Error ? err.message : 'Unable to delete listing.', 'error');
                      } finally {
                        setListingBusyId(null);
                      }
                    }}
                    aria-label="Delete listing"
                    className="p-1.5 rounded-lg text-stone-500 hover:text-orange-600 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
