# Fulcrum Technologies website

Static one-page site, no build step. `index.html` is the page, `style.css` the styles, `img/` the logo, photo and glass artwork.

## Deploy on Cloudflare Pages

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick this repo.
2. Framework preset: None. Build command: leave empty. Build output directory: `/`.
3. Save and deploy. Every push to `main` redeploys.

`_redirects` sends the old `/about` and `/work` URLs to the matching sections of the home page.

## Adding a finished project

Copy one `<article class="project">` block inside `#work`, swap the mock for a screenshot (`<img>` inside `.shot`), and change the tag from "In progress".
