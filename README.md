# MARISEL-X ULTRA

Production WhatsApp Multi-Device bot and real-time web control console engineered by **MARISEL DEV**, powered by `@whiskeysockets/baileys`, Google Gemini (`@google/genai`), Express.js, and Socket.IO.

## Features

- **Real Multi-Device WhatsApp Connection**: Baileys v7 socket with phone-number pairing codes, automatic exponential-backoff reconnection, session preservation across restarts (`./auth_info_baileys`), and clean logout/session reset.
- **Modular Command Registry**: `.menu`, `.help`, `.ping`, `.alive`, `.owner`, `.info`, `.ai`, `.chatbot`, `.stopai`, `.setprefix`, `.runtime`, `.speed`, `.repo`, `.status`, `.broadcast`.
- **Google Gemini AI Engine**: Contextual multi-turn conversations per chat, configurable model (`gemini-4-hydrogen` / `gemini-3.1-flash-lite`), editable system personality, global/per-chat chatbot toggles, and live dashboard sandbox testing.
- **Protected Control Dashboard**: Passcode-protected access (`scrypt` + HMAC-SHA256 Bearer tokens), live Socket.IO telemetry, owner-only command enforcement, and anti-spam rate limiting.

## Project Structure

- `index.js` — Production Node.js entry point
- `server.ts` — Express + Socket.IO + Vite/static server on port 3000
- `server/bot/whatsapp.ts` — Baileys Multi-Device socket & event manager
- `server/bot/commandRegistry.ts` — Modular command registry
- `server/bot/commands/` — `general.ts`, `ai.ts`, `owner.ts`
- `server/bot/menuFormatter.ts` — WhatsApp menu formatter and banner loader
- `server/bot/antiSpam.ts` — Cooldown and sliding-window rate limiter
- `server/ai/gemini.ts` — Official `@google/genai` contextual AI service
- `server/auth/dashboardAuth.ts` — Dashboard passcode authentication & token verification
- `server/config/store.ts` — Persistent JSON configuration & stats store (`./data`)
- `src/` — Mobile-first React + Tailwind CSS dashboard

## Environment Variables

Copy `.env.example` to `.env` and configure:

```env
GEMINI_API_KEY="your_google_gemini_api_key"
PORT=3000
DASHBOARD_PASSCODE="your_strong_admin_passcode"
SESSION_SECRET="long_random_signing_secret"
OWNER_NUMBER="233501234567"
BOT_PREFIX="."
```

> If `DASHBOARD_PASSCODE` is omitted, the dashboard prompts you to set an administrator passcode on first visit.

## Installation

```bash
npm install
```

## Startup

### Development Mode

```bash
npm run dev
```

Starts Express, Socket.IO, Baileys bot engine, and Vite dev middleware on `http://localhost:3000`.

### Production Build & Start

```bash
npm run build
npm start
```

`npm run build` bundles the React dashboard into `dist/`, and `npm start` (`node index.js`) serves the production app and runs the WhatsApp Multi-Device engine.

## Deployment on Node.js Hosting Platforms

1. **Render / Railway / Fly.io / Heroku**:
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
   - Set `GEMINI_API_KEY`, `DASHBOARD_PASSCODE`, `SESSION_SECRET`, and `OWNER_NUMBER` in platform environment secrets.
   - Attach a persistent volume mounted to `/app/auth_info_baileys` and `/app/data` so WhatsApp sessions and configuration survive redeploys.
2. **VPS / PM2**:
   ```bash
   npm install
   npm run build
   pm2 start index.js --name marisel-x-ultra
   pm2 save
   ```
3. **Pairing Your WhatsApp Device**:
   - Open the dashboard and sign in.
   - Navigate to **Pairing & Session**, enter your WhatsApp phone number (country code + digits without `+`), and click **Generate Pairing Code**.
   - On your phone, go to **WhatsApp -> Linked Devices -> Link a Device -> Link with phone number instead** and enter the 8-character code.
