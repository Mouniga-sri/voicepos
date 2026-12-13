// Left-side tabs shared by the main pages: Billing, Menu, Sales, (Kitchen when tokens are on), Settings.
// Each page includes <script src="/nav.js"></script>; the current page's tab is highlighted.
(function () {
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const tabs = [
    { href: '/', label: 'Billing', icon: icon('<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>') },
    { href: '/menu', label: 'Menu', icon: icon('<path d="M4 6h16M4 12h16M4 18h10"/>') },
    { href: '/summary', label: 'Sales', icon: icon('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>') },
    { href: '/kitchen', label: 'Kitchen', id: 'nav-kitchen', newTab: true, icon: icon('<path d="M6 13.9A4 4 0 0 1 7.5 6a5 5 0 0 1 9 0A4 4 0 0 1 18 13.9V20H6z"/><path d="M6 17h12"/>') },
    { href: '/settings', label: 'Settings', icon: icon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>') },
  ];
  const here = location.pathname.replace(/\/$/, '') || '/';
  const nav = document.createElement('nav');
  nav.className = 'side-nav';
  nav.setAttribute('aria-label', 'Main');
  nav.innerHTML = `<a href="/" class="nav-logo" aria-label="New Bill — billing"><img src="/icons/icon-192.png" alt="" width="48" height="48"></a>` + tabs.map((t) => `<a href="${t.href}"${t.id ? ` id="${t.id}" hidden` : ''}${t.newTab ? ' target="_blank"' : ''}
    ${t.href === here ? ' aria-current="page"' : ''}>${t.icon}<span>${t.label}</span></a>`).join('');
  document.body.classList.add('has-nav');
  document.body.prepend(nav);
  // Kitchen tab only when the owner turned on tokens in Settings.
  fetch('/api/menu/full').then((r) => r.json()).then((m) => {
    document.getElementById('nav-kitchen').hidden = !m.restaurant?.tokens;
  }).catch(() => {});
})();
