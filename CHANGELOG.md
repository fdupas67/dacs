# Journal des modifications

Toutes les modifications notables de **DACS — Digital AI Chat Studio** sont consignées dans ce fichier.

Le format s'appuie sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), et le projet suit le [versionnage sémantique](https://semver.org/lang/fr/).

## [1.5.0] — 2026-12-11

### Ajouté
- **Nouveau panneau Storyboard** : génère une planche complète (plusieurs cases, même décor/personnages) en un seul prompt, à partir d'une bibliothèque de référence classée par catégorie (**Personnages**, **Lieux**, **Objets**), réutilisable aussi dans Images et Studio de prompts. Le prompt final (convention « Image N = Personnage/Lieu/Objet : Nom », dans l'ordre joint) est composé automatiquement à partir des références choisies, puis envoyé au fournisseur d'images actif (Google Gemini Image / Nano Banana Pro recommandé : jusqu'à 14 références). Glisser-déposer depuis la Galerie pris en charge pour peupler chaque catégorie ; le résultat est ajouté directement à la Galerie, prêt pour l'Album BD.

## [1.2.0] — 2026-12-06

### Ajouté
- **Lecture vocale des réponses et dictée au micro**, intégrées au Composer et à chaque message de l'assistant, avec un nouvel onglet **Réglages → Voix** : moteur navigateur (gratuit, intégré), ou voix neuronales cloud **OpenAI** et **ElevenLabs** nettement plus naturelles (clé OpenAI réutilisée depuis Réglages → Fournisseurs, clé ElevenLabs dédiée).

### Modifié
- Accès distant (iPhone, iPad, autre appareil du réseau) passé en **HTTPS via Tailscale** (`tailscale serve`) : condition requise par Safari/iOS pour autoriser le micro (reconnaissance vocale). `start-dacs.bat` active désormais automatiquement les routes HTTPS Tailscale pour DACS, Ollama et ComfyUI à chaque démarrage.
- Icônes d'action resserrées sur les vignettes de la galerie pour ne plus être rognées sur les formats étroits ; la rangée d'une vidéo n'affiche plus que l'icône caméra (modèle et résolution restent consultables au survol), avec un espacement uniforme entre toutes les icônes.

### Corrigé
- Lecture vocale OpenAI/ElevenLabs pouvant rester bloquée (icône figée, aucun son) en cas de double clic ou de changement rapide de message pendant l'attente de la réponse réseau.
- La clé API ElevenLabs n'était pas retirée par l'option **« Sans les clés »** lors de l'export de configuration ou de la sauvegarde complète — elle l'est désormais, au même titre que les clés des fournisseurs.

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
