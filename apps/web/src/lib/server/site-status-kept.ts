// The status this copy of the server keeps, for the hook that writes it and the admin area that changes it.
import { KeptStatus, readStatus } from './site-status';
import { anonSupabase } from './supabase';

export const siteStatus = new KeptStatus(() => readStatus(anonSupabase()));
