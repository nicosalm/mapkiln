import { healthAnswer } from '#lib/server/health.js';
import { anonSupabase } from '#lib/server/supabase.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => healthAnswer(anonSupabase());
