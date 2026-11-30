/* CyberSafe Delhi: config.js
   Must load BEFORE auth.js (auth.js reads window.CS_CONFIG).
   Page order:
     <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"></script>  (only if MODE is "supabase")
     <script src="config.js"></script>
     <script src="auth.js"></script>
*/
window.CS_CONFIG = {

  /* Which backend auth.js should use: "local" | "supabase" | "api"
     local    = browser-only demo, NOT secure, for development. Demo admin:
                admin@cybersafe.demo / Admin@12345 (remove before going live)
     supabase = uses schema.sql (profiles, alerts, quiz_attempts, fraud_reports, audit_log)
     api      = your own Node/Express + MongoDB server */
  MODE: "supabase",

  /* MODE "supabase": Project Settings > API in your Supabase dashboard.
     The anon key is public by design; Row Level Security in schema.sql protects the data.
     Never put the service_role key here. */
  SUPABASE_URL: "https://nfyxdekxuchnnfxezdzy.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_aExaFCWoKKqOscWX80LA9A_e8e17KIi",

  /* MODE "api": base URL of your server (no trailing slash) and its auth routes.
     Server must set an httpOnly cookie on login. */
  API_BASE: "https://YOUR-API-DOMAIN",
  ENDPOINTS: {
    login:    "/auth/login",
    register: "/auth/register",
    logout:   "/auth/logout"
  },

  /* Roles: guest (browser-only, no account), public (default for every signup), admin
     (promoted by hand in the database, see schema.sql).
     Used by Auth.can("feature"), data-feature="..." and data-role="..." in your HTML. */
  FEATURES: {
    guest:  ["alerts:read", "quiz:take", "reports:file", "tools:use"],
    public: ["quiz:save", "reports:track", "profile:read"],
    admin:  ["alerts:write", "reports:triage", "dashboard:view", "audit:read"]
  },

  /* Inheritance: admin gets everything public has; public gets everything guest has. */
  INHERIT: {
    admin: "public",
    public: "guest"
  },

  /* Where to send people. "login" is used by Auth.logout() and Auth.guard().
     Auth.home(role) returns the page for that role after sign-in. */
  REDIRECT: {
    login:  "login.html",
    guest:  "index.html",
    public: "index.html",
    admin:  "Helpline.html#admin"
  }
};
