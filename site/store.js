/* Saves one person's team, plans and history of plans.
   Hosted site: their account (Google, or email and password), through Supabase. Claude page: their Claude account. Otherwise: this browser only. */
(function () {
  const KEY = "fpl-save", C = window.FPL_CONFIG || {}, st = { mode: "device", who: null, canSignIn: false, google: false, email: false, note: "Saved on this device only" };
  let remote = null, loaded = false, timer = null, queued = null, tell = () => {}, sb = null;
  const local = {
    get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } },
    set(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { st.note = "This browser won't save your plans"; } },
    clear() { try { localStorage.removeItem(KEY); localStorage.removeItem("fpl-team"); } catch (e) {} },
  };
  const say = n => { st.note = n; tell(st); }, slow = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timed out")), ms))]);

  async function account() {
    await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "vendor/supabase-2.120.0.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
    const back = new URLSearchParams(location.search);       // read before the library tidies the address
    sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { flowType: "pkce" } });
    sb.auth.onAuthStateChange(e => { if (e === "PASSWORD_RECOVERY") st.recovery = true; });
    const on = await slow(fetch(`${C.supabaseUrl}/auth/v1/settings`, { headers: { apikey: C.supabaseKey } }).then(r => r.json()), 6000).then(s => s.external, () => null);   // offer only the ways in that are switched on
    st.google = on ? !!on.google : true; st.email = on ? !!on.email : true; st.canSignIn = st.google || st.email;
    const { data } = await sb.auth.getSession();       // also finishes a login that has just come back from Google
    if (back.has("code") || back.has("error")) { let to = "#my-team"; try { to = sessionStorage.getItem("fpl-from") || to; sessionStorage.removeItem("fpl-from"); } catch (e) {} history.replaceState(null, "", location.pathname + (/^#[a-z-]{1,20}$/.test(to) ? to : "#my-team")); dispatchEvent(new Event("hashchange")); }
    if (!data.session) { say(back.has("error") ? "Sign-in didn't finish. Try again." : "Saved on this device only"); return null; }
    const u = data.session.user; await claim(u); st.who = { id: u.id, name: (u.user_metadata && u.user_metadata.full_name) || u.email }; st.mode = "account"; st.place = "your account";
    const ok = r => { if (r.error) throw r.error; return r.data; };
    return { get: async () => { const d = ok(await sb.from("plans").select("data").maybeSingle()); return d && d.data; }, set: async o => ok(await sb.from("plans").upsert({ user_id: u.id, data: o, updated_at: new Date().toISOString() })), del: async () => ok(await sb.from("plans").delete().eq("user_id", u.id)) };
  }
  /* Emails aren't checked at sign-up, so a stranger could have opened a password account with this person's address first.
     The first time Google proves who owns the address, that older password and every other session stop working. */
  async function claim(u) {
    const ids = u.identities || [], g = ids.find(i => i.provider === "google"); if (!g || !ids.some(i => i.provider === "email") || Date.parse(u.last_sign_in_at) - Date.parse(g.created_at) > 6e5) return;
    const key = "fpl-claimed-" + u.id; try { if (localStorage.getItem(key)) return; } catch (e) {}
    const password = "aA1!" + Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, "0")).join(""), a = await sb.auth.updateUser({ password }), b = await sb.auth.signOut({ scope: "others" });
    if (a.error || b.error) { console.warn("couldn't switch off the old password", a.error || b.error); return; }
    try { localStorage.setItem(key, "1"); } catch (e) {} st.notice = "You're signed in with Google. The old password for this email no longer works. To use one again, sign out and choose Forgot password.";
  }
  async function claudePage() {
    if (!window.claude || !window.claude.use) return null;
    const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]), id = db && user && await user.id(); if (!id) return null;
    st.who = { id, name: "" }; st.mode = "claude"; st.place = "your Claude account"; const doc = db.doc(`data/users/${id}/plan`);
    return { get: async () => { const s = await doc.get(); if (!s.exists && s.metadata && s.metadata.fromCache) throw new Error("not loaded yet"); return s.exists ? JSON.parse(s.data().json) : null; }, set: o => doc.set({ json: JSON.stringify(o) }), del: () => doc.delete() };
  }
  async function push() {
    clearTimeout(timer); timer = null; if (!queued || !remote || !loaded) return; const o = queued; queued = null;
    try { await slow(remote.set(o), 15000); if (!queued) say(`Saved to ${st.place}`); } catch (e) { console.warn("save failed", e); queued = queued || o; say(`Couldn't reach ${st.place}. Your changes are safe on this device.`); }
  }
  const SAY = {
    invalid_credentials: "That email and password don't match an account. If you're new, choose Create an account.", user_already_exists: "That email already has an account. Sign in instead.", email_exists: "That email already has an account. Sign in instead.",
    weak_password: "Choose a longer password that's harder to guess.", email_address_invalid: "Check the email address.", validation_failed: "Check the email address.", same_password: "That's your current password. Choose a new one.",
    email_not_confirmed: "Open the link in the email we sent you first.", password_too_short: "Use at least 8 characters.", over_request_rate_limit: "Too many tries. Wait a few minutes.", over_email_send_rate_limit: "Too many emails sent. Try again in an hour.", email_address_not_authorized: "Password reset emails aren't set up on this site yet.",
  };
  window.Store = {
    state: st, local: () => local.get(),
    /* onState(state) on every change; onRemote(saved) once, when the account's copy is the one to use. */
    async init(onState, onRemote) {
      tell = onState; tell(st);
      try {
        remote = C.supabaseUrl && C.supabaseKey ? await account() : await claudePage(); if (!remote) return;
        const theirs = await slow(remote.get(), 15000), mine = local.get(), sameOwner = mine && (!mine.owner || mine.owner === st.who.id); loaded = true;
        if (theirs && (!sameOwner || !mine.at || theirs.at >= mine.at)) { local.set(theirs); onRemote(theirs); }
        else if (mine && sameOwner) { queued = { ...mine, owner: st.who.id }; local.set(queued); await push(); }
        else { local.clear(); onRemote(null); }
        if (!queued) say(`Saved to ${st.place}`);
      } catch (e) { console.warn("account storage unavailable", e); say(st.who ? `Couldn't reach ${st.place}. Saving on this device for now.` : "Saved on this device only"); }
      finally { st.ready = true; tell(st); }
    },
    save(o) { o.at = new Date().toISOString(); if (st.who) o.owner = st.who.id; local.set(o); if (remote && loaded) { queued = o; say("Saving…"); clearTimeout(timer); timer = setTimeout(push, 700); } },
    /* Each returns "" when it worked, or what to tell the person. */
    async withEmail(email, password, create) {
      const { data, error } = create ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }) : await sb.auth.signInWithPassword({ email, password });
      if (error) return SAY[error.code] || error.message;
      if (!data.session) return "Your account is ready. Open the link in the email we sent you, then sign in.";
      location.reload(); return "";
    },
    async forgot(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); return error ? SAY[error.code] || "The reset email couldn't be sent. Try again later." : "If that email has an account, a reset link is on its way. Open it in this browser."; },
    async newPassword(password) { const { error } = await sb.auth.updateUser({ password }); if (!error) st.recovery = false; return error ? SAY[error.code] || error.message : ""; },
    signIn: () => { try { sessionStorage.setItem("fpl-from", location.hash); } catch (e) {} return sb && sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } }).then(r => { if (r.error) say("Google sign-in didn't start. Try again."); }); },
    async signOut() { await push(); if (sb) await sb.auth.signOut(); local.clear(); location.reload(); },
    /* Friends league calls. They throw an Error with words to show. */
    async rpc(name, args) {
      if (!sb || !st.who) throw new Error("Sign in first."); const { data, error } = await slow(sb.rpc(name, args), 15000).catch(() => { throw new Error("Couldn't reach the league. Check your connection and try again."); });
      if (error) throw new Error(error.code === "PGRST202" ? "The league isn't switched on yet. Run schema.sql in Supabase first." : error.code === "P0001" ? error.message : !error.code ? "Couldn't reach the league. Check your connection and try again." : "That didn't work. Try again."); return data;
    },
    async deleteAccount() { queued = null; clearTimeout(timer); await window.Store.rpc("delete_me"); await sb.auth.signOut({ scope: "local" }).catch(() => {}); local.clear(); },
    async erase() { queued = null; clearTimeout(timer); if (remote) await remote.del(); local.clear(); },
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") push(); });
})();
