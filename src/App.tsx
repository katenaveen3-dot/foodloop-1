import { useState } from 'react';
import { X } from 'lucide-react';
import { AppProvider, useApp } from './contexts/AppContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { AuthOnboardingModal } from './components/AuthOnboardingModal';
import { DonationDetailModal } from './components/DonationDetailModal';
import { FoodBuddyChat } from './components/FoodBuddyChat';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { DonatePage } from './pages/DonatePage';
import { DashboardPage } from './pages/DashboardPage';
import type { Donation } from './types';

function FoodLoopShell() {
  const { page, toast, clearToast } = useApp();
  const [selectedDonation, setSelectedDonation] = useState<Donation | null>(null);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFBF9] text-[#111A14] dark:bg-[#0D130F] dark:text-[#F1F5F2] transition-colors duration-200">
      <Navbar />

      <main className="flex-1">
        {page === 'home' && <HomePage onSelectDonation={setSelectedDonation} />}
        {page === 'explore' && <ExplorePage onSelectDonation={setSelectedDonation} />}
        {page === 'donate' && <DonatePage />}
        {page === 'dashboard' && <DashboardPage />}
      </main>

      <Footer />

      <AuthOnboardingModal />
      <FoodBuddyChat />

      {selectedDonation && (
        <DonationDetailModal
          donation={selectedDonation}
          onClose={() => setSelectedDonation(null)}
        />
      )}

      {toast && (
        <div className="fixed bottom-4 left-4 z-50 max-w-sm">
          <div
            className={`fl-animate-in rounded-xl border px-4 py-3 shadow-lg text-sm flex items-start justify-between gap-3 ${
              toast.tone === 'error'
                ? 'bg-orange-50 dark:bg-orange-950/90 border-orange-200 dark:border-orange-800 text-orange-900 dark:text-orange-100'
                : toast.tone === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                  : 'bg-white dark:bg-[#141D17] border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={clearToast}
              aria-label="Dismiss notification"
              className="opacity-60 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <FoodLoopShell />
    </AppProvider>
  );
}
