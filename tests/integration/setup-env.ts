// Vitest setup for the integration project: the test stack's environment from .env.test.
// Throws (fails closed) unless NEXT_PUBLIC_SUPABASE_URL is the test stack's API.
import { applyTestEnv } from '../test-env.mjs';

applyTestEnv();
