# Validation de l'application Google de Six

Google affiche « Cette appli n'a pas été validée par Google » tant que l'écran de consentement OAuth de Six n'est pas
validé. Sans validation : l'avertissement reste et 100 comptes Google au plus peuvent se connecter.

Six ne demande plus aucune autorisation **restreinte** (le 08/12/2026, `drive.metadata.readonly` a été remplacée par
`drive.file`) : la validation est gratuite, sans audit de sécurité (CASA).

## Autorisations demandées

| Autorisation                                    | Catégorie Google | Pourquoi                                                                   |
| ----------------------------------------------- | ---------------- | -------------------------------------------------------------------------- |
| `openid`, `email`                               | non sensible     | Savoir quel compte Google est connecté.                                    |
| `https://www.googleapis.com/auth/gmail.send`    | sensible         | Envoyer un e-mail demandé et relu par la personne.                         |
| `https://www.googleapis.com/auth/documents`     | sensible         | Créer ou modifier le Google Doc demandé.                                   |
| `https://www.googleapis.com/auth/presentations` | sensible         | Créer ou modifier la présentation Google Slides demandée.                  |
| `https://www.googleapis.com/auth/drive.file`    | non sensible     | Ouvrir les fichiers que Six a créés ou que la personne a ouverts avec lui. |

## Où on en est (08/12/2026)

- [x] Branding rempli (nom, logo, liens, domaines, e-mail du développeur).
- [x] Propriété de `sixbysevenai.com` prouvée dans Google Search Console (propriété « préfixe d'URL », validée
      automatiquement par l'enregistrement DNS Google déjà présent : ne pas le supprimer chez Cloudflare).
- [x] Branding **validé et publié** par Google : le nom et le logo de Six apparaissent sur l'écran de Google.
- [x] Application « En production », type « Externe ».
- [ ] Accès aux données : coller la justification ci-dessous dans « Accès aux données », ajouter le lien de la vidéo
      YouTube, enregistrer, puis « Prepare for verification » dans le Centre de validation.

## Étapes dans la console Google Cloud (Google Auth Platform)

1. **Branding**
   - Nom de l'application : `Six`
   - Adresse d'assistance : `contact@sixbysevenai.com`
   - Logo : `app/apps/web/public/icon-512.png` (120 × 120 au moins, carré)
   - Page d'accueil : `https://sixbysevenai.com`
   - Règles de confidentialité : `https://sixbysevenai.com/legal/politique-confidentialite`
   - Conditions d'utilisation : `https://sixbysevenai.com/legal/conditions-utilisation`
   - Domaines autorisés : `sixbysevenai.com`
2. **Prouver la propriété du domaine** : Google Search Console → ajouter la propriété `sixbysevenai.com` (domaine) →
   enregistrement DNS TXT à ajouter chez Cloudflare. Le compte qui valide doit être propriétaire du projet Google Cloud.
3. **Audience** : passer l'application de « Test » à « En production ».
4. **Accès aux données** : vérifier que la liste des autorisations est exactement celle du tableau ci-dessus (retirer
   `drive.metadata.readonly` si elle y figure encore).
5. **Centre de validation** → « Préparer la validation » : coller les justifications ci-dessous et le lien de la vidéo.

## Justifications à coller (en anglais, comme Google les demande)

**gmail.send**

> Six is an AI assistant. When the user asks Six to write and send an email, Six drafts it, shows it to the user, and
> sends it from the user's Gmail address only after the user confirms. Six never reads, lists or stores the user's
> emails: it only uses gmail.send to send the message the user approved.

**documents**

> When the user asks Six to write a document (report, letter, summary), Six creates a Google Doc in the user's account
> with that content, or edits the Doc the user asked it to update. Six only touches the documents involved in the
> user's request.

**presentations**

> When the user asks Six for a slide deck, Six creates a Google Slides presentation in the user's account with the
> requested slides, or edits the presentation the user asked it to update.

**drive.file**

> Six lists and reopens only the files it created for the user or that the user explicitly opened with Six, so the user
> can find them again from Six. Six has no access to the rest of the user's Drive.

**Usage limité (texte de conformité)**

> The use and transfer of information received from Google APIs to any other app will adhere to the Google API Services
> User Data Policy, including the Limited Use requirements. Google user data is never sold, never used for advertising,
> and never used to train AI models.

## Vidéo de démonstration (YouTube, « Non répertoriée »)

Une vidéo de 2 à 4 minutes, en anglais ou sous-titrée, qui montre :

1. la connexion du compte Google depuis Six (Plug-ins → Gmail / Google Drive), avec l'**écran de consentement Google**
   visible et l'**identifiant client OAuth** dans la barre d'adresse ;
2. Six qui écrit un e-mail, le montre, puis l'envoie après confirmation (gmail.send) ;
3. Six qui crée un Google Doc puis une présentation Slides (documents, presentations) ;
4. Six qui rouvre un fichier qu'il a créé (drive.file) ;
5. où retirer l'accès (Plug-ins de Six, ou myaccount.google.com/permissions).

## Changement de domaine

Le domaine de Six va changer (voir `CHANGEMENT-DE-DOMAINE.md`) : à ce moment, refaire le Branding (page d'accueil,
règles, conditions, domaine autorisé) et la preuve de propriété du nouveau domaine, puis redemander la validation.
