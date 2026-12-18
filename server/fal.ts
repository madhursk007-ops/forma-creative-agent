import { createFalClient } from '@fal-ai/client';

if (!process.env.FAL_KEY) {
  // The server can start without credentials so the UI remains inspectable.
  console.warn('FAL_KEY is not configured. Agent requests will return a setup error.');
}

// The SDK reads FAL_KEY from the server environment. Never expose it to the browser.
export const agent = createFalClient().agent;
