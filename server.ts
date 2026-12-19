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

// OpenStreetMap Nominatim Geocoding & Search proxy (no API key required)
app.get('/api/geocode', async (req, res) => {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : query;
    const latlng = typeof req.query.latlng === 'string' ? req.query.latlng.trim() : '';
    const mode = typeof req.query.mode === 'string' ? req.query.mode : '';

    const headers = {
      'User-Agent': 'FoodLoop/1.0 (community food rescue platform)',
      Accept: 'application/json',
    };

    if (latlng) {
      const [latStr, lngStr] = latlng.split(',').map((s) => s.trim());
      const lat = Number(latStr);
      const lng = Number(lngStr);
      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        res.status(400).json({ error: 'Invalid latlng coordinates.' });
        return;
      }
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&addressdetails=1`;
      const response = await fetch(url, { headers });
      if (!response.ok) {
        res.status(response.status).json({ error: 'Reverse geocoding failed.' });
        return;
      }
      const data = await response.json();
      const addrObj = data.address ?? {};
      const neighborhood =
        addrObj.suburb ||
        addrObj.neighbourhood ||
        addrObj.quarter ||
        addrObj.city_district ||
        addrObj.town ||
        addrObj.city ||
        addrObj.county ||
        'Local area';

      res.json({
        displayName: data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        neighborhood,
        lat,
        lng,
      });
      return;
    }

    if (!address) {
      res.status(400).json({ error: 'Provide either q, address, or latlng parameter.' });
      return;
    }

    const limit = mode === 'search' ? 6 : 1;
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(address)}&addressdetails=1&limit=${limit}`;
    const response = await fetch(url, { headers });
    if (!response.ok) {
      res.status(response.status).json({ error: 'Address search failed.' });
      return;
    }
    const items = (await response.json()) as Array<{
      place_id: number;
      display_name: string;
      lat: string;
      lon: string;
      address?: Record<string, string>;
    }>;

    const results = items.map((item) => {
      const a = item.address ?? {};
      const neighborhood =
        a.suburb ||
        a.neighbourhood ||
        a.quarter ||
        a.city_district ||
        a.town ||
        a.city ||
        a.county ||
        item.display_name.split(',').slice(0, 2).join(',').trim();
      return {
        placeId: String(item.place_id),
        displayName: item.display_name,
        neighborhood,
        lat: Number(item.lat),
        lng: Number(item.lon),
      };
    });

    res.json({ results });
  } catch (err: unknown) {
    console.error('OSM geocode proxy error:', err);
    res.status(500).json({ error: 'Failed to resolve location via OpenStreetMap.' });
  }
});

// Free OSRM routing proxy for OpenStreetMap driving routes
app.get('/api/route', async (req, res) => {
  try {
    const origin = typeof req.query.origin === 'string' ? req.query.origin.trim() : '';
    const destination = typeof req.query.destination === 'string' ? req.query.destination.trim() : '';
    const [oLat, oLng] = origin.split(',').map(Number);
    const [dLat, dLng] = destination.split(',').map(Number);

    if ([oLat, oLng, dLat, dLng].some((n) => Number.isNaN(n))) {
      res.status(400).json({ error: 'Provide valid origin and destination coordinates.' });
      return;
    }

    const url = `https://router.project-osrm.org/route/v1/driving/${oLng},${oLat};${dLng},${dLat}?overview=full&geometries=geojson`;
    const response = await fetch(url, {
      headers: { 'User-Agent': 'FoodLoop/1.0 (community food rescue platform)' },
    });
    if (!response.ok) {
      res.status(response.status).json({ error: 'Unable to calculate route right now.' });
      return;
    }
    const data = (await response.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const route = data.routes?.[0];
    if (!route) {
      res.status(404).json({ error: 'No route found between these coordinates.' });
      return;
    }
    const coordinates = (route.geometry?.coordinates ?? []).map(([lng, lat]) => [lat, lng] as [number, number]);
    res.json({
      distanceMeters: route.distance,
      durationSeconds: route.duration,
      coordinates,
    });
  } catch (err: unknown) {
    console.error('OSRM route proxy error:', err);
    res.status(500).json({ error: 'Routing service unavailable.' });
  }
});

// Free OpenStreetMap Overpass proxy for nearby restaurants/bakeries/supermarkets
app.get('/api/nearby-food', async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      res.status(400).json({ error: 'Valid lat and lng are required.' });
      return;
    }

    const radius = 2500;
    const overpassQuery = `[out:json][timeout:10];(node["amenity"~"restaurant|cafe"](around:${radius},${lat},${lng});node["shop"~"bakery|supermarket"](around:${radius},${lat},${lng}););out 15;`;
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'FoodLoop/1.0 (community food rescue platform)',
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
    });

    if (!response.ok) {
      res.status(response.status).json({ error: 'Nearby places service temporarily unavailable.' });
      return;
    }
    const data = (await response.json()) as {
      elements?: Array<{
        id: number;
        lat: number;
        lon: number;
        tags?: Record<string, string>;
      }>;
    };

    const places = (data.elements ?? [])
      .filter((el) => el.tags?.name && typeof el.lat === 'number' && typeof el.lon === 'number')
      .slice(0, 15)
      .map((el) => ({
        id: String(el.id),
        name: el.tags?.name || 'Food Business',
        kind: el.tags?.amenity || el.tags?.shop || 'food',
        lat: el.lat,
        lng: el.lon,
        address: [el.tags?.['addr:housenumber'], el.tags?.['addr:street'], el.tags?.['addr:city']]
          .filter(Boolean)
          .join(' '),
      }));

    res.json({ places });
  } catch (err: unknown) {
    console.error('Overpass proxy error:', err);
    res.status(500).json({ error: 'Failed to load nearby food places.' });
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
