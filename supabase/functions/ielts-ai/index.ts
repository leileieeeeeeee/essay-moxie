import { createHandler } from './handler.js';

// The function verifies the caller with Supabase Auth before every operation.
// Credentials remain in Supabase runtime secrets, never in the static website.
Deno.serve(createHandler({
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
  SUPABASE_PUBLISHABLE_KEYS: Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'),
  SUPABASE_PUBLISHABLE_KEY: Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  OPENAI_API_KEY: Deno.env.get('OPENAI_API_KEY'),
  OPENAI_MODEL: Deno.env.get('OPENAI_MODEL'),
  SITE_ORIGINS: Deno.env.get('SITE_ORIGINS'),
  ALLOW_LOCAL_ORIGINS: Deno.env.get('ALLOW_LOCAL_ORIGINS'),
}));
