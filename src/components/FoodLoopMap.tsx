import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, ExternalLink, MapPin } from 'lucide-react';
import type { Delivery, Donation, PublicProfile } from '../types';
import { formatDistance, getCountdownInfo, haversineKm } from '../lib/validation';

interface NearbyPlaceMarker {
  id: string;
  name: string;
  kind?: string;
  lat: number;
  lng: number;
  address?: string;
}

interface RouteSummary {
  distanceMeters: number;
  durationSeconds: number;
}

interface FoodLoopMapProps {
  donations: Donation[];
  ngos: PublicProfile[];
  deliveries: Delivery[];
  userLocation: { lat: number; lng: number } | null;
  onRequestLocation: () => void;
  onSelectDonation: (d: Donation) => void;
}

function escapeText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeBadgeIcon(label: string, bg: string, extraStyle = '') {
  return L.divIcon({
    className: 'foodloop-pin',
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;padding:4px 9px;border-radius:8px;background:${bg};color:#ffffff;font-size:11px;font-weight:600;line-height:1.1;white-space:nowrap;border:1.5px solid rgba(255,255,255,0.92);box-shadow:0 3px 10px rgba(0,0,0,0.22);${extraStyle}">${escapeText(label)}</div>`,
    iconSize: [0, 0],
    iconAnchor: [32, 14],
    popupAnchor: [0, -16],
  });
}

function makeDotIcon(bg: string, size = 14) {
  return L.divIcon({
    className: 'foodloop-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.28);"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function createDonationPopup(
  d: Donation,
  userLocation: { lat: number; lng: number } | null,
  onSelect: () => void,
  onRoute: () => void
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'p-1 max-w-[230px] text-stone-900';

  const title = document.createElement('p');
  title.className = 'font-semibold text-sm leading-snug m-0';
  title.textContent = d.foodName;
  wrap.appendChild(title);

  const meta = document.createElement('p');
  meta.className = 'text-xs text-stone-600 mt-0.5 mb-0';
  meta.textContent = `${d.donorName} · ${d.neighborhood}`;
  wrap.appendChild(meta);

  const qty = document.createElement('p');
  qty.className = 'text-xs text-stone-700 mt-1.5 mb-0';
  qty.textContent = `${d.remainingQuantity} ${d.unit} · ~${d.servings} servings · ${getCountdownInfo(d.expiresAt).label}`;
  wrap.appendChild(qty);

  if (userLocation) {
    const dist = document.createElement('p');
    dist.className = 'text-xs text-emerald-800 font-medium mt-1 mb-0';
    dist.textContent = formatDistance(haversineKm(userLocation.lat, userLocation.lng, d.approxLat, d.approxLng));
    wrap.appendChild(dist);
  }

  const actions = document.createElement('div');
  actions.className = 'mt-2.5 flex items-center gap-2';

  const viewBtn = document.createElement('button');
  viewBtn.type = 'button';
  viewBtn.className = 'px-2.5 py-1.5 rounded-md bg-[#166534] text-white text-xs font-medium cursor-pointer border-0';
  viewBtn.textContent = 'View & Request';
  viewBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onSelect();
  });
  actions.appendChild(viewBtn);

  if (userLocation) {
    const routeBtn = document.createElement('button');
    routeBtn.type = 'button';
    routeBtn.className = 'px-2 py-1.5 rounded-md border border-stone-300 bg-white text-stone-800 text-xs font-medium cursor-pointer';
    routeBtn.textContent = 'Route';
    routeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onRoute();
    });
    actions.appendChild(routeBtn);
  }

  wrap.appendChild(actions);
  return wrap;
}

function createSimplePopup(heading: string, line1: string, line2?: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'p-1 max-w-[220px] text-stone-900';

  const title = document.createElement('p');
  title.className = 'font-semibold text-sm m-0';
  title.textContent = heading;
  wrap.appendChild(title);

  if (line1) {
    const p1 = document.createElement('p');
    p1.className = 'text-xs text-stone-600 mt-0.5 mb-0';
    p1.textContent = line1;
    wrap.appendChild(p1);
  }

  if (line2) {
    const p2 = document.createElement('p');
    p2.className = 'text-[11px] text-stone-500 mt-1 mb-0';
    p2.textContent = line2;
    wrap.appendChild(p2);
  }

  return wrap;
}

