# DACS — Digital AI Chat Studio

© 2026 F. Dupas. Tous droits réservés. · Licence : Tous droits réservés (voir [LICENSE](LICENSE)) · Chaîne YouTube : [Franck D Digital AI](https://www.youtube.com/channel/UCTS3pKQGCvskBdaYQaR5V4g)

**Votre propre interface de chat IA multi-modèles, chez vous, sous votre contrôle.**

DACS réunit dans une seule interface vos modèles locaux (Ollama) et vos fournisseurs cloud (OpenAI, Anthropic, Gemini...), ainsi que plusieurs moteurs de génération d'images (GPT-Image, ComfyUI, Qwen-Image, MiniMax). Aucune donnée ne transite par un serveur tiers : vos clés et votre configuration restent stockées localement, dans votre navigateur.

![Chat multi-modèles](docs/screenshots/chat01.png)

## ✨ Fonctionnalités

- **Chat multi-fournisseurs** — basculez entre Ollama (local), OpenAI, Anthropic, Gemini et tout endpoint compatible OpenAI, dans la même conversation
- **Génération d'images multi-moteurs** — GPT-Image, ComfyUI (via workflows au format API), Qwen-Image, MiniMax-H3, Stable Diffusion
- **Bibliothèque de Skills** — chargez des compétences réutilisables (format `SKILL.md`) qui orientent le comportement de l'assistant selon vos projets ; organisée par domaine (Cinéma & narration, Productivité, Écriture générale, Vie quotidienne, Développement, Éducation...), repliée par défaut avec recherche instantanée
- **Verrouillage par code PIN (optionnel)** — protégez l'accès à l'application par un code à 4 chiffres avec verrouillage automatique après une période d'inactivité configurable ; entièrement facultatif et désactivé par défaut
- **Assistant de configuration** — un assistant pas à pas détecte et configure vos connexions (Ollama, clés API, ComfyUI) sans toucher à un fichier de config à la main
- **Comparateur de modèles** — envoyez le même prompt à plusieurs modèles et comparez les réponses côte à côte
- **Atelier de prompts** — un espace dédié pour construire et affiner vos prompts avant génération
- **Thèmes décoratifs** — 19 thèmes visuels pour personnaliser l'interface (Halloween, Noël, Kawaii, Rose Glam, Tech, Futur, Léonard de Vinci, Love Forever, Belle Époque, Gothique, Steampunk, et une grande collection incluant Roi-Soleil, Terres Anciennes, Voyages Extraordinaires, Académie des Arcanes, L'Odyssée, Sylve Elfique, Val Rond), avec possibilité de marquer vos favoris pour les retrouver en tête du sélecteur
- **Tokens max adaptés au fournisseur** — le plafond du réglage « Tokens max (réponse) » suit le fournisseur choisi (OpenAI 16 384, Claude 128 000, Gemini 8 192, compatible OpenAI 32 768, Ollama jusqu'à 1 048 576 ou le contexte réel du modèle)
- **Installable (PWA)** — ajoutez DACS à votre écran d'accueil comme une vraie application
- **Export / import de configuration** — sauvegardez ou transférez tous vos réglages en un clic
- **Recherche dans l'historique** — retrouvez une conversation à partir d'un mot-clé, avec navigation directe vers le message correspondant

![Thème décoratif](docs/screenshots/theme-davinci.png)

## 🌓 Mode sombre

![Mode sombre](docs/screenshots/chat-dark.png)

DACS s'adapte à votre confort visuel, avec un mode sombre complet pour les sessions nocturnes.

## 🚀 Installation

```bash
git clone https://github.com/fdupas67/dacs.git
cd dacs
npm install
npm run dev
```

L'application démarre sur `http://localhost:5173` (ou le port affiché dans le terminal).

### Mode démo

Au premier lancement, DACS propose un mode démo pour explorer l'interface sans configurer de fournisseur.

### Connexion à Ollama

Si Ollama tourne en local (`http://localhost:11434`), DACS le détecte automatiquement via l'assistant de configuration.

### Connexion à un fournisseur cloud

Ajoutez votre clé API (OpenAI, Anthropic, Gemini...) directement dans l'assistant — elle est stockée uniquement dans le `localStorage` de votre navigateur, jamais envoyée ailleurs qu'au fournisseur choisi.

![Assistant de configuration](docs/screenshots/assistant.png)

## 🖼️ Génération d'images

![Génération d'images](docs/screenshots/images.png)

DACS prend en charge plusieurs moteurs selon vos besoins :

| Moteur | Usage typique |
|---|---|
| GPT-Image | Génération rapide, haute qualité |
| ComfyUI | Workflows personnalisés (via export API) |
| Qwen-Image | Alternative open-source |
| MiniMax-H3 | Styles spécifiques |

Connectez ComfyUI (local ou distant) depuis l'assistant de configuration en indiquant son adresse.

### Galerie de projet (v0.7)

La galerie sert d'outil de gestion de projet visuel, 100 % local (IndexedDB, sans serveur) :

- **Dossiers et sous-dossiers** (6 niveaux) dans un panneau repliable, avec glisser-déposer, compteurs, « Toutes les images » et « Non classées ». Exemple : « Histoire A » › « Images » › « Scène 1 ».
- **Nom** de l'image ou de la scène (double-clic sous la vignette ou menu « … »), **tags** avec auto-complétion, **ordre storyboard** par glisser-déposer (tri par date, nom ou modèle au choix, mémorisé par dossier).
- **Recherche** dans tous les dossiers (nom, tags, prompt, modèle) et filtres combinables (tag, modèle, « avec vidéo »).
- **Sélection multiple** (case, Ctrl/Cmd+clic, Maj+clic, tout sélectionner) et actions groupées : déplacer, taguer, exporter, supprimer.
- **Vidéos rattachées** à leur image source (badge « ▶ n », lecteur intégré, vue « Vidéos ») ; elles suivent l'image quand on la déplace.
- **Export / réimport .zip** de tout, d'un dossier ou de la sélection, avec toutes les métadonnées (sans aucune clé API) — format décrit dans [docs/format-export-galerie.md](docs/format-export-galerie.md).
- **Indicateur de stockage** (galerie et Réglages → Données) avec alertes à 70 / 85 / 95 %.

Les 7 actions sous chaque image (infos, référence, réutiliser, copier, chat, télécharger, supprimer) sont inchangées.

## 🧩 Skills — étendre l'assistant

![Bibliothèque de Skills](docs/screenshots/skills.png)

Les Skills sont des fichiers `SKILL.md` qui donnent à l'assistant un rôle et une méthode précis pour un type de tâche (écriture de scénario, direction artistique, structuration de projet...). Chaque Skill contient :

```markdown
---
name: nom-du-skill
description: Quand et pourquoi utiliser ce skill
---

# Instructions
...méthode, exigences, livrables...
```

Ajoutez vos propres Skills dans la bibliothèque pour adapter DACS à votre façon de travailler. DACS est fourni avec une bibliothèque d'exemples prêts à l'emploi, couvrant aussi bien la création (cinéma & narration, production visuelle IA, musique, YouTube, jeux vidéo) que le quotidien : productivité (comptes-rendus, aide à la décision), écriture générale (emails professionnels, lettres administratives, documents), et vie quotidienne (cuisine, voyage, forme & bien-être, recommandations ciné/séries).

## 🛠️ Stack technique

- React + Vite
- TypeScript
- Stockage local (`localStorage`), aucun backend requis
- PWA (manifest + icônes installables)

## 🗺️ Roadmap

- [ ] Packaging desktop natif (installeur Windows/macOS via Tauri)
- [ ] Nouveaux moteurs de génération vidéo
- [ ] Extensions du système de Skills

## 📄 Licence

© 2026 F. Dupas. Tous droits réservés. DACS est un logiciel propriétaire : aucune utilisation, copie, modification ou diffusion sans l'autorisation écrite de l'auteur — voir le fichier [LICENSE](LICENSE). Les bibliothèques tierces utilisées (liste dans Réglages → À propos) restent soumises à leurs propres licences.

## 🤝 Contribuer

Les suggestions et retours sont les bienvenus via les issues GitHub.

---

## English summary

**DACS (Digital AI Chat Studio)** is a self-hosted, multi-provider AI chat interface built with React + Vite. It connects local models (Ollama) and cloud providers (OpenAI, Anthropic, Gemini, any OpenAI-compatible endpoint) in one app, alongside multiple image-generation engines (GPT-Image, ComfyUI, Qwen-Image, MiniMax-H3). All configuration and API keys are stored locally in the browser — no backend, no data sent anywhere except directly to the provider you choose.

Key features: multi-provider chat, multi-engine image generation, a reusable "Skills" system (`SKILL.md` files that give the assistant task-specific instructions, from filmmaking to everyday writing and life tasks), a guided setup wizard, a model comparison view, a prompt studio, conversation search with direct navigation to the matching message, an optional PIN lock with auto-lock, 19 decorative themes with favourites, PWA installability, and full config export/import.

```bash
git clone https://github.com/fdupas67/dacs.git
cd dacs
npm install
npm run dev
```

Copyright (c) 2026 F. Dupas. All rights reserved — proprietary software, see [LICENSE](LICENSE).