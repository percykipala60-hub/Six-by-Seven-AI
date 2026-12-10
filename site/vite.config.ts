import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { legalPages } from "./src/content/legal";
import { analytics, app, brand, contact, downloadPage, faq, hero, notFound, privacy, relations, socials } from "./src/content/site";

// Adresse publique du site, pour l'aperçu des liens partagés, le plan du site (sitemap.xml) et robots.txt.
// Par défaut sixbysevenai.com ; la variable SITE_URL la remplace au moment du build (deploy/docker-compose.yml).
function siteUrl() {
  return (process.env.SITE_URL || "https://sixbysevenai.com").replace(/\/+$/, "");
}

// Pages publiques listées dans le plan du site. Les pages légales sont reprises de content/legal.ts :
// une page ajoutée là apparaît ici sans rien toucher.
const PAGES: { path: string; freq: string; priority: string }[] = [
  { path: "/", freq: "weekly", priority: "1.0" },
  { path: "/telecharger", freq: "weekly", priority: "0.8" },
  ...legalPages.map((p) => ({ path: `/legal/${p.slug}`, freq: "monthly", priority: "0.3" })),
];

function siteFiles(): Plugin {
  const site = siteUrl();
  const today = new Date().toISOString().slice(0, 10);
  return {
    name: "six-site-files",
    // Dans index.html, __SITE_URL__ devient l'adresse du site.
    // __GA_ID__ devient l'identifiant Google Analytics ; sans identifiant, le bloc Analytics est retiré.
    transformIndexHtml: (html) => {
      const ga = analytics.gaMeasurementId.trim();
      const page = html.replaceAll("__SITE_URL__", site);
      return ga
        ? page.replaceAll("__GA_ID__", ga)
        : page.replace(/\s*<!-- Google Analytics[\s\S]*?gtag\/js\?id=__GA_ID__"><\/script>/, "");
    },
    generateBundle() {
      const urls = PAGES.map(
        (p) => `  <url><loc>${site}${p.path}</loc><lastmod>${today}</lastmod><changefreq>${p.freq}</changefreq><priority>${p.priority}</priority></url>`,
      ).join("\n");
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      });
      this.emitFile({
        type: "asset",
        fileName: "robots.txt",
        source: `# Tout le site peut être exploré. Le studio 3D n'existe qu'en développement.\nUser-agent: *\nAllow: /\nDisallow: /studio\n\nSitemap: ${site}/sitemap.xml\n`,
      });
    },
  };
}

// --- Une vraie page HTML par adresse, pour les moteurs de recherche ---
// Le site s'affiche avec JavaScript : sans ça, chaque adresse recevait le même index.html (même titre, même
// description, adresse canonique = l'accueil) et une page vide. Google s'en sortait en lisant le JavaScript,
// mais Bing (le moteur d'Edge), Applebot (Safari) et les aperçus de liens lisent surtout le HTML reçu.
// Après le build, on écrit donc dist/<adresse>/index.html avec ses propres balises et son texte lisible.
// React remplace ce texte dès qu'il démarre (createRoot) : le visiteur voit la page habituelle.

const echapper = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type PageStatique = { path: string; title: string; description: string; corps: string; noindex?: boolean };

