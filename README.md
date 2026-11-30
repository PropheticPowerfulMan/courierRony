# Palatin

Application de démonstration en français pour préparer et suivre les courriers de service de la DANTIC. Interface graphite, ivoire et or, avec l’emblème de la RDC fourni par l’utilisateur.

[Ouvrir Palatin](https://propheticpowerfulman.github.io/courierRony/)

## Fonctionnalités

- Mode clair minéral adouci, emblème RDC dans l’icône PWA et effets finis sur les cartes, onglets, formulaires et notifications.
- Thèmes clair et sombre, préférence mémorisée et prise en compte du thème système.
- Menu réduit sur ordinateur, tiroir de navigation sur tablette/mobile et bascule rédaction/aperçu A4.
- Typographie Manrope et Lora auto-hébergée, disponible hors connexion ; animations respectant la réduction des mouvements.
- Frais de fonctionnement : allocations, demandes de dépense, engagements, validations et suivi des paiements simulés ; registres et exports séparés en CDF/USD.
- Organisation du bureau : tâches, agenda, notes privées et annuaire fictif filtrable.
- Affichage compact, formulaires repliables et barres de défilement adaptées au thème.
- Quatre espaces : agent, secrétariat, supérieur hiérarchique et directeur.
- Six modèles : demande de congé, autorisation de sortie, état de besoin, demande d’aide sociale, justification d’absence et demande d’attestation.
- Brouillons, aperçu de la lettre, recherche, suivi du circuit, historique, visas et signatures simulés, puis impression ou enregistrement en PDF depuis le navigateur.
- Comptes et courriers fictifs pour explorer le circuit de validation.

## Nature de la démonstration

Le site est entièrement statique : les courriers, budgets, dépenses, tâches et notes sont conservés dans le navigateur (`localStorage`) et la session dans `sessionStorage`. Ils ne sont ni envoyés à un serveur, ni synchronisés entre appareils. Effacer les données du navigateur supprime les données locales.

Les comptes de démonstration sont publics. Ils ne constituent pas une authentification serveur. Les visas, signatures, paiements et vérifications sont des simulations locales, sans signature cryptographique ni valeur officielle. L’emblème ne signifie pas que cette démonstration est un service officiel. Utiliser uniquement des données fictives.

## Installer la PWA

Palatin possède son identité propre (`/courierRony/`), ses icônes, son périmètre et ses caches `courier-rony-*`, distincts des autres applications du même domaine.

Sur un navigateur compatible, le bouton **Installer** apparaît lorsque l’installation est disponible. Le bouton d’aide à l’installation reste accessible. Sur iPhone/iPad, ouvrir le site dans Safari puis utiliser **Partager → Sur l’écran d’accueil**. Le navigateur décide de la disponibilité de l’installation.

Après un premier chargement complet en ligne, l’interface, les polices et les modèles restent disponibles hors connexion. Les données du bureau restent dans le navigateur ; il n’y a pas de synchronisation serveur. Une mise à jour attend une action explicite et ne recharge pas un courrier comportant des modifications non enregistrées.

Le service worker utilise une liste fermée de ressources de l’application. Il ne supprime que les caches Palatin et ne met pas en cache les ressources d’autres applications. Pour une prochaine livraison, changer `CACHE_NAME` dans `sw.js` afin de conserver des versions cohérentes. L’enregistrement nécessite HTTPS (ou localhost en développement).

## Développement local

Prérequis : Node.js 20 ou version ultérieure, avec npm. Aucune dépendance externe n’est nécessaire et aucune installation de paquets n’est requise.

```sh
npm run dev
```

Ouvrir l’adresse affichée dans le terminal. Les comptes de démonstration sont accessibles depuis l’écran de connexion.

```sh
npm run check
npm test
npm run build
```

`check` contrôle les sources et les ressources ; `test` lance les tests de régression ; `build` prépare les fichiers statiques dans `dist/`. La CI exécute ces trois vérifications sur les pushes et les pull requests.

## GitHub Pages

Pour publier directement les fichiers statiques du dépôt :

1. Pousser les sources vérifiées sur la branche `main`.
2. Dans **Settings → Pages → Build and deployment**, choisir **Deploy from a branch**.
3. Sélectionner **main** et **/(root)**, puis enregistrer.
4. Attendre la réussite du déploiement Pages et ouvrir l’URL indiquée par GitHub.

Le fichier `.nojekyll` permet de servir les ressources telles quelles. Les chemins relatifs permettent l’hébergement sous `/courierRony/`. Le workflow `checks.yml` vérifie les sources ; la publication est gérée séparément par GitHub Pages. Pour prévisualiser le résultat de `build`, servir le dossier `dist/` avec un serveur HTTP statique.

## Évolution vers un usage réel

Avant d’utiliser des données réelles, prévoir une API, une authentification serveur et des autorisations vérifiées pour chaque action, ainsi qu’une base de données et un stockage de documents avec sauvegardes. Le circuit de validation, le journal d’audit et les signatures devront être contrôlés côté serveur ; toute exigence de signature officielle devra faire l’objet d’une solution adaptée et validée. Les textes et règles administratives des modèles doivent également être validés par le service compétent.

## Ressources

L’emblème d’origine fourni par l’utilisateur est conservé dans `assets/emblem-rdc.jpg`. Les scripts, styles et ressources sont locaux ; l’application ne dépend pas d’un CDN pour fonctionner.

## Polices

[Manrope](https://github.com/google/fonts/tree/main/ofl/manrope) et [Lora](https://github.com/google/fonts/tree/main/ofl/lora) sont incluses localement avec leurs licences SIL OFL dans `assets/fonts/`. Aucun appel à un service de polices externe n’est nécessaire.

L’impression utilise deux variantes statiques de Manrope afin de préserver le texte sélectionnable et les accents dans les PDF. Elles sont incluses dans le cache hors ligne ; le script optionnel `scripts/generate-print-fonts.py` permet de les régénérer avec FontTools à partir de la fonte source fournie. Le fonctionnement normal de l’application ne nécessite ni Python ni FontTools.

## Conversion USD / CDF

Le convertisseur utilise les taux quotidiens indicatifs de [ExchangeRate-API](https://www.exchangerate-api.com/docs/free), avec attribution visible, date de mise à jour et cache local autorisé par le fournisseur. Une seule requête de taux USD fixe est envoyée ; les montants et les données du bureau ne sont pas transmis. Un dernier taux réel enregistré peut être utilisé hors ligne avec son statut affiché. Sans taux enregistré, aucune conversion fictive n’est proposée. Le convertisseur ne modifie pas les écritures ni les budgets séparés en CDF/USD.

Les icônes Palatin intègrent l’emblème original fourni. Le script optionnel `node scripts/generate-icons.cjs` produit le SVG et le rend fidèlement en PNG avec un navigateur Chromium installé (chemin configurable par `PALATIN_BROWSER`, Node.js 22 ou ultérieur pour cet outil optionnel). Le build courant ne lance pas cet outil.
