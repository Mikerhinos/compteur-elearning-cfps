# Compteur de Ventes de Licences E-Learning — CHU Clermont-Ferrand / CFPS

Application web moderne de suivi des ventes de licences e-learning avec compteur mécanique à volets basculants (style aéroport *Solari*), réactions sonores et visuelles graduées, objectif annuel configurable, historique avec annulation individuelle et partage temps réel multi-postes sur **Cloudflare Pages + KV**.

## Aperçu des fonctionnalités

- **Compteur mécanique Split-Flap 3D** : volets basculants réalistes avec son mécanique de clapet.
- **Saisie positive ou négative** : champ libre + boutons rapides (`+1`, `+5`, `+10`, `+25`, `-1`, `-5`) + note optionnelle.
- **Réactions graduées** :
  - `+1` à `+2` : applaudissements chaleureux + étincelles.
  - `+3` à `+9` : acclamations de foule + canons à confettis CFPS.
  - `+10` et plus : mode euphorique — ovation de stade, fanfare et feux d'artifice plein écran.
  - Négatif : huées de foule + trombone déçu + secousse du compteur.
- **Objectif annuel** : fixé à **800 licences** par défaut (modifiable dans *Objectif*), barre de progression avec paliers et célébration spéciale à `100%`.
- **Historique complet** : chaque opération possède un **bouton rouge corbeille** pour l'annuler instantanément (avec possibilité de rétablir pendant 6 secondes).
- **Mode Écran / Plein écran (Kiosque)**, **Export CSV (Excel)** et **Sauvegarde / Restauration JSON**.
- **Synchronisation hybride** : temps réel multi-postes via Cloudflare Pages Functions + KV en production, avec fallback automatique en `localStorage` en local.

---

## Déploiement sur GitHub Pages (Recommandé si `*.pages.dev` est filtré)

Le projet contient déjà `.nojekyll` et le workflow automatique `.github/workflows/deploy-pages.yml`.

1. Créez un nouveau dépôt sur GitHub (ex. `compteur-elearning-cfps`).
2. Poussez ce dossier sur la branche `main` :
   ```bash
   git add .
   git commit -m "Compteur licences e-learning CFPS"
   git remote add origin https://github.com/VOTRE_COMPTE/compteur-elearning-cfps.git
   git push -u origin main
   ```
3. Dans votre dépôt GitHub : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
4. Votre application sera en ligne en ~30 secondes à l'adresse :
   `https://VOTRE_COMPTE.github.io/compteur-elearning-cfps/`

> **Note** : Sur GitHub Pages (hébergement statique), les données sont sauvegardées dans le navigateur (`localStorage`) avec **Export CSV** et **Sauvegarde/Restauration JSON** intégrés.

---

## Déploiement en ligne sur Cloudflare Pages (Temps réel multi-postes)

### Méthode 1 — En ligne de commande (la plus rapide, 2 minutes)

1. Connectez-vous à votre compte Cloudflare :
   ```bash
   npx wrangler login
   ```
2. Créez le stockage partagé Cloudflare KV :
   ```bash
   npx wrangler kv namespace create COMPTEUR_KV
   ```
   Copiez l'`id` retourné et décommentez le bloc `[[kv_namespaces]]` dans `wrangler.toml` avec cet `id`.
3. Déployez l'application sur Cloudflare Pages :
   ```bash
   npx wrangler pages deploy . --project-name compteur-elearning-cfps
   ```
4. Dans le tableau de bord Cloudflare (**Workers & Pages → compteur-elearning-cfps → Settings → Bindings**), vérifiez que le binding KV `COMPTEUR_KV` est bien lié à l'environnement de production.

### Méthode 2 — Via GitHub + Cloudflare Pages (déploiement automatique)

1. Poussez ce dossier sur un dépôt GitHub (privé ou public).
2. Dans **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, sélectionnez le dépôt :
   - **Build command** : *(laisser vide)*
   - **Build output directory** : `.`
3. Dans **Settings → Bindings → Add → KV namespace**, ajoutez le binding :
   - **Variable name** : `COMPTEUR_KV`
   - **KV namespace** : sélectionnez ou créez votre namespace KV.
4. Relancez un déploiement : le badge en haut à droite passe automatiquement au vert **« Temps réel »** !
