/* Cloudflare Pages Functions (на GitHub Pages цей код не виконується).
   Налаштування (Cloudflare → Pages → asta-samurai):
   - секрет ADMIN_PASSWORD = пароль адмінки
   - KV binding SITE_KV (wrangler.toml)
   Вхід: власна сторінка login.html → POST /api/login → cookie на 30 днів.
   Зміна пароля скидає всі входи (cookie = HMAC від пароля).                 */

const COOKIE = "asta_admin";
const MAX_AGE = 60 * 60 * 24 * 30;

async function token(env) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_PASSWORD),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("asta-admin-v1"));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function basicPassword(request) {
  const h = request.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return null;
  try {
    const d = new TextDecoder().decode(Uint8Array.from(atob(h.slice(6)), c => c.charCodeAt(0)));
    return d.slice(d.indexOf(":") + 1);
  } catch { return null; }
}

async function isAuthed(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const bp = basicPassword(request);                       // для службових запитів (curl)
  if (bp !== null) return safeEqual(bp, env.ADMIN_PASSWORD);
  const m = (request.headers.get("Cookie") || "").match(new RegExp(COOKIE + "=([a-f0-9]+)"));
  return !!m && safeEqual(m[1], await token(env));
}

const noStore = h => { h.set("Cache-Control", "no-store"); h.set("X-Robots-Tag", "noindex"); return h; };

async function loginPage(context) {
  const url = new URL(context.request.url);
  const res = await context.env.ASSETS.fetch(new Request(url.origin + "/login"));
  const r = new Response(res.body, { status: 200, headers: res.headers });
  noStore(r.headers);
  return r;
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  // вхід
  if (path === "/api/login") {
    if (request.method !== "POST") return Response.redirect(url.origin + "/admin", 303);
    const form = await request.formData();
    const pw = String(form.get("password") || "");
    if (!env.ADMIN_PASSWORD || !safeEqual(pw, env.ADMIN_PASSWORD)) {
      await new Promise(r => setTimeout(r, 600));          // пригальмувати підбір
      return Response.redirect(url.origin + "/admin?e=1", 303);
    }
    return new Response(null, { status: 303, headers: {
      Location: "/admin",
      "Set-Cookie": `${COOKIE}=${await token(env)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`,
      "Cache-Control": "no-store",
    }});
  }
  // вихід
  if (path === "/api/logout") {
    return new Response(null, { status: 303, headers: {
      Location: "/admin",
      "Set-Cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
    }});
  }

  // адмінка — без входу показуємо сторінку логіну
  if (path === "/admin" || path === "/admin.html" || path === "/admin/") {
    if (!(await isAuthed(request, env))) return loginPage(context);
    const res = await next();
    const r = new Response(res.body, res); noStore(r.headers); return r;
  }
  if (path === "/login" || path === "/login.html") return Response.redirect(url.origin + "/admin", 302);

  // збереження
  if (path.startsWith("/api/")) {
    if (!(await isAuthed(request, env))) return new Response("Потрібен вхід", { status: 401 });
    if (path === "/api/save" && request.method === "PUT") {
      if (!env.SITE_KV) return new Response("KV не підключено (змінна SITE_KV)", { status: 500 });
      const body = await request.text();
      try { const d = JSON.parse(body); if (!Array.isArray(d.courses) || !d.bundle) throw 0; }
      catch { return new Response("Некоректні дані", { status: 400 }); }
      await env.SITE_KV.put("site_data", body);
      return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
    }
    return new Response("Not found", { status: 404 });
  }

  // дані сайту: якщо збережено через адмінку — віддаємо з KV
  if (path === "/data/courses.js" && env.SITE_KV) {
    const saved = await env.SITE_KV.get("site_data");
    if (saved) {
      return new Response("window.SITE_DATA = " + saved + ";\n", {
        headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
  }

  return next();
}
