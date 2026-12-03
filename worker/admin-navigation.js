export const adminDestinations = ["/admin", "/mission-admin", "/sports-admin", "/quest-report", "/wish-report", "/layout-admin", "/admin/layout-preview"];

export function adminNavigation() {
  return `<nav class="admin-navigation" aria-label="การนำทางผู้ดูแลเกม">
    <a href="/admin" data-admin-back>ย้อนกลับ</a>
    <a href="/">กลับหน้าเกม</a>
  </nav>
  <script src="/admin-navigation.js" defer></script>`;
}

export const adminNavigationStyles = `
  .admin-navigation{display:flex;flex-wrap:wrap;gap:.55rem;margin:0 0 1rem}
  .admin-navigation a{display:inline-flex;align-items:center;justify-content:center;min-height:2.55rem;
    padding:0 .85rem;margin:0;border:1px solid #7b9cb7;border-radius:.55rem;background:#f0f7fd;
    color:#153b5b;font-weight:650;text-decoration:none}
  .admin-navigation a[href="/"]{background:#174a76;color:white;border-color:#174a76}
  .admin-navigation a:hover{text-decoration:underline}
  .admin-navigation a:focus-visible{outline:2px solid #25a2d7;outline-offset:3px}
`;

export function adminNavigationScript() {
  return new Response(`
    const back = document.querySelector("[data-admin-back]");
    const pages = ["/", "/game.html", ...${JSON.stringify(adminDestinations)}];
    if (location.pathname === "/admin" || location.pathname === "/admin/login") back.href = "/";
    if (document.referrer) {
      const previous = new URL(document.referrer);
      if (previous.origin === location.origin && pages.includes(previous.pathname) &&
          previous.pathname !== location.pathname) {
        back.href = previous.pathname + previous.search;
        back.addEventListener("click", event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || history.length <= 1) return;
          event.preventDefault();
          history.back();
        });
      }
    }
  `, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
