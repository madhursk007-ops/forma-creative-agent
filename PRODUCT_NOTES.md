# Forma — Product & Engineering Notes

## Product thesis

Creative work often starts with an incomplete brief. A conventional prompt box expects users to know the subject, style, format, and constraints before they begin. Forma instead treats creation as a conversation: the user states an outcome, the agent identifies missing decisions, and the interface keeps clarification, execution, review, and refinement in one thread.

## V1 scope and user journey

1. **Brief:** The user describes the visual outcome in natural language or selects a starter brief.
2. **Clarify:** When the agent requests input, Forma renders structured questions and requires an answer for each question before submission.
3. **Execute:** The server streams fal Agent SDK response snapshots to the browser using server-sent events. The UI reflects progress and waiting states.
4. **Review:** Generated artifacts are shown inline when image URLs are present; other files can be opened separately.
5. **Iterate:** Follow-up prompts reuse the fal conversation identifier so the user can refine the work without restarting.

Approval requests are surfaced as explicit approve/reject controls. The fal credential remains on the server; browser requests go through the Express API. Request bodies are bounded and validated, and Helmet supplies baseline security headers.

## Architecture

- **Client:** React, TypeScript, Vite; a single conversation view with message, pending-input, approval, and artifact states.
- **API:** Express endpoints for task streaming, answering clarification requests, approval decisions, response resumption, artifact retrieval, and health checks.
- **Agent runtime:** `@fal-ai/client` Agent SDK, initialized server-side from `FAL_KEY`.
- **Transport:** Server-sent events for incremental snapshots; JSON for user decisions.

The separation keeps secrets and SDK calls out of the browser while keeping the interface responsive to the agent's lifecycle.

## Trade-offs and known limitations

The first version prioritizes the core assignment path over account infrastructure. It does not yet provide authentication, durable chat history, upload handling, per-user quotas, or cost controls. It should therefore be treated as a local/demo application, not exposed as a public generation service. The fal Agent SDK is an alpha dependency, so response shapes and lifecycle behavior must be tested against the pinned SDK version. A real end-to-end generation test also requires a server-side fal key and may incur usage charges.

## V2 priorities

1. Add authentication, workspace isolation, durable conversations, and access-controlled artifact storage.
2. Add per-user rate limits, spending caps, cost summaries, and abuse monitoring before public access.
3. Support reference uploads with MIME validation, malware scanning, size limits, and signed storage URLs.
4. Add final-artifact selection, export controls, richer video previews, and a revision timeline.
5. Add evaluation telemetry for clarification completion, generation success, latency, and user-requested revisions.

## Success criteria

A first-time user can submit a brief, answer an agent clarification, see progress, inspect a generated asset, and refine it in the same conversation. Engineering acceptance additionally requires typecheck/build CI, verified SDK response handling, and a successful live generation test with a configured fal key.
