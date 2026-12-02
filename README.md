# Trensing website

Static bilingual (SK default, EN switch) site. Plain HTML, no build step.

## Launch checklist

1. **Replace placeholders.** Search all files for `class="ph"` and `PLACEHOLDER` comments (company name, address, IČO, DIČ, phone, email, opening hours, JSON-LD in `index.html`). Fill in the privacy policy (`ochrana-osobnych-udajov.html`), have it checked by the company or a lawyer, then delete the yellow note box at its top. Finally remove `<link rel="stylesheet" href="assets/placeholders.css">` from **every** page and delete that file.
2. **Contact form.** Create a free account at formspree.io, create a form, copy its endpoint (`https://formspree.io/f/xxxxxxx`) and set `FORM_ENDPOINT` in `assets/main.js`. Send a test enquiry and confirm the email arrives. Photo uploads need a paid Formspree plan; without it, remove the file field or tell visitors to email photos.
3. **Analytics (optional).** Set `GA_ID` in `assets/main.js` (Google Analytics 4 measurement ID, `G-XXXXXXXXXX`). It loads only after cookie consent. Leave empty for no analytics.
4. **Photos.** Replace images in `assets/` (project/gallery/hero images) with real ones. Use WebP or JPG, about 1600 px on the long side, under 300 KB each, descriptive file names, and update `alt` text. The share image `assets/og-image.png` (1200x630) can be swapped for a real photo with the logo.
5. **Town pages.** Duplicate `mesto.html` per town (e.g. `bratislava.html`), change the town in title, description, headings, canonical and JSON-LD, then add it to `sitemap.xml` and the footer.
6. **Domain.** If the final domain is not `https://www.trensing.sk`, search and replace it in `canonical`, `og:url`, `og:image`, JSON-LD, `sitemap.xml` and `robots.txt`.
7. **Deploy.**
   - Netlify: app.netlify.com > Add new site > Deploy manually, drag the whole project folder onto the page. `netlify.toml` and `_headers` apply automatically.
   - Cloudflare Pages: dash.cloudflare.com > Workers & Pages > Create > Pages > Upload assets, drag the folder. `_headers` and `404.html` are picked up automatically.
   - Check the Content-Security-Policy in `_headers` / `netlify.toml` if you add new third-party scripts or embeds.
8. **Connect the domain.** In the host's dashboard add `trensing.sk` and `www.trensing.sk`. At your registrar set the DNS records the host shows (CNAME for `www`, A/ALIAS for the apex, or switch nameservers). Wait for HTTPS to be issued and redirect the apex to `www`.
9. **Google Business Profile.** business.google.com > add business, choose "Contractor" categories (demolition, excavation, construction), set service area, phone, hours and photos, verify (postcard, phone or video), then add `https://www.trensing.sk` as the website.
10. **Search Console.** search.google.com/search-console > add property for the domain (DNS verification), then Sitemaps > submit `sitemap.xml`.
11. **Test on a phone.** Check SK/EN switch, menu, form submission, cookie banner, all links, the 404 page (open a non-existent URL) and the share preview (paste the URL into a messenger).

## File map

| File | Purpose |
|---|---|
| `index.html` | Home page |
| `demolacie.html`, `vykopove-prace.html`, `stavebne-prace.html` | Service pages |
| `mesto.html` | Local landing page template (duplicate per town) |
| `ochrana-osobnych-udajov.html` | Privacy policy (template, needs review) |
| `404.html` | Not-found page |
| `assets/styles.css` | Shared styles and design tokens |
| `assets/main.js` | Language switch, shared English text, form, cookie consent, analytics |
| `assets/placeholders.css` | Dev-only placeholder underline (delete before launch) |
| `assets/favicon.svg`, `apple-touch-icon.png`, `icon-512.png` | Icons |
| `assets/og-image.svg` / `.png` | Social share image (use the PNG) |
| `site.webmanifest` | Web app manifest |
| `robots.txt`, `sitemap.xml` | Search engine files |
| `_headers`, `netlify.toml` | Security headers and caching (Cloudflare Pages / Netlify) |
