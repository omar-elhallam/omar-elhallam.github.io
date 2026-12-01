/**
 * Projects — the only file to touch to add / edit a project.
 *
 * - `image`: import a WebP from src/assets/img (run `npm run images` after dropping a PNG in /assets-src)
 *   or an SVG illustration from src/assets/illustrations.
 * - `link` is optional: leave it out for confidential / school work.
 * - Every text field is bilingual: { fr, en }.
 */
import ocr from '../assets/illustrations/ocr.svg'
import personal from '../assets/illustrations/personal-agent.svg'
import syndic from '../assets/illustrations/syndic.svg'
import aleya from '../assets/illustrations/aleya.svg'
import crow from '../assets/illustrations/crow.svg'
import service from '../assets/illustrations/service-platform.svg'
import cpu480 from '../assets/img/cpu-480.webp'
import cpu960 from '../assets/img/cpu-960.webp'
import bonkus480 from '../assets/img/Bonkus-480.webp'
import bonkus960 from '../assets/img/Bonkus-960.webp'

export type L = { fr: string; en: string }
export type Category = 'ai' | 'web' | 'systems'

export interface Project {
  id: string
  title: L
  category: Category
  year: string
  status: L
  problem: L
  highlights: { fr: string[]; en: string[] }
  stack: string[]
  image: { src: string; srcSet?: string; alt: L }
  link?: { href: string; label: L }
  /** words of the title that become a link to `link` (same in both languages) */
  linkWord?: string
  /** number of photos in the case study gallery (shown on the card) */
  photos?: number
}

