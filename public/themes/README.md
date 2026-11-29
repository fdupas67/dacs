# Images des thèmes décoratifs (optionnelles)

Chaque thème de DACS est dessiné en SVG (motifs et ornements originaux, dans `src/lib/themes.ts`).
Vous pouvez remplacer le motif de fond ou la bande d'en-tête d'un thème par vos propres images :
déposez-les dans un dossier au nom du thème, puis relancez la compilation (`npm run build`).

```
public/themes/<id>/background.png   fond tuilable (répété), affiché très légèrement (≤ 5 %)
public/themes/<id>/banner.png       bande décorative sous l'en-tête (répétée horizontalement)
```

Identifiants : `halloween`, `noel`, `kawaii`, `rose-glam`, `tech`, `futur`, `vinci`, `love-forever`, `belle-epoque`, `gothique`, `steampunk`.

Si une image est absente, DACS revient automatiquement au dessin SVG du thème.
Pour d'autres noms de fichiers, renseignez `images: { background: '…', banner: '…' }` dans la définition du thème.
