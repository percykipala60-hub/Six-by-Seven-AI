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
- [ ] **Si on change de projet Supabase** : recréer les tables en rejouant tous les `app/setup_*.sql` (cloud, partage, partage direct, gmail, connecteurs, cosinus, premium, crédits, paiement…), puis changer `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (serveur + local), l'URL de retour Supabase dans Google et Apple, et le domaine autorisé `*.supabase.co` dans Google. Les comptes des utilisateurs ne suivent pas automatiquement : prévoir une migration.

### Google Cloud (projet « Six App », ID `six-by-seven-ai` — un ID ne peut jamais changer chez Google)
- [ ] Google Auth Platform > Branding : page d'accueil, règles de confidentialité, conditions (`https://NOUVEAU/legal/...`), **domaines autorisés** (`NOUVEAU`, `xxx.supabase.co`), e-mail développeur.
- [ ] Clients > **Six web** (connexion avec Google via Supabase) : origines JavaScript et URI de retour.
- [ ] Clients > **Six Google (Gmail, Docs, Slides)** : URI de retour `https://app.NOUVEAU/api/gmail/retour` (+ `http://localhost:3000/api/gmail/retour`).
- [ ] Google Search Console : vérifier `NOUVEAU` (nécessaire pour la validation de la marque et des autorisations).
- [ ] Refaire la validation Google (branding + accès aux données) si le domaine change.

#### Détail complet : Google Cloud ↔ application Six (état au 03/12/2026)

**Projet** : nom « Six App » (renommé le 03/12), ID `six-by-seven-ai`, numéro 853694728395. Propriétaire : le compte Google personnel (à compléter par contact@sixbysevenai.com quand ce compte Google existera).

**API activées** (APIs & Services > Bibliothèque) : Gmail API, Google Docs API, Google Slides API, Google Drive API.

**Google Auth Platform**
- *Branding* : nom de l'application **« Six »**, logo de Six (ajouté le 03/12), e-mail d'assistance (aujourd'hui l'adresse personnelle ; c'est elle qui s'affiche comme « développeur » sur l'écran d'avertissement), page d'accueil `https://sixbysevenai.com`, confidentialité `https://sixbysevenai.com/legal/politique-confidentialite`, conditions `https://sixbysevenai.com/legal/conditions-utilisation`, domaines autorisés `sixbysevenai.com` et `omlrwtzfqmfwjmwxmehe.supabase.co`, e-mail développeur `contact@sixbysevenai.com`.
- *Audience* : Externe, « En production », non validée → écran « Google n'a pas validé cette application » et 100 utilisateurs au plus.
- *Accès aux données* (niveaux demandés) : `openid`, `email`, `gmail.send` (sensible), `documents` (sensible), `presentations` (sensible), `drive.file` (non sensible). Jamais la lecture des e-mails.
- *Centre de validation* : branding non validé, accès aux données non validés. Prérequis : domaine vérifié dans Search Console ; le domaine `…supabase.co` ne peut pas être prouvé → domaine personnalisé Supabase (payant) avant la validation.

**Clients OAuth**
| Client | Type | Sert à | Où sont l'ID et le secret | Adresses de retour |
|---|---|---|---|---|
| **Six web** (22/11) | Application Web | « Continuer avec Google » pour se connecter à Six (passe par Supabase) | Supabase > Authentication > Providers > Google | `https://omlrwtzfqmfwjmwxmehe.supabase.co/auth/v1/callback` |
| **Six Google (Gmail, Docs, Slides)** (03/12) | Application Web | Relier Gmail/Docs/Slides au compte Six (envoyer un e-mail, créer un document) | `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` dans `deploy/.env` (serveur) et `app/apps/web/.env.local` | `https://app.sixbysevenai.com/api/gmail/retour`, `http://localhost:3000/api/gmail/retour` |

Autres réglages liés : `GMAIL_REDIRECT_URI` (une des adresses ci-dessus), `GMAIL_ENCRYPTION_KEY` (chiffre les autorisations enregistrées ; la changer oblige chaque personne à relier Google de nouveau).

