// Public browser config. The anon key is safe to expose (no login: RLS allows read/insert/update, never delete).
// NEVER put the service_role key here.
window.UKEC_CONFIG = {
  SUPABASE_URL: 'https://wkngjunziyhgufdtmmpw.supabase.co', // e.g. https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndrbmdqdW56aXloZ3VmZHRtbXB3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MDI4MDUsImV4cCI6MjExMTM3ODgwNX0.0vxA2tMSNQkx828_31PR00oF7p4W_lYvcIYundnaJPs', // Project Settings → API → "anon public" key
};
