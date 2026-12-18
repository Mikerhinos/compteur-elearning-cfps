# Cahier des Charges — Compteur de Ventes de Licences E-Learning (CHU Clermont-Ferrand / CFPS)

> **Statut global** : Terminé & Déployé en ligne (`https://compteur-elearning-cfps.pages.dev`)  
> **Choix validés** : Partage temps réel multi-postes + Hébergement **Cloudflare Pages** (Pages Functions + KV, avec fallback `localStorage` en local)  
> **Dernière mise à jour** : 18 décembre 2026

---

## 1. Vision & Objectif du Projet

Concevoir une application web **élégante, moderne et ludique** de suivi des ventes de licences e-learning pour le **CHU de Clermont-Ferrand — CFPS**, mettant en scène un **compteur mécanique à volets basculants** (type affichage d'aéroport rétro *Solari*).

L'application doit à la fois servir d'outil de pilotage simple au quotidien (suivi par rapport à un objectif annuel) et d'outil fédérateur pour l'équipe grâce à des **réactions sonores et visuelles proportionnelles aux quantités saisies**.

---

## 2. Identité Visuelle & Direction Artistique

- **Intégration du logo** : Utilisation de `logo.png` (CHU Clermont-Ferrand / CFPS) dans un en-tête lumineux et épuré garantissant une intégration parfaite sans détourage artificiel.
- **Palette de couleurs** (extraite du logo officiel) :
  - **Bleu CHU (Primaire)** : `#1B2B65`
  - **Bleu CFPS (Secondaire)** : `#21537A`
  - **Corail / Terracotta (Accent négatif / alerte)** : `#E65A3D`
  - **Vert Citron (Accent positif / progression)** : `#9CC33A`
  - **Cyan (Accent fraîcheur / highlights)** : `#23A9C8`
  - **Prune (Accent festif)** : `#8B1254`
  - **Boîtier compteur** : Noir mécanique / Anthracite profond (`#14161A` / `#1E2128`) avec reflets métalliques subtils pour un contraste saisissant sur fond clair porcelaine (`#F7F8FA`).
- **Typographie** :
  - Police condensée et géométrique pour les volets du compteur mécanique (lisibilité à distance optimale).
  - Police moderne et raffinée pour l'interface, les KPIs et l'historique.

---

## 3. Fonctionnalités Principales

### 3.1. Compteur Mécanique « Split-Flap » (Style Aéroport)
- Affichage sur **4 chiffres minimum** (extensible automatiquement si dépassement de `9999`), avec gestion propre des valeurs nulles ou négatives.
- Animation 3D réaliste des volets supérieur et inférieur lors de chaque changement de valeur, avec **basculement séquentiel** chiffre par chiffre et léger son mécanique de clapet.

### 3.2. Saisie des Opérations (Positif & Négatif)
- Champ numérique acceptant les **entiers positifs** (ventes) et **négatifs** (annulations / avoirs / corrections).
- Boutons de raccourcis rapides (`+1`, `+5`, `+10`, `-1`) pour accélérer les saisies courantes.
- Champ optionnel de **libellé / commentaire** (ex. nom de l'établissement, promo, motif) pour contextualiser l'historique sans ralentir la saisie.
- Validation au clavier via la touche `Entrée`.

### 3.3. Réactions Sonores & Visuelles Graduées
| Type & Quantité | Réaction Sonore | Réaction Visuelle |
| :--- | :--- | :--- |
| **Positif léger (`+1` à `+2`)** | Applaudissements chaleureux + léger encouragement | Étincelles / mini-confettis + bandeau d'encouragement |
| **Positif fort (`+3` à `+9`)** | Acclamations de foule enthousiastes | Pluie de confettis aux couleurs CFPS + badge célébration |
| **Euphorique (`+10` et plus)** | Ovation de stade + feux d'artifice + fanfare | **Feux d'artifice plein écran (Canvas)** + confettis massifs + bannière euphorique |
| **Objectif annuel atteint (`100%`)** | Grande ovation + feu d'artifice final | Célébration spéciale « Objectif atteint ! » |
| **Négatif léger (`-1` à `-4`)** | Petites huées / soupir déçu | Secousse subtile du compteur + halo corail |
| **Négatif fort (`-5` et moins)** | Grosses huées de foule | Secousse marquée + effet dramatique rouge corail |

- Bouton de contrôle **Son activé / Muet** et réglage du volume accessibles en un clic.

### 3.4. Objectif Annuel Configurable
- Objectif par défaut fixé à **800 licences** (modifiable à tout moment depuis l'interface, ainsi que l'année/titre de la campagne).
- **Barre de progression dynamique** avec :
  - Pourcentage de réalisation,
  - Nombre de licences restantes avant objectif (ou bonus au-delà de 100%),
  - Marqueurs de paliers visuels (`25%`, `50%`, `75%`, `100%`).

### 3.5. Historique des Opérations & Annulation
- Liste chronologique (la plus récente en haut) affichée directement sous le compteur :
  - Date et heure de l'opération,
  - Quantité (`+10`, `-2`, etc.) avec code couleur,
  - Commentaire optionnel,
  - **Bouton rouge corbeille** sur chaque ligne pour supprimer/annuler l'opération et recalculer instantanément le total (avec animation du compteur).
- Notification discrète avec option « Annuler la suppression » pendant quelques secondes en cas de clic accidentel.

---

## 4. Améliorations Proposées (Valeur Ajoutée)

- **Mode Écran / Plein Écran (Kiosque)** : Masque les contrôles secondaires pour afficher le compteur et l'objectif en grand sur un écran TV ou vidéoprojecteur d'équipe.
- **Indicateurs clés (KPIs)** : Ventes du jour, ventes du mois, moyenne par opération et record de la plus grosse vente.
- **Sauvegarde & Export** : Export de l'historique en **CSV** (compatible Excel) et sauvegarde/restauration **JSON**.
- **Persistance des données** :
  - *Option A (Simple & immédiate)* : Sauvegarde locale dans le navigateur (`localStorage`) + Export/Import JSON.
  - *Option B (Multi-postes / Temps réel)* : Synchronisation partagée en ligne (ex. Cloudflare Workers + KV/D1 ou Supabase) pour que toute l'équipe voie le même compteur en direct.

---

## 5. Architecture Technique & Hébergement

Architecture front-end **modulaire, légère et sans dépendance lourde** (HTML5, CSS3, ES Modules JavaScript natifs) — zéro temps de build, maintenance immédiate :

```text
Compteur/
├── CAHIER_DES_CHARGES.md     # Présent document de suivi
├── index.html                # Page principale sémantique
├── assets/
│   ├── logo.png              # Logo CHU Clermont-Ferrand / CFPS
│   └── sounds/               # Effets sonores (ou générés/synthétisés)
├── css/
│   └── styles.css            # Design system, thème CHU/CFPS & Split-Flap 3D
└── js/
    ├── app.js                # Contrôleur principal & orchestration UI
    ├── store.js              # Gestion d'état, persistance & export CSV/JSON
    ├── flipCounter.js        # Composant compteur à volets basculants 3D
    ├── audioEngine.js        # Moteur audio (applaudissements, huées, clapets)
    └── celebrations.js       # Moteur Canvas (confettis, feux d'artifice, effets)
```

### Hébergement en ligne (comparatif)
- **Cloudflare Pages** *(recommandé)* : Déploiement ultra-rapide, HTTPS automatique, gratuit, et évolutif facilement vers un stockage partagé (Cloudflare KV/D1) si besoin de synchro multi-postes.
- **GitHub Pages** : Très simple et gratuit directement depuis un dépôt GitHub, idéal pour une application 100% statique.

---

## 6. Jalons & Suivi d'Avancement

### Jalon 1 — Cadrage & Initialisation
- [x] Analyse du besoin et inspection du dossier de travail (`logo.png`)
- [x] Rédaction du cahier des charges (`CAHIER_DES_CHARGES.md`)
- [x] Validation des choix clés (persistance partagée Cloudflare Pages + KV, fallback localStorage)
- [x] Mise en place de l'arborescence modulaire du projet

### Jalon 2 — Design System & Interface Principale
- [x] Création de la structure HTML sémantique (`index.html`)
- [x] Conception du thème visuel CHU Clermont-Ferrand / CFPS (`css/styles.css`)
- [x] Intégration harmonieuse du logo `logo.png` et mise en page responsive
- [x] Intégration de la zone de saisie (positif/négatif, raccourcis, note optionnelle)

### Jalon 3 — Compteur Mécanique Split-Flap 3D
- [x] Développement du composant `flipCounter.js` (volets 3D animés)
- [x] Basculement séquentiel fluide lors des variations (positives, négatives et annulations)
- [x] Calibrage de l'éclairage, des ombres et de la fente centrale du boîtier mécanique

### Jalon 4 — Logique Métier, Objectif & Historique
- [x] Gestion d'état et persistance (`store.js` + `functions/api/state.js` Cloudflare KV)
- [x] Barre de progression de l'objectif annuel (800 par défaut, éditable) + KPIs
- [x] Historique des opérations avec bouton rouge corbeille et annulation propre
- [x] Export CSV (Excel) et Sauvegarde/Restauration JSON

### Jalon 5 — Moteur Audio & Effets Visuels Gradués
- [x] Préparation/intégration des sons (clapet mécanique, applaudissements, foule, feux d'artifice, huées)
- [x] Développement de `audioEngine.js` (gestion paliers, volume, bouton Muet)
- [x] Développement de `celebrations.js` (confettis, feux d'artifice Canvas, effets négatifs, bannière de feedback)

### Jalon 6 — Finitions & Ergonomie Avancée
- [x] Mode Plein Écran / Kiosque (pour affichage sur écran d'équipe)
- [x] Raccourcis clavier, toast d'annulation de suppression et accessibilité
- [x] Vérification syntaxique des modules JS & tests de l'API Cloudflare KV (serveur local prêt sur `http://127.0.0.1:4173`)

### Jalon 7 — Mise en Ligne
- [x] Préparation du dépôt Git, `wrangler.toml`, `functions/api/state.js` et guide `README.md`
- [x] Déploiement en ligne sur Cloudflare Pages (`https://compteur-elearning-cfps.pages.dev`) et vérification de l'API temps réel `/api/state` (HTTP 200 + KV actif)
