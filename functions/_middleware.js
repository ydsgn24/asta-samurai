/* Cloudflare Pages Functions для samurai.asta.academy
   - вхід в адмінку (login.html → cookie 30 днів, секрет ADMIN_PASSWORD), ліміт спроб
   - збереження даних у KV (SITE_KV, ключ site_data)
   - головна сторінка: дані, список курсів і JSON-LD вбудовуються прямо в HTML (швидко + SEO)
   - безпекові заголовки, редирект дублів *.pages.dev → основний домен                    */

const SITE = "https://samurai.asta.academy";
const COOKIE = "asta_admin";
const MAX_AGE = 60 * 60 * 24 * 30;
const MAX_TRIES = 8, TRY_WINDOW = 15 * 60;          // 8 невдалих спроб за 15 хв з однієї IP

const SECURITY = {
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Content-Security-Policy": [                       // суворий — для адмінки й API
    "default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'",
    "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
  ].join("; "),
};
/* публічні сторінки: дозволено Google Tag Manager і те, що він підвантажує (GA4, Meta Pixel, Cookiebot).
   Новий сервіс у GTM з іншого домену — додати домен сюди, інакше браузер його заблокує. */
const TRACKING = "https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.google.com https://*.doubleclick.net https://*.googleadservices.com https://connect.facebook.net https://*.facebook.com https://*.cookiebot.com https://*.cookiebot.eu https://cdn.jsdelivr.net https://unpkg.com";
const CSP_PUBLIC = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${TRACKING}`,
  `style-src 'self' 'unsafe-inline' ${TRACKING} https://fonts.googleapis.com`,
  "img-src 'self' data: blob: https:", `font-src 'self' data: https://fonts.gstatic.com`,
  `connect-src 'self' ${TRACKING}`, `frame-src ${TRACKING}`,
  "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join("; ");

/* ---------- auth ---------- */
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
  const bp = basicPassword(request);                      // службові запити (curl)
  if (bp !== null) return safeEqual(bp, env.ADMIN_PASSWORD);
  const m = (request.headers.get("Cookie") || "").match(new RegExp(COOKIE + "=([a-f0-9]{64})"));
  return !!m && safeEqual(m[1], await token(env));
}
const ipOf = r => r.headers.get("CF-Connecting-IP") || "0";

