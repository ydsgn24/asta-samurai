# Шляхи Самурая — Asta Academy

Інтерактивна сторінка 15 курсів («самураїв») Asta Academy + адмінка. Основний сайт asta.academy — на Weblium; ця сторінка — окремо на Cloudflare Pages (піддомен, напр. samurai.asta.academy, CNAME у Namecheap → asta-samurai.pages.dev).

## Структура
- `index.html` — уся сторінка (CSS + JS всередині). Дані бере з `data/courses.js`.
- `data/courses.js` — `window.SITE_DATA = { bundle, courses[15] }`: тексти, ціни (€), посилання кнопок. Поля курсу: `t` назва, `hl` скільки слів підсвітити, `h` тривалість, `price`, `url` посилання кнопки, `closed`+`soon` (кнопка закрита → текст), `d` підзаголовок, `note`, `p`[5] програма, `f`[2–4] для кого, `r` результат (порожньо = блок схований), `how`[4], `offline`, `gold`.
- `admin.html` — адмінка (форма по кожному Шляху + бандл). `login.html` — сторінка входу.
- `functions/_middleware.js` — Cloudflare Pages Functions: вхід в адмінку (cookie, секрет `ADMIN_PASSWORD`), `/api/save` → KV, віддає `/data/courses.js` з KV.
- `img/` — `sN.webp` (повна) і `sN-s.webp` (легка) для кожного самурая; `clan.webp`/`clan-s.webp` — загальне фото (м'які краї вже «запечені» в картинку).
- `wrangler.toml` — проєкт `asta-samurai`, KV binding `SITE_KV`. `build.sh` → `dist/` (новий публічний файл — додати в build.sh).
- `fonts/` — шрифти Onest та Inter 800 (self-hosted, woff2 cyrillic+latin); @font-face вбудовано в `<head>` index.html. Google Fonts не підключати — блокує CSP.
- SEO: `robots.txt`, `sitemap.xml`, `img/og.jpg` (1200×630 прев'ю), `favicon.svg`, `apple-touch-icon.png`, мета/OG у `<head>`. Middleware на головній вбудовує дані, список курсів у меню і JSON-LD (Course/ItemList/Product) прямо в HTML з KV — завжди актуально.
- `_headers` — кеш: fonts 1 рік (immutable), img 7 днів. Замінюючи картинку — зміни ім'я файлу або зачекай.

## ⚠️ Головне правило про дані
Живий сайт читає тексти й посилання з **Cloudflare KV** (ключ `site_data`), а НЕ з файлу `data/courses.js`, щойно в адмінці хоч раз натиснули «Зберегти».
Щоб змінити тексти/ціни/посилання через код:
1. `./tools/pull-data.sh` — спочатку стягнути живі дані (інакше перезапишеш правки клієнта з адмінки).
2. Відредагувати `data/courses.js`.
3. `./tools/push-data.sh` — відправити на сайт (одразу видно).
Простіше — змінювати через адмінку `/admin`.

## Деплой (зміни в коді/дизайні/картинках)
```sh
./build.sh && npx wrangler pages deploy dist --project-name asta-samurai --branch main --commit-dirty=true
```
Перед першим деплоєм: `npx wrangler login` (акаунт Cloudflare власника, ray@asta.academy). Перевір `npx wrangler whoami`, що це правильний акаунт.
Деплой не чіпає дані в KV.

## Секрети (не комітити, не писати в код)
- `ADMIN_PASSWORD` — пароль адмінки: `npx wrangler pages secret put ADMIN_PASSWORD --project-name asta-samurai`. Зміна пароля скидає всі входи.

## Безпека (не ламати)
- CSP у `functions/_middleware.js`: адмінка — лише власний домен (SECURITY); головна — CSP_PUBLIC з доменами трекінгу (TRACKING: GTM, GA4, Meta Pixel, Cookiebot). Новий сервіс у GTM з іншого домену — додати в TRACKING, інакше браузер заблокує.
- Аналітика: Google Tag Manager GTM-WB837HZG у `<head>` і `<noscript>` після `<body>` index.html (лише публічна сторінка). GA4/Meta/Cookiebot окремо НЕ ставити — вони в GTM. Кнопки покупки мають `data-path` (номер Шляху або `bundle`) для звітів GTM.
- Дані з адмінки чистяться перед виводом (`CLEAN`, `SAFE_URL` в index.html): без `<>`, посилання лише `https://`. Нові поля, що йдуть в innerHTML, — теж через CLEAN.
- Вхід: cookie (HMAC від пароля), 8 невдалих спроб / 15 хв з IP → блок. Збереження: лише JSON, ≤300 КБ, рівно 15 курсів.
- `asta-samurai.pages.dev/` → 301 на samurai.asta.academy; адмінка на pages.dev лишається запасним входом.

## Швидкість (перевірено Lighthouse mobile: 98–100 у всіх категоріях)
- Не повертати `filter: blur` в анімаціях великого тексту і `will-change` на картинках — це давало 690 мс блокування.
- Перевірка: `npx lighthouse https://samurai.asta.academy/ --only-categories=performance,accessibility,best-practices,seo`.

## Правила
- Мова інтерфейсу — українська. Валюта — €, формат `15 €`.
- №11 — офлайн: не входить у бандл; бандл рахує знижку від суми записів автоматично.
- Нові картинки самурая: прозорий PNG → обрізати по вмісту → `sN.webp` (висота 960, quality 60) і `sN-s.webp` (висота 560); після заміни перерахувати `FEET` в `index.html` (центр ніг по X) — інакше номер не між ніг.
- Safari: не використовувати CSS-маски на великих картинках і `loading="lazy"` під масками — фото зникають.
- Перевіряти мобайл (≤860px) і десктоп після змін.
