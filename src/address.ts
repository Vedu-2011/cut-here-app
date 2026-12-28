/** The pages a search engine may list. /test is left out: it is for testers. */
const LISTED = ["/", "/method", "/privacy"];

/** The site's final address, such as https://cut-here.example, or "" while there is none. Throws for anything else. */
export function siteFrom(text: string | undefined): string {
  if (!text) return "";
  const url = new URL(text);
  if (url.protocol !== "https:" || url.origin !== text.replace(/\/$/, "")) throw new Error(`SITE_URL must look like https://cut-here.example, not ${text}`);
  return url.origin;
}

/** Tells search engines which address is the real one for this page. `file` is index.html, method.html and so on. */
export function withAddress(html: string, file: string, site: string): string {
  // The page for testers asks not to be listed, so it gets no address either.
  if (!site || html.includes('content="noindex')) return html;
  const at = site + file.replace(/^\/?/, "/").replace(/index\.html$/, "").replace(/\.html$/, "");
  return html.replace("</title>\n", `</title>\n    <link rel="canonical" href="${at}" />\n    <meta property="og:url" content="${at}" />\n`);
}

/** robots.txt always, sitemap.xml only when the address is known. */
export function forSearch(site: string): Record<string, string> {
  const robots = "User-agent: *\nAllow: /\n";
  if (!site) return { "robots.txt": robots };
  return {
    "robots.txt": `${robots}\nSitemap: ${site}/sitemap.xml\n`,
    "sitemap.xml": `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${LISTED.map((p) => `  <url><loc>${site}${p}</loc></url>`).join("\n")}\n</urlset>\n`,
  };
}
