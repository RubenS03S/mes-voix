# Mes voix

Enregistreur de voix avec texte qui défile, pour Chrome sur PC et pour téléphone. Il se met en pause, refait une phrase sans toucher au reste (même dans une prise terminée), coupe un morceau, enlève l'écho de la pièce et les blancs, règle le volume et fait des MP3.
Rien ne part sur internet : textes, prises et logo restent sur l'appareil.

Le code est dans `sources/`. Après une modification : `python3 sources/construire.py` refait `index.html`, `manifest.webmanifest` et `sw.js`. `python3 sources/icone.py` refait l'icône provisoire.

`sources/phrases.js` retrouve chaque phrase du texte dans la voix, en comparant les longueurs : aucune reconnaissance vocale, rien n'est envoyé.

Encodeur MP3 : LAME (LGPL), par [wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders) (MIT). Police : DM Sans (OFL).

L'écho : `sources/echo.c`, à compiler avec `clang --target=wasm32 -O3 -ffast-math -msimd128 -nostdlib -fvisibility=hidden -fno-builtin-memset -fno-builtin-memcpy -Wl,--no-entry,--export-dynamic,--allow-undefined,--strip-all,-z,stack-size=262144 -o echo.wasm echo.c`. La résonance de la pièce est retirée par prédiction (méthode WPE), puis un petit réseau nettoie la voix : [GTCRN](https://github.com/Xiaobin-Rong/gtcrn) de Rong Xiaobin (MIT, voir `sources/LICENCE-GTCRN.txt`), poids dans `sources/echo.f16`.
