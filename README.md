# Forma — Creative Studio AI

A conversational creative workspace built around the **fal Agent SDK**. Users describe a visual goal, receive clarification questions when needed, watch agent progress, review generated artifacts, and refine results in the same conversation.

## Requirements

- Node.js **22.22+** (the Agent SDK quickstart specifies this version)
- npm
- A fal API key created with the **AGENT** permission preset

## Setup

```bash
npm install
cp .env.example .env
```

Add your key to `.env`:

```env
FAL_KEY=your_fal_agent_key
PORT=8787
CLIENT_ORIGIN=http://localhost:5173
```

Never expose `FAL_KEY` in frontend code or commit `.env`.

## Run locally

```bash
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` requests to the Express API on port 8787.

## Verification

```bash
npm run typecheck
npm run build
```

Then test the live workflow with a small image-generation brief. Confirm that (1) progress snapshots update, (2) an image artifact is displayed, (3) a follow-up prompt stays in the same `conversation_id`, and (4) a clarification is answered and resumes the original response. Generation can incur fal charges.

## Architecture

- `src/`: React + TypeScript chat interface, streamed progress, clarification and approval UI, artifact previews.
- `server/`: Express API and fal Agent SDK client. The fal key remains server-side.
- `POST /api/agent/stream`: starts a task or continues a conversation and streams response snapshots using SSE.
- `POST /api/agent/answer`: submits structured clarification answers with an idempotency key.
- `POST /api/agent/approval`: submits explicit approve/reject decisions.
- `GET /api/agent/resume/:id`: resumes observing the same response after an input is answered.
- `GET /api/artifacts/:id`: retrieves a completed artifact through the SDK.

## Product priorities

### Version 1 — core assignment

1. Natural-language creative brief and conversational follow-ups.
2. fal Agent SDK task execution and streamed progress snapshots.
3. Structured clarification questions and explicit approval decisions.
4. Generated artifact previews and same-conversation refinement.
5. Server-only credentials, input validation, bounded request sizes, and clear errors.

### Version 2 — expansion

1. Persistent user accounts and encrypted conversation history.
2. Reference uploads and managed asset library with signed URLs and file scanning.
3. Final-artifact selection, cost visibility, and export controls.
4. Model/style presets, reusable creative workflows, and team collaboration.
5. Video timeline editing, audio, and 3D generation experiences.

## Scope notes

This version intentionally keeps persistence and account management out of the first milestone. The Agent SDK is alpha; validate the exact SDK response shapes against the installed package before production use. Do not deploy with permissive CORS, public unauthenticated generation endpoints, or unbounded usage. Add authentication, per-user quotas/rate limits, secure upload processing, and persistent storage before public launch.
