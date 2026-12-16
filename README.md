# Fulcrum Technologies website

Static site, no build step. `index.html` is the home page and `img/` holds the photos.

## Deploy on Cloudflare Pages

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick this repo.
2. Framework preset: None. Build command: leave empty. Build output directory: `/`.
3. Save and deploy. Every push to `main` redeploys.

## Before going public

- Add case studies to the empty Our work section (search `id="wgrid"`).
- Contact form posts to FormSubmit (formsubmit.co/ajax/luca@fulcrum.contact). The first submission sends an activation email to that inbox.