/* ---------- data ---------- */
async function loadData(context) {
  const { env, request } = context;
  if (env.SITE_KV) {
    const saved = await env.SITE_KV.get("site_data", { cacheTtl: 60 });
    if (saved) return JSON.parse(saved);
  }
  const res = await env.ASSETS.fetch(new Request(new URL("/data/courses.js", request.url)));
  const src = await res.text();
  return JSON.parse(src.slice(src.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const hours = h => { const m = String(h).match(/[\d.]+/); return m ? `PT${Math.round(parseFloat(m[0]))}H` : undefined; };

function jsonLd(d) {
  const recorded = d.courses.filter(c => !c.offline);
  const graph = [
    { "@type": "Organization", "@id": "https://asta.academy/#org", name: "Asta Academy", url: "https://asta.academy",
      logo: SITE + "/apple-touch-icon.png" },
    { "@type": "WebPage", "@id": SITE + "/#page", url: SITE + "/", name: "Шляхи Самурая — курси Asta Academy",
      inLanguage: "uk", isPartOf: { "@id": "https://asta.academy/#org" }, primaryImageOfPage: SITE + "/img/og.jpg" },
    { "@type": "ItemList", name: "Шляхи Самурая", numberOfItems: d.courses.length,
      itemListElement: d.courses.map((c, i) => ({ "@type": "ListItem", position: i + 1, item: {
        "@type": "Course", "@id": `${SITE}/#course-${i + 1}`, name: c.t, description: c.d || c.t, inLanguage: "uk",
        url: `${SITE}/#${i + 1}-details`, image: `${SITE}/img/s${i + 1}.webp`,
        provider: { "@id": "https://asta.academy/#org" },
        offers: { "@type": "Offer", price: String(c.price), priceCurrency: "EUR", category: "Paid",
          availability: c.closed ? "https://schema.org/PreOrder" : "https://schema.org/InStock", url: `${SITE}/#${i + 1}-details` },
        hasCourseInstance: { "@type": "CourseInstance", courseMode: c.offline ? "Onsite" : "Online", courseWorkload: hours(c.h) },
      } })) },
    { "@type": "Product", name: "Весь клан — усі Шляхи Самурая в записі", description: d.bundle.text, image: SITE + "/img/og.jpg",
      brand: { "@id": "https://asta.academy/#org" },
      offers: { "@type": "Offer", price: String(d.bundle.price), priceCurrency: "EUR", availability: "https://schema.org/InStock", url: SITE + "/#bundle" },
      isRelatedTo: recorded.map(c => ({ "@id": `${SITE}/#course-${d.courses.indexOf(c) + 1}` })) },
  ];
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}
function listRows(d) {        // такий самий список, як будує JS у меню — щоб курси бачили пошукові системи
  return d.courses.map((c, i) => `<button class="row" data-i="${i}"><span><b>№${pad(i + 1)}${c.offline ? " · ексклюзивно офлайн" : ""}</b><span>${esc(c.t)}</span><small>${esc(c.h)}${c.offline ? " наживо · запису немає" : " контенту"} · ${esc(c.price)} €</small></span></button>`).join("");
}

async function renderHome(context, res) {
  const d = await loadData(context);
  const inline = "window.SITE_DATA = " + JSON.stringify(d).replace(/</g, "\\u003c") + ";";
  const out = new HTMLRewriter()
    .on("script#site-data", { element(el) { el.replace(`<script id="site-data">${inline}</script>`, { html: true }); } })
    .on("#list", { element(el) { el.setInnerContent(listRows(d), { html: true }); } })
    .on("head", { element(el) { el.append(`<script type="application/ld+json">${jsonLd(d)}</script>`, { html: true }); } })
    .transform(res);
  const r = new Response(out.body, out);
  r.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  return r;
}

function withSecurity(res, extra = {}) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries({ ...SECURITY, ...extra })) r.headers.set(k, v);
  return r;
}
const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

async function loginPage(context) {
  const res = await context.env.ASSETS.fetch(new Request(new URL("/login", context.request.url)));
  return withSecurity(new Response(res.body, { status: 200, headers: res.headers }), noStore);
}

/* ---------- router ---------- */
export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const isAdmin = path === "/admin" || path === "/admin/" || path === "/admin.html";

  // дублі сайту (*.pages.dev) → основний домен (адмінку на pages.dev лишаємо як запасний вхід)
  if (url.hostname.endsWith(".pages.dev")) {
    if (url.hostname === "asta-samurai.pages.dev" && (path === "/" || path === "/index.html") && request.method === "GET") {
      return Response.redirect(SITE + path + url.search, 301);
    }
  }

  // вхід
  if (path === "/api/login") {
    if (request.method !== "POST") return Response.redirect(url.origin + "/admin", 303);
    const ipKey = "rl:" + ipOf(request);
    const tries = env.SITE_KV ? +(await env.SITE_KV.get(ipKey) || 0) : 0;
    if (tries >= MAX_TRIES) return Response.redirect(url.origin + "/admin?e=2", 303);
    const form = await request.formData();
    const pw = String(form.get("password") || "");
    if (!env.ADMIN_PASSWORD || !safeEqual(pw, env.ADMIN_PASSWORD)) {
      if (env.SITE_KV) await env.SITE_KV.put(ipKey, String(tries + 1), { expirationTtl: TRY_WINDOW });
      await new Promise(r => setTimeout(r, 700));
      return Response.redirect(url.origin + "/admin?e=1", 303);
    }
    if (env.SITE_KV && tries) await env.SITE_KV.delete(ipKey);
    return new Response(null, { status: 303, headers: {
      Location: "/admin", "Cache-Control": "no-store",
      "Set-Cookie": `${COOKIE}=${await token(env)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`,
    }});
  }
  if (path === "/api/logout") {
    return new Response(null, { status: 303, headers: { Location: "/admin",
      "Set-Cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict` } });
  }

  // адмінка
  if (isAdmin) {
    if (!(await isAuthed(request, env))) return loginPage(context);
    return withSecurity(await next(), noStore);
  }
  if (path === "/login" || path === "/login.html") return Response.redirect(url.origin + "/admin", 302);

  // API
  if (path.startsWith("/api/")) {
    if (!(await isAuthed(request, env))) return withSecurity(new Response("Потрібен вхід", { status: 401 }), noStore);
    if (path === "/api/save" && request.method === "PUT") {
      if (!env.SITE_KV) return new Response("KV не підключено (змінна SITE_KV)", { status: 500 });
      if ((request.headers.get("Content-Type") || "").split(";")[0] !== "application/json")
        return new Response("Очікується JSON", { status: 415 });
      const body = await request.text();
      if (body.length > 300000) return new Response("Завеликі дані", { status: 413 });
      try {
        const d = JSON.parse(body);
        if (!Array.isArray(d.courses) || d.courses.length !== 15 || !d.bundle || typeof d.bundle.price !== "number") throw 0;
      } catch { return new Response("Некоректні дані", { status: 400 }); }
      await env.SITE_KV.put("site_data", body);
      return withSecurity(new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } }), noStore);
    }
    return new Response("Not found", { status: 404 });
  }

  // дані (запасний шлях, головна вже має їх вбудованими)
  if (path === "/data/courses.js") {
    const d = await loadData(context);
    return withSecurity(new Response("window.SITE_DATA = " + JSON.stringify(d).replace(/</g, "\\u003c") + ";\n", {
      headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" } }));
  }

  // головна: вбудувати дані + SEO
  const res = await next();
  if ((path === "/" || path === "/index.html") && request.method === "GET" && res.ok &&
      (res.headers.get("Content-Type") || "").includes("text/html")) {
    return withSecurity(await renderHome(context, res), { "Content-Security-Policy": CSP_PUBLIC });
  }
  return withSecurity(res, url.hostname.endsWith(".pages.dev") ? { "X-Robots-Tag": "noindex" } : {});
}
