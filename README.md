# DACS — Digital AI Chat Studio

Interface de chat unifiée (style ChatGPT / Claude) pour **brancher et comparer** des modèles locaux,
cloud gratuits et payants, avec génération d'images. Tout tourne dans le navigateur : clés API et
réglages restent sur votre machine (localStorage + IndexedDB).

## Lancer l'application

Prérequis : [Node.js](https://nodejs.org) 18 ou plus.

```bash
npm install      # installe les dépendances (une seule fois)
npm run dev      # lance l'application en développement → http://localhost:5173
npm run build    # produit une version statique dans dist/ (à servir avec n'importe quel serveur web)
npm run preview  # sert le dossier dist/ localement pour tester la version construite
```

Au premier lancement, le **mode démo** est actif : 4 modèles simulés (texte, vision, raisonnement,
images) et un générateur d'images démo permettent de tester toute l'interface sans clé ni serveur.
Astuce : écrivez `/erreur quota`, `/erreur cle` ou `/erreur modele` pour voir la gestion des erreurs.

## Brancher Ollama (modèles locaux gratuits)

1. Installez Ollama (https://ollama.com) puis un modèle : `ollama pull llama3.2`
2. Ollama écoute sur `http://localhost:11434`. L'application détecte automatiquement les modèles
   installés (`/api/tags`, avec leurs capacités et leur taille de contexte).
3. Si le navigateur bloque la connexion (erreur « CORS »), autorisez l'origine de l'application :
   - Windows : `setx OLLAMA_ORIGINS "*"` puis redémarrez Ollama
   - macOS : `launchctl setenv OLLAMA_ORIGINS "*"` puis redémarrez Ollama
   - Linux (systemd) : ajoutez `Environment="OLLAMA_ORIGINS=*"` au service `ollama`
4. Dans **Réglages → Fournisseurs**, cliquez sur **Tester** sur la carte Ollama, puis choisissez un
   modèle via le sélecteur en haut du chat.

## Brancher une clé API

1. **Réglages → Fournisseurs → Ajouter un fournisseur de chat** et choisissez par exemple
   OpenRouter (gratuits), Groq, Google AI Studio, Mistral, OpenAI, Anthropic, xAI, DeepSeek…
2. Collez la clé (le lien « Obtenir une clé » mène à la bonne page), cliquez sur **Tester** :
   la liste des modèles est chargée automatiquement.
3. Sélectionnez le modèle dans le chat (ou comme modèle global dans **Modèles & paramètres**).

Clé gratuite rapide pour essayer : OpenRouter (modèles `:free`), Groq ou Google AI Studio.

## Fonctionnalités

- **Fournisseurs** : Ollama, LM Studio, llama.cpp, OpenAI-compatible générique · OpenRouter, Gemini,
  Groq, Mistral, Hugging Face · OpenAI, Anthropic, xAI, DeepSeek. Test de connexion, activation,
  modèles ajoutés à la main, surcharge du contexte / des prix / des capacités de chaque modèle.
- **Chat** : streaming, Markdown complet, code coloré + copier/télécharger, LaTeX (KaTeX), tableaux,
  raisonnement visible, pièces jointes (images, PDF avec extraction du texte, fichiers texte/code,
  audio) par bouton, collage ou glisser-déposer.
- **Messages** : copier, régénérer (y compris avec un autre modèle), éditer et relancer, brancher
  (fork), supprimer, tokens et coût, durée et tokens/s.
- **Avant envoi** : compteur de tokens en direct et estimation du coût (entrée + sortie maximale).
- **Paramètres** (par conversation et par défaut, avec reset) : prompt système, température, top_p,
  top_k, tokens max, pénalités de fréquence / présence / répétition, séquences d'arrêt, seed,
  num_ctx, mémoire (N derniers messages), résumé automatique du contexte long, mode JSON, outils
  (function calling), streaming, raisonnement. Chaque paramètre peut être exclu de la requête.
- **Images** : OpenAI (GPT-Image / DALL·E), Stable Diffusion local (Automatic1111, ComfyUI), Flux
  (BFL), Google Imagen, démo. Prompt négatif, ratio/taille, nombre, steps, CFG, seed, sampler,
  checkpoint, qualité/style. Galerie avec téléchargement et réutilisation du prompt.
- **Comparer** : le même prompt envoyé à 2–4 modèles côte à côte (temps, tokens/s, coût).
- **Sidebar** : recherche (titres et contenu), épinglage, dossiers, tags, renommage, export.
- **Réglages** : fournisseurs, bibliothèque de prompts/personas (tapez `/` dans le chat), outils,
  apparence (thème, accent, police, taille, largeur, police du code), comportement (FR/EN, touche
  d'envoi, confirmations), données (export Markdown/JSON, import, effacement), avancé (debug,
  journaux des requêtes brutes, proxy CORS, délai, raccourcis clavier).
- **Thèmes décoratifs** (Réglages → Apparence) : Classique (défaut), Halloween, Noël, Kawaii,
  Rose Glam, Tech, Futur, Léonard de Vinci et Love Forever, chacun en clair et en sombre
  (contraste AA vérifié). Décorations en SVG originaux (motif de fond ≤ 5 %, coins, bordure
  d'en-tête, puce des bulles), coupables avec l'interrupteur « Décorations ». Les thèmes sont des
  données dans `src/lib/themes.ts` ; des images optionnelles peuvent remplacer les motifs
  (`public/themes/<id>/background.png` et `banner.png`, repli automatique sur le SVG).

## Structure

```
src/
  providers/        Architecture "provider" : un adaptateur par protocole
    types.ts          Contrats (ChatAdapter, ImageAdapter, Message, GenParams…)
    presets.ts        Catalogue des fournisseurs connus (URL, clé, paramètres acceptés)
    registry.ts       Enregistrement des adaptateurs
    ollama.ts · openaiCompat.ts · anthropic.ts · gemini.ts · mock.ts
    images/           OpenAI Images, Automatic1111, ComfyUI, Flux, Imagen, démo
    catalog.ts        Métadonnées connues (contexte, capacités, prix indicatifs)
    http.ts           Requêtes, streaming SSE/NDJSON, erreurs normalisées, journal
  store/            État global (zustand), valeurs par défaut, moteur de conversation
  components/       Briques d'interface (sidebar, messages, saisie, sélecteur de modèle…)
  views/            Écrans : Chat, Image, Comparer, Réglages
  lib/              Tokens/coûts, fichiers/PDF, export, outils, IndexedDB, journal
  i18n/             Traductions (le français sert de clé, en.ts pour l'anglais)
```

### Ajouter un fournisseur

- **Compatible OpenAI** (la majorité) : ajoutez une entrée dans `src/providers/presets.ts`
  (`adapter: 'openai-compat'`, URL de base, paramètres acceptés). Rien d'autre à modifier.
- **Nouveau protocole** : créez `src/providers/monFournisseur.ts` qui implémente `ChatAdapter`
  (`listModels`, `test`, `chat`), ajoutez-le dans `CHAT_ADAPTERS` (`registry.ts`) et créez un
  préréglage qui l'utilise.

## Notes

- Les prix affichés sont des **estimations** modifiables (Réglages → Fournisseurs → ✎ sur un modèle).
- Certains fournisseurs refusent les appels directs depuis un navigateur (CORS). Le réglage
  **Avancé → Préfixe de proxy CORS** permet de passer par un proxy de confiance.
- Les outils personnalisés renvoient une réponse simulée (définie par vous) : pratique pour tester le
  function calling sans serveur.
