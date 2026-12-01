aie.and.bot (10-18): the "AIE Shanghai × Stealth Lab" one-pager, static, on Cloudflare (Worker andbot-aie, assets only).
Sources: ../deck/index.html (the page) and ../tool-forms/en.html (the role phones in screen 01). Copy them into site/ and
`npx wrangler deploy`. three.js is served from site/vendor so the page does not depend on a CDN in mainland China.
The live phone in screen 03 calls https://lab.and.bot/api (CORS open).