export function FoodLoopMap({
  donations,
  ngos,
  deliveries,
  userLocation,
  onRequestLocation,
  onSelectDonation,
}: FoodLoopMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);
  const fittedKeyRef = useRef<string>('');
  const userPannedRef = useRef(false);

  const onSelectDonationRef = useRef(onSelectDonation);
  useEffect(() => {
    onSelectDonationRef.current = onSelectDonation;
  });

  const [showAvailable, setShowAvailable] = useState(true);
  const [showUrgent, setShowUrgent] = useState(true);
  const [showNgos, setShowNgos] = useState(true);
  const [showRestaurants, setShowRestaurants] = useState(false);
  const [showVolunteers, setShowVolunteers] = useState(true);

  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlaceMarker[]>([]);
  const [routeTarget, setRouteTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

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

  const searchCenter = userLocation || (visibleDonations[0] ? { lat: visibleDonations[0].approxLat, lng: visibleDonations[0].approxLng } : null);
  const searchCenterKey = searchCenter ? `${searchCenter.lat.toFixed(3)},${searchCenter.lng.toFixed(3)}` : '';

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter = userLocation
      ? [userLocation.lat, userLocation.lng] as [number, number]
      : visibleDonations.length > 0
        ? [visibleDonations[0].approxLat, visibleDonations[0].approxLng] as [number, number]
        : [20.5937, 78.9629] as [number, number];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: userLocation || visibleDonations.length > 0 ? 12 : 4,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);

    map.on('dragstart', () => {
      userPannedRef.current = true;
    });

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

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

  // Fetch nearby food businesses via free Overpass API proxy
  useEffect(() => {
    if (!showRestaurants || !searchCenterKey || !searchCenter) {
      setNearbyPlaces([]);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/nearby-food?lat=${encodeURIComponent(searchCenter.lat)}&lng=${encodeURIComponent(searchCenter.lng)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : { places: [] }))
      .then((data: { places?: NearbyPlaceMarker[] }) => {
        setNearbyPlaces(Array.isArray(data.places) ? data.places : []);
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name !== 'AbortError') {
          setNearbyPlaces([]);
        }
      });

    return () => controller.abort();
  }, [showRestaurants, searchCenterKey]);

  // Sync markers and fit bounds cleanly
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    if (userLocation) {
      const userMarker = L.marker([userLocation.lat, userLocation.lng], {
        icon: makeDotIcon('#2563eb', 16),
        title: 'Your current location',
        zIndexOffset: 500,
      }).bindPopup(createSimplePopup('Your Location', `${userLocation.lat.toFixed(5)}, ${userLocation.lng.toFixed(5)}`));
      layer.addLayer(userMarker);
      boundsPoints.push([userLocation.lat, userLocation.lng]);
    }

    visibleDonations.forEach((d) => {
      const info = getCountdownInfo(d.expiresAt);
      const marker = L.marker([d.approxLat, d.approxLng], {
        icon: makeBadgeIcon(`${d.servings} meals`, info.isUrgent ? '#ea580c' : '#166534'),
        title: `${d.foodName} — ${d.donorName}`,
        zIndexOffset: info.isUrgent ? 300 : 200,
      });
      marker.bindPopup(() =>
        createDonationPopup(
          d,
          userLocation,
          () => onSelectDonationRef.current(d),
          () => setRouteTarget({ lat: d.approxLat, lng: d.approxLng })
        )
      );
      layer.addLayer(marker);
      boundsPoints.push([d.approxLat, d.approxLng]);
    });

    ngoMarkers.forEach((ngo) => {
      const marker = L.marker([ngo.approxLat!, ngo.approxLng!], {
        icon: makeBadgeIcon('NGO', '#0f172a'),
        title: ngo.organization || ngo.displayName,
        zIndexOffset: 150,
      }).bindPopup(
        createSimplePopup(
          ngo.organization || ngo.displayName,
          ngo.city || 'Verified community partner'
        )
      );
      layer.addLayer(marker);
      boundsPoints.push([ngo.approxLat!, ngo.approxLng!]);
    });

    if (showRestaurants) {
      nearbyPlaces.forEach((p) => {
        const marker = L.marker([p.lat, p.lng], {
          icon: makeDotIcon('#f59e0b', 12),
          title: p.name,
        }).bindPopup(
          createSimplePopup(
            p.name,
            p.address || (p.kind ? `Nearby ${p.kind}` : 'Nearby food business'),
            'Source: OpenStreetMap Overpass'
          )
        );
        layer.addLayer(marker);
      });
    }

    activeVolunteerMarkers.forEach((del) => {
      const marker = L.marker([del.currentLat!, del.currentLng!], {
        icon: makeBadgeIcon('Live', '#1d4ed8'),
        title: `Volunteer: ${del.volunteerName || 'Courier'}`,
        zIndexOffset: 450,
      }).bindPopup(
        createSimplePopup(
          del.foodName || 'Active Delivery',
          `Volunteer: ${del.volunteerName || 'Courier'} · ${del.status.replace(/_/g, ' ')}`
        )
      );
      layer.addLayer(marker);
      boundsPoints.push([del.currentLat!, del.currentLng!]);
    });

    const fitKey = boundsPoints
      .slice(0, 12)
      .map((pt) => {
        const [lat, lng] = pt as [number, number];
        return `${lat.toFixed(2)},${lng.toFixed(2)}`;
      })
      .join('|');

    if (boundsPoints.length > 0 && fitKey !== fittedKeyRef.current && !userPannedRef.current) {
      fittedKeyRef.current = fitKey;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 13, { animate: true });
      } else {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [52, 52], maxZoom: 15 });
      }
    }
  }, [userLocation, visibleDonations, ngoMarkers, showRestaurants, nearbyPlaces, activeVolunteerMarkers]);

  // Compute driving route via free OSRM proxy
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (routeLayerRef.current) {
      routeLayerRef.current.remove();
      routeLayerRef.current = null;
    }

    if (!routeTarget || !userLocation) {
      setRouteSummary(null);
      setRouteError(null);
      setRouteLoading(false);
      return;
    }

    const controller = new AbortController();
    setRouteLoading(true);
    setRouteError(null);

    fetch(
      `/api/route?origin=${encodeURIComponent(`${userLocation.lat},${userLocation.lng}`)}&destination=${encodeURIComponent(`${routeTarget.lat},${routeTarget.lng}`)}`,
      { signal: controller.signal }
    )
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || 'Could not compute route right now.');
        }
        return res.json() as Promise<{
          distanceMeters: number;
          durationSeconds: number;
          coordinates: Array<[number, number]>;
        }>;
      })
      .then((data) => {
        if (!mapRef.current) return;
        setRouteLoading(false);
        setRouteSummary({
          distanceMeters: data.distanceMeters,
          durationSeconds: data.durationSeconds,
        });
        if (Array.isArray(data.coordinates) && data.coordinates.length > 0) {
          const polyline = L.polyline(data.coordinates, {
            color: '#166534',
            weight: 5,
            opacity: 0.85,
          }).addTo(mapRef.current);
          routeLayerRef.current = polyline;
          mapRef.current.fitBounds(polyline.getBounds(), { padding: [48, 48] });
        }
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name === 'AbortError') return;
        setRouteLoading(false);
        setRouteSummary(null);
        setRouteError(err instanceof Error ? err.message : 'Unable to compute route.');
      });

    return () => controller.abort();
  }, [routeTarget, userLocation]);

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
          onClick={() => {
            userPannedRef.current = false;
            onRequestLocation();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-[#166534] whitespace-nowrap cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5" />
          {userLocation ? 'Location Active' : 'Use My Location'}
        </button>
      </div>

      {/* Explicit-height Leaflet Map container */}
      <div className="relative w-full h-[440px] lg:h-[520px]">
        <div ref={containerRef} className="w-full h-full" />

        {visibleDonations.length === 0 && !showRestaurants && activeVolunteerMarkers.length === 0 && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 z-[400] flex justify-center">
            <div className="px-4 py-2 rounded-xl bg-white/95 dark:bg-[#141D17]/95 border border-stone-200 dark:border-stone-700 text-xs text-stone-700 dark:text-stone-200 shadow-sm flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#166534]" />
              No active donation pins yet. Enable &ldquo;Restaurants nearby&rdquo; or publish the first donation.
            </div>
          </div>
        )}
      </div>

      {/* Route summary & privacy notice strip */}
      <div className="px-4 py-3 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-stone-400">
        {routeLoading ? (
          <span className="text-stone-700 dark:text-stone-300 font-medium">Calculating route…</span>
        ) : routeSummary ? (
          <div className="flex flex-wrap items-center gap-3 text-stone-900 dark:text-stone-100 font-medium">
            <span className="tabular-nums">
              Approx route: {(routeSummary.distanceMeters / 1000).toFixed(1)} km ·{' '}
              {Math.max(1, Math.round(routeSummary.durationSeconds / 60))} min drive
            </span>
            {routeTarget && userLocation && (
              <a
                href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${userLocation.lat},${userLocation.lng};${routeTarget.lat},${routeTarget.lng}`}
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
