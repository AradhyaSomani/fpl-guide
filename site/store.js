/* Saves one person's team, plans and history of plans.
   Hosted site: their Google login, through Supabase. Claude page: their Claude account. Otherwise: this browser only. */
(function () {
  const KEY = "fpl-save", C = window.FPL_CONFIG || {}, st = { mode: "device", who: null, canSignIn: false, note: "Saved on this device only" };
  let remote = null, loaded = false, timer = null, queued = null, tell = () => {}, sb = null;
  const local = {
    get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } },
    set(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { st.note = "This browser won't save your plans"; } },
    clear() { try { localStorage.removeItem(KEY); localStorage.removeItem("fpl-team"); } catch (e) {} },
  };
  const say = n => { st.note = n; tell(st); }, slow = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timed out")), ms))]);

  async function google() {
    await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "vendor/supabase-2.120.0.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
    sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { flowType: "pkce" } }); st.canSignIn = true;
    const back = new URLSearchParams(location.search), { data } = await sb.auth.getSession();       // also finishes a login that has just come back from Google
    if (back.has("code") || back.has("error")) { history.replaceState(null, "", location.pathname + "#my-team"); dispatchEvent(new Event("hashchange")); }
    if (!data.session) { say(back.has("error") ? "Google sign-in didn't finish. Try again." : "Saved on this device only"); return null; }
    const u = data.session.user; st.who = { id: u.id, name: (u.user_metadata && u.user_metadata.full_name) || u.email }; st.mode = "google"; st.place = "your Google login";
    const ok = r => { if (r.error) throw r.error; return r.data; };
    return { get: async () => { const d = ok(await sb.from("plans").select("data").maybeSingle()); return d && d.data; }, set: async o => ok(await sb.from("plans").upsert({ user_id: u.id, data: o, updated_at: new Date().toISOString() })), del: async () => ok(await sb.from("plans").delete().eq("user_id", u.id)) };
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
  window.Store = {
    state: st, local: () => local.get(),
    /* onState(state) on every change; onRemote(saved) once, when the account's copy is the one to use. */
    async init(onState, onRemote) {
      tell = onState; tell(st);
      try {
        remote = C.supabaseUrl && C.supabaseKey ? await google() : await claudePage(); if (!remote) return;
        const theirs = await slow(remote.get(), 15000), mine = local.get(), sameOwner = mine && (!mine.owner || mine.owner === st.who.id); loaded = true;
        if (theirs && (!sameOwner || !mine.at || theirs.at >= mine.at)) { local.set(theirs); onRemote(theirs); }
        else if (mine && sameOwner) { queued = { ...mine, owner: st.who.id }; local.set(queued); await push(); }
        else { local.clear(); onRemote(null); }
        if (!queued) say(`Saved to ${st.place}`);
      } catch (e) { console.warn("account storage unavailable", e); say(st.who ? `Couldn't reach ${st.place}. Saving on this device for now.` : "Saved on this device only"); }
    },
    save(o) { o.at = new Date().toISOString(); if (st.who) o.owner = st.who.id; local.set(o); if (remote && loaded) { queued = o; say("Saving…"); clearTimeout(timer); timer = setTimeout(push, 700); } },
    signIn: () => sb && sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } }).then(r => { if (r.error) say("Google sign-in didn't start. Try again."); }),
    async signOut() { await push(); if (sb) await sb.auth.signOut(); local.clear(); location.reload(); },
    async erase() { queued = null; clearTimeout(timer); if (remote) await remote.del(); local.clear(); },
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") push(); });
})();