function pagesStatiques(): PageStatique[] {
  const p = (t: string) => `<p>${echapper(t)}</p>`;
  const liste = (items: string[]) => `<ul>${items.map((i) => `<li>${echapper(i)}</li>`).join("")}</ul>`;
  const lien = (href: string, label: string) => `<a href="${echapper(href)}">${echapper(label)}</a>`;
  const nav = `<nav>${[
    lien("/", "Accueil"),
    lien(app.downloadPage, downloadPage.title),
    ...legalPages.map((l) => lien(`/legal/${l.slug}`, l.title)),
  ].join(" · ")}</nav>`;
  const accueil: PageStatique = {
    path: "/",
    title: `${hero.title} · ${brand.product}`, // comme usePageMeta
    description:
      "Six, ton assistant IA : le Chat pour parler de tout et obtenir des rapports, Responsive pour répondre à tes messages et repérer les arnaques, Cosinus pour faire le travail sur ton ordinateur. Un seul compte, un seul forfait.",
    corps: [
      `<h1>${echapper(hero.title)}</h1>`,
      p(hero.lead),
      p(hero.meta),
      `<h2>${echapper(relations.title)}</h2>`,
      p(relations.text),
      liste(relations.points.map((x) => `${x.title} : ${x.text}`)),
      `<h2>${echapper(privacy.title)}</h2>`,
      p(privacy.text),
      liste(privacy.points.map((x) => `${x.title} : ${x.text}`)),
      `<h2>${echapper(faq.title)}</h2>`,
      ...faq.items.map((x) => `<h3>${echapper(x.q)}</h3>${p(x.a)}`),
      `<p>${lien(app.downloadPage, app.download.label)} · ${lien(app.webUrl, app.web.label)}</p>`,
    ].join("\n"),
  };
  const telecharger: PageStatique = {
    path: app.downloadPage,
    title: `${downloadPage.title} · Six`,
    description: downloadPage.intro,
    corps: [
      `<h1>${echapper(downloadPage.title)}</h1>`,
      p(downloadPage.intro),
      liste(app.platforms.map((x) => `${x.name} (${x.system})`)),
      p(app.web.text),
    ].join("\n"),
  };
  const legales: PageStatique[] = legalPages.map((l) => ({
    path: `/legal/${l.slug}`,
    title: `${l.title} · Six`,
    description: l.summary,
    corps: [
      `<h1>${echapper(l.title)}</h1>`,
      p(l.summary),
      ...l.sections.map(
        (s) =>
          `<h2>${echapper(s.title)}</h2>` +
          s.body.map((b) => (typeof b === "string" ? p(b) : liste(b.list))).join(""),
      ),
    ].join("\n"),
  }));
  const introuvable: PageStatique = {
    path: "/404",
    title: `${notFound.title} · Six`,
    description: notFound.text,
    noindex: true,
    corps: [`<h1>${echapper(notFound.title)}</h1>`, p(notFound.text)].join("\n"),
  };
  return [accueil, telecharger, ...legales, introuvable].map((x) => ({ ...x, corps: `${x.corps}\n${nav}` }));
}

function donneesStructurees(site: string): string {
  const noms = ["sixbysevenai", "Six"];
  const donnees = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${site}/#site`,
        url: `${site}/`,
        name: "Six",
        alternateName: noms,
        inLanguage: "fr",
        publisher: { "@id": `${site}/#organisation` },
      },
      {
        "@type": "Organization",
        "@id": `${site}/#organisation`,
        name: brand.company,
        alternateName: noms,
        url: `${site}/`,
        logo: `${site}/apple-touch-icon.png`,
        email: contact.email,
        sameAs: socials.flatMap((s) => (s.href ? [s.href] : [])),
      },
    ],
  };
  // « < » échappé : le JSON ne peut pas fermer la balise <script> par accident.
  return `<script type="application/ld+json">${JSON.stringify(donnees).replace(/</g, "\\u003c")}</script>`;
}

