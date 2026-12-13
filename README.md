# Fulcrum Technologies website

Static site, no build step. `index.html` is the home page and `img/` holds the photos.

## Deploy on Cloudflare Pages

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick this repo.
2. Framework preset: None. Build command: leave empty. Build output directory: `/`.
3. Save and deploy. Every push to `main` redeploys.

## Before going public

- Replace the two placeholder roles in the founder timeline (search `ph:1` in `index.html`).
- Add case studies to the empty Our work section (search `id="wgrid"`).
- Wire the contact form to an inbox or booking link (search `id="form"`).
