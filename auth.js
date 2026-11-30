(() => {
  const base = (window.ALGENIUS_API_BASE || "http://localhost:4000/api").replace(/\/$/, "");
  const $ = (id) => document.getElementById(id);
  const status = (id, message, type = "") => {
    const el = $(id); if (!el) return;
    el.textContent = message; el.className = `form-status ${type}`.trim();
  };
  async function api(path, options = {}) {
    const response = await fetch(`${base}${path}`, {
      credentials: "include", headers: { "Content-Type": "application/json", ...(options.headers || {}) }, ...options
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "حدث خطأ. حاول مرة أخرى.");
    return data;
  }
  const login = $("loginForm");
  if (login) login.addEventListener("submit", async (e) => {
    e.preventDefault(); const button = login.querySelector("button[type=submit]"); button.disabled = true;
    try {
      const payload = Object.fromEntries(new FormData(login));
      const result = await api("/auth/login", { method: "POST", body: JSON.stringify(payload) });
      const next = new URLSearchParams(location.search).get("next");
      const safeNext = next && /^[a-z0-9-]+\.html(?:\?.*)?$/i.test(next) && !["login.html","register.html","admin.html"].includes(next.split("?")[0]) ? next : null;
      location.href = result.user.role === "admin" ? "admin.html" : (safeNext || "dashboard.html");
    } catch (err) { status("formStatus", err.message, "error"); }
    finally { button.disabled = false; }
  });
  const register = $("registerForm");
  if (register) register.addEventListener("submit", async (e) => {
    e.preventDefault(); const button = register.querySelector("button[type=submit]"); button.disabled = true;
    try {
      const result = await api("/auth/register", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(register))) });
      status("formStatus", "تم إنشاء الحساب بنجاح. يمكنك تسجيل الدخول الآن.", "success"); register.reset();
    } catch (err) { status("formStatus", err.message, "error"); }
    finally { button.disabled = false; }
  });
  const forgot = $("forgotForm");
  if (forgot) forgot.addEventListener("submit", async (e) => {
    e.preventDefault(); const button = forgot.querySelector("button[type=submit]"); button.disabled = true;
    try { const result = await api("/auth/forgot-password", {method:"POST", body:JSON.stringify(Object.fromEntries(new FormData(forgot)))}); status("formStatus", result.message, "success"); }
    catch (err) { status("formStatus", err.message, "error"); }
    finally { button.disabled = false; }
  });
  const reset = $("resetForm");
  if (reset) reset.addEventListener("submit", async (e) => {
    e.preventDefault(); const fd = new FormData(reset); const password = fd.get("password");
    if (password !== fd.get("confirmPassword")) { status("formStatus", "كلمتا المرور غير متطابقتين.", "error"); return; }
    const button = reset.querySelector("button[type=submit]"); button.disabled = true;
    try { const result = await api("/auth/reset-password", {method:"POST", body:JSON.stringify({token:new URLSearchParams(location.search).get("token"),password})}); status("formStatus", result.message, "success"); reset.reset(); }
    catch (err) { status("formStatus", err.message, "error"); }
    finally { button.disabled = false; }
  });
  const logout = $("logoutBtn");
  if (logout) logout.addEventListener("click", async () => { try { await api("/auth/logout", { method: "POST", body: "{}" }); } finally { location.href = "login.html"; } });

  async function requireUser(role) {
    try {
      const { user } = await api("/auth/me");
      if (role && user.role !== role) { location.href = user.role === "admin" ? "admin.html" : "dashboard.html"; return null; }
      if (!role && user.role === "admin") { location.href = "admin.html"; return null; }
      return user;
    } catch { location.href = "login.html"; return null; }
  }
  const messageForm = $("messageForm");
  if (messageForm) (async () => {
    const user = await requireUser(); if (!user) return;
    const welcome = $("welcomeUser"); if (welcome) welcome.textContent = `مرحبًا ${user.name} — ${user.email}`;
    try {
      const data = await api("/messages/mine");
      const list = $("conversationList");
      if (list) list.innerHTML = data.messages.length ? data.messages.map(m => `<div class="message-item"><strong>${escapeHtml(m.sender_name)}</strong><p>${escapeHtml(m.body)}</p><small>${new Date(m.created_at).toLocaleString()}</small></div>`).join("") : "لا توجد رسائل بعد.";
    } catch (e) { const list = $("conversationList"); if (list) list.textContent = e.message; }
  })();
  if (messageForm) messageForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await api("/messages", { method: "POST", body: JSON.stringify({ message: new FormData(messageForm).get("message") }) }); messageForm.reset(); status("messageStatus", "تم إرسال رسالتك إلى الأدمن.", "success");
      const refreshed = await api("/messages/mine");
      const list = $("conversationList");
      if (list) list.innerHTML = refreshed.messages.map(m => '<div class="message-item"><strong>' + escapeHtml(m.sender_name) + '</strong><p>' + escapeHtml(m.body) + '</p><small>' + new Date(m.created_at).toLocaleString() + '</small></div>').join("") || "لا توجد رسائل بعد."; }
    catch (err) { status("messageStatus", err.message, "error"); }
  });

  const adminUsers = $("adminUsers");
  if (adminUsers) (async () => {
    const user = await requireUser("admin"); if (!user) return;
    try {
      const data = await api("/admin/overview");
      adminUsers.innerHTML = `<table class="data-table"><thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th></tr></thead><tbody>${data.users.map(u => `<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.email)}</td><td>${u.role}</td></tr>`).join("")}</tbody></table>`;
      $("adminMessages").innerHTML = data.messages.map(m => `<div class="message-item"><b>${escapeHtml(m.sender_name)}</b> — محادثة #${m.conversation_id}<p>${escapeHtml(m.body)}</p><small>${new Date(m.created_at).toLocaleString()}</small></div>`).join("") || "لا توجد رسائل.";
      const conversationSelect = $("adminConversationSelect");
      if (conversationSelect) {
        const conversations = [...new Map(data.messages.map(m => [m.conversation_id, m])).values()];
        conversations.forEach(m => {
          const option = document.createElement("option");
          option.value = m.conversation_id;
          option.textContent = "محادثة #" + m.conversation_id + " — " + m.sender_name;
          conversationSelect.appendChild(option);
        });
      }
    } catch (e) { adminUsers.textContent = e.message; }
  })();
  const reply = $("adminReplyForm");
  if (reply) reply.addEventListener("submit", async (e) => {
    e.preventDefault(); try { const fd = new FormData(reply); await api("/admin/reply", { method: "POST", body: JSON.stringify({ conversationId: Number(fd.get("conversationId")), message: fd.get("message") }) }); reply.reset(); status("adminStatus", "تم إرسال الرد.", "success"); }
    catch (err) { status("adminStatus", err.message, "error"); }
  });
  function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c])); }
})();
