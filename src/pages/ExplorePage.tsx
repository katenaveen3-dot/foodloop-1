import { useMemo, useState } from 'react';
import { Clock, Crosshair, Map as MapIcon, Search, Sparkles } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatDistance, getCountdownInfo, haversineKm, isDonationLive } from '../lib/validation';
import { FOOD_CATEGORIES, getCategoryDefaultImage, type Donation, type SmartMatchResult } from '../types';
import { FoodLoopMap } from '../components/FoodLoopMap';
import { SmartImage } from '../components/SmartImage';

export function ExplorePage({ onSelectDonation }: { onSelectDonation: (d: Donation) => void }) {
  const {
    donations,
    donationsLoading,
    publicProfiles,
    deliveries,
    userLocation,
    requestUserLocation,
    profile,
    showToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [dietary, setDietary] = useState<'all' | 'veg' | 'non-veg'>('all');
  const [maxDistanceKm, setMaxDistanceKm] = useState<number>(0);
  const [minServings, setMinServings] = useState<number>(0);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [showMap, setShowMap] = useState(true);

  const [matchServings, setMatchServings] = useState(15);
  const [matching, setMatching] = useState(false);
  const [matches, setMatches] = useState<SmartMatchResult[] | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);

  const liveDonations = useMemo(
    () => donations.filter((d) => isDonationLive(d)),
    [donations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return liveDonations
      .map((d) => {
        const distKm = userLocation
          ? haversineKm(userLocation.lat, userLocation.lng, d.approxLat, d.approxLng)
          : null;
        return { d, distKm, info: getCountdownInfo(d.expiresAt) };
      })
      .filter(({ d, distKm, info }) => {
        if (category !== 'All' && d.category !== category) return false;
        if (dietary !== 'all' && d.dietary !== dietary) return false;
        if (urgentOnly && !info.isUrgent) return false;
        if (minServings > 0 && d.servings < minServings) return false;
        if (maxDistanceKm > 0 && distKm !== null && distKm > maxDistanceKm) return false;
        if (q) {
          const hay = `${d.foodName} ${d.donorName} ${d.neighborhood} ${d.category} ${d.description ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.distKm !== null && b.distKm !== null) return a.distKm - b.distKm;
        return a.info.hoursLeft - b.info.hoursLeft;
      });
  }, [liveDonations, search, category, dietary, urgentOnly, minServings, maxDistanceKm, userLocation]);

  const handleSmartMatch = async () => {
    if (liveDonations.length === 0) {
      showToast('No live donations available to match yet.', 'info');
      return;
    }
    setMatching(true);
    setMatchError(null);
    try {
      const payload = liveDonations.slice(0, 20).map((d) => ({
        id: d.id,
        foodName: d.foodName,
        category: d.category,
        dietary: d.dietary,
        servings: d.servings,
        remainingQuantity: d.remainingQuantity,
        unit: d.unit,
        neighborhood: d.neighborhood,
        distanceKm: userLocation
          ? Number(haversineKm(userLocation.lat, userLocation.lng, d.approxLat, d.approxLng).toFixed(1))
          : null,
        hoursLeft: Number(getCountdownInfo(d.expiresAt).hoursLeft.toFixed(1)),
      }));

      const res = await fetch('/api/gemini/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requiredServings: matchServings,
          dietary: dietary !== 'all' ? dietary : profile?.dietaryPref || 'all',
          preferredCategories: category !== 'All' ? [category] : [],
          userNeighborhood: profile?.city || '',
          donations: payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Smart Match unavailable.');
      setMatches(data.matches ?? []);
    } catch (err: unknown) {
      setMatchError(err instanceof Error ? err.message : 'Unable to run Smart Food Match.');
    } finally {
      setMatching(false);
    }
  };

  const matchById = useMemo(() => {
    const record: Record<string, SmartMatchResult> = {};
    (matches ?? []).forEach((m) => {
      record[m.donationId] = m;
    });
    return record;
  }, [matches]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
            Explore Food Nearby
          </h1>
          <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
            Discover verified surplus food on the interactive map, filter by urgency or diet, and request meals for free.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void requestUserLocation()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141D17] text-xs font-medium text-stone-800 dark:text-stone-200 hover:border-[#166534] cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5" />
            {userLocation ? 'GPS Connected' : 'Near Me'}
          </button>
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <MapIcon className="w-3.5 h-3.5" />
            {showMap ? 'Hide Map' : 'Show Map'}
          </button>
        </div>
      </div>

      {/* Filter & AI Smart Match Controls */}
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-4 sm:p-5 space-y-4">
        <div className="grid md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search food name, donor, or neighborhood…"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100"
            />
          </div>

          <select
            value={dietary}
            onChange={(e) => setDietary(e.target.value as 'all' | 'veg' | 'non-veg')}
            className="md:col-span-2 px-3 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm text-stone-800 dark:text-stone-200"
          >
            <option value="all">All diets</option>
            <option value="veg">Vegetarian</option>
            <option value="non-veg">Non-Vegetarian</option>
          </select>

          <select
            value={maxDistanceKm}
            onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
            className="md:col-span-2 px-3 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm text-stone-800 dark:text-stone-200"
          >
            <option value={0}>Any distance</option>
            <option value={2}>Within 2 km</option>
            <option value={5}>Within 5 km</option>
            <option value={15}>Within 15 km</option>
            <option value={30}>Within 30 km</option>
          </select>

          <select
            value={minServings}
            onChange={(e) => setMinServings(Number(e.target.value))}
            className="md:col-span-2 px-3 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm text-stone-800 dark:text-stone-200"
          >
            <option value={0}>Any quantity</option>
            <option value={5}>5+ servings</option>
            <option value={15}>15+ servings</option>
            <option value={30}>30+ servings</option>
          </select>

          <button
            type="button"
            onClick={() => setUrgentOnly((v) => !v)}
            className={`md:col-span-1 px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              urgentOnly
                ? 'bg-[#ea580c] text-white'
                : 'border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
            }`}
          >
            Urgent
          </button>
        </div>

        {/* Category filter tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {['All', ...FOOD_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-[#166534] text-white'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Smart Food Match Bar */}
        <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
            <Sparkles className="w-4 h-4 text-[#166534] dark:text-emerald-400 shrink-0" />
            <span className="font-medium text-stone-800 dark:text-stone-200">Smart Food Match:</span>
            <span>Need ~</span>
            <input
              type="number"
              min={1}
              max={500}
              value={matchServings}
              onChange={(e) => setMatchServings(Math.max(1, Number(e.target.value) || 1))}
              className="w-16 px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-xs tabular-nums"
            />
            <span>servings</span>
          </div>
          <div className="flex items-center gap-2">
            {matches && (
              <button
                type="button"
                onClick={() => setMatches(null)}
                className="text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 underline cursor-pointer"
              >
                Clear matches
              </button>
            )}
            <button
              type="button"
              disabled={matching}
              onClick={() => void handleSmartMatch()}
              className="px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#15803d] disabled:opacity-50 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {matching ? 'Finding Matches…' : 'Recommend Best Food'}
            </button>
          </div>
        </div>

        {matchError && (
          <p className="text-xs text-amber-700 dark:text-amber-400">{matchError}</p>
        )}
      </div>

      {/* Interactive Google Map */}
      {showMap && (
        <FoodLoopMap
          donations={filtered.map((f) => f.d)}
          ngos={publicProfiles}
          deliveries={deliveries}
          userLocation={userLocation}
          onRequestLocation={() => void requestUserLocation()}
          onSelectDonation={onSelectDonation}
        />
      )}

      {/* Results Header */}
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-stone-700 dark:text-stone-300 tabular-nums">
          {filtered.length} donation{filtered.length === 1 ? '' : 's'} available
        </p>
        {maxDistanceKm > 0 && !userLocation && (
          <p className="text-xs text-stone-500">Enable &ldquo;Near Me&rdquo; to apply distance filtering.</p>
        )}
      </div>

      {/* Listing Cards */}
      {donationsLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 rounded-2xl bg-stone-200/60 dark:bg-stone-800/50 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-12 text-center space-y-2">
          <h3 className="font-display font-semibold text-lg text-stone-900 dark:text-stone-100">
            No matching donations found
          </h3>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            Try clearing filters or check back soon as local donors publish fresh surplus food.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map(({ d, distKm, info }) => {
            const match = matchById[d.id];
            return (
              <article
                key={d.id}
                className={`rounded-2xl border bg-white dark:bg-[#141D17] overflow-hidden flex flex-col transition-colors ${
                  match
                    ? 'border-[#166534] dark:border-emerald-500'
                    : 'border-stone-200 dark:border-stone-800 hover:border-[#166534]/50'
                }`}
              >
                <div className="h-44 overflow-hidden">
                  <SmartImage
                    src={d.imageUrl || getCategoryDefaultImage(d.category)}
                    alt={d.foodName}
                    fallbackTitle={d.foodName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {d.category} · {d.dietary === 'veg' ? 'Veg' : 'Non-Veg'} ·{' '}
                    <span className={info.isUrgent ? 'text-[#ea580c] dark:text-orange-400 font-semibold' : ''}>
                      {info.label}
                    </span>
                  </p>
                  <h3 className="font-display font-semibold text-lg text-stone-900 dark:text-stone-100 mt-1 leading-snug">
                    {d.foodName}
                  </h3>
                  <p className="text-sm text-stone-700 dark:text-stone-300 mt-1 tabular-nums">
                    {d.remainingQuantity} {d.unit} · ~{d.servings} servings
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5">
                    {d.donorName} · {d.neighborhood}
                    {distKm !== null ? ` · ${formatDistance(distKm)}` : ''}
                  </p>

                  {match && (
                    <div className="mt-3 p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-900 dark:text-emerald-200">
                      <span className="font-semibold tabular-nums">Smart Match ({Math.round(match.score)}/100):</span>{' '}
                      {match.reason}
                    </div>
                  )}

                  <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs text-stone-500">
                      <Clock className="w-3.5 h-3.5" />
                      {d.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectDonation(d)}
                      className="px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#15803d] text-white text-xs font-medium cursor-pointer"
                    >
                      Request Food
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
