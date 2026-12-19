import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { AlertCircle, Crosshair, ExternalLink, MapPin, Navigation } from 'lucide-react';
import type { Delivery, Donation, PublicProfile } from '../types';
import { formatDistance, getCountdownInfo, haversineKm } from '../lib/validation';
import { RoutePolyline, type RouteSummary } from './RoutePolyline';

interface NearbyPlaceMarker {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address?: string;
}

interface FoodLoopMapProps {
  donations: Donation[];
  ngos: PublicProfile[];
  deliveries: Delivery[];
  userLocation: { lat: number; lng: number } | null;
  onRequestLocation: () => void;
  onSelectDonation: (d: Donation) => void;
}

function NearbyPlacesFetcher({
  enabled,
  center,
  onResults,
}: {
  enabled: boolean;
  center: { lat: number; lng: number } | null;
  onResults: (places: NearbyPlaceMarker[]) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const lastKeyRef = useRef<string | null>(null);
  const onResultsRef = useRef(onResults);
  useEffect(() => {
    onResultsRef.current = onResults;
  });

  const centerKey = center ? `${center.lat.toFixed(3)},${center.lng.toFixed(3)}` : '';

  useEffect(() => {
    if (!enabled || !placesLib || !centerKey || !center) {
      onResultsRef.current([]);
      return;
    }
    const key = `${enabled}:${centerKey}`;
    if (lastKeyRef.current === key) return;
    let cancelled = false;
    lastKeyRef.current = key;

    placesLib.Place.searchNearby({
      fields: ['id', 'displayName', 'location', 'formattedAddress'],
      locationRestriction: {
        center: { lat: center.lat, lng: center.lng },
        radius: 3000,
      },
      includedPrimaryTypes: ['restaurant', 'bakery', 'supermarket'],
      maxResultCount: 10,
    })
      .then(({ places }) => {
        if (cancelled) return;
        const mapped: NearbyPlaceMarker[] = (places ?? [])
          .filter((p) => p.location != null)
          .map((p) => ({
            id: p.id || Math.random().toString(36).slice(2),
            name: p.displayName || 'Local Food Business',
            lat: p.location!.lat(),
            lng: p.location!.lng(),
            address: p.formattedAddress || undefined,
          }));
        onResultsRef.current(mapped);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.warn('Places nearby lookup unavailable:', err);
        onResultsRef.current([]);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, placesLib, centerKey]);

  return null;
}

function MapAutoFit({
  points,
}: {
  points: Array<{ lat: number; lng: number }>;
}) {
  const map = useMap();
  const key = points
    .slice(0, 12)
    .map((p) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`)
    .join('|');
  const fittedRef = useRef<string>('');

  useEffect(() => {
    if (!map || points.length === 0 || fittedRef.current === key) return;
    fittedRef.current = key;
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(13);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    points.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, 56);
  }, [map, key]);

  return null;
}

export function FoodLoopMap({
  donations,
  ngos,
  deliveries,
  userLocation,
  onRequestLocation,
  onSelectDonation,
}: FoodLoopMapProps) {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const [showAvailable, setShowAvailable] = useState(true);
  const [showUrgent, setShowUrgent] = useState(true);
  const [showNgos, setShowNgos] = useState(true);
  const [showRestaurants, setShowRestaurants] = useState(false);
  const [showVolunteers, setShowVolunteers] = useState(true);

  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlaceMarker[]>([]);
  const [activeInfo, setActiveInfo] = useState<
    | { kind: 'donation'; data: Donation }
    | { kind: 'ngo'; data: PublicProfile }
    | { kind: 'place'; data: NearbyPlaceMarker }
    | { kind: 'volunteer'; data: Delivery }
    | null
  >(null);
  const [routeTarget, setRouteTarget] = useState<google.maps.LatLngLiteral | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const visibleDonations = useMemo(() => {
    return donations.filter((d) => {
      const info = getCountdownInfo(d.expiresAt);
      if (info.isExpired) return false;
      if (info.isUrgent) return showUrgent;
      return showAvailable;
    });
  }, [donations, showAvailable, showUrgent]);

  const ngoMarkers = useMemo(
    () =>
      showNgos
        ? ngos.filter(
            (n) =>
              (n.isVerifiedNgo || n.role === 'receiver') &&
              typeof n.approxLat === 'number' &&
              typeof n.approxLng === 'number'
          )
        : [],
    [ngos, showNgos]
  );

  const activeVolunteerMarkers = useMemo(
    () =>
      showVolunteers
        ? deliveries.filter(
            (del) =>
              del.locationSharingActive &&
              typeof del.currentLat === 'number' &&
              typeof del.currentLng === 'number' &&
              del.status !== 'delivered' &&
              del.status !== 'cancelled'
          )
        : [],
    [deliveries, showVolunteers]
  );

  const allPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (userLocation) pts.push(userLocation);
    visibleDonations.forEach((d) => pts.push({ lat: d.approxLat, lng: d.approxLng }));
    ngoMarkers.forEach((n) => pts.push({ lat: n.approxLat!, lng: n.approxLng! }));
    activeVolunteerMarkers.forEach((v) => pts.push({ lat: v.currentLat!, lng: v.currentLng! }));
    return pts;
  }, [userLocation, visibleDonations, ngoMarkers, activeVolunteerMarkers]);

  const mapCenter = userLocation
    ? userLocation
    : visibleDonations.length > 0
      ? { lat: visibleDonations[0].approxLat, lng: visibleDonations[0].approxLng }
      : { lat: 20.5937, lng: 78.9629 };

  const searchCenter = userLocation || (visibleDonations[0] ? { lat: visibleDonations[0].approxLat, lng: visibleDonations[0].approxLng } : null);

  if (!mapsApiKey) {
    return (
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-8 text-center">
        <AlertCircle className="w-8 h-8 mx-auto mb-3 text-amber-600" />
        <h3 className="font-display font-semibold text-stone-900 dark:text-stone-100 mb-1">
          Google Maps API key required
        </h3>
        <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto">
          Configure <code className="font-mono text-xs">VITE_GOOGLE_MAPS_API_KEY</code> in your environment secrets to view live markers, Places discovery, and route navigation.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] overflow-hidden">
      {/* Map filter bar */}
      <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { label: 'Available food', active: showAvailable, toggle: () => setShowAvailable((v) => !v) },
              { label: 'Urgent', active: showUrgent, toggle: () => setShowUrgent((v) => !v) },
              { label: 'Verified NGOs', active: showNgos, toggle: () => setShowNgos((v) => !v) },
              { label: 'Restaurants nearby', active: showRestaurants, toggle: () => setShowRestaurants((v) => !v) },
              { label: 'Active deliveries', active: showVolunteers, toggle: () => setShowVolunteers((v) => !v) },
            ] as const
          ).map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={f.toggle}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                f.active
                  ? 'bg-[#166534] text-white'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onRequestLocation}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-[#166534] whitespace-nowrap cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5" />
          {userLocation ? 'Location Active' : 'Use My Location'}
        </button>
      </div>

      {/* Explicit-height Map container (CF2) */}
      <div className="relative w-full h-[440px] lg:h-[520px]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={mapCenter}
          defaultZoom={allPoints.length > 0 ? 12 : 4}
          gestureHandling="greedy"
          style={{ width: '100%', height: '100%' }}
        >
          <MapAutoFit points={allPoints} />
          <NearbyPlacesFetcher
            enabled={showRestaurants}
            center={searchCenter}
            onResults={setNearbyPlaces}
          />

          {routeTarget && userLocation && (
            <RoutePolyline
              origin={userLocation}
              destination={routeTarget}
              travelMode="DRIVING"
              onSummary={setRouteSummary}
              onError={setRouteError}
            />
          )}

          {/* Real user location marker */}
          {userLocation && (
            <AdvancedMarker position={userLocation} title="Your current location">
              <div className="w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md" />
            </AdvancedMarker>
          )}

          {/* Approximate donation markers (protects exact donor address) */}
          {visibleDonations.map((d) => {
            const info = getCountdownInfo(d.expiresAt);
            return (
              <AdvancedMarker
                key={d.id}
                position={{ lat: d.approxLat, lng: d.approxLng }}
                title={`${d.foodName} — ${d.donorName}`}
                onClick={() => setActiveInfo({ kind: 'donation', data: d })}
              >
                <div
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white shadow-md border border-white/80 whitespace-nowrap ${
                    info.isUrgent ? 'bg-[#ea580c]' : 'bg-[#166534]'
                  }`}
                >
                  {d.servings} meals
                </div>
              </AdvancedMarker>
            );
          })}

          {/* Verified NGO markers */}
          {ngoMarkers.map((ngo) => (
            <AdvancedMarker
              key={ngo.uid}
              position={{ lat: ngo.approxLat!, lng: ngo.approxLng! }}
              title={ngo.organization || ngo.displayName}
              onClick={() => setActiveInfo({ kind: 'ngo', data: ngo })}
            >
              <div className="px-2 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-medium shadow-md border border-white/80">
                NGO
              </div>
            </AdvancedMarker>
          ))}

          {/* Places API (New) nearby restaurants/bakeries/supermarkets */}
          {showRestaurants &&
            nearbyPlaces.map((p) => (
              <AdvancedMarker
                key={p.id}
                position={{ lat: p.lat, lng: p.lng }}
                title={p.name}
                onClick={() => setActiveInfo({ kind: 'place', data: p })}
              >
                <div className="w-3.5 h-3.5 rounded-full bg-amber-500 border-2 border-white shadow" />
              </AdvancedMarker>
            ))}

          {/* Authorized live volunteer markers */}
          {activeVolunteerMarkers.map((del) => (
            <AdvancedMarker
              key={del.requestId}
              position={{ lat: del.currentLat!, lng: del.currentLng! }}
              title={`Volunteer: ${del.volunteerName || 'Courier'}`}
              onClick={() => setActiveInfo({ kind: 'volunteer', data: del })}
            >
              <div className="px-2.5 py-1 rounded-lg bg-blue-700 text-white text-[11px] font-semibold shadow-md border border-white flex items-center gap-1">
                <Navigation className="w-3 h-3" />
                Live
              </div>
            </AdvancedMarker>
          ))}

          {/* InfoWindow */}
          {activeInfo?.kind === 'donation' && (
            <InfoWindow
              position={{ lat: activeInfo.data.approxLat, lng: activeInfo.data.approxLng }}
              onCloseClick={() => setActiveInfo(null)}
            >
              <div className="p-1 max-w-[230px] text-stone-900">
                <p className="font-semibold text-sm leading-snug">{activeInfo.data.foodName}</p>
                <p className="text-xs text-stone-600 mt-0.5">
                  {activeInfo.data.donorName} · {activeInfo.data.neighborhood}
                </p>
                <p className="text-xs text-stone-700 mt-1.5">
                  {activeInfo.data.remainingQuantity} {activeInfo.data.unit} · ~{activeInfo.data.servings} servings ·{' '}
                  {getCountdownInfo(activeInfo.data.expiresAt).label}
                </p>
                {userLocation && (
                  <p className="text-xs text-emerald-800 font-medium mt-1">
                    {formatDistance(
                      haversineKm(
                        userLocation.lat,
                        userLocation.lng,
                        activeInfo.data.approxLat,
                        activeInfo.data.approxLng
                      )
                    )}
                  </p>
                )}
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectDonation(activeInfo.data)}
                    className="px-2.5 py-1.5 rounded-md bg-[#166534] text-white text-xs font-medium cursor-pointer"
                  >
                    View &amp; Request
                  </button>
                  {userLocation && (
                    <button
                      type="button"
                      onClick={() =>
                        setRouteTarget({ lat: activeInfo.data.approxLat, lng: activeInfo.data.approxLng })
                      }
                      className="px-2 py-1.5 rounded-md border border-stone-300 text-stone-800 text-xs font-medium cursor-pointer"
                    >
                      Route
                    </button>
                  )}
                </div>
              </div>
            </InfoWindow>
          )}

          {activeInfo?.kind === 'ngo' && (
            <InfoWindow
              position={{ lat: activeInfo.data.approxLat!, lng: activeInfo.data.approxLng! }}
              onCloseClick={() => setActiveInfo(null)}
            >
              <div className="p-1 max-w-[200px] text-stone-900">
                <p className="font-semibold text-sm">{activeInfo.data.organization || activeInfo.data.displayName}</p>
                <p className="text-xs text-stone-600 mt-0.5">{activeInfo.data.city || 'Community partner'}</p>
              </div>
            </InfoWindow>
          )}

          {activeInfo?.kind === 'place' && (
            <InfoWindow
              position={{ lat: activeInfo.data.lat, lng: activeInfo.data.lng }}
              onCloseClick={() => setActiveInfo(null)}
            >
              <div className="p-1 max-w-[220px] text-stone-900">
                <p className="font-semibold text-sm">{activeInfo.data.name}</p>
                {activeInfo.data.address && <p className="text-xs text-stone-600 mt-0.5">{activeInfo.data.address}</p>}
                <p className="text-[11px] text-stone-500 mt-1">Nearby food business via Google Places</p>
              </div>
            </InfoWindow>
          )}

          {activeInfo?.kind === 'volunteer' && (
            <InfoWindow
              position={{ lat: activeInfo.data.currentLat!, lng: activeInfo.data.currentLng! }}
              onCloseClick={() => setActiveInfo(null)}
            >
              <div className="p-1 max-w-[210px] text-stone-900">
                <p className="font-semibold text-sm">{activeInfo.data.foodName}</p>
                <p className="text-xs text-stone-600 mt-0.5">
                  Volunteer: {activeInfo.data.volunteerName} · {activeInfo.data.status.replace(/_/g, ' ')}
                </p>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>

        {visibleDonations.length === 0 && !showRestaurants && activeVolunteerMarkers.length === 0 && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
            <div className="px-4 py-2 rounded-xl bg-white/95 dark:bg-[#141D17]/95 border border-stone-200 dark:border-stone-700 text-xs text-stone-700 dark:text-stone-200 shadow-sm flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#166534]" />
              No active donation pins yet. Enable &ldquo;Restaurants nearby&rdquo; or publish the first donation.
            </div>
          </div>
        )}
      </div>

      {/* Route summary & privacy notice strip */}
      <div className="px-4 py-3 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-stone-400">
        {routeSummary ? (
          <div className="flex items-center gap-3 text-stone-900 dark:text-stone-100 font-medium">
            <span className="tabular-nums">
              Approx route: {(routeSummary.distanceMeters / 1000).toFixed(1)} km ·{' '}
              {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min drive
            </span>
            {routeTarget && (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${routeTarget.lat},${routeTarget.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#166534] dark:text-emerald-400 underline"
              >
                Open Directions <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setRouteTarget(null);
                setRouteSummary(null);
              }}
              className="text-stone-500 hover:text-stone-900 dark:hover:text-white underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        ) : routeError ? (
          <span className="text-amber-700 dark:text-amber-400">{routeError}</span>
        ) : (
          <span>
            Map pins show approximate neighborhood locations. Exact pickup addresses are revealed only after approval.
          </span>
        )}
        <div className="flex items-center gap-3 shrink-0 text-[11px]">
          <span>Green: Available</span>
          <span>Orange: Urgent</span>
          <span>Blue: Active delivery</span>
        </div>
      </div>
    </div>
  );
}
