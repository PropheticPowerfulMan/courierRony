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
