# Journal des modifications

Toutes les modifications notables de **DACS — Digital AI Chat Studio** sont consignées dans ce fichier.

Le format s'appuie sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), et le projet suit le [versionnage sémantique](https://semver.org/lang/fr/).

## [1.15.1] — 2026-12-31

### Corrigé
- **Déplacement vers un projet (ou un dossier) depuis le menu « … » n'agissait que sur un seul élément** même quand plusieurs images étaient sélectionnées. Désormais, quand l'élément du menu fait partie d'une sélection multiple, l'action « Déplacer vers un projet… » (et « Déplacer vers… ») s'applique à **toute la sélection**. Le bouton « Projet » de la barre de sélection multiple reste l'autre façon de tout déplacer d'un coup.

## [1.15.0] — 2026-12-30

### Ajouté
- **Déplacer des images et vidéos vers un autre projet.** Depuis la galerie, le menu « … » d'une image ou d'une vidéo propose « Déplacer vers un projet… », et un bouton « Projet » apparaît dans la barre d'actions de la sélection multiple. Un choix du projet de destination déplace les éléments et les remet à la racine (« Non classées ») du projet cible — les dossiers étant propres à chaque projet. Permet enfin de répartir l'existant (jusqu'ici tout dans « Général ») entre les différents films.

## [1.14.0] — 2026-12-30

### Corrigé
- **Prompts et personas pouvant disparaître (stockage du navigateur saturé).** Ils ne vivaient que dans le gros bloc de réglages `dacs:settings` ; quand celui-ci saturait (nombreux workflows ComfyUI volumineux, skills, thèmes illustrés), un prompt ajouté juste après pouvait ne jamais être écrit et disparaître au rechargement. Les prompts/personas ont désormais **leur propre copie de secours** (`dacs:prompts`), relue et réintégrée au démarrage — comme les fournisseurs et les workflows. De plus, `dacs:settings` **ne duplique plus les workflows** (qui ont déjà leur propre copie), ce qui réduit fortement la pression sur le stockage. (Les prompts déjà perdus ne sont pas récupérables sans un export de configuration antérieur.)

### Modifié
- **Workflows ComfyUI séparés entre Images et Vidéo.** Ils étaient stockés dans une liste unique affichée pour les deux fournisseurs : un workflow vidéo apparaissait côté Images et le supprimer à un endroit le retirait des deux. Chaque workflow porte désormais un type (image / vidéo), déduit automatiquement pour les workflows existants (présence d'un nœud vidéo). Les éditeurs et sélecteurs (Images, Vidéo, Studio de prompts) n'affichent que les workflows de leur type, et une suppression ne touche que la bonne liste.

## [1.13.1] — 2026-12-30

### Corrigé
- **Image de slot envoyée en miniature (384 px) au lieu de la pleine résolution** : en glissant une image de la galerie dans un slot vidéo, DACS pouvait utiliser la vignette déposée par le navigateur (fichier « blob: » de 384 px) au lieu de l'image complète — d'où l'erreur ComfyUI « Image resolution must be at least 240x240 ». Le glisser depuis la galerie résout désormais l'image **complète** en priorité (le fichier déposé n'est utilisé que pour un vrai import depuis l'ordinateur). Chaque slot image affiche sa taille réelle (et signale en rouge une image sous 240 px).

## [1.13.0] — 2026-12-30

### Ajouté
- **Entrées média par slot pour les workflows vidéo ComfyUI.** Le panneau Vidéo détecte désormais les entrées **réellement câblées** du workflow (chaque Load Image / Load Video / Load Audio dont la sortie est reliée à un nœud) et affiche un emplacement par entrée, nommé par son rôle (first_frame, last_frame, image1…). Chaque emplacement accepte une image (miniature, glisser depuis la galerie), une vidéo (lecteur ▶) ou un audio (lecteur) ; les images restent citables @image1, @image2… dans le prompt.
- Nombre de slots **variable selon le workflow** : 2 pour un i2v 1st-Last (image de départ / de fin), jusqu'au nombre d'entrées câblées pour un R2V (plusieurs images + vidéos + audios).

### Modifié
- **Un emplacement laissé vide est désormais vraiment délié** : à la génération, DACS retire la connexion correspondante dans le graphe, au lieu de conserver l'image figée dans le workflow. Fini les « images fantômes » (ex. une image de fin non souhaitée sur un i2v). Si l'entrée était obligatoire côté modèle, ComfyUI le signale par un message clair.
- Un chargeur présent dans le workflow mais dont la sortie n'est reliée à rien n'est plus considéré comme un slot (comme une image de galerie non utilisée).

## [1.12.0] — 2026-12-30

### Ajouté
- **Enchaîner les plans par la dernière image** : dans le menu « … » d'une vidéo de la galerie, l'action « Dernière image → plan suivant » extrait la dernière image de la vidéo, l'ajoute à la bibliothèque de référence du projet actif et la place comme image de départ (@image1) du panneau Vidéo — la fin d'un plan devient le début du suivant, pour construire des séquences continues.

## [1.11.0] — 2026-12-29

### Corrigé
- **Édition vidéo ComfyUI : la vidéo enregistrée dans DACS était la vidéo source, pas le résultat.** Lors d'une édition (workflow avec « Load Video »), ce nœud publie dans l'historique un aperçu de la vidéo d'entrée (type « input ») ; DACS pouvait le récupérer à la place de la sortie. DACS lit désormais en priorité le nœud « Save Video » et ignore les fichiers de type « input ». Le fichier téléchargé par ComfyUI, lui, était déjà correct.

### Ajouté
- **Glisser-déposer pour la vidéo source** : on peut maintenant déposer un fichier vidéo depuis l'ordinateur, ou glisser une vidéo de la galerie, directement dans la zone « Vidéo source » du panneau Vidéo — comme pour les images de référence (le bouton « Choisir une vidéo… » reste disponible).

## [1.10.1] — 2026-12-29

### Corrigé
- **Graine vidéo/image rejetée par certains nœuds ComfyUI** (« Value … bigger than max of 2147483647 », ex. HappyWan Video Edit) : la graine aléatoire était tirée jusqu'à 2⁴⁸, au-delà de l'entier 32 bits que plusieurs nœuds acceptent. Elle est désormais normalisée dans [0, 2 147 483 647] pour la génération vidéo **et** image ComfyUI ; une graine trop grande saisie à la main est ramenée dans cette plage par modulo.

## [1.10.0] — 2026-12-29

### Ajouté
- **Entrées vidéo et audio pour le panneau Vidéo (ComfyUI)** : en plus des images de référence, on peut désormais fournir une **vidéo source à éditer** (pour l'édition vidéo-vers-vidéo, ex. HappyWan Video Edit) et une **piste audio** (pour le lip-sync et les modèles audio). Les deux zones n'apparaissent que si le workflow courant possède le nœud correspondant (« Load Video » / « Load Audio »), détecté automatiquement ; le fichier est envoyé à ce nœud au moment de la génération. Upload ponctuel, jamais conservé en base (pour ne pas alourdir le stockage).

## [1.9.0] — 2026-12-29

### Ajouté
- **Notion de Projet** : un sélecteur en tête de la barre latérale permet de regrouper toute la production visuelle d'un film (galerie d'images, vidéos, dossiers et images de référence) dans un espace dédié. Changer de projet filtre instantanément la galerie, les vidéos, les dossiers et les références proposées dans tous les panneaux (Images, Vidéo, Storyboard, Studio de prompts) ; les nouveaux éléments générés sont automatiquement rattachés au projet actif.
- **Références communes** : une image de référence peut appartenir à un projet précis ou être marquée « Commune » (visible dans tous les projets) — utile pour un style, un logo ou un personnage récurrent. Réglage par référence dans Réglages → Bibliothèque de référence, avec un filtre « Projet actif / Communes / Tous les projets ».
- **Gestion des projets** : créer, renommer et supprimer un projet depuis le menu du sélecteur. Supprimer un projet rattache automatiquement tout son contenu au projet « Général ».

### Note de migration
- Un projet « Général » (non supprimable) est créé automatiquement et accueille **tout le contenu existant** (galerie, vidéos, dossiers, références déjà présents). Aucune donnée n'est déplacée ni réécrite : les éléments sans projet sont simplement considérés comme appartenant à « Général ». Tu peux ensuite les répartir dans tes films si tu le souhaites.

## [1.8.1] — 2026-12-29

### Ajouté
- **Suppression d'un prompt rapide directement depuis les panneaux Images et Vidéo** : jusqu'ici, un prompt rapide créé par erreur ne pouvait être retiré que depuis Réglages → Bibliothèque de prompts et personas. Un bouton de suppression apparaît maintenant à côté de la liste déroulante dès qu'un prompt rapide y est sélectionné.

## [1.8.0] — 2026-12-13

### Ajouté
- **Détection automatique des références utiles au Storyboard** : les trois bibliothèques (Personnages / Lieux / Objets) peuvent désormais contenir toute une galerie de film (plafond relevé à 40 / 24 / 24) — à la génération, seules les références dont le nom est détecté dans le texte de la planche sont effectivement numérotées et envoyées au modèle, au lieu de systématiquement toutes les envoyer. Si le texte ne nomme personne, on retombe sur l'ensemble des références liées plutôt que de générer sans aucune référence (toast d'info dans ce cas).
- Un aperçu live sous « Description de la planche » affiche en permanence la liste des références effectivement détectées (et donc incluses) à mesure que le texte est modifié.

## [1.7.3] — 2026-12-13

### Ajouté
- **Fournisseur et modèle propres au Storyboard**, indépendants du panneau Images : un sélecteur dédié remplace le simple lien « Changer » vers le panneau Images. Par défaut (tant qu'aucun choix explicite n'a été fait pour le Storyboard), OpenAI Images / GPT-Image est préselectionné plutôt que Nano Banana Pro — plus rapide (~6-7x sur ce projet) et plus fiable avec de nombreuses images de référence, Nano Banana Pro restant disponible en un clic. La taille, la qualité et le prompt négatif restent ceux du panneau Images.

## [1.7.2] — 2026-12-13

### Corrigé
- **Génération Gemini Image (Nano Banana Pro) avec plusieurs images de référence** : les images étaient toutes empilées après un seul bloc de texte, sans étiquette individuelle — chaque image de référence est désormais précédée de sa propre étiquette (« Réf. N : Catégorie : Nom »), reprenant la numérotation déjà visible à l'écran. Le modèle ancre moins bien les références numérotées par simple comptage positionnel dès qu'il y en a plusieurs ; ce changement concerne Images, Vidéo, Storyboard et Studio de prompts (tout ce qui passe par ce fournisseur).

## [1.7.1] — 2026-12-12

### Ajouté
- **Auto-remplissage du « Rôle des références » dans le Studio de prompts (cible vidéo)** : un bouton régénère le texte (« @Image1 = Marguerite (Personnage) ; @Image2 = … ») depuis les noms et catégories des images actuellement choisies, sans jamais écraser le texte automatiquement — toujours un clic explicite, et le champ reste librement modifiable après coup.

### Corrigé
- La numérotation des vignettes « Images de référence » du Studio affichait « Réf. 1, Réf. 2… » même en cible vidéo, alors que le panneau Vidéo attend « @image1, @image2… » dans le prompt — les deux affichent désormais la même convention en cible vidéo.
- « Envoyer au panneau Vidéo » ne transférait que le texte du prompt, pas les images de référence elles-mêmes : elles sont maintenant transférées avec lui.

## [1.7.0] — 2026-12-12

### Ajouté
- **Galerie dans le Studio de prompts** : la colonne de droite affiche désormais la galerie complète (comme dans Images/Vidéo/Storyboard), avec glisser-déposer vers les deux zones de référence du Studio — « Image à analyser » (le modèle de chat s'en inspire pour écrire le prompt) et « Images de référence » (cohérence de personnage/décor dans le prompt final, qui ne l'avait pas encore).

## [1.6.2] — 2026-12-12

### Corrigé
- **Graine ignorée par les workflows vidéo ComfyUI à champs « model.* » (ex. HappyWan I2V)** : la durée et le prompt avaient leur variante à points (`model.duration`, `model.prompt`) reconnue, mais pas la graine — le nœud gardait celle figée dans le workflow importé, et changer la graine seule dans le panneau Vidéo ne changeait donc rien au résultat. `model.seed` est maintenant reconnu au même titre que `seed` / `noise_seed` / `rand_seed`.

## [1.6.1] — 2026-12-12

### Corrigé
- **Durée vidéo plafonnée à 30 s au lieu de 45 s** : le fournisseur ComfyUI (ex. workflow HappyWan I2V) acceptait des générations plus longues, mais le slider Vidéo et le clamp appliqué à la génération limitaient tout à 30 s. Plafond relevé à 45 s (slider, génération, et Studio de prompts).

## [1.6.0] — 2026-12-11

### Ajouté
- **Gestion de la bibliothèque de référence** : nouvel onglet Réglages → Bibliothèque de référence listant toutes les images de référence (Personnages / Lieux / Objets / Non classées), avec renommage, changement de catégorie et suppression sûre — la suppression retire désormais l'image de tous les endroits où elle pouvait être utilisée (Images, Vidéo, Studio de prompts, Storyboard, workflows ComfyUI) avant de la retirer de la bibliothèque, au lieu d'échouer silencieusement si elle était encore utilisée quelque part.

## [1.5.0] — 2026-12-11

### Ajouté
- **Nouveau panneau Storyboard** : génère une planche complète (plusieurs cases, même décor/personnages) en un seul prompt, à partir d'une bibliothèque de référence classée par catégorie (**Personnages**, **Lieux**, **Objets**), réutilisable aussi dans Images et Studio de prompts. Le prompt final (convention « Réf. N = Personnage/Lieu/Objet : Nom », dans l'ordre joint) est composé automatiquement à partir des références choisies, puis envoyé au fournisseur d'images actif (Google Gemini Image / Nano Banana Pro recommandé : jusqu'à 14 références). Glisser-déposer depuis la Galerie pris en charge pour peupler chaque catégorie ; le résultat est ajouté directement à la Galerie, prêt pour l'Album BD.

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
