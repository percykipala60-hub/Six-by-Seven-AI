# Mettre Six en ligne sur votre domaine

Six tourne sur **un serveur à vous** (VPS), derrière **votre nom de domaine**. Netlify et Render ne sont plus utilisés.

```
Téléphone / navigateur ──HTTPS──> Cloudflare (DNS) ──> votre serveur : Caddy (HTTPS) ──> Six (Next.js, Docker)
                                                                                    └──> Supabase (comptes, Paris)
                                                                                    └──> fournisseur d'IA
```

- `sixbysevenai.com` : le site de présentation (dossier `site/`) ; `www` y renvoie.
- `app.sixbysevenai.com` : l'application, son API et la page `/rapide` (bulle et clavier Android) — dossier `app/`.

## 1. Le nom de domaine

1. Créer un compte Cloudflare (gratuit) et y acheter le domaine (Domain Registration).
2. Rien d'autre à faire côté DNS pour l'instant : on y revient à l'étape 3.

## 2. Le serveur

1. Créer un serveur chez DigitalOcean (Droplet) : **Ubuntu 24.04**, à Francfort (près de Supabase, à Paris), offre Regular à 1 Go (le script ajoute 2 Go de mémoire d'appoint).
2. Ajouter votre clé SSH à la création (pas de mot de passe root).
3. Se connecter en root, envoyer puis lancer le script :
   ```bash
   bash installer-serveur.sh
   ```

## 3. Relier le domaine au serveur (Cloudflare > DNS)

Créer trois enregistrements **A** vers l'adresse IP du serveur : `@`, `www`, `app`.
Mettre le nuage en **gris (DNS only)** au début : Caddy obtient ainsi ses certificats HTTPS. On pourra l'activer ensuite.

## 4. Lancer Six

En tant qu'utilisateur `six` sur le serveur :

```bash
git clone https://github.com/percykipala60-hub/Six-by-Seven-AI.git six && cd six/deploy
cp .env.example .env && nano .env      # DOMAINE, clés d'IA, Supabase
docker compose up -d --build
```

Ouvrir `https://sixbysevenai.com` (le site) et `https://app.sixbysevenai.com` (Six) : cadenas HTTPS sur les deux.

## 5. Mettre à jour

```bash
cd ~/six && git pull && cd deploy && docker compose run --rm site && SIX_VERSION=$(git rev-parse HEAD) docker compose up -d --build && docker compose restart caddy
```

`SIX_VERSION` est indispensable : sans lui, `/api/version` répond `"commit": null` et l'app de bureau ne sait plus
si une nouvelle version est en ligne. Depuis `root` : `SIX_VERSION=$(sudo -u six git -C /home/six/six rev-parse HEAD)`.

Sur notre serveur, le dépôt est dans `/home/six/six` (`~/six` de l'utilisateur `six`). Depuis la Web Console
de DigitalOcean, connectée en `root`, `~/six` n'existe pas : remplacer `cd ~/six` par `cd /home/six/six`, et lancer
`git pull` en tant que `six` (`sudo -u six git pull`) pour garder les bons propriétaires de fichiers.

`run --rm site` reconstruit le site de présentation : ce service s'arrête une fois le site construit, et
`up -d --build` ne le relance pas toujours, Caddy servirait alors l'ancienne version.
`restart caddy` recharge la configuration du serveur web (Caddyfile) si elle a changé.

Revenir à la version précédente : `git checkout <version>` puis la même commande.

## 6. Après la mise en ligne

- **Supabase** > Authentication > URL Configuration : Site URL `https://app.votredomaine`, et ajouter `https://app.votredomaine/**` aux Redirect URLs.
- **Google et Apple** (connexion) : ajouter le nouveau domaine dans les adresses de redirection autorisées.
- **App Android** : `CAP_SERVER_URL=https://app.votredomaine` lors de `npx cap sync android`, puis recompiler.
- **Pages juridiques** : indiquer l'hébergeur choisi et l'adresse de l'éditeur.

## Sécurité

- `deploy/.env` contient les secrets : il reste sur le serveur, jamais dans Git.
- Le pare-feu n'ouvre que SSH, HTTP et HTTPS ; les mises à jour de sécurité s'installent seules.
- Les journaux de Caddy ne gardent ni les paramètres d'adresse ni les en-têtes ; l'app ne journalise jamais le contenu des messages.
- Site de présentation : HSTS (un an) et anti-cadre (`frame-ancestors`) envoyés par Caddy ; la politique de contenu
  (CSP : scripts, images, connexions autorisés) est écrite dans chaque page au build (`site/vite.config.ts`, `avecCsp`).
  Un nouveau service extérieur ajouté au site doit y être ajouté, sinon le navigateur le bloque.
