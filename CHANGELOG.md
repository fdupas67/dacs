# Journal des modifications

Toutes les modifications notables de **DACS — Digital AI Chat Studio** sont consignées dans ce fichier.

Le format s'appuie sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), et le projet suit le [versionnage sémantique](https://semver.org/lang/fr/).

## [1.1.0] — 2026-12-04

### Ajouté
- Nouveau grand thème illustré **« L'Odyssée »** (épopée en mer Égée : galère antique, temples doriques, céramique à figures rouges), avec variantes jour et nuit et musique d'ambiance.
- **Illustrations de fond jour/nuit** pour l'ensemble des thèmes décoratifs (tous sauf *Classic*) : chaque thème dispose désormais d'une scène peinte plein écran (`sceneArt`), avec bascule automatique clair/sombre, particules en surimpression et vignette dédiée dans le sélecteur.
- **Musique d'ambiance par thème** : une piste bouclée, au volume doux, jouée en fond pour chaque thème illustré.

### Modifié
- Refonte visuelle complète du système de thèmes : les décors générés par motifs sont remplacés par des illustrations, avec un centre dégagé qui garantit la lisibilité de la conversation par-dessus la scène. Thèmes concernés : Belle Époque, Gothique, Halloween, Steampunk, Noël, Rose Glam, Kawaii, Tech, Futur, Love Forever, Roi Soleil, Terres Anciennes, Voyages Extraordinaires, Académie des Arcanes, L'Odyssée, Vinci, Sylve Elfique et Val Rond.

### Performance
- Vignettes du sélecteur de thèmes rendues **statiques** : les animations sont coupées dans les aperçus, le panneau *Apparence* n'anime plus toutes les scènes en même temps.
- **Rendu paresseux natif** des cartes de thèmes (`content-visibility: auto`) : les vignettes hors écran ne sont plus peintes tant qu'on n'y défile pas, ce qui allège fortement l'ouverture du panneau lorsque les thèmes sont nombreux.

## [1.0.0]

- Version initiale de DACS : chat IA multi-modèles (local, cloud gratuit, API payantes), génération d'images, skills, galerie, et thèmes décoratifs.
