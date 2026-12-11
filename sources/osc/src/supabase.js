import { createClient } from "@supabase/supabase-js";

// Publieke project-URL en publishable key: dezelfde Supabase Auth als Ranking.
// De toegang tot OSC-gegevens wordt door RLS afgedwongen.
const supabaseUrl = "https://lnlaqrljtwrxtfsyotnn.supabase.co";
const supabasePublishableKey = "sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
