import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

// FoodBuddy AI Assistant powered by Gemini Interactions API
app.post('/api/gemini/foodbuddy', async (req, res) => {
  try {
    const { message, history = [], activeDonations = [] } = req.body ?? {};
    if (typeof message !== 'string' || message.trim().length === 0) {
      res.status(400).json({ error: 'Please enter a message for FoodBuddy.' });
      return;
    }

    const ai = getGeminiClient();

    const donationDigest = Array.isArray(activeDonations) && activeDonations.length > 0
      ? activeDonations
          .slice(0, 12)
          .map(
            (d: {
              foodName?: string;
              category?: string;
              servings?: number;
              dietary?: string;
              neighborhood?: string;
              expiresAt?: string;
              remainingQuantity?: number;
              unit?: string;
            }) =>
              `- ${d.foodName} (${d.category}, ${d.dietary}, ${d.remainingQuantity ?? ''} ${d.unit ?? ''}, ~${d.servings} servings, area: ${d.neighborhood}, expires: ${d.expiresAt})`
          )
          .join('\n')
      : 'No active donations are currently listed on the platform.';

    const systemInstruction = [
      'You are FoodBuddy, the friendly food-rescue assistant for FoodLoop ("Don\'t Waste Food. Share Hope.").',
      'Help donors list surplus food safely, help NGOs and community members find suitable food donations, explain Self-Pickup vs Volunteer Delivery (both free), explain QR/OTP handover verification, and share concise food-safety storage guidance.',
      'Never invent fake donations, fake NGO addresses, or fake statistics. Rely only on the real active listings provided below.',
      'Keep responses warm, practical, and concise (2 to 5 short sentences or a short bullet list).',
      '',
      'Current active listings on FoodLoop:',
      donationDigest,
    ].join('\n');

    const transcript = Array.isArray(history)
      ? history
          .slice(-6)
          .filter(
            (h: { role?: string; text?: string }) =>
              (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string'
          )
          .map((h: { role: string; text: string }) => `${h.role === 'user' ? 'User' : 'FoodBuddy'}: ${h.text.slice(0, 600)}`)
          .join('\n')
      : '';

    const promptInput = transcript
      ? `${transcript}\nUser: ${message.trim().slice(0, 1200)}`
      : message.trim().slice(0, 1200);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: promptInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      res.status(502).json({ error: 'FoodBuddy returned an empty response. Please try again.' });
      return;
    }

    res.json({ reply });
  } catch (err: unknown) {
    console.error('FoodBuddy error:', err);
    const msg = err instanceof Error ? err.message : 'Unable to reach FoodBuddy right now.';
    const status = msg.includes('not configured') ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

// AI Smart Food Match powered by Gemini structured JSON output
app.post('/api/gemini/match', async (req, res) => {
  try {
    const {
      requiredServings = 10,
      dietary = 'all',
      preferredCategories = [],
      userNeighborhood = '',
      donations = [],
    } = req.body ?? {};

    if (!Array.isArray(donations) || donations.length === 0) {
      res.json({ matches: [] });
      return;
    }

    const ai = getGeminiClient();

    const compactList = donations.slice(0, 20).map((d: Record<string, unknown>) => ({
      id: d.id,
      foodName: d.foodName,
      category: d.category,
      dietary: d.dietary,
      servings: d.servings,
      remainingQuantity: d.remainingQuantity,
      unit: d.unit,
      neighborhood: d.neighborhood,
      distanceKm: d.distanceKm ?? null,
      hoursLeft: d.hoursLeft ?? null,
    }));

    const prompt = [
      'Rank the most suitable real food donations for this receiver request.',
      `Required servings: ${Number(requiredServings) || 10}`,
      `Dietary preference: ${String(dietary)}`,
      `Preferred categories: ${Array.isArray(preferredCategories) && preferredCategories.length > 0 ? preferredCategories.join(', ') : 'any'}`,
      `Receiver area: ${String(userNeighborhood || 'not specified')}`,
      'Prioritize dietary match, sufficient servings, shorter distance when available, and rescuing urgent expiring donations before they go to waste.',
      'Return only donation IDs present in the list below, maximum 5 matches.',
      '',
      'Available donations JSON:',
      JSON.stringify(compactList),
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'You are a precise food-rescue matching engine. Return strictly valid JSON matching the requested schema.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            matches: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  donationId: { type: 'string' },
                  score: { type: 'number', description: 'Fit score from 0 to 100' },
                  reason: { type: 'string', description: 'One concise plain-language sentence explaining why this matches.' },
                },
                required: ['donationId', 'score', 'reason'],
              },
            },
          },
          required: ['matches'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim() || '{"matches":[]}';
    const parsed = JSON.parse(rawJson) as { matches?: Array<{ donationId: string; score: number; reason: string }> };
    const validIds = new Set(compactList.map((d) => String(d.id)));
    const safeMatches = (parsed.matches ?? [])
      .filter((m) => validIds.has(m.donationId))
      .slice(0, 5);

    res.json({ matches: safeMatches });
  } catch (err: unknown) {
    console.error('Smart Match error:', err);
    const msg = err instanceof Error ? err.message : 'Smart Food Match failed.';
    const status = msg.includes('not configured') ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

// Server-side Geocoding proxy (avoids browser CORS traps)
app.get('/api/geocode', async (req, res) => {
  try {
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
    const latlng = typeof req.query.latlng === 'string' ? req.query.latlng.trim() : '';
    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;

    if (!apiKey) {
      res.status(503).json({ error: 'Google Maps API key is not configured.' });
      return;
    }

    if (!address && !latlng) {
      res.status(400).json({ error: 'Provide either address or latlng parameter.' });
      return;
    }

    const params = new URLSearchParams({ key: apiKey });
    if (address) params.set('address', address);
    if (latlng) params.set('latlng', latlng);

    const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
    if (response.status === 429) {
      res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
      return;
    }
    const data = await response.json();
    res.json(data);
  } catch (err: unknown) {
    console.error('Geocode proxy error:', err);
    res.status(500).json({ error: 'Failed to resolve location.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`FoodLoop server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