export const projects: Project[] = [
  {
    id: 'medical-records',
    title: { fr: 'Numérisation et classement automatique de dossiers médicaux', en: 'Digitising and automatically filing medical records' },
    category: 'ai',
    year: '2026',
    status: { fr: 'En production · mission indépendante', en: 'In production · freelance' },
    problem: {
      fr: 'Une solution IA conçue pour traiter des milliers de fiches de consultation manuscrites : les numériser, identifier les patients et les dates de consultation, puis classer automatiquement les fiches dans les dossiers médicaux correspondants.',
      en: 'An AI solution built to process thousands of handwritten consultation sheets: digitising them, identifying the patients and the consultation dates, then automatically filing each sheet in the matching medical record.',
    },
    highlights: {
      fr: [
        'Pipeline d’ingestion : PDF ou photos, une fiche par page, stockage adressé par empreinte SHA-256, file d’attente.',
        'Extraction par modèle de vision (Claude) sur deux images par fiche, sortie JSON validée par schéma Zod.',
        'Appariement patient robuste : date de naissance + distance de Levenshtein, jamais de fusion d’homonymes.',
        'Vérification humaine sous un seuil de confiance de 0,9 ; sauvegardes chiffrées nocturnes avec restauration testée.',
      ],
      en: [
        'Ingestion pipeline: PDFs or photos, one sheet per page, SHA-256 content-addressed storage, job queue.',
        'Vision-model extraction (Claude) on two images per sheet, JSON output validated with a Zod schema.',
        'Robust patient matching: date of birth + Levenshtein distance, namesakes are never merged.',
        'Human review below a 0.9 confidence threshold; nightly encrypted backups with tested restores.',
      ],
    },
    stack: ['TypeScript', 'React 19', 'Hono', 'SQLite', 'Claude API', 'Zod', 'Fly.io', 'restic'],
    image: { src: ocr, alt: { fr: 'Fiche avec blocs de texte détectés et scores de confiance', en: 'Sheet with detected text blocks and confidence scores' } },
  },
  {
    id: 'consultant-assistant',
    title: { fr: 'Assistant IA pour un consultant senior', en: 'AI assistant for a senior consultant' },
    category: 'ai',
    year: '2026',
    status: { fr: 'En production · mission indépendante', en: 'In production · freelance' },
    problem: {
      fr: 'Un agent IA accessible depuis Telegram, conçu pour accompagner le consultant dans son travail quotidien. Il lit les e-mails, prépare les brouillons de réponse, génère des documents et tient à jour les feuilles de temps. Le consultant reste maître de ses communications : aucun e-mail ne peut être envoyé sans son intervention.',
      en: 'An AI agent available from Telegram, built to support the consultant in his day-to-day work. It reads emails, prepares draft replies, generates documents and keeps timesheets up to date. The consultant stays in control of his communications: no email can be sent without his action.',
    },
    highlights: {
      fr: [
        'Agent multimodal (texte, vocal, documents, images) avec boucle d’outils plafonnée à 25 itérations et une trentaine d’outils.',
        'Gmail en lecture + brouillons uniquement : aucun outil d’envoi n’existe, chaque brouillon est vérifié par relecture.',
        'Compaction du contexte au-delà de 80 000 tokens par un modèle plus léger, sans casser les paires outil / résultat.',
        'Exfiltration de secrets par injection bloquée ; 754 tests automatisés ; coûts suivis requête par requête.',
      ],
      en: [
        'Multimodal agent (text, voice, documents, images) with a tool loop capped at 25 iterations and about thirty tools.',
        'Gmail read + drafts only: no send tool exists, every draft is verified by reading it back.',
        'Context compaction past 80,000 tokens by a lighter model, without breaking tool call / result pairs.',
        'Prompt-injection secret exfiltration blocked; 754 automated tests; costs tracked per request.',
      ],
    },
    stack: ['Python 3.12', 'Claude API', 'Whisper', 'Gmail API', 'SQLite', 'Hetzner', 'systemd', 'pytest'],
    image: { src: personal, alt: { fr: 'Un agent relié aux e-mails, à l’agenda et aux documents', en: 'An agent linked to mail, calendar and documents' } },
  },
  {
    id: 'aleya',
    title: { fr: 'Site vitrine de la résidence Aleya Marrakech', en: 'Showcase website for the Aleya Marrakech residence' },
    category: 'web',
    year: '2026',
    status: { fr: 'En ligne · Groupe immobilier', en: 'Live · Real estate group' },
    problem: {
      fr: 'Un site web bilingue conçu pour présenter une résidence haut de gamme située à Al Maaden, à Marrakech, et faciliter la prise de contact avec les acquéreurs potentiels. Une attention particulière a été portée à la qualité de l’expérience utilisateur, à la fluidité de la navigation et aux performances du site malgré le volume important de contenus visuels.',
      en: 'A bilingual website built to present a high-end residence in Al Maaden, Marrakech, and to make it easy for prospective buyers to get in touch. Particular care went into the quality of the user experience, smooth navigation and site performance despite the large amount of visual content.',
    },
    highlights: {
      fr: [
        'Front-end complet : système de design, pages, animations, plans et pop-up d’accueil — sept pages localisées en français et en anglais (i18n maison par segment de langue).',
        'Kit d’animation de dix pièces réutilisables (GSAP ScrollTrigger, SplitText, DrawSVG ; Lenis calé sur l’horloge de GSAP) : révélations, parallaxe, boutons magnétiques, curseur qui change de couleur selon la section. prefers-reduced-motion respecté.',
        'Un seul jeu de composants pour deux gammes de résidences, basculé par une variable d’accent CSS ; typographie fluide sur une grille de 12 colonnes.',
        'Images AVIF en priorité : le visuel d’accueil passe de 284 à 138 Ko. Visionneuse des plans PDF vectoriels en lightbox.',
      ],
      en: [
        'The whole front end: design system, pages, animations, floor plans and welcome pop-up — seven localized pages in French and English (custom locale-segment i18n).',
        'An animation kit of ten reusable pieces (GSAP ScrollTrigger, SplitText, DrawSVG; Lenis driven by GSAP’s clock): reveals, parallax, magnetic buttons, a cursor that changes colour with the section. prefers-reduced-motion respected.',
        'One component set for two residence ranges, switched by a CSS accent variable; fluid type on a 12-column grid.',
        'AVIF-first images: the hero goes from 284 KB to 138 KB. Vector PDF floor plans in a lightbox viewer.',
      ],
    },
    stack: ['Next.js 16', 'React 19', 'Tailwind CSS 4', 'GSAP', 'Lenis', 'Node.js', 'Nginx'],
    image: { src: aleya, alt: { fr: 'Façade à arcades d’une résidence dans une fenêtre de navigateur', en: 'Arcaded residence façade inside a browser window' } },
    link: { href: 'https://www.aleyamarrakech.com/fr', label: { fr: 'Voir le site', en: 'Visit the site' } },
    linkWord: 'Aleya Marrakech',
  },
  {
    id: 'syndic',
    title: { fr: 'Plateforme de gestion de copropriété', en: 'Condominium management platform' },
    category: 'web',
    year: '2026',
    status: { fr: 'Pour une résidence', en: 'For a residence' },
    problem: {
      fr: 'Une plateforme qui centralise la gestion d’une copropriété : suivi des charges et des paiements, relances, gestion des assemblées générales et des documents. Elle propose deux espaces distincts, l’un dédié au syndic et l’autre aux copropriétaires.',
      en: 'A platform that centralises the management of a condominium: tracking service charges and payments, reminders, managing general meetings and documents. It offers two separate spaces, one for the property manager and one for the owners.',
    },
    highlights: {
      fr: [
        'Appels de charges trimestriels par tantièmes, idempotents, en centimes entiers pour éviter toute dérive d’arrondi.',
        'Paiements en ligne et manuels, recalcul transactionnel des soldes ; PDF générés côté serveur (relances, convocations).',
        'Champs personnalisés configurables par le client (modèle EAV) sur cinq entités métier.',
        'Durcissement sécurité : JWT httpOnly, RBAC revérifié en base, garde multi-tenant, CSP, anti-brute-force.',
      ],
      en: [
        'Quarterly service-charge calls by ownership shares, idempotent, in integer cents so rounding never drifts.',
        'Online and manual payments, transactional balance recalculation; server-side PDFs (reminders, meeting notices).',
        'Custom fields the client configures (EAV model) across five business entities.',
        'Security hardening: httpOnly JWT, RBAC re-checked in the database, multi-tenant guard, CSP, anti-brute-force.',
      ],
    },
    stack: ['Next.js 16', 'React 19', 'TypeScript', 'Prisma', 'PostgreSQL', 'Zod', 'Docker', 'Railway'],
    image: { src: syndic, alt: { fr: 'Une résidence reliée au portail gestionnaire et au portail copropriétaire', en: 'A residence linked to the manager portal and the owner portal' } },
  },
  {
    id: 'cpu',
    title: { fr: 'CPU & assembleur MIPS', en: 'CPU & MIPS assembler' },
    category: 'systems',
    year: '2023',
    status: { fr: 'Université de Richmond', en: 'University of Richmond' },
    problem: {
      fr: 'Conception et réalisation d’un ordinateur complet à partir de portes logiques élémentaires, jusqu’à l’exécution du jeu Pong en assembleur MIPS.',
      en: 'Designing and building a complete computer from basic logic gates, all the way to running the game Pong in MIPS assembly.',
    },
    highlights: {
      fr: [
        'Assembleur C++ en deux passes : MIPS → binaire, avec table des symboles.',
        'Processeur : banc de 32 registres, ALU 32 bits (15+ opérations), unité de contrôle en machine à états.',
        'Kernel écrit en MIPS, contrôleurs terminal, écran RGB, clavier, manette et son.',
        'Pong jouable, entièrement en assembleur, sur le matériel conçu.',
      ],
      en: [
        'Two-pass C++ assembler: MIPS → binary, with a symbol table.',
        'CPU: 32-register file, 32-bit ALU (15+ operations), FSM control unit.',
        'Kernel written in MIPS; terminal, RGB display, keyboard, gamepad and sound controllers.',
        'Playable Pong, fully in assembly, running on the designed hardware.',
      ],
    },
    stack: ['Logisim', 'C++', 'MIPS Assembly'],
    photos: 5,
    image: { src: cpu960, srcSet: `${cpu480} 480w, ${cpu960} 960w`, alt: { fr: 'Chemin de données du processeur conçu sur Logisim', en: 'CPU datapath designed in Logisim' } },
  },
  {
    id: 'marathon',
    title: { fr: 'Dev Marathon — plateforme de jeux', en: 'Dev Marathon — game platform' },
    category: 'web',
    year: '2024',
    status: { fr: 'En ligne', en: 'Live' },
    problem: {
      fr: 'Une plateforme de jeux web développée et livrée en autonomie en seulement sept jours. Elle combine une interface développée en React et des jeux conçus avec Godot, exportés au format HTML5.',
      en: 'A web game platform developed and delivered independently in just seven days. It combines a React interface with games built in Godot and exported to HTML5.',
    },
    highlights: {
      fr: ['Prise en main de Godot et premier jeu jouable en une journée.', 'Intégration des exports HTML5 dans React, chargement et erreurs gérés.', 'Déploiement continu sur Netlify.'],
      en: ['Learned Godot and shipped a first playable game in a day.', 'HTML5 exports embedded in React, with loading and error states.', 'Continuous deployment on Netlify.'],
    },
    stack: ['React', 'JavaScript', 'Godot', 'Netlify'],
    photos: 4,
    image: { src: bonkus960, srcSet: `${bonkus480} 480w, ${bonkus960} 914w`, alt: { fr: 'Capture du jeu « Fight Bonkus Garkus »', en: 'Screenshot of the game “Fight Bonkus Garkus”' } },
    link: { href: 'https://atome-marathon-dev.netlify.app/', label: { fr: 'Voir le site', en: 'Visit the site' } },
  },
  {
    id: 'service-platform',
    title: { fr: 'Service Platform — MVP', en: 'Service Platform — MVP' },
    category: 'web',
    year: '2025',
    status: { fr: 'Mobiconnect Technologies', en: 'Mobiconnect Technologies' },
    problem: {
      fr: 'Une marketplace mobile de mise en relation entre clients et prestataires de services, couvrant l’ensemble du parcours utilisateur : publication des demandes, soumission des offres, réservation, paiement et évaluation des prestations.',
      en: 'A mobile marketplace connecting customers with service providers, covering the whole user journey: posting requests, submitting offers, booking, payment and rating the service.',
    },
    highlights: {
      fr: ['Schéma relationnel complet (rôles, réservations, paiements, avis bidirectionnels).', 'Back-end NestJS modulaire, APIs REST validées par DTO, testées sous Postman.', 'App Flutter multiplateforme branchée sur Supabase (auth, stockage).'],
      en: ['Full relational schema (roles, bookings, payments, two-way reviews).', 'Modular NestJS back-end, DTO-validated REST APIs, tested with Postman.', 'Cross-platform Flutter app on Supabase (auth, storage).'],
    },
    stack: ['NestJS', 'Supabase', 'PostgreSQL', 'Flutter'],
    image: { src: service, alt: { fr: 'Architecture : app Flutter, API NestJS, base Supabase', en: 'Architecture: Flutter app, NestJS API, Supabase database' } },
  },
  {
    id: 'crow',
    title: { fr: 'Service web en C++ (Crow)', en: 'C++ web service (Crow)' },
    category: 'systems',
    year: '',
    status: { fr: 'Projet d’école', en: 'School project' },
    problem: {
      fr: 'Un service web développé en C++ avec le framework Crow, en privilégiant une architecture orientée objet claire, un processus de compilation reproductible et des tests automatisés.',
      en: 'A web service developed in C++ with the Crow framework, focusing on a clear object-oriented architecture, a reproducible build process and automated tests.',
    },
    highlights: {
      fr: ['Usage avancé de la composition, de l’héritage et des templates.', 'Makefile complet.', 'Tests unitaires sur les fonctionnalités critiques et les cas limites.'],
      en: ['Advanced use of composition, inheritance and templates.', 'Complete Makefile.', 'Unit tests covering critical features and edge cases.'],
    },
    stack: ['C++', 'Crow', 'Make', 'Unit tests'],
    image: { src: crow, alt: { fr: 'Schéma de routes HTTP vers des contrôleurs C++', en: 'Diagram of HTTP routes to C++ handlers' } },
  },
]
