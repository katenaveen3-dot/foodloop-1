import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertCircle, CheckCircle2, Crosshair, Loader2, MapPin } from 'lucide-react';

export interface ConfirmedLocation {
  lat: number;
  lng: number;
  address: string;
  neighborhood: string;
}

interface LocationPickerMapProps {
  initialCoords?: { lat: number; lng: number } | null;
  confirmedLabel?: string;
  onConfirm: (loc: ConfirmedLocation) => void;
  buttonLabel?: string;
  heightClass?: string;
}

function makePinIcon(confirmed: boolean) {
  const color = confirmed ? '#166534' : '#ea580c';
  return L.divIcon({
    className: 'foodloop-pin',
    html: `<div style="width:28px;height:28px;border-radius:9999px 9999px 9999px 4px;transform:rotate(-45deg);background:${color};border:3px solid #ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;transform:rotate(45deg);"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });
}

export function LocationPickerMap({
  initialCoords,
  confirmedLabel,
  onConfirm,
  buttonLabel = 'Confirm Location',
  heightClass = 'h-[280px] sm:h-[340px]',
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number } | null>(
    initialCoords ?? null
  );
  const [isConfirmed, setIsConfirmed] = useState<boolean>(Boolean(initialCoords));
  const [geoLoading, setGeoLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const placeOrMoveMarker = useCallback((lat: number, lng: number, zoomTo = false) => {
    const map = mapRef.current;
    if (!map) return;

    if (!markerRef.current) {
      const marker = L.marker([lat, lng], {
        draggable: true,
        icon: makePinIcon(false),
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        setSelectedCoords({ lat: pos.lat, lng: pos.lng });
        setIsConfirmed(false);
        setStatusNote('Marker adjusted. Click "Confirm Selected Location" to save.');
      });

      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([lat, lng]);
      markerRef.current.setIcon(makePinIcon(false));
    }

    if (zoomTo) {
      map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true });
    }
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const startLat = initialCoords?.lat ?? 20.5937;
    const startLng = initialCoords?.lng ?? 78.9629;
    const startZoom = initialCoords ? 15 : 4;

    const map = L.map(containerRef.current, {
      center: [startLat, startLng],
      zoom: startZoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      setSelectedCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
      setIsConfirmed(false);
      setErrorMsg(null);
      setStatusNote('Pin placed. Drag to fine-tune or click "Confirm Selected Location".');
      placeOrMoveMarker(e.latlng.lat, e.latlng.lng, false);
    });

    mapRef.current = map;

    if (initialCoords) {
      placeOrMoveMarker(initialCoords.lat, initialCoords.lng, true);
    }

    // Ensure proper tile sizing after render transitions
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Sync when parent selects an address from search autocomplete
  const extKey = initialCoords ? `${initialCoords.lat.toFixed(5)},${initialCoords.lng.toFixed(5)}` : '';
  useEffect(() => {
    if (!initialCoords || !mapRef.current) return;
    setSelectedCoords(initialCoords);
    placeOrMoveMarker(initialCoords.lat, initialCoords.lng, true);
  }, [extKey, placeOrMoveMarker]);

  const handleRequestGps = () => {
    setErrorMsg(null);
    setStatusNote(null);

    if (!('geolocation' in navigator)) {
      setErrorMsg(
        'Your browser does not support GPS geolocation. Tap anywhere on the map below to set your location manually.'
      );
      return;
    }

    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setGeoLoading(false);
        setSelectedCoords({ lat, lng });
        setIsConfirmed(false);
        placeOrMoveMarker(lat, lng, true);
        setStatusNote('GPS location detected. Drag the marker or tap the map to adjust, then confirm below.');
      },
      (error) => {
        setGeoLoading(false);
        switch (error.code) {
          case error.PERMISSION_DENIED:
            setErrorMsg(
              'Location permission was denied. Please allow location access in your browser settings, or click directly on the map to place your pin.'
            );
            break;
          case error.POSITION_UNAVAILABLE:
            setErrorMsg(
              'GPS appears disabled or location information is unavailable on this device. Enable GPS or click on the map to set your pin manually.'
            );
            break;
          case error.TIMEOUT:
            setErrorMsg(
              'The GPS location request timed out. Please move near a window, retry, or click on the map to place your pin.'
            );
            break;
          default:
            setErrorMsg(
              'Unable to detect your location right now. You can click directly on the map to choose your location.'
            );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  };

  const handleConfirmSelected = async () => {
    if (!selectedCoords) {
      handleRequestGps();
      return;
    }
    setConfirming(true);
    setErrorMsg(null);

    let address = `${selectedCoords.lat.toFixed(5)}, ${selectedCoords.lng.toFixed(5)}`;
    let neighborhood = 'Selected area';

    try {
      const res = await fetch(`/api/geocode?latlng=${selectedCoords.lat},${selectedCoords.lng}`);
      if (res.ok) {
        const data = (await res.json()) as { displayName?: string; neighborhood?: string };
        if (data.displayName) address = data.displayName;
        if (data.neighborhood) neighborhood = data.neighborhood;
      }
    } catch {
      // Keep exact lat/lng fallback cleanly
    } finally {
      setConfirming(false);
      setIsConfirmed(true);
      markerRef.current?.setIcon(makePinIcon(true));
      setStatusNote(`Location confirmed: ${selectedCoords.lat.toFixed(5)}, ${selectedCoords.lng.toFixed(5)}`);
      onConfirm({
        lat: selectedCoords.lat,
        lng: selectedCoords.lng,
        address,
        neighborhood,
      });
    }
  };

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-[#0D130F] overflow-hidden">
      {/* Top action bar */}
      <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#141D17]">
        <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
          <MapPin className="w-4 h-4 text-[#166534] dark:text-emerald-400 shrink-0" />
          <span>Click map or drag pin to adjust location</span>
        </div>

        <button
          type="button"
          onClick={handleRequestGps}
          disabled={geoLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#166534] hover:bg-[#15803d] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
        >
          {geoLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Detecting GPS…
            </>
          ) : (
            <>
              <Crosshair className="w-3.5 h-3.5" />
              {selectedCoords ? 'Re-detect GPS' : buttonLabel}
            </>
          )}
        </button>
      </div>

      {/* Explicit-height Leaflet Map Container */}
      <div ref={containerRef} className={`w-full ${heightClass} relative`} />

      {/* Error / Status Messages */}
      {errorMsg && (
        <div className="mx-3 mt-3 px-3.5 py-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900 text-xs text-orange-900 dark:text-orange-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusNote && !errorMsg && (
        <div className="mx-3 mt-3 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#166534] dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>{statusNote}</span>
        </div>
      )}

      {/* Coordinates Display + Confirm Action */}
      <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs space-y-0.5">
          {selectedCoords ? (
            <>
              <p className="font-mono font-semibold text-stone-900 dark:text-stone-100 tabular-nums">
                Lat: {selectedCoords.lat.toFixed(6)} · Lng: {selectedCoords.lng.toFixed(6)}
              </p>
              {confirmedLabel && isConfirmed && (
                <p className="text-stone-500 dark:text-stone-400 truncate max-w-[300px] sm:max-w-[420px]">
                  {confirmedLabel}
                </p>
              )}
            </>
          ) : (
            <p className="text-stone-500 dark:text-stone-400">
              No pin selected yet. Click &ldquo;{buttonLabel}&rdquo; or tap anywhere on the map.
            </p>
          )}
        </div>

        <button
          type="button"
          disabled={confirming || geoLoading}
          onClick={() => void handleConfirmSelected()}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            isConfirmed
              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-[#166534] dark:text-emerald-300 border border-[#166534]/30'
              : 'bg-[#ea580c] hover:bg-orange-700 text-white'
          }`}
        >
          {confirming ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving…
            </>
          ) : isConfirmed ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Location Confirmed
            </>
          ) : (
            selectedCoords ? 'Confirm Selected Location' : buttonLabel
          )}
        </button>
      </div>
    </div>
  );
}
