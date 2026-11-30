/* Cloudflare Pages Functions (на GitHub Pages цей код не виконується).
   Налаштування в Cloudflare → Pages → проєкт → Settings:
   - Environment variables: ADMIN_PASSWORD = ваш пароль
   - Bindings → KV namespace: змінна SITE_KV → будь-який KV namespace          */

const ADMIN_PATHS = ["/admin", "/admin.html", "/api/"];

function unauthorized() {
  return new Response("Потрібен пароль", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Asta admin", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

function checkAuth(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const h = request.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  try {
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(h.slice(6)), c => c.charCodeAt(0)));
    const pass = decoded.slice(decoded.indexOf(":") + 1);
    return pass === env.ADMIN_PASSWORD;
  } catch { return false; }
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  // 1) адмінка й API — лише з паролем
  if (ADMIN_PATHS.some(p => path === p || path.startsWith(p))) {
    if (!checkAuth(request, env)) return unauthorized();

    if (path === "/api/save" && request.method === "PUT") {
      if (!env.SITE_KV) return new Response("KV не підключено (змінна SITE_KV)", { status: 500 });
      const body = await request.text();
      try { const d = JSON.parse(body); if (!Array.isArray(d.courses) || !d.bundle) throw 0; }
      catch { return new Response("Некоректні дані", { status: 400 }); }
      await env.SITE_KV.put("site_data", body);
      return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
    }
    if (path === "/api/save") return new Response("Method not allowed", { status: 405 });
  }

  // 2) дані сайту: якщо збережено через адмінку — віддаємо з KV
  if (path === "/data/courses.js" && env.SITE_KV) {
    const saved = await env.SITE_KV.get("site_data");
    if (saved) {
      return new Response("window.SITE_DATA = " + saved + ";\n", {
        headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
  }

  const res = await next();
  if (path.startsWith("/admin")) {
    const r = new Response(res.body, res); r.headers.set("Cache-Control", "no-store"); r.headers.set("X-Robots-Tag", "noindex"); return r;
  }
  return res;
}
