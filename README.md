# Fulcrum Technologies website

Static site, no build step. `index.html` is the home page and `img/` holds the photos.

## Deploy on Cloudflare Pages

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick this repo.
2. Framework preset: None. Build command: leave empty. Build output directory: `/`.
3. Save and deploy. Every push to `main` redeploys.

## Before going public

- Add case studies to the empty Our work section (search `id="wgrid"`).
- Contact form posts to Web3Forms. Put the access key (made for luca@fulcrum.contact at web3forms.com) in `W3F` in index.html. With no key, or if a send fails, visitors see their brief and a mailto link.
