import { useState, useRef, useEffect } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { isDonationLive } from '../lib/validation';

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
}

const STARTERS = [
  'How do I donate surplus food safely?',
  'Show me meals available right now',
  'How does Self-Pickup vs Volunteer Delivery work?',
];

export function FoodBuddyChat() {
  const { donations } = useApp();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text: 'Hi! I am FoodBuddy. Ask me how to list surplus food, find active meals nearby, verify QR/OTP handovers, or store food safely.',
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || loading) return;
    setInput('');
    const nextHistory = [...messages, { role: 'user' as const, text: trimmed }];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const activeListings = donations.filter((d) => isDonationLive(d)).slice(0, 12).map((d) => ({
        foodName: d.foodName,
        category: d.category,
        servings: d.servings,
        dietary: d.dietary,
        remainingQuantity: d.remainingQuantity,
        unit: d.unit,
        neighborhood: d.neighborhood,
        expiresAt: d.expiresAt,
      }));

      const res = await fetch('/api/gemini/foodbuddy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages.slice(-6),
          activeDonations: activeListings,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'FoodBuddy is temporarily unavailable.');
      }
      setMessages((prev) => [...prev, { role: 'assistant', text: data.reply }]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to reach FoodBuddy right now.';
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `FoodBuddy notice: ${msg}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#166534] hover:bg-[#15803d] text-white text-sm font-medium shadow-lg transition-transform hover:-translate-y-0.5 cursor-pointer"
        >
          <MessageCircle className="w-4 h-4" />
          <span>FoodBuddy</span>
        </button>
      ) : (
        <div className="fl-animate-in w-[calc(100vw-2rem)] sm:w-[370px] h-[480px] max-h-[75vh] rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3.5 bg-[#166534] text-white flex items-center justify-between">
            <div>
              <h3 className="font-display font-semibold text-sm leading-tight">FoodBuddy</h3>
              <p className="text-[11px] text-emerald-100">Food rescue &amp; safety assistant</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close FoodBuddy"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-[#166534] text-white rounded-br-sm'
                      : 'bg-stone-100 dark:bg-stone-800/80 text-stone-800 dark:text-stone-100 rounded-bl-sm'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {messages.length === 1 && (
              <div className="pt-1 flex flex-col gap-1.5">
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void sendMessage(s)}
                    className="text-left text-xs px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-[#166534] hover:text-[#166534] dark:hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {loading && (
              <div className="text-xs text-stone-500 dark:text-stone-400">FoodBuddy is thinking…</div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3 border-t border-stone-200 dark:border-stone-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about donations or food safety…"
              className="flex-1 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0D130F] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#166534]/40"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="w-9 h-9 rounded-xl bg-[#166534] hover:bg-[#15803d] disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
