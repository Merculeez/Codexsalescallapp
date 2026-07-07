# CYA Sales Calls

Mobile-first sales call evidence app for moving-company reps and managers. The app records or imports user-provided call audio/transcripts, transcribes them server-side, evaluates CYA risk with structured AI output, supports transcript chat, and exports dispute packets for customer complaints.

## What This Repo Contains

- Existing Next.js web app and API routes at the repo root.
- New Expo React Native app in `apps/mobile`.
- Shared CYA scorecard schema and prompt support in `src/lib/cya.ts`.
- AI endpoints:
  - `POST /api/transcribe`
  - `POST /api/evaluate`
  - `POST /api/chat`
  - `POST /api/export`

## Safety Boundary

This app does not try to silently record native phone calls. The mobile app supports:

- in-app microphone recording for calls/conversations the user chooses to capture
- imported audio files
- pasted or imported transcripts

For iPhone native call recordings, import the recording or transcript that iOS saves to Notes.

## Environment

Create `.env.local` for the Next.js API:

```bash
OPENAI_API_KEY=your_key_here
OPENAI_TRANSCRIBE_MODEL=gpt-4o-transcribe-diarize
OPENAI_EVALUATION_MODEL=gpt-5.5
OPENAI_CHAT_MODEL=gpt-5.5
OPENAI_SUMMARY_MODEL=gpt-5.5
```

For mobile preview builds, set the API URL to the deployed Vercel URL for this branch:

```bash
EXPO_PUBLIC_API_BASE_URL=https://your-vercel-preview-url
```

## Web/API Commands

```bash
npm install
npm run lint
npm run typecheck
npm run test:cya-fixtures
npm run build
npm run dev
```

## Mobile Commands

```bash
cd apps/mobile
npm install
npm run typecheck
npm run start
```

For EAS preview builds:

```bash
cd apps/mobile
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --platform ios --profile preview
npx eas-cli build --platform android --profile preview
```

Submit to TestFlight/App Store Connect after privacy policy, reviewer notes, and API environment values are ready:

```bash
npx eas-cli submit --platform ios
```

## CYA Scorecard

The structured evaluator must prove or flag:

- hourly rate
- exact dollar amount
- rate conditions
- minimum hours
- trip, travel, fuel, or truck fees
- crew size
- estimate vs guarantee language
- guaranteed price or fixed range
- valuation, coverage, or insurance
- customer coverage acknowledgment
- deposit/payment
- safe payment handling
- cancellation or reschedule policy
- move date and arrival window
- inventory and large items
- access conditions
- packing and materials
- extra stops
- customer objections
- next action

Every covered item needs exact evidence, speaker, timestamp when available, confidence, risk, and follow-up guidance.
