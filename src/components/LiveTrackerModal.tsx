import { useState } from 'react';
import { AdvancedMarker, Map as GoogleMap } from '@vis.gl/react-google-maps';
import { ExternalLink, Navigation, X } from 'lucide-react';
import type { Delivery } from '../types';
import { RoutePolyline, type RouteSummary } from './RoutePolyline';

interface LiveTrackerModalProps {
  delivery: Delivery;
  onClose: () => void;
}

export function LiveTrackerModal({ delivery, onClose }: LiveTrackerModalProps) {
  const [summary, setSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const hasLiveCourier =
    delivery.locationSharingActive &&
    typeof delivery.currentLat === 'number' &&
    typeof delivery.currentLng === 'number';
  const hasPickup = typeof delivery.pickupLat === 'number' && typeof delivery.pickupLng === 'number';
  const hasDropoff = typeof delivery.dropoffLat === 'number' && typeof delivery.dropoffLng === 'number';

  const origin = hasLiveCourier
    ? { lat: delivery.currentLat!, lng: delivery.currentLng! }
    : hasPickup
      ? { lat: delivery.pickupLat!, lng: delivery.pickupLng! }
      : null;
  const destination = hasDropoff
    ? { lat: delivery.dropoffLat!, lng: delivery.dropoffLng! }
    : hasPickup
      ? { lat: delivery.pickupLat!, lng: delivery.pickupLng! }
      : null;

  const fallbackCenter = origin || destination || { lat: 20.5937, lng: 78.9629 };
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="fl-animate-in w-full max-w-2xl rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display font-bold text-lg text-stone-900 dark:text-stone-100">
              Live Delivery Tracker
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {delivery.foodName || 'Food Donation'} · Volunteer: {delivery.volunteerName || 'Assigned'} ·{' '}
              {delivery.status.replace(/_/g, ' ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tracker"
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="h-[360px] w-full relative">
          {mapsApiKey ? (
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={fallbackCenter}
              defaultZoom={origin || destination ? 13 : 4}
              gestureHandling="greedy"
              style={{ width: '100%', height: '100%' }}
            >
              {origin && destination && (
                <RoutePolyline
                  origin={origin}
                  destination={destination}
                  travelMode="DRIVING"
                  onSummary={setSummary}
                  onError={setRouteError}
                />
              )}

              {hasPickup && (
                <AdvancedMarker position={{ lat: delivery.pickupLat!, lng: delivery.pickupLng! }} title="Donor pickup">
                  <div className="px-2 py-1 rounded-md bg-[#166534] text-white text-[11px] font-semibold shadow">
                    Pickup
                  </div>
                </AdvancedMarker>
              )}

              {hasDropoff && (
                <AdvancedMarker position={{ lat: delivery.dropoffLat!, lng: delivery.dropoffLng! }} title="Receiver destination">
                  <div className="px-2 py-1 rounded-md bg-[#ea580c] text-white text-[11px] font-semibold shadow">
                    Drop-off
                  </div>
                </AdvancedMarker>
              )}

              {hasLiveCourier && (
                <AdvancedMarker
                  position={{ lat: delivery.currentLat!, lng: delivery.currentLng! }}
                  title={`Live position: ${delivery.volunteerName || 'Volunteer'}`}
                >
                  <div className="px-2.5 py-1 rounded-full bg-blue-700 text-white text-[11px] font-semibold shadow-md border border-white flex items-center gap-1">
                    <Navigation className="w-3 h-3" />
                    Courier
                  </div>
                </AdvancedMarker>
              )}
            </GoogleMap>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-stone-500">
              Google Maps API key is required for the live map view.
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-stone-200 dark:border-stone-800 space-y-2 text-sm">
          {!hasLiveCourier && (
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Live GPS position will appear here once the assigned volunteer starts sharing location during transit.
            </p>
          )}
          {summary && (
            <p className="text-sm font-medium text-stone-900 dark:text-stone-100 tabular-nums">
              Remaining distance: {(summary.distanceMeters / 1000).toFixed(1)} km · Estimated arrival:{' '}
              {Math.max(1, Math.round(summary.durationMillis / 60000))} min
            </p>
          )}
          {routeError && <p className="text-xs text-amber-700 dark:text-amber-400">{routeError}</p>}
          {hasDropoff && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${delivery.dropoffLat},${delivery.dropoffLng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#166534] dark:text-emerald-400 underline"
            >
              Open route in Google Maps <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Location sharing stops automatically as soon as delivery is completed or cancelled.
          </p>
        </div>
      </div>
    </div>
  );
}
