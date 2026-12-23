# Mes voix

Enregistreur de voix avec texte qui défile, pour Chrome sur PC et pour téléphone. Il coupe les blancs, règle le volume et fait des MP3.
Rien ne part sur internet : textes, prises et logo restent sur l'appareil.

Le code est dans `sources/`. Après une modification : `python3 sources/construire.py` refait `index.html`, `manifest.webmanifest` et `sw.js`. `python3 sources/icone.py` refait l'icône provisoire.

Encodeur MP3 : LAME (LGPL), par [wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders) (MIT). Police : DM Sans (OFL).
