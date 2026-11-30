# Courier Rony

Application de démonstration en français pour préparer et suivre les courriers de service de la DANTIC. Interface responsive inspirée des couleurs de l’emblème de la RDC fourni par l’utilisateur, intégré à l’application.

## Fonctionnalités

- Quatre espaces : agent, secrétariat, supérieur hiérarchique et directeur.
- Six modèles : demande de congé, autorisation de sortie, état de besoin, demande d’aide sociale, justification d’absence et demande d’attestation.
- Brouillons, aperçu de la lettre, recherche, suivi du circuit, historique, visas et signatures simulés, puis impression ou enregistrement en PDF depuis le navigateur.
- Comptes et courriers fictifs pour explorer le circuit de validation.

## Nature de la démonstration

Le site est entièrement statique : les courriers sont conservés dans le navigateur (`localStorage`) et la session dans `sessionStorage`. Ils ne sont ni envoyés à un serveur, ni synchronisés entre appareils. Effacer les données du navigateur supprime les données locales.

Les comptes de démonstration sont publics. Ils ne constituent pas une authentification serveur. Les visas, signatures et vérifications sont des simulations locales, sans signature cryptographique ni valeur officielle. L’emblème ne signifie pas que cette démonstration est un service officiel. Utiliser uniquement des données fictives.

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
