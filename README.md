# GeoGuessr Explored 2026 Exporter

Web app and Tampermonkey userscript for exporting a customizable PNG overview of GeoGuessr Explored 2026 stats, hosted on Cloudflare Workers at `https://wrappedexporter.trausi.dev`.

## Install Userscript

- Direct install (via site): `https://wrappedexporter.trausi.dev/geoguessr-explored-2026-exporter.user.js`
- Raw GitHub (auto-update URL): `https://raw.githubusercontent.com/Lonanche/wrappedexporter/main/public/geoguessr-explored-2026-exporter.user.js`

After installing in Tampermonkey, open `https://www.geoguessr.com/explored` (works on both private and public recaps) and click the **Export Overview** button in the bottom-left corner.

## Deploy on Cloudflare

1. In Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**, select `Lonanche/wrappedexporter`.
2. Leave build command empty and deploy command as `npx wrangler deploy`.
3. `wrangler.jsonc` automatically attaches the custom domain `wrappedexporter.trausi.dev` (assuming `trausi.dev` is in your Cloudflare account).

Or deploy locally:

```bash
npm install
npx wrangler login
npm run deploy
```
