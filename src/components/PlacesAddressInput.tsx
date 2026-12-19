import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search } from 'lucide-react';

interface SelectedAddress {
  address: string;
  neighborhood: string;
  lat: number;
  lng: number;
}

interface SearchResultItem {
  placeId: string;
  displayName: string;
  neighborhood: string;
  lat: number;
  lng: number;
}

interface PlacesAddressInputProps {
  value: string;
  onChange: (val: string) => void;
  onSelect: (result: SelectedAddress) => void;
  placeholder?: string;
}

/**
 * Address search input powered by OpenStreetMap Nominatim via /api/geocode.
 * Requires zero API keys.
 */
export function PlacesAddressInput({
  value,
  onChange,
  onSelect,
  placeholder = 'Search street address or enter manually',
}: PlacesAddressInputProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const lastQueryRef = useRef('');

  useEffect(() => {
    const q = value.trim();
    if (!open || q.length < 3) {
      setResults([]);
      setLoading(false);
      return;
    }
    if (lastQueryRef.current === q) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      lastQueryRef.current = q;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/geocode?mode=search&q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Search unavailable');
        const data = (await res.json()) as { results?: SearchResultItem[] };
        setResults(data.results ?? []);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError('Address suggestions unavailable. You can still pick a pin on the map.');
          setResults([]);
        }
      } finally {
        setLoading(false);
      }
    }, 400);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [value, open]);

  return (
    <div className="relative">
      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 180)}
          placeholder={placeholder}
          className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
        />
        {loading && (
          <Loader2 className="w-4 h-4 text-stone-400 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {error && open && (
        <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">{error}</p>
      )}

      {open && results.length > 0 && (
        <ul className="absolute z-30 left-0 right-0 mt-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141D17] shadow-lg overflow-hidden max-h-60 overflow-y-auto">
          {results.map((item) => (
            <li key={item.placeId}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  lastQueryRef.current = item.displayName;
                  onChange(item.displayName);
                  setOpen(false);
                  setResults([]);
                  onSelect({
                    address: item.displayName,
                    neighborhood: item.neighborhood,
                    lat: item.lat,
                    lng: item.lng,
                  });
                }}
                className="w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-sm text-stone-800 dark:text-stone-100 transition-colors cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-[#166534] dark:text-emerald-400 shrink-0 mt-0.5" />
                <span className="leading-snug">{item.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