**Dans le code de Six**
- `lib/gmail-serveur.ts` : niveaux demandés (`scopesGoogle`), début de l'autorisation (`debutGmail`, état chiffré), tickets de l'app iPhone/Android.
- `app/api/gmail/route.ts` (démarrer, état, ticket, déconnecter) et `app/api/gmail/retour/route.ts` (retour de Google ; trace `[google]` dans les journaux en cas d'échec).
- `lib/google-serveur.ts` (envoi Gmail, création Docs/Slides), `app/api/google/route.ts` (actions après le clic), `lib/google-outils.ts` (lecture du brouillon, Markdown → Docs/Slides), `lib/google-lien.ts`, `lib/google-client.ts` (relier Google depuis le web, le bureau ou l'app native).
- `components/CarteGoogle.tsx` (cartes « Brouillon Gmail », Google Docs, Google Slides), `components/ConnecteurExterne.tsx` (Réglages > Plug-ins > Gmail, Docs et Slides), `lib/prompt.ts` (consignes à l'IA : blocs `brouillon-gmail`, `google-doc`, `google-slides`).
- Google Drive (connecteur) : même client, niveau `drive.file` depuis le 08/12/2026 (avant : `drive.metadata.readonly`, autorisation « restreinte » qui imposait un audit payant) ; `app/api/connecteurs/[service]/route.ts`. Textes de validation : `app/docs/validation-google.md`.
- Supabase : table `six_gmail` (autorisation chiffrée par compte), `app/setup_gmail_supabase.sql`.

**Pour quitter Google Cloud ou changer de projet** : créer le nouveau projet, réactiver les 4 API, refaire Branding + niveaux d'accès, recréer les deux clients (mêmes adresses de retour), mettre le nouveau client « Six web » dans Supabase, les nouvelles valeurs `GMAIL_*` sur le serveur et en local, redéployer. Les personnes devront relier Google de nouveau (les anciennes autorisations ne passent pas d'un projet à l'autre).

### Canva, Slack, Notion, GitHub (connexion directe des comptes, ajoutée le 03/12/2026)
Une application déclarée chez chaque service, toutes avec la **même adresse de retour** :
`https://app.sixbysevenai.com/api/oauth/retour` (+ `http://localhost:3000/api/oauth/retour` pour les essais).
- **Canva** : developers (Canva Developers → Your integrations) ; droits `design:content:write`, `design:meta:read`, `profile:read` → `CANVA_CLIENT_ID`, `CANVA_CLIENT_SECRET`.
- **Slack** : api.slack.com/apps ; « User Token Scopes » `chat:write`, `channels:read`, `groups:read` ; distribution publique activée → `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`.
- **Notion** : notion.so/my-integrations, intégration **publique** (OAuth) → `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET`.
- **GitHub (créer des dépôts)** : une « OAuth App » à part de la GitHub App (github.com/settings/developers), droit `repo` → `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`.
- Optionnel : `OAUTH_REDIRECT_URI` (sinon déduite de `GMAIL_REDIRECT_URI`). Les jetons sont chiffrés avec `GMAIL_ENCRYPTION_KEY` dans la table `six_connecteurs` (services `canva`, `slack`, `notion`, `github`).
- Le jour du changement : mettre la nouvelle adresse de retour chez les quatre services, puis la variable.
- Code : `lib/services-oauth.ts`, `lib/services-actions.ts`, `lib/services-liste.ts`, `app/api/oauth/*`, `app/api/services/route.ts`, `components/CarteService.tsx`.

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

App de bureau (.exe) : quand ses mises à jour seront en ligne (pour l'instant elles viennent du dossier `app/apps/bureau/dist` du PC), leur adresse (`https://NOUVEAU/bureau/`, dossier qui contient `latest.yml` et `Six-Setup-<version>.exe`) se règle dans `SIX_MAJ_SOURCE` ou dans `six-mise-a-jour.json` (dossier de données de Six), voir `app/apps/bureau/mise-a-jour.cjs`.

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

## Paiement (mis à jour le 03/12/2026)

- Plus de page `/paiement` ni de lien signé : « Ajouter un moyen de paiement » et « Numéro fiscal » sont des fenêtres dans Six (Réglages → Facturation). Rien à changer pour elles.
- [ ] Le jour où un prestataire de carte / Mobile Money est relié (`PAIEMENT_PRESTATAIRE`) : y déclarer le nouveau domaine (URL de retour, webhooks).
