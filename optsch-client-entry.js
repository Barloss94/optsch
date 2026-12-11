import { createClient } from '@supabase/supabase-js';
// Locally bundled to avoid CDN failures on mobile browsers.
window.supabase={createClient};
