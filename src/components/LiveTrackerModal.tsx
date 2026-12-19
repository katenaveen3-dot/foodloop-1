import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { ExternalLink, X } from 'lucide-react';
import type { Delivery } from '../types';

interface LiveTrackerModalProps {
  delivery: Delivery;
  onClose: () => void;
}

interface RouteSummary {
  distanceMeters: number;
  durationSeconds: number;
}

function makeLabelIcon(text: string, bg: string, roundedFull = false) {
  return L.divIcon({
    className: 'foodloop-pin',
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;padding:4px 9px;border-radius:${roundedFull ? '9999px' : '7px'};background:${bg};color:#ffffff;font-size:11px;font-weight:600;line-height:1.1;white-space:nowrap;border:1.5px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.25);">${text}</div>`,
    iconSize: [0, 0],
    iconAnchor: [28, 12],
  });
}

export function LiveTrackerModal({ delivery, onClose }: LiveTrackerModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);

  const [summary, setSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const hasLiveCourier =
    delivery.locationSharingActive &&
    typeof delivery.currentLat === 'number' &&
    typeof delivery.currentLng === 'number';
  const hasPickup = typeof delivery.pickupLat === 'number' && typeof delivery.pickupLng === 'number';
  const hasDropoff = typeof delivery.dropoffLat === 'number' && typeof delivery.dropoffLng === 'number';

  const originLat = hasLiveCourier ? delivery.currentLat! : hasPickup ? delivery.pickupLat! : null;
  const originLng = hasLiveCourier ? delivery.currentLng! : hasPickup ? delivery.pickupLng! : null;
  const destLat = hasDropoff ? delivery.dropoffLat! : hasPickup ? delivery.pickupLat! : null;
  const destLng = hasDropoff ? delivery.dropoffLng! : hasPickup ? delivery.pickupLng! : null;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const startLat = originLat ?? destLat ?? 20.5937;
    const startLng = originLng ?? destLng ?? 78.9629;

    const map = L.map(containerRef.current, {
      center: [startLat, startLng],
      zoom: originLat !== null || destLat !== null ? 13 : 4,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  // Update markers cleanly whenever live GPS updates
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const pts: L.LatLngExpression[] = [];

    if (hasPickup) {
      layer.addLayer(
        L.marker([delivery.pickupLat!, delivery.pickupLng!], {
          icon: makeLabelIcon('Pickup', '#166534'),
          title: 'Donor pickup',
        })
      );
      pts.push([delivery.pickupLat!, delivery.pickupLng!]);
    }

    if (hasDropoff) {
      layer.addLayer(
        L.marker([delivery.dropoffLat!, delivery.dropoffLng!], {
          icon: makeLabelIcon('Drop-off', '#ea580c'),
          title: 'Receiver destination',
        })
      );
      pts.push([delivery.dropoffLat!, delivery.dropoffLng!]);
    }

    if (hasLiveCourier) {
      layer.addLayer(
        L.marker([delivery.currentLat!, delivery.currentLng!], {
          icon: makeLabelIcon('Courier', '#1d4ed8', true),
          title: `Live position: ${delivery.volunteerName || 'Volunteer'}`,
          zIndexOffset: 500,
        })
      );
      pts.push([delivery.currentLat!, delivery.currentLng!]);
    }

    if (pts.length === 1) {
      map.setView(pts[0], 14, { animate: true });
    } else if (pts.length > 1) {
      map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 15 });
    }
  }, [
    hasPickup,
    hasDropoff,
    hasLiveCourier,
    delivery.pickupLat,
    delivery.pickupLng,
    delivery.dropoffLat,
    delivery.dropoffLng,
    delivery.currentLat,
    delivery.currentLng,
    delivery.volunteerName,
  ]);

  // Draw route polyline via free OSRM proxy
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (routeLayerRef.current) {
      routeLayerRef.current.remove();
      routeLayerRef.current = null;
    }

    if (originLat === null || originLng === null || destLat === null || destLng === null) {
      setSummary(null);
      setRouteError(null);
      return;
    }

    if (Math.abs(originLat - destLat) < 0.0001 && Math.abs(originLng - destLng) < 0.0001) {
      setSummary(null);
      setRouteError(null);
      return;
    }

    const controller = new AbortController();
    fetch(
      `/api/route?origin=${encodeURIComponent(`${originLat},${originLng}`)}&destination=${encodeURIComponent(`${destLat},${destLng}`)}`,
      { signal: controller.signal }
    )
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Route preview temporarily unavailable.');
        }
        return res.json() as Promise<{
          distanceMeters: number;
          durationSeconds: number;
          coordinates: Array<[number, number]>;
        }>;
      })
      .then((data) => {
        if (!mapRef.current) return;
        setRouteError(null);
        setSummary({
          distanceMeters: data.distanceMeters,
          durationSeconds: data.durationSeconds,
        });
        if (Array.isArray(data.coordinates) && data.coordinates.length > 0) {
          const line = L.polyline(data.coordinates, {
            color: '#166534',
            weight: 5,
            opacity: 0.85,
          }).addTo(mapRef.current);
          routeLayerRef.current = line;
          mapRef.current.fitBounds(line.getBounds(), { padding: [44, 44] });
        }
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name === 'AbortError') return;
        setSummary(null);
        setRouteError(err instanceof Error ? err.message : 'Unable to calculate route.');
      });

    return () => controller.abort();
  }, [originLat, originLng, destLat, destLng]);

  const directionsHref =
    originLat !== null && originLng !== null && destLat !== null && destLng !== null
      ? `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${originLat},${originLng};${destLat},${destLng}`
      : hasDropoff
        ? `https://www.openstreetmap.org/?mlat=${delivery.dropoffLat}&mlon=${delivery.dropoffLng}#map=16/${delivery.dropoffLat}/${delivery.dropoffLng}`
        : null;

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
          <div ref={containerRef} className="w-full h-full" />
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
              {Math.max(1, Math.round(summary.durationSeconds / 60))} min
            </p>
          )}
          {routeError && <p className="text-xs text-amber-700 dark:text-amber-400">{routeError}</p>}
          {directionsHref && (
            <a
              href={directionsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#166534] dark:text-emerald-400 underline"
            >
              Open route in OpenStreetMap <ExternalLink className="w-3 h-3" />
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
