# QR Code generator library

- Auteur : Project Nayuki.
- Version : **1.8.0**, édition JavaScript ES6 compilée depuis TypeScript.
- Source exacte : <https://github.com/nayuki/QR-Code-generator/releases/download/v1.8.0/qrcodegen-v1.8.0-es6.js>.
- Projet : <https://www.nayuki.io/page/qr-code-generator-library>.
- Fichier local : `qrcodegen-v1.8.0.js` ; seul le nom du fichier a été adapté, sans modification de ses octets.
- Taille : **45 336 octets**.
- SHA-256 : `6a1116192ed1dd67fa1bf31e77f5817103d71c23bbac24c382e698b7668bdd01`.
- Licence : **MIT**. Le copyright, l’autorisation et le texte intégral de la licence sont conservés en tête du fichier JavaScript distribué.

La bibliothèque construit localement de vrais symboles QR ; aucun service de génération externe n’est utilisé. Son inclusion n’accorde aucune certification institutionnelle aux documents SIGA.

## PDF binaire local

- Projet : [pdfmake](https://github.com/bpampuch/pdfmake/tree/0.3.15), version stable **0.3.15**.
- Distribution officielle : `https://registry.npmjs.org/pdfmake/-/pdfmake-0.3.15.tgz` ; intégrité npm SHA-512 vérifiée avant extraction. La valeur complète est conservée dans `pdfmake-0.3.15-provenance.json`.
- Fichier distribué, sans modification : `pdfmake-0.3.15.min.js`, **880 700 octets**.
- SHA-256 : `a3453acc05b244d2a9264d1231abf7e53f869c56a834553046be56a514a7e0f6`.
- Licence **MIT**, texte original conservé dans `pdfmake-0.3.15-LICENSE` ; les notices intégrées à la distribution restent présentes.

Le moteur compose les pages dans le navigateur, avec les polices et l’emblème hébergés dans SIGA. Aucun service externe ne reçoit le document et aucun générateur PDF distant n’est utilisé. Le moteur PDF refuse les téléchargements d’URL ; les seules ressources chargées par SIGA sont les fichiers locaux approuvés et les images déjà incorporées au corps du document.

## Lecture PDF locale de la documentation

- Projet : [Mozilla PDF.js](https://github.com/mozilla/pdf.js), version **6.5.438**, distribution **legacy**.
- Distribution officielle : <https://github.com/mozilla/pdf.js/releases/download/v6.5.438/pdfjs-6.5.438-legacy-dist.zip>, proposée par la [documentation Mozilla](https://mozilla.github.io/pdf.js/getting_started/).
- Archive : **6 911 254 octets** ; SHA-256 **`55138aa33b5f1f6f68809895338b947f395f344eb6381d424b2420d6daa6a844`**, comparé avec le digest publié par l’API de la release Mozilla sur GitHub avant extraction.
- Licence **Apache-2.0**, texte intégral original conservé dans `pdfjs-6.5.438/LICENSE`. Les commentaires de licence et attributions contenus dans les modules sont conservés.
- Les trois fichiers suivants sont extraits sans modification de leurs octets. La provenance et les empreintes sont aussi disponibles dans `pdfjs-6.5.438/provenance.json`.

| Fichier local | Octets | SHA-256 |
| --- | ---: | --- |
| `pdfjs-6.5.438/pdf.mjs` | 1 098 939 | `49f16195d418122d8f91a41da3361667fc7d34405d186860e1bb8af4683d6006` |
| `pdfjs-6.5.438/pdf.worker.mjs` | 2 436 164 | `8336aabf764cb08c818555a2fd2545e4fed10837146de927564875c93b3c4f83` |
| `pdfjs-6.5.438/LICENSE` | 10 174 | `0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594` |

Les modules et leur worker sont hébergés dans SIGA pour la lecture des PDF de formation. Aucun CDN d’exécution n’est nécessaire. Le lecteur de SIGA utilise sa propre interface ; le viewer HTML générique de Mozilla et ses fichiers annexes ne sont pas distribués ici.
