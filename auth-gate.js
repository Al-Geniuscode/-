(() => {
  const apiBase = (window.ALGENIUS_API_BASE || 'http://localhost:4000/api').replace(/\/$/, '');
  const loginUrl = () => `login.html?next=${encodeURIComponent(location.pathname.split('/').pop() + location.search)}`;
  let authCheck;
  const isLoggedIn = () => authCheck ||= fetch(`${apiBase}/auth/me`, {credentials:'include'}).then(r => r.ok).catch(() => false);
  const protectedPaths = new Set(['contact.html','contact-admin.html']);
  const current = location.pathname.split('/').pop() || 'index.html';
  if (protectedPaths.has(current)) isLoggedIn().then(ok => { if (!ok) location.replace(loginUrl()); });
  document.addEventListener('click', async e => {
    const link = e.target.closest('a[href]'); if (!link) return;
    const url = new URL(link.href, location.href);
    const target = url.pathname.split('/').pop();
    const protectedAction = protectedPaths.has(target) || link.hasAttribute('data-requires-auth');
    if (!protectedAction) return;
    e.preventDefault();
    if (await isLoggedIn()) location.href = link.href;
    else location.href = loginUrl();
  }, true);
  // Keep the account actions visible and consistent on all desktop/mobile navigation bars.
  document.querySelectorAll('.header').forEach(header => {
    const nav = header.querySelector('.nav'); const mobile = header.querySelector('.mobile-menu');
    const add = (container, cls) => {
      if (!container || container.querySelector('[data-auth-nav]')) return;
      container.querySelectorAll('a[href^="login.html"],a[href^="register.html"]').forEach(a => a.remove());
      const group = document.createElement('span'); group.className = cls; group.dataset.authNav = 'true';
      group.innerHTML = '<a href="login.html" class="nav-auth-login">دخول</a><a href="register.html" class="nav-auth-register">إنشاء حساب</a>';
      container.appendChild(group);
    };
    add(nav, 'nav-auth-group'); add(mobile, 'mobile-auth-group');
  });
})();
