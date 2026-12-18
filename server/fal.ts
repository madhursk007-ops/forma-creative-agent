import { createFalClient } from '@fal-ai/client';

if (!process.env.FAL_KEY) {
  // The server can start without credentials so the UI remains inspectable.
  console.warn('FAL_KEY is not configured. Agent requests will return a setup error.');
}

export const agent = createFalClient({ credentials: process.env.FAL_KEY }).agent;
