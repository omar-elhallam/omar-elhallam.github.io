# Omar El Hallam — Portfolio

Portfolio bilingue (FR / EN)

**En ligne :** https://omar-elhallam.github.io/ (FR) · https://omar-elhallam.github.io/en/ (EN)

## Stack

- **Vite + TypeScript + Preact** (`preact/compat` : API React, ~55 Ko gzip de moins que React DOM)
- **Tailwind CSS v4** (tokens dans `src/styles/index.css`)
- **Three.js** pour le monde 3D en fond (chargé quand le navigateur est libre, construit en petites tâches)
- **Défilement par chapitre maison** (`src/lib/motion.ts`, sans dépendance) : un geste = un chapitre, rien ne bouge pendant une transition, les sauts lointains sont un seul trajet fluide (desktop) ; `scroll-snap` CSS natif sur mobile
- Pré-rendu statique des deux langues (`scripts/prerender.mjs`) : tout le contenu est dans le HTML, lisible et indexable avant le moindre JavaScript

## Architecture (v3 — « une session de surf de l'aube à la nuit »)

La page est une suite de **7 chapitres plein écran** posés sur un **monde 3D fixe** en line-art. Le scroll ne fait pas défiler
une page : il fait avancer une caméra le long d'une côte, du lever du soleil à la nuit.

| # | Chapitre | Scène 3D |
|---|---|---|
| 00 | Hero | l'océan à l'aube vu du ciel, le phare d'El Hank, plongée d'intro |
| 01 | À propos | le line-up, une planche qui flotte sur la houle |
| 02 | Parcours | le ponton — un pilier par étape |
| 03 | Expertise IA | la vague se lève et enroule |
| 04 | Projets | dans le tube : la lèvre retombe de gauche à droite, la planche sur son rail et son sillage |
| 05 | Compétences | sous l'eau : rides de sable et rochers |
| 06 | Contact | la nuit, les étoiles, le faisceau du phare |

- `src/world/world.ts` — la scène : océan et tube en `ShaderMaterial` (houle et déferlement calculés sur le GPU), objets procéduraux en `LineSegments`, caméra sur une Catmull-Rom à 7 images-clés. Ne rend que si visible ; une seule image fixe par chapitre sous `prefers-reduced-motion`.
- `src/chapters/WorldLayer.tsx` — scroll → progression `t` (0 … 6), mode nuit, règle de profondeur, démarrage du monde (desktop : au premier moment libre ; mobile : au premier toucher/scroll).
- `src/chapters/Chapters.tsx` — le contenu des chapitres ; les détails s'ouvrent dans des panneaux `<dialog>` à droite.
- `src/lib/motion.ts` — le contrôleur de chapitres : détection de geste (molette, trackpad et son inertie), lecture des chapitres plus hauts que l'écran, ↑ ↓ / PageUp / PageDown / Espace / Home / End.
- `src/fx/board.ts` — le curseur planche de surf.
- Sans WebGL, un fond CSS prend le relais : le site reste identique.

## Commandes

```bash
npm install        # dépendances
npm run dev        # serveur de dev → http://localhost:5173
npm run build      # typecheck + build + pré-rendu FR/EN → dist/
npm run preview    # sert dist/ → http://localhost:4173
npm run images     # convertit les PNG/JPG de assets-src/ en WebP (src/assets/img/)
```

## Ajouter un projet

Tout se passe dans **`src/data/projects.ts`** — le layout ne bouge pas.

1. (Image raster) dépose un PNG dans `assets-src/`, lance `npm run images`, importe les WebP générés.
   (Illustration) ou ajoute un SVG dans `src/assets/illustrations/`.
2. Ajoute un objet au tableau `projects` : `title`, `problem`, `highlights`, `stack`, `category` (`ai` | `web` | `systems`), `year`, `status`, `image`, `link` (optionnel). Chaque texte est `{ fr, en }`. Le carrousel du chapitre Projets suit l'ordre du tableau.

Chaque projet peut avoir une **étude de cas** (vue d’ensemble, chiffres clés, sections, galerie photo, vidéo) dans **`src/data/case-studies.ts`**, chargée seulement quand on ouvre le projet. Lien direct : `/#projet-<id>`. Pour afficher le nombre de photos sur la carte, renseigner `photos` dans `projects.ts`.

Autres contenus : `src/data/journey.ts` (parcours), `src/data/skills.ts`, `src/data/expertise.ts` (les 4 piliers IA), `src/data/site.ts` (liens, email, spot du bulletin), `src/i18n/strings.ts` (textes d'interface).

## Déploiement

Push sur `main` → GitHub Actions (`.github/workflows/deploy.yml`) build et publie sur GitHub Pages.
Dans les réglages du repo : **Settings → Pages → Source : GitHub Actions**.

`base` est `'/'` dans `vite.config.ts` car le repo `omar-elhallam.github.io` est un *site utilisateur* servi à la racine.

## Ce qui se cache dedans

- `⌘K` / `Ctrl+K` : un vrai terminal (`help`, `ls`, `cd`, `cat`, `tree`, `open`, `git log`, `neofetch`, `surf`…) sur un système de fichiers virtuel généré depuis les données du site
- Le curseur est une planche de surf qui s'oriente selon le mouvement et laisse un sillage (souris uniquement, désactivé sous `prefers-reduced-motion`)
- **Session** (chapitre À propos → « Jouer une session ») : un jeu de surf de 90 s généré à partir de la **houle réelle** de Casablanca (Open-Meteo). Séries de vagues, levée sur le banc (loi de Green), déferlement à 0,78 × profondeur (McCowan), type de vague selon le nombre d'Iribarren et le vent ; take-off au timing ; ride vue depuis la plage (gauches et droites), caméra qui suit, contrôle à 4 directions avec inertie (carves, snaps, cutbacks, stall), tubes sur les sections qui lancent ; notation façon WSL (2 meilleures vagues sur 20). Moteur : `src/components/surf/engine.ts` (vagues) + `ride.ts` (ride), rendu : `render.ts` (profil) + `face.ts` (ride).
- Le bulletin du hero affiche la vraie houle de Casablanca (Open-Meteo, sans clé, sans cookie)
- ↑ ↑ ↓ ↓ ← → ← → B A

## Performance & accessibilité

Lighthouse mobile (throttling 4G lente) : **Performance 98–99 · Accessibilité 100 · Best practices 100 · SEO 100** (LCP 2,0 s, TBT 60 ms). Desktop : 94 · 100 · 100 · 100.
`prefers-reduced-motion` respecté partout (plus un bouton ❚❚ pour figer le décor), navigation clavier complète (↑ ↓ entre chapitres, panneaux `<dialog>`), contrastes AA, responsive dès 360 px.
