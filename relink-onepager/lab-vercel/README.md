lab.and.bot mirrored on Vercel (10-16), for visitors in mainland China: Cloudflare sends their traffic to US West and the
page sometimes takes 30 s+ at night. Static copy of chat-site/site in public/; /api/* and /d/* go through api/pass.js,
a function in sfo1, so the relay still runs in a US colo and its model calls leave from the US (OpenRouter refuses HK).
Domain: lw.and.bot, CNAME cname-china.vercel-dns.com, DNS only (not proxied by Cloudflare).
Keep public/ in step with chat-site/site (copy, then `npx vercel deploy --prod --yes`).
