import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import helmet from 'helmet';
import cors from 'cors';
import { z } from 'zod';
import { agent } from './fal.ts';

const app = express();
const port = Number(process.env.PORT || 8787);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '2mb' }));

const appDir = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(appDir, '../dist');

const taskSchema = z.object({ input: z.string().trim().min(2).max(4000), conversationId: z.string().optional() });
const answerSchema = z.object({ responseId: z.string().min(1), inputRequestId: z.string().min(1), answers: z.array(z.object({ question_id: z.string().min(1), selected_option_ids: z.array(z.string()).optional(), text: z.string().max(2000).optional() }).refine(a => Boolean(a.selected_option_ids?.length || a.text?.trim()), 'Each question needs a selected option or text answer.')).min(1).max(20) });
const approvalSchema = z.object({ responseId: z.string(), inputRequestId: z.string(), decision: z.enum(['approve', 'reject']) });

app.get('/api/health', (_req, res) => res.json({ ok: true, configured: Boolean(process.env.FAL_KEY) }));

app.post('/api/agent/stream', async (req, res) => {
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a creative brief between 2 and 4,000 characters.' });
  if (!process.env.FAL_KEY) return res.status(503).json({ error: 'Server is missing FAL_KEY. Add a fal Agent API key to .env and restart.' });
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    const stream = agent.stream({ input: parsed.data.input, ...(parsed.data.conversationId ? { conversation: parsed.data.conversationId } : {}) });
    for await (const snapshot of stream) {
      send('snapshot', { status: snapshot.status, output_text: snapshot.output_text, artifacts: snapshot.artifacts, pending_inputs: snapshot.pending_inputs, error: snapshot.error, fal: snapshot.fal, id: snapshot.id });
    }
    send('done', { ok: true });
  } catch (error) {
    send('error', { error: error instanceof Error ? error.message : 'Agent request failed.' });
  } finally { res.end(); }
});

app.get('/api/agent/resume/:id', async (req, res) => {
  if (!process.env.FAL_KEY) return res.status(503).json({ error: 'FAL_KEY is not configured.' });
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    for await (const snapshot of agent.responses.stream(req.params.id)) {
      send('snapshot', { status: snapshot.status, output_text: snapshot.output_text, artifacts: snapshot.artifacts, pending_inputs: snapshot.pending_inputs, error: snapshot.error, fal: snapshot.fal, id: snapshot.id });
    }
    send('done', { ok: true });
  } catch (error) { send('error', { error: error instanceof Error ? error.message : 'Could not resume Agent response.' }); }
  finally { res.end(); }
});

app.post('/api/agent/answer', async (req, res) => {
  const parsed = answerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid answer payload.' });
  if (!process.env.FAL_KEY) return res.status(503).json({ error: 'FAL_KEY is not configured.' });
  try {
    const body = { input_request_id: parsed.data.inputRequestId, answer: { kind: 'answers' as const, answers: parsed.data.answers.map(a => ({ question_id: a.question_id, ...(a.selected_option_ids?.length ? { selected_option_ids: a.selected_option_ids } : {}), ...(a.text?.trim() ? { text: a.text.trim() } : {}) })) } };
    await agent.responses.answer(parsed.data.responseId, body, { idempotencyKey: `answer-${parsed.data.inputRequestId}` });
    res.json({ ok: true, responseId: parsed.data.responseId });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'Could not submit answer.' }); }
});

app.post('/api/agent/approval', async (req, res) => {
  const parsed = approvalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid approval payload.' });
  if (!process.env.FAL_KEY) return res.status(503).json({ error: 'FAL_KEY is not configured.' });
  try {
    await agent.responses.answer(parsed.data.responseId, { input_request_id: parsed.data.inputRequestId, answer: { kind: 'approval', decision: parsed.data.decision } }, { idempotencyKey: `approval-${parsed.data.inputRequestId}-${parsed.data.decision}` });
    res.json({ ok: true });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'Could not submit approval.' }); }
});

app.get('/api/artifacts/:id', async (req, res) => {
  if (!process.env.FAL_KEY) return res.status(503).json({ error: 'FAL_KEY is not configured.' });
  try { res.json(await agent.artifacts.retrieve(req.params.id)); }
  catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'Artifact unavailable.' }); }
});

if (existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.listen(port, '0.0.0.0', () => console.log(`Forma server listening on port ${port}`));
