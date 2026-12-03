# Changement de domaine (et de comptes) : tout ce qu'il faudra modifier

> But : le jour où le domaine change (aujourd'hui **sixbysevenai.com**, app sur **app.sixbysevenai.com**), ou le
> projet Supabase, tout modifier sans rien oublier. **Liste tenue à jour à chaque nouvel endroit qui dépend d'une adresse,
> d'une clé ou d'une autorisation.** Aucune valeur secrète ici : seulement *où* elles se trouvent.
>
> Dernière mise à jour : 03/12/2026.

Notation : `ANCIEN` = sixbysevenai.com, `NOUVEAU` = le futur domaine.

---

## 1. Services extérieurs (consoles en ligne, à faire à la main ou avec moi dans le navigateur)

### Cloudflare (registrar + DNS)
- [ ] Acheter / transférer `NOUVEAU`.
- [ ] DNS : `@`, `www`, `app` → IP du serveur DigitalOcean (**167.99.255.10**), nuage gris (DNS only) le temps que Caddy obtienne les certificats.
- [ ] DNS des e-mails Resend (SPF, DKIM, DMARC) pour `noreply@NOUVEAU`.
- [ ] Adresse de contact `contact@NOUVEAU` (routage e-mail Cloudflare ou autre boîte).
- [ ] Garder `ANCIEN` quelques mois avec une redirection 301 vers `NOUVEAU` (liens déjà partagés, QR, anciennes apps).

### DigitalOcean (serveur)
- [ ] Rien à changer si on garde le même Droplet (IP 167.99.255.10, utilisateur `six`, clé `~/.ssh/six_serveur`).
- [ ] Si nouveau serveur : refaire `deploy/installer-serveur.sh`, copier `deploy/.env`, mettre à jour l'IP partout (Cloudflare, ce fichier, commande de déploiement).

### Supabase (projet actuel : `omlrwtzfqmfwjmwxmehe`, région Paris)
- [ ] Authentication > URL Configuration : **Site URL** et **Redirect URLs** (`https://app.NOUVEAU/**`, schémas de l'app mobile).
- [ ] Authentication > Hooks : hook d'envoi d'e-mails → `https://app.NOUVEAU/api/auth/email` (secret `SUPABASE_EMAIL_HOOK_SECRET`).
- [ ] Authentication > Providers : Google (client « Six web ») et Apple : vérifier les identifiants.
- [ ] **Si on change de projet Supabase** : recréer les tables en rejouant tous les `app/setup_*.sql` (cloud, partage, partage direct, gmail, connecteurs, cosinus…), puis changer `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (serveur + local), l'URL de retour Supabase dans Google et Apple, et le domaine autorisé `*.supabase.co` dans Google. Les comptes des utilisateurs ne suivent pas automatiquement : prévoir une migration.

### Google Cloud (projet « Six App », ID `six-by-seven-ai` — un ID ne peut jamais changer chez Google)
- [ ] Google Auth Platform > Branding : page d'accueil, règles de confidentialité, conditions (`https://NOUVEAU/legal/...`), **domaines autorisés** (`NOUVEAU`, `xxx.supabase.co`), e-mail développeur.
- [ ] Clients > **Six web** (connexion avec Google via Supabase) : origines JavaScript et URI de retour.
- [ ] Clients > **Six Google (Gmail, Docs, Slides)** : URI de retour `https://app.NOUVEAU/api/gmail/retour` (+ `http://localhost:3000/api/gmail/retour`).
- [ ] Google Search Console : vérifier `NOUVEAU` (nécessaire pour la validation de la marque et des autorisations).
- [ ] Refaire la validation Google (branding + accès aux données) si le domaine change.

### Apple (développeur + App Store Connect)
- [ ] Sign in with Apple : Service ID, domaines et URL de retour (Supabase).
- [ ] Associated Domains de l'app iOS (`applinks:app.NOUVEAU`) — voir aussi `App.entitlements` plus bas.
- [ ] App Store Connect : URL de confidentialité, d'assistance, de marketing.

### Google Play Console
- [ ] Fiche : site, politique de confidentialité, e-mail de contact.
- [ ] Liens d'application Android (vérifiés par `/.well-known/assetlinks.json` sur `app.NOUVEAU`).

### GitHub App (relier ses dépôts dans Six)
- [ ] Page d'accueil, **Callback URL** (`https://app.NOUVEAU/api/github/retour`), Setup URL éventuelle.

### Resend (e-mails de connexion)
- [ ] Ajouter et vérifier `NOUVEAU`, expéditeur `noreply@NOUVEAU` (variable `EMAIL_EXPEDITEUR` ou code, voir plus bas).

### Autres services à clé (pas liés au domaine, à garder en tête si on change de compte)
- Anthropic, OpenRouter, ElevenLabs, Upstash Redis : clés dans `deploy/.env` et `app/apps/web/.env.local`.

---

## 2. Réglages sur le serveur (`~/six/deploy/.env`)
- [ ] `DOMAINE=NOUVEAU` (Caddy sert `NOUVEAU`, `www.NOUVEAU`, `app.NOUVEAU` ; le site est construit avec `SITE_URL=https://NOUVEAU`).
- [ ] `GMAIL_REDIRECT_URI=https://app.NOUVEAU/api/gmail/retour`.
- [ ] `SITE_APP_URL=https://app.NOUVEAU` (à ajouter : utilisé par la connexion par QR et le retour GitHub).
- [ ] `ALLOWED_ORIGINS` si renseigné.
- [ ] Puis redéployer (commande habituelle) et vérifier `https://app.NOUVEAU/api/version`.

Local (`app/apps/web/.env.local`) : `GMAIL_REDIRECT_URI` reste `http://localhost:3000/...` ; changer seulement les clés si les comptes changent.

---

## 3. Dans le code (remplacer `sixbysevenai.com`)

Commande pour tout retrouver : `git grep -n "sixbysevenai"` (à la racine du dépôt).

**Application web (`app/apps/web`)**
- `lib/liens.ts` (SITE : pages juridiques), `lib/cloud.ts` (SITE_PARTAGE : liens de partage), `lib/compte.ts` (adresse de l'app), `lib/qr-connexion.ts`, `lib/emails-auth.ts` (expéditeur et logo des e-mails), `lib/photos-site.ts`, `lib/carte-rdc.ts`, `lib/marque.ts` (commentaire).
- `app/api/compte/connexion/route.ts` et `app/api/github/retour/route.ts` (valeur par défaut de `SITE_APP_URL`).
- `app/.well-known/apple-app-site-association/route.ts`, `app/.well-known/assetlinks.json/route.ts`.
- `capacitor.config.ts` (`CAP_SERVER_URL` par défaut).
- `.env.example`, `README.md`, tests (`tests/cloud.test.ts`, `ordinateurs`, `partage-direct`, `qr-connexion`, `securite-connexion`), `e2e/parcours.mjs`.

**Applications natives** (nouvelle version à publier ensuite)
- iOS : `ios/App/App.entitlements` (Associated Domains), `ios/App/App/SceneDelegate.swift`.
- Android : `android/app/src/main/AndroidManifest.xml` (liens), `MainActivity.java`, `RapideActivity.java`.
- Bureau : `app/apps/bureau/main.cjs` (`URL_APP` par défaut), `app/scripts/maj-auto-locale.ps1`.

**Site de présentation (`site/`)**
- `site/vite.config.ts` (SITE_URL par défaut, noms de recherche), `site/src/content/site.ts` (webUrl, e-mail), `site/src/content/legal.ts` (e-mail, hébergeur), `site/README.md`.

**Déploiement et CI**
- `deploy/Caddyfile`, `deploy/docker-compose.yml`, `deploy/.env.example`, `deploy/LISEZMOI.md` (commentaires et exemples).
- `.github/workflows/ci.yml` (SITE_URL), `ios.yml` et `testflight.yml` (CAP_SERVER_URL).
- Documentation : `README.md`, `app/README.md`, `app/docs/app-store.md`, `SUIVI.md`.

**Identifiants qui ne changent PAS avec le domaine** : `com.sevenai.six` (iOS/Android), noms des projets Google/Supabase. Les changer obligerait à republier les apps comme nouvelles.

---

## 4. Ordre conseillé le jour J
1. Cloudflare : DNS du nouveau domaine vers le serveur (sans couper l'ancien).
2. Serveur : `DOMAINE` + variables, redéployer → les deux domaines répondent.
3. Supabase, Google, Apple, GitHub, Resend : ajouter les nouvelles adresses **en plus** des anciennes.
4. Code + nouvelles versions des apps (iOS, Android, bureau).
5. Redirection 301 de l'ancien domaine ; retirer les anciennes adresses des consoles seulement après quelques semaines.
