# Dépendances Utiles & Ressources de Référence pour Projets

Ce document centralise les dépendances techniques, outils de qualité et ressources d'architecture extraits des dépôts de référence pour une réutilisation rapide dans **chreol-change-money** et les futurs projets.

---

## 1. Dépendances recommandées pour projets TypeScript / Vite / Web

*(Adaptées à la stack actuelle : TypeScript, Vite, Tailwind CSS, Supabase)*

### Validation, Typage & Gestion d'erreurs
| Package | Rôle | Pourquoi l'utiliser | Source / Inspiration |
| :--- | :--- | :--- | :--- |
| `zod` | Validation de schémas TypeScript-first | Valider les payloads API, formulaires et variables d'environnement avec inférence de types. | `Sairyss/domain-driven-hexagon` |
| `oxide.ts` | Types `Result<T, E>` et `Option<T>` | Gérer les erreurs métier explicitement sans `try/catch` dispersés. | `Sairyss/domain-driven-hexagon` |
| `nanoid` | Générateur d'ID uniques compacts | Plus léger et rapide qu'UUID pour les identifiants côté client/URL. | `Sairyss/domain-driven-hexagon` |

### Qualité de Code, Architecture & Tests (`devDependencies`)
| Package | Rôle | Pourquoi l'utiliser | Source / Inspiration |
| :--- | :--- | :--- | :--- |
| `dependency-cruiser` | Validation des règles de dépendances | Empêcher les imports interdits entre couches (ex: Domain qui importe Infrastructure/UI). | `Sairyss/domain-driven-hexagon` |
| `prettier` | Formateur de code automatique | Garantir un style uniforme en complément d'ESLint. | `Sairyss/domain-driven-hexagon` |
| `vitest` | Framework de tests rapide pour Vite | Exécuter des tests unitaires et d'architecture nativement avec Vite/TS. | Écosystème Vite/TS |

### UI / Front-End (en complément de `tailwindcss` et `lucide`)
| Package | Rôle | Pourquoi l'utiliser | Source / Inspiration |
| :--- | :--- | :--- | :--- |
| `clsx` | Construction conditionnelle de classes CSS | Simplifier la logique des classes dynamiques. | Écosystème Tailwind |
| `tailwind-merge` | Fusion sans conflit de classes Tailwind | Éviter les collisions de classes utilitaires lors de la composition de composants. | Écosystème Tailwind |

### Commandes d'installation rapide (TS / Vite)
```bash
# Runtime utile
npm install zod oxide.ts nanoid clsx tailwind-merge

# Dev / Qualité & Architecture
npm install -D dependency-cruiser prettier vitest
```

---

## 2. Dépendances & Outils par Écosystème (autres stacks)

### Backend Node.js / NestJS (DDD & Architecture Hexagonale)
- **CQRS & Événements** : `@nestjs/cqrs`, `@nestjs/event-emitter`
- **Base de données & Migrations (SQL typé)** : `slonik`, `@slonik/migrator`
- **DTO & Config** : `class-validator`, `class-transformer`, `env-var`, `dotenv`
- **Tests BDD** : `jest-cucumber`, `supertest`
*(Source : `Sairyss/domain-driven-hexagon`)*

### .NET / C# (Clean Architecture & Monolithe Modulaire)
- **Templates & Patterns** : `ardalis/CleanArchitecture`, `MediatR` (CQRS)
- **Tests d'architecture (frontières de modules)** : `NetArchTest` / `ArchUnitNET` (vérification automatisée que les couches internes ne dépendent pas des couches externes)
*(Sources : `ardalis/CleanArchitecture`, `kgrzybek/modular-monolith-with-ddd`, `ivanpaulovich/clean-architecture-manga`)*

### PHP
- **Refactoring automatisé & Upgrades** : `rector/rector` (analyse AST pour moderniser le code et migrer de version PHP)
*(Source : `rectorphp/rector`)*

### Ruby
- **Linter & Formatter** : `rubocop` (analyse statique basée sur le Ruby Style Guide)
*(Source : `rubocop/rubocop`)*

