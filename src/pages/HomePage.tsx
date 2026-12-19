import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Clock, MapPin, ShieldCheck, Star } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { pledgeToRescueDrive } from '../services/foodloopService';
import { getCountdownInfo, isDonationLive } from '../lib/validation';
import { GENERATED_IMAGES, getCategoryDefaultImage, type Donation, type RescueDrive } from '../types';
import { SmartImage } from '../components/SmartImage';

function AnimatedCounter({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (value === 0) {
      setDisplay(0);
      return;
    }
    const start = performance.now();
    const duration = 650;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className="tabular-nums">{display.toLocaleString()}</span>;
}

export function HomePage({ onSelectDonation }: { onSelectDonation: (d: Donation) => void }) {
  const { setPage, donations, publicProfiles, rescueDrives, reviews, user, profile, setAuthModalOpen, showToast } = useApp();
  const [pledgingDrive, setPledgingDrive] = useState<RescueDrive | null>(null);
  const [pledgeMeals, setPledgeMeals] = useState(10);
  const [pledgeNote, setPledgeNote] = useState('');
  const [pledgeBusy, setPledgeBusy] = useState(false);

  const liveDonations = useMemo(
    () => donations.filter((d) => isDonationLive(d)),
    [donations]
  );

  const urgentDonations = useMemo(
    () => liveDonations.filter((d) => getCountdownInfo(d.expiresAt).isUrgent),
    [liveDonations]
  );

  const stats = useMemo(() => {
    const mealsFromProfiles = publicProfiles.reduce((acc, p) => acc + (p.mealsShared ?? 0), 0);
    const kgFromProfiles = publicProfiles.reduce((acc, p) => acc + (p.foodSavedKg ?? 0), 0);
    const verifiedNgos = publicProfiles.filter((p) => p.isVerifiedNgo).length;
    return {
      mealsShared: mealsFromProfiles,
      foodSavedKg: Math.round(kgFromProfiles),
      activeDonations: liveDonations.length,
      verifiedNgos,
    };
  }, [publicProfiles, liveDonations]);

  const topHeroes = useMemo(
    () => publicProfiles.filter((p) => (p.mealsShared ?? 0) > 0 || (p.points ?? 0) > 0).slice(0, 5),
    [publicProfiles]
  );

  const partnerNgos = useMemo(
    () => publicProfiles.filter((p) => p.role === 'receiver' || p.isVerifiedNgo).slice(0, 6),
    [publicProfiles]
  );

  const handlePledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pledgingDrive) return;
    if (!user || !profile) {
      setAuthModalOpen(true);
      return;
    }
    setPledgeBusy(true);
    try {
      await pledgeToRescueDrive({
        drive: pledgingDrive,
        donorId: user.uid,
        donorName: profile.organization || profile.displayName,
        meals: Math.max(1, Number(pledgeMeals) || 1),
        note: pledgeNote,
      });
      showToast(`Pledged ${pledgeMeals} meals to "${pledgingDrive.title}".`, 'success');
      setPledgingDrive(null);
      setPledgeNote('');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to submit pledge.', 'error');
    } finally {
      setPledgeBusy(false);
    }
  };

  return (
    <div className="space-y-20 sm:space-y-28 pb-20">
      {/* Hero Section — Balanced 2-Column Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-sm font-medium text-[#166534] dark:text-emerald-400">
              Don&apos;t Waste Food. Share Hope.
            </p>
            <h1
              className="font-display font-bold tracking-tight text-stone-900 dark:text-stone-50 leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
            >
              Your Extra Food Can Make Someone&apos;s Day.
            </h1>
            <p className="text-base sm:text-lg text-stone-600 dark:text-stone-300 leading-relaxed max-w-xl">
              Connect surplus food with people who need it. Every meal shared is a step towards a hunger-free community — completely free, safe, and transparent.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPage('donate')}
                className="px-6 py-3 rounded-xl bg-[#166534] hover:bg-[#15803d] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                Donate Food
              </button>
              <button
                type="button"
                onClick={() => setPage('explore')}
                className="px-6 py-3 rounded-xl border border-stone-300 dark:border-stone-700 hover:border-[#166534] text-stone-900 dark:text-stone-100 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                Find Food
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-3xl overflow-hidden border border-stone-200 dark:border-stone-800 h-72 sm:h-96 lg:h-full lg:min-h-[420px]">
              <SmartImage
                src={GENERATED_IMAGES.hero}
                alt="A chef handing a box of fresh surplus vegetables and sourdough bread to a community volunteer in a sunlit kitchen"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Verified Live Platform Impact Row */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-stone-200 dark:border-stone-800 py-7">
          <div>
            <p className="font-display text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-50">
              <AnimatedCounter value={stats.mealsShared} />
            </p>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">Verified meals shared</p>
          </div>
          <div>
            <p className="font-display text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-50">
              <AnimatedCounter value={stats.foodSavedKg} /> kg
            </p>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">Surplus food rescued</p>
          </div>
          <div>
            <p className="font-display text-3xl sm:text-4xl font-bold text-[#166534] dark:text-emerald-400">
              <AnimatedCounter value={stats.activeDonations} />
            </p>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">Active donations live now</p>
          </div>
          <div>
            <p className="font-display text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-50">
              <AnimatedCounter value={stats.verifiedNgos} />
            </p>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">Verified NGO partners</p>
          </div>
        </div>
      </section>

      {/* How FoodLoop Works — Clean Editorial Numbering */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50 tracking-tight">
            How FoodLoop Works
          </h2>
          <p className="mt-2 text-stone-600 dark:text-stone-400">
            Four simple steps move fresh surplus food safely from kitchens and stores to tables where it matters.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 border-t border-stone-200 dark:border-stone-800 pt-8">
          {[
            {
              num: '01.',
              title: 'List Surplus Safely',
              desc: 'Share food details, safe-consumption deadline, allergens, and neighborhood pickup window in under a minute.',
            },
            {
              num: '02.',
              title: 'Match & Approve',
              desc: 'Nearby NGOs and community members discover listings on the live map and request only the quantity they need.',
            },
            {
              num: '03.',
              title: 'Pickup or Volunteer Delivery',
              desc: 'Approved receivers freely choose Self-Pickup with directions or Volunteer Delivery with optional live tracking.',
            },
            {
              num: '04.',
              title: 'Verify via QR or OTP',
              desc: 'Confirm handover with a unique code to protect everyone, update live impact stats, and earn Food Hero badges.',
            },
          ].map((step) => (
            <div key={step.num} className="space-y-2.5">
              <p className="font-mono text-sm font-semibold text-[#166534] dark:text-emerald-400 tabular-nums">
                {step.num}
              </p>
              <h3 className="font-display font-semibold text-lg text-stone-900 dark:text-stone-100">
                {step.title}
              </h3>
              <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured & Urgent Food Rescue Opportunities */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50 tracking-tight">
              Featured Food Donations
            </h2>
            <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
              Live community listings verified in real time. {urgentDonations.length > 0 ? `${urgentDonations.length} urgent rescue${urgentDonations.length === 1 ? '' : 's'} closing soon.` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPage('explore')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer"
          >
            Explore all &amp; map <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {liveDonations.length === 0 ? (
          <div className="grid lg:grid-cols-12 gap-6 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] overflow-hidden items-stretch">
            <div className="lg:col-span-5 h-56 lg:h-auto">
              <SmartImage
                src={GENERATED_IMAGES.cookedMeals}
                alt="Freshly prepared grain bowls ready for donation"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center space-y-4">
              <h3 className="font-display text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100">
                No active listings right now — be the first donor today
              </h3>
              <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed max-w-lg">
                FoodLoop shows only real, verified food donations from live accounts. If your kitchen, bakery, supermarket, or event has safe surplus food, publish it in seconds and alert nearby receivers.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setPage('donate')}
                  className="px-5 py-2.5 rounded-xl bg-[#166534] hover:bg-[#15803d] text-white text-sm font-medium cursor-pointer"
                >
                  Publish a Donation
                </button>
                <button
                  type="button"
                  onClick={() => setPage('explore')}
                  className="px-5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-sm font-medium cursor-pointer"
                >
                  Open Live Map
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {liveDonations.slice(0, 6).map((d) => {
              const info = getCountdownInfo(d.expiresAt);
              return (
                <article
                  key={d.id}
                  className="group rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] overflow-hidden flex flex-col hover:border-[#166534]/50 transition-colors"
                >
                  <div className="h-48 overflow-hidden relative">
                    <SmartImage
                      src={d.imageUrl || getCategoryDefaultImage(d.category)}
                      alt={d.foodName}
                      fallbackTitle={d.foodName}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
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
                    <p className="text-sm text-stone-600 dark:text-stone-400 mt-1 tabular-nums">
                      {d.remainingQuantity} {d.unit} · ~{d.servings} servings
                    </p>
                    <div className="mt-3 text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{d.donorName} · {d.neighborhood}</span>
                    </div>
                    <div className="mt-auto pt-4 flex items-center justify-between">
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
      </section>

      {/* Rescue Together — Collaborative NGO Drives */}
      {rescueDrives.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50 tracking-tight">
              Rescue Together
            </h2>
            <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
              Multiple donors contribute meals together to fulfill one community NGO&apos;s food requirement.
            </p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {rescueDrives.slice(0, 6).map((drv) => {
              const pct = Math.min(100, Math.round((drv.pledgedMeals / Math.max(1, drv.targetMeals)) * 100));
              return (
                <div
                  key={drv.id}
                  className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-6 space-y-4"
                >
                  <div>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {drv.ngoName} · {drv.status}
                    </p>
                    <h3 className="font-display font-semibold text-lg text-stone-900 dark:text-stone-100 mt-1">
                      {drv.title}
                    </h3>
                    {drv.description && (
                      <p className="text-sm text-stone-600 dark:text-stone-400 mt-1.5 line-clamp-2">{drv.description}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium tabular-nums">
                      <span className="text-stone-900 dark:text-stone-100">{drv.pledgedMeals} meals pledged</span>
                      <span className="text-stone-500">Goal: {drv.targetMeals}</span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                      <div
                        className="h-full bg-[#166534] dark:bg-emerald-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  {drv.status === 'Active' && (
                    <button
                      type="button"
                      onClick={() => setPledgingDrive(drv)}
                      className="w-full py-2.5 rounded-xl border border-[#166534] text-[#166534] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold cursor-pointer"
                    >
                      Pledge Meals
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Top Food Heroes & Verified NGO Partners */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-10">
        <div>
          <h2 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50 tracking-tight mb-4">
            Top Food Heroes
          </h2>
          {topHeroes.length === 0 ? (
            <p className="text-sm text-stone-600 dark:text-stone-400 border-t border-stone-200 dark:border-stone-800 pt-4">
              Completed donations automatically award points, meals-saved milestones, and Food Hero badges here.
            </p>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-stone-800 border-y border-stone-200 dark:border-stone-800">
              {topHeroes.map((hero, idx) => (
                <div key={hero.uid} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {idx + 1}. {hero.organization || hero.displayName}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {hero.role} {hero.city ? `· ${hero.city}` : ''}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-[#166534] dark:text-emerald-400 tabular-nums shrink-0">
                    {hero.mealsShared ?? 0} meals
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50 tracking-tight mb-4">
            NGO Partners
          </h2>
          {partnerNgos.length === 0 ? (
            <p className="text-sm text-stone-600 dark:text-stone-400 border-t border-stone-200 dark:border-stone-800 pt-4">
              Community kitchens and NGOs who register on FoodLoop appear here to build transparent local trust.
            </p>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-stone-800 border-y border-stone-200 dark:border-stone-800">
              {partnerNgos.map((ngo) => (
                <div key={ngo.uid} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate flex items-center gap-1.5">
                      {ngo.organization || ngo.displayName}
                      {ngo.isVerifiedNgo && <ShieldCheck className="w-4 h-4 text-[#166534] dark:text-emerald-400 shrink-0" />}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {ngo.city || 'Community receiver'} · {ngo.isVerifiedNgo ? 'Verified NGO' : 'Registered partner'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Verified Community Stories & Reviews */}
      {reviews.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50 tracking-tight mb-6">
            Verified Handover Stories
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {reviews.slice(0, 6).map((rev) => (
              <blockquote
                key={rev.id}
                className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-6 space-y-3"
              >
                <div className="flex items-center gap-1 text-[#ea580c]">
                  {Array.from({ length: rev.rating }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-current" />
                  ))}
                </div>
                <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                  &ldquo;{rev.comment || 'Smooth, safe, and respectful handover.'}&rdquo;
                </p>
                <footer className="text-xs text-stone-500 dark:text-stone-400">
                  {rev.authorName} {rev.authorRole ? `· ${rev.authorRole}` : ''}
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* Closing CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl bg-[#166534] text-white px-6 sm:px-12 py-12 sm:py-16 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-3">
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight" style={{ textWrap: 'balance' }}>
              One Donation Can Change Someone&apos;s Day. Join FoodLoop and Make Every Meal Matter.
            </h2>
            <p className="text-emerald-100 text-sm sm:text-base max-w-2xl">
              Restaurants, hotels, supermarkets, households, and event organizers — turn edible surplus into community nourishment in minutes.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-3">
            <button
              type="button"
              onClick={() => setPage('donate')}
              className="px-6 py-3 rounded-xl bg-white text-[#166534] font-semibold text-sm hover:bg-emerald-50 cursor-pointer"
            >
              Donate Food
            </button>
          </div>
        </div>
      </section>

      {/* Rescue Together Pledge Modal */}
      {pledgingDrive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handlePledge}
            className="fl-animate-in w-full max-w-md rounded-2xl bg-white dark:bg-[#141D17] border border-stone-200 dark:border-stone-800 p-6 space-y-4"
          >
            <h3 className="font-display font-bold text-lg text-stone-900 dark:text-stone-100">
              Pledge to {pledgingDrive.title}
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Hosted by {pledgingDrive.ngoName} · {pledgingDrive.pledgedMeals}/{pledgingDrive.targetMeals} meals pledged
            </p>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Meals you can contribute
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={pledgeMeals}
                onChange={(e) => setPledgeMeals(Number(e.target.value) || 1)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Note (optional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={pledgeNote}
                onChange={(e) => setPledgeNote(e.target.value)}
                placeholder="e.g. Fresh bread trays ready Friday 5 PM"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0D130F] text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPledgingDrive(null)}
                className="px-4 py-2 rounded-lg text-sm text-stone-600 dark:text-stone-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pledgeBusy}
                className="px-5 py-2 rounded-lg bg-[#166534] text-white text-sm font-medium cursor-pointer"
              >
                {pledgeBusy ? 'Pledging…' : 'Confirm Pledge'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
