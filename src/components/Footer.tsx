import { useApp } from '../contexts/AppContext';

export function Footer() {
  const { setPage } = useApp();

  return (
    <footer className="border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#0D130F]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <p className="font-display text-lg font-bold text-[#166534] dark:text-emerald-400">FoodLoop</p>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Don&apos;t Waste Food. Share Hope. Always free for communities.
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-6 text-xs font-medium text-stone-600 dark:text-stone-400">
          <button type="button" onClick={() => setPage('home')} className="hover:text-stone-900 dark:hover:text-white cursor-pointer">
            Home
          </button>
          <button type="button" onClick={() => setPage('explore')} className="hover:text-stone-900 dark:hover:text-white cursor-pointer">
            Explore Food
          </button>
          <button type="button" onClick={() => setPage('donate')} className="hover:text-stone-900 dark:hover:text-white cursor-pointer">
            Donate Food
          </button>
          <button type="button" onClick={() => setPage('dashboard')} className="hover:text-stone-900 dark:hover:text-white cursor-pointer">
            My Dashboard
          </button>
          <a
            href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-stone-900 dark:hover:text-white"
          >
            Maps Terms
          </a>
        </nav>
      </div>
    </footer>
  );
}