---

## 3. Outils & Skills pour Agents IA (`.claude` / `.gemini`)

| Dépôt | Contenu clé | Usage recommandé |
| :--- | :--- | :--- |
| [`multica-ai/andrej-karpathy-skills`](https://github.com/multica-ai/andrej-karpathy-skills) | Règles `CLAUDE.md` minimalistes | Forcer l'agent à réfléchir avant de coder, faire des modifications chirurgicales, expliciter les hypothèses et vérifier le résultat. |
| [`mattpocock/skills`](https://github.com/mattpocock/skills) | Skills modulaires (Markdown) | Structurer la planification, la revue de code, le `/grill-me` et les passations entre sessions. |
| [`fluyeporlaweb/awesome-design-stack`](https://github.com/fluyeporlaweb/awesome-design-stack) | Stack design + skills UI (`DESIGN.md`) | Fournir des directives visuelles et des composants cohérents aux agents de code. |

---

## 4. Catalogue Complet des Dépôts de Référence

### Qualité du Code & Bonnes Pratiques
- [`multica-ai/andrej-karpathy-skills`](https://github.com/multica-ai/andrej-karpathy-skills) — Principes de codage IA basés sur les observations d'Andrej Karpathy.
- [`mattpocock/skills`](https://github.com/mattpocock/skills) — Collection de skills d'ingénierie logicielle pour agents IA.
- [`rubocop/rubocop`](https://github.com/rubocop/rubocop) — Linter et formateur Ruby.
- [`rectorphp/rector`](https://github.com/rectorphp/rector) — Refactoring automatisé et montée de version PHP.
- [`CodelyTV/refactoring-code_smells-design_patterns`](https://github.com/CodelyTV/refactoring-code_smells-design_patterns) — Exemples pratiques de code smells, refactoring et design patterns.

### Design, UI/UX & Ressources Front-End
- [`AIPMAndy/FreeDesign`](https://github.com/AIPMAndy/FreeDesign) — +120 ressources UI, bibliothèques de composants, palettes, polices et templates.
- [`fluyeporlaweb/awesome-design-stack`](https://github.com/fluyeporlaweb/awesome-design-stack) — Stack design web, landing pages, pricing, typographie et skills IA.
- [`nicolesaidy/awesome-web-design`](https://github.com/nicolesaidy/awesome-web-design) — Liste curatée UI/UX, systèmes de design et inspiration web.
- [`noahelhadedy/400-free-design-resources`](https://github.com/noahelhadedy/400-free-design-resources) — +400 ressources gratuites (icônes, illustrations, mockups, UI kits, couleurs).

### Architecture, Structure & Clean Code
- [`Sairyss/domain-driven-hexagon`](https://github.com/Sairyss/domain-driven-hexagon) — Référence TypeScript/NestJS en Architecture Hexagonale + DDD.
- [`kgrzybek/modular-monolith-with-ddd`](https://github.com/kgrzybek/modular-monolith-with-ddd) — Monolithe modulaire .NET avec DDD et tests d'architecture.
- [`ardalis/CleanArchitecture`](https://github.com/ardalis/CleanArchitecture) — Template .NET Clean Architecture / Onion.
- [`ivanpaulovich/clean-architecture-manga`](https://github.com/ivanpaulovich/clean-architecture-manga) — Implémentation Clean Architecture (.NET + React/Redux).
- [`joebew42/study-path`](https://github.com/joebew42/study-path) — Parcours d'apprentissage Clean Code, SOLID, DDD et Architecture.

### Productivité, Outils & « Focus »
- [`devtoolsd/awesome-devtools`](https://github.com/devtoolsd/awesome-devtools) — Outils CLI, clients API, utilitaires de debug et productivité.
- [`NHTanvir/awesome-ai-dev-tools`](https://github.com/NHTanvir/awesome-ai-dev-tools) — Répertoire d'outils IA pour développeurs (CLI, agents, extensions IDE).
