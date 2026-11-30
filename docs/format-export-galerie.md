# Format d'export de la galerie DACS (`dacs-galerie`, version 1)

Introduit dans DACS 0.7.0. Un export est **un seul fichier `.zip`**, créé par
« Galerie → Exporter » (ou Réglages → Données → Exporter la galerie), et relu par « Importer ».

L'export ne contient **que la galerie** : images, vidéos, dossiers et leurs informations.
Il ne lit jamais la clé localStorage `dacs:settings` : aucune clé API, adresse de serveur ou
réglage de fournisseur, aucune conversation.

## Arborescence

```
DACS-galerie/
  manifest.json
  folders.json
  items.json
  images/<nom>.<ext>                       images non classées (racine)
  <Dossier>/<Sous-dossier>/images/<nom>.<ext>
  <Dossier>/<Sous-dossier>/videos/<nom>.<ext>
  videos-sans-image/<nom>.<ext>            vidéos dont l'image a été supprimée (export complet)
```

- Les chemins reprennent l'arbre des dossiers.
- Les noms de dossiers et de fichiers sont assainis :
  - sans `< > : " / \ | ? *` ni caractères de contrôle ;
  - sans point ou espace final, et sans nom réservé Windows (`CON`, `NUL`…) ;
  - 60 caractères au plus ;
  - rendus uniques en ajoutant ` (2)`, ` (3)`… (sans tenir compte de la casse).
- Les accents sont conservés : le zip les enregistre en UTF-8.
- Le **vrai nom** de chaque image, vidéo et dossier reste dans les fichiers JSON. Le fichier d'une image s'appelle d'après son nom, ou son identifiant si elle n'en a pas.
- Les images et vidéos sont stockées sans recompression. Les JSON sont compressés.

## manifest.json

```json
{
  "format": "dacs-galerie",
  "formatVersion": 1,
  "app": "DACS",
  "appVersion": "0.8.0",
  "author": "F. Dupas",
  "copyright": "© 2026 F. Dupas. Tous droits réservés.",
  "exportedAt": "2026-11-29T14:47:48.000Z",
  "dacsVersion": "0.7.0",
  "scope": { "kind": "all" },
  "counts": { "images": 2, "videos": 1, "folders": 3 }
}
```

Les champs `app`, `appVersion`, `author` et `copyright` (depuis DACS 0.8.0) identifient l'application qui a fait l'export ; une archive plus ancienne sans ces champs reste acceptée, et les champs inconnus sont ignorés.

`scope.kind` vaut `all`, `folder` ou `selection`. Avec `folder`, on trouve aussi `folderId`, `folderName` et `withSubfolders`.

À l'import, le manifest est validé en premier :
- `format` doit valoir `dacs-galerie` ;
- `formatVersion` doit être un entier compris entre 1 et la version connue (1).

Un fichier plus récent ou invalide est refusé avec un message clair.

## folders.json

```json
{ "formatVersion": 1, "folders": [
  { "id": "fld-…", "name": "Histoire A", "parentId": null, "order": 0, "createdAt": 1796000000000, "path": "Histoire A" },
  { "id": "fld-…", "name": "Scène 1", "parentId": "fld-…", "order": 0, "createdAt": 1796000000000, "sort": "manual", "path": "Histoire A/Images/Scène 1" }
] }
```

- Pour l'export d'un dossier ou d'une sélection, les dossiers parents sont inclus, pour garder les chemins.
- `sort` est le tri mémorisé du dossier : `manual`, `date`, `name` ou `model`.

## items.json

```json
{ "formatVersion": 1,
  "items": [ {
    "id": "…", "name": "Plan 1 — la rue", "folderId": "fld-…", "order": 0, "tags": ["nuit", "extérieur"],
    "prompt": "une rue pavée sous la pluie",
    "params": { "model": "…", "width": 1024, "height": 1024, "seed": 1234, "steps": 25, "cfg": 7, "sampler": "…", "size": "1024x1024", "refImageIds": [] },
    "providerId": "…", "providerName": "…", "createdAt": 1796000000000,
    "source": "studio", "idea": "…", "seed": 1234, "saved": true, "workflowName": "…",
    "file": "Histoire A/Images/Scène 1/images/Plan 1 — la rue.png", "mime": "image/png", "blobId": "…",
    "videoIds": ["vid-…"],
    "videos": [ {
      "id": "vid-…", "imageId": "…", "name": "Plan 1 animé", "mimeType": "video/webm",
      "model": "…", "prompt": "…", "settings": { "fps": 24 }, "duration": 1.6, "width": 320, "height": 180,
      "seed": 42, "createdAt": 1796000000000, "size": 67500,
      "file": "Histoire A/Images/Scène 1/videos/Plan 1 animé.webm"
    } ]
  } ],
  "orphanVideos": []
}
```

Chaque image garde **toutes ses informations d'origine**, sans exception : prompt, `params` complets (modèle, dimensions, seed, réglages, références), fournisseur, date, et les champs facultatifs (`source`, `idea`, `seed`, `saved`, `workflowName`).

S'y ajoutent les champs de la galerie de projet : `name`, `folderId`, `order`, `tags` et `videoIds`.

## Réimport

- **Dossiers** : ceux de même nom au même endroit sont fusionnés (par défaut). L'option « Importer dans un nouveau dossier » range tout l'import sous un dossier neuf.
- **Conflits** (même identifiant d'image déjà présent), à choisir par image ou avec « appliquer à tous » :
  - **Ignorer** ;
  - **Remplacer**, qui demande une confirmation : l'image reprend la version de l'archive, garde sa place, et ses vidéos sont remplacées ;
  - **Garder les deux** : nouvel identifiant.
- **Écriture par lots**, chacun dans une transaction IndexedDB. Si un lot échoue (par exemple stockage plein), les lots déjà écrits sont annulés et la galerie reste exactement comme avant.
- **Rapport final** : images, vidéos, dossiers créés ou fusionnés, éléments ignorés, erreurs (par exemple un fichier manquant dans l'archive).
- Exporter puis réimporter dans un navigateur vierge redonne une galerie identique : mêmes identifiants, dossiers, ordre, noms, tags, métadonnées, fichiers et vidéos.

## Stockage dans le navigateur (IndexedDB `studio-ia`, version 4)

| Magasin | Contenu |
|---|---|
| `gallery` | une fiche par image ; l'image n'y est qu'une référence `dacs-img:<empreinte>` |
| `blobs` | les fichiers images (Blob), stockés une seule fois par contenu |
| `thumbs` | les miniatures de la grille (≈ 384 px, WebP), recréées si besoin |
| `folders` | les dossiers : `id`, `name`, `parentId`, `order`, `createdAt`, `sort` |
| `videos` | les vidéos : `id`, `imageId`, `blob`, `mimeType`, `name`, `model`, `prompt`, `settings`, `duration`, `width`, `height`, `seed`, `createdAt` |

Pour les futurs modèles vidéo, utiliser :

```ts
attachVideoToImage(imageId, blob, { model, prompt, settings, seed })
```

La fonction se trouve dans `src/lib/galleryOps.ts`. La durée et les dimensions sont lues dans le fichier si elles ne sont pas fournies.

## Mode test de l'indicateur de stockage

Pour simuler un taux d'occupation, ouvrir DACS avec `?storage-test=96` (ou 72, 88…).

La valeur est gardée dans la clé localStorage `dacs:storage-test`. Pour revenir aux vraies valeurs, utiliser `?storage-test=0`.