// Politique de sécurité du contenu (CSP) : le navigateur ne charge des scripts, images, polices et connexions
// que depuis le site lui-même et les services Google qu'il utilise (Analytics après accord, Traduction quand le
// visiteur change de langue). Écrite dans chaque page au build, à côté du code qui charge ces services.
// 'unsafe-inline' dans script-src : obligatoire pour Google Traduction, qui exécute du code en ligne qu'aucune
// empreinte ne peut autoriser (testé le 10/12/2026 : avec des empreintes, la page ne se traduit plus, sans
// aucun message d'erreur). Le site n'affiche aucun texte venant des visiteurs, ce qui limite ce risque.
// frame-ancestors ne marche pas dans une balise meta : il est envoyé par Caddy (deploy/Caddyfile).
// Ajouter un service extérieur au site (vidéo, police, formulaire...) = ajouter son adresse ici, sinon il est bloqué.
function avecCsp(html: string): string {
  const ga = "https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com";
  const traduction = "https://translate.google.com https://translate.googleapis.com https://translate-pa.googleapis.com";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' https://*.googletagmanager.com ${traduction}`,
    // 'unsafe-inline' pour les styles : Google Traduction ajoute ses propres balises <style>.
    `style-src 'self' 'unsafe-inline' https://translate.googleapis.com https://www.gstatic.com`,
    `img-src 'self' data: blob: ${ga} ${traduction} https://www.gstatic.com https://www.google.com https://fonts.gstatic.com`,
    "font-src 'self' https://fonts.gstatic.com",
    `connect-src 'self' ${ga} ${traduction}`,
    "worker-src 'self'",
    "frame-src https://translate.google.com https://translate.googleapis.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
  if (!/<meta charset="UTF-8" \/>/.test(html)) throw new Error("CSP : balise <meta charset> introuvable");
  return html.replace(/<meta charset="UTF-8" \/>/, `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);
}

function pagesHtml(): Plugin {
  const site = siteUrl();
  let outDir = "dist";
  return {
    name: "six-pages-html",
    apply: "build",
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      const modele = avecCsp(readFileSync(join(outDir, "index.html"), "utf8"));
      const remplacer = (html: string, avant: RegExp, apres: string) => {
        if (!avant.test(html)) throw new Error(`pages HTML : balise introuvable (${avant})`);
        return html.replace(avant, apres);
      };
      for (const page of pagesStatiques()) {
        const url = `${site}${page.path === "/" ? "/" : page.path}`;
        let html = modele;
        html = remplacer(html, /<title>[^<]*<\/title>/, `<title>${echapper(page.title)}</title>`);
        html = remplacer(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${echapper(page.description)}" />`);
        html = remplacer(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${echapper(page.title)}" />`);
        html = remplacer(html, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${echapper(page.description)}" />`);
        html = remplacer(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`);
        html = page.noindex
          ? remplacer(html, /\s*<link rel="canonical" href="[^"]*" \/>/, `\n    <meta name="robots" content="noindex" />`)
          : remplacer(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`);
        html = remplacer(html, /<div id="root"><\/div>/, `<div id="root">\n${page.corps}\n</div>`);
        // Accueil : nom du site et de l'entreprise pour Google (données structurées schema.org), pour qu'une
        // recherche « sixbysevenai » ou « Six » mène directement à ce site.
        if (page.path === "/") html = remplacer(html, /<\/head>/, `    ${donneesStructurees(site)}\n  </head>`);
        const fichier =
          page.path === "/" ? join(outDir, "index.html") : page.path === "/404" ? join(outDir, "404.html") : join(outDir, page.path, "index.html");
        mkdirSync(dirname(fichier), { recursive: true });
        writeFileSync(fichier, html);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), siteFiles(), pagesHtml()],
  build: {
    rolldownOptions: {
      output: {
        // Sans ces groupes, React et les icônes, partagés par la page et la 3D, étaient rangés dans le même
        // fichier que three.js : chaque visiteur téléchargeait et exécutait toute la 3D (près de 700 Ko) dès
        // l'ouverture, même sur un téléphone qui ne l'affiche pas. La 3D ne se charge plus que si elle sert.
        codeSplitting: {
          groups: [
            { name: "three", test: /node_modules[\\/](three|three-bvh-csg|three-mesh-bvh)[\\/]/ },
            { name: "vendor", test: /node_modules[\\/](react|react-dom|react-router|scheduler|lucide-react)[\\/]/ },
          ],
        },
      },
    },
  },
  // Port fourni par l'environnement (PORT) quand il existe, sinon 5173 par défaut.
  server: { port: Number(process.env.PORT) || 5173 },
});
