import { useCallback, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Search } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';

interface SelectedAddress {
  address: string;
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

export function PlacesAddressInput(props: PlacesAddressInputProps) {
  const hasKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  if (!hasKey) {
    return (
      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          placeholder={props.placeholder || 'Enter full pickup address'}
          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
        />
      </div>
    );
  }
  return <PlacesAddressInputInner {...props} />;
}

function PlacesAddressInputInner({
  value,
  onChange,
  onSelect,
  placeholder = 'Search street address or enter manually',
}: PlacesAddressInputProps) {
  const placesLib = useMapsLibrary('places');
  const [open, setOpen] = useState(false);
  const { suggestions, isLoading, error, retry, resetSession } = useAutocompleteSuggestions(open ? value : '');

  const handlePick = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: ['formattedAddress', 'location', 'displayName', 'addressComponents'],
        });
        const lat = place.location?.lat();
        const lng = place.location?.lng();
        const address = place.formattedAddress || suggestion.placePrediction.text.text;
        const components = place.addressComponents ?? [];
        const locality =
          components.find((c) => c.types.includes('sublocality') || c.types.includes('neighborhood'))?.longText ||
          components.find((c) => c.types.includes('locality'))?.longText ||
          address.split(',').slice(-2).join(',').trim();

        onChange(address);
        setOpen(false);
        resetSession();

        if (lat !== undefined && lng !== undefined) {
          onSelect({ address, neighborhood: locality, lat, lng });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Place detail fetch failed:', err);
      }
    },
    [placesLib, onChange, onSelect, resetSession]
  );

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
          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
        />
      </div>

      {error && open && (
        <div className="mt-1.5 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>Address suggestions unavailable. You can enter manually.</span>
          <button type="button" onClick={retry} className="underline font-medium cursor-pointer shrink-0">
            Retry
          </button>
        </div>
      )}

      {open && (isLoading || suggestions.length > 0) && (
        <ul className="absolute z-30 left-0 right-0 mt-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141D17] shadow-lg overflow-hidden max-h-60 overflow-y-auto">
          {isLoading && suggestions.length === 0 && (
            <li className="px-3.5 py-2.5 text-xs text-stone-500">Searching addresses…</li>
          )}
          {suggestions.map((suggestion) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handlePick(suggestion);
                  }}
                  className="w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-sm text-stone-800 dark:text-stone-100 transition-colors cursor-pointer"
                >
                  <MapPin className="w-4 h-4 text-[#166534] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="leading-snug">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
