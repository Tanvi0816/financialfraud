/* CyberSafe Delhi: auth.js
   One Auth API for every page. Backends are swappable adapters (see CS_CONFIG.MODE).
   IMPORTANT: hiding buttons by role is only UI. Your server / database rules must enforce roles. */
(function () {
  const C = window.CS_CONFIG, K = "cs_session";
  const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const BAD = "Invalid email or password";

  /* ---- brute-force lock (demo adapter only; real servers must rate-limit) ---- */
  const lockCheck = () => { const f = rd("cs_fail", {}); if (f.until > Date.now()) throw new Error("Too many attempts. Try again in " + Math.ceil((f.until - Date.now()) / 1000) + "s"); };
  const fail = () => { const f = rd("cs_fail", { n: 0 }); f.n = (f.n || 0) + 1; if (f.n >= 5) { f.until = Date.now() + 30000; f.n = 0; } wr("cs_fail", f); };

  /* ---- Adapter 1: local demo (no server, NOT secure, for development only) ---- */
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
  async function hash(pw, salt) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
    return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, k, 256));
  }
  const Local = {
    async seed() { // DEMO ADMIN: remove before going live
      if (rd("cs_users", null)) return;
      wr("cs_users", [{ id: "u_admin", name: "Demo Admin", email: "admin@cybersafe.demo", role: "admin", salt: "demo", hash: await hash("Admin@12345", "demo") }]);
    },
    async login(role, b) {
      const { data, error } = await this.c().auth.signInWithPassword({ email: b.email, password: b.password });
      if (error) throw new Error(error.message || BAD);
      const { data: p, error: pe } = await this.c().from("profiles").select("name,role").eq("id", data.user.id).single();
      if (pe || !p) { await this.c().auth.signOut(); throw new Error(pe ? "Profile error: " + pe.message : "No profile row found for this user."); }
      if (p.role !== role) { await this.c().auth.signOut(); throw new Error("Account role is '" + p.role + "', not '" + role + "'."); }
      return { id: data.user.id, name: p.name, role: p.role };
    },
    async register(b) {
      await this.seed();
      const us = rd("cs_users", []), email = b.email.trim().toLowerCase();
      if (us.some(x => x.email === email || (b.phone && x.phone === b.phone))) throw new Error("This email or mobile number is already registered. Try signing in.");
      const salt = b64(crypto.getRandomValues(new Uint8Array(12)));
      const u = { id: "u_" + Date.now().toString(36), name: b.name.trim(), phone: b.phone, email, role: "public", salt, hash: await hash(b.password, salt) };
      us.push(u); wr("cs_users", us);
      return { id: u.id, name: u.name, role: "public" };
    },
    async logout() {}
  };

  /* ---- Adapter 2: Supabase (load supabase-js before auth.js) ---- */
  const Sb = {
    c() { if (!window.supabase) throw new Error("supabase-js not loaded"); return this._c || (this._c = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY)); },
    async login(role, b) {
      const { data, error } = await this.c().auth.signInWithPassword({ email: b.email, password: b.password });
      if (error) throw new Error(BAD);
      const { data: p } = await this.c().from("profiles").select("name,role").eq("id", data.user.id).single();
      if (!p || p.role !== role) { await this.c().auth.signOut(); throw new Error(BAD); }
      return { id: data.user.id, name: p.name, role: p.role };
    },
    async register(b) { // role is set to "public" by a database trigger, never by the client
      const { data, error } = await this.c().auth.signUp({ email: b.email, password: b.password, options: { data: { name: b.name, phone: b.phone } } });
      if (error) throw new Error(error.message);
      const needsConfirmation = !!(data.user && !data.session);
      return { id: data.user && data.user.id, name: b.name, role: "public", needsConfirmation };
    },
    async logout() { await this.c().auth.signOut(); }
  };

  /* ---- Adapter 3: your own REST API (Node/Express + MongoDB etc.) ----
     POST /auth/login    {email,password,role,otp?} -> {user:{id,name,role}} | {mfa_required:true}; sets httpOnly cookie
     POST /auth/register {name,email,password}      -> {user:{id,name,role:"public"}}
     POST /auth/logout */
  const Api = {
    async call(p, body) {
      const r = await fetch(C.API_BASE + p, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Request failed");
      return d;
    },
    async login(role, b) {
      const d = await this.call(C.ENDPOINTS.login, { ...b, role });
      if (d.mfa_required) throw Object.assign(new Error("Enter your 2FA code"), { mfa: true });
      return d.user;
    },
    async register(b) { return (await this.call(C.ENDPOINTS.register, b)).user; },
    async logout() { await this.call(C.ENDPOINTS.logout); }
  };

  const A = { local: Local, supabase: Sb, api: Api }[C.MODE];
  const save = u => {
    if (u && u.needsConfirmation) return u;
    wr(K, { ...u, exp: Date.now() + (u.role === "admin" ? 2 : 168) * 3600000 });
    return u;
  };
  const feats = r => r ? [...(C.FEATURES[r] || []), ...feats(C.INHERIT[r])] : [];

  const Auth = {
    user() { const s = rd(K, null); if (!s || s.exp < Date.now()) { try { localStorage.removeItem(K); } catch (e) {} return null; } return s; },
    login: async (role, b) => save(await A.login(role, b)),
    register: async b => save(await A.register(b)),
    guest: async () => save({ id: "guest", name: "Guest", role: "guest" }),
    async logout() { try { await A.logout(); } catch (e) {} try { localStorage.removeItem(K); } catch (e) {} location.href = C.REDIRECT.login; },
    can(f) { const u = this.user(); return !!u && feats(u.role).includes(f); },
    home: role => C.REDIRECT[role] || C.REDIRECT.public,
    db: () => Sb.c(),   // Supabase client for alerts, quiz results, reports (MODE "supabase")
    /* Put at the top of any protected page:  const me = Auth.guard(["admin"]); */
    guard(roles) {
      const u = this.user();
      if (!u || !roles.includes(u.role)) { location.replace(C.REDIRECT.login + "?next=" + encodeURIComponent(location.pathname.split("/").pop() + location.hash)); return null; }
      return u;
    },
    /* fetch() for your API with cookies attached, for dashboards, alerts, quiz results */
    api: (p, o = {}) => fetch(C.API_BASE + p, { credentials: "include", ...o, headers: { "Content-Type": "application/json", ...(o.headers || {}) } }),
    /* Shows/hides elements:  data-feature="alerts:write"   data-role="admin,public" */
    apply() {
      const u = this.user();
      document.querySelectorAll("[data-feature]").forEach(e => e.hidden = !this.can(e.dataset.feature));
      document.querySelectorAll("[data-role]").forEach(e => e.hidden = !(u && e.dataset.role.split(",").includes(u.role)));
      document.querySelectorAll("[data-user-name]").forEach(e => e.textContent = u ? u.name : "");
    }
  };
  window.Auth = Auth;
  document.addEventListener("DOMContentLoaded", () => Auth.apply());
})();
