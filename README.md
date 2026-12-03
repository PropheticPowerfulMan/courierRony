# SIGA · DANTIC

Système intégré de gestion administrative, fondé sur le prototype v8 et enrichi avec **DANTIC_SIGA_prototype_v9.html** fourni par l’utilisateur. La provenance et l’empreinte SHA-256 sont consignées dans `prototype-source.json`.

Site : https://propheticpowerfulman.github.io/courierRony/

Le logiciel et les métadonnées du projet portent le nom **SIGA**. L’URL historique du dépôt et l’identité PWA `/courierRony/` restent stables pour conserver les installations existantes.

## Fonctions

- 13 modèles de courrier, avec 9 profils de démonstration et circuit de validation à sept étapes. Le compte rendu est réservé au secrétariat.
- Référentiel fourni de 113 personnes DANTIC et 4 personnes hors cadre ; organigramme, contacts, grades et historique selon les rôles. Le Directeur peut transférer une affectation et retirer logiquement un agent ; l’historique est conservé, les chefs sont protégés et les profils retirés sont bloqués. Une destination sans circuit représenté conserve le brouillon mais bloque son envoi. Les 9 comptes de test sont distincts de l’annuaire complet.
- Demandes de rapports et réponses, archives de courriers et pièces, recherche, exports CSV et sauvegarde/restauration JSON.
- Paramètres administratifs et propositions de circuits. Ces propositions sont documentaires : elles ne reprogramment pas le moteur de validation.
- Frais de fonctionnement, réservés au Secrétariat, aux supérieurs hiérarchiques et au Directeur : budgets mensuels et dépenses, circuits de validation simulés, CDF et USD séparés, conversion indicative USD ↔ CDF connectée à un fournisseur de taux quotidiens.
- Organisation du bureau : tâches, agenda, notes personnelles et annuaire.
- Décisions et instructions : actions assignées au personnel, échéances et retards, progression, référence justificative et vérification, historique et exports selon le périmètre du profil.
- Matériel et dotations : inventaire, détenteurs et lieux, prêts, retours, transferts, maintenance, incidents, vérification physique et fiche de remise de démonstration, sans accès financier supplémentaire pour les Agents.
- **Le module Absences est retiré de la navigation et de ses anciens onglets**, à la demande de l’utilisateur. Les modèles de congé, de disponibilité et leurs calculs restent présents.

## Présentation

Les actions du personnel ouvrent une fenêtre centrée et accessible, avec focus immédiat, annulation et protection des saisies non enregistrées. La création d’une fiche l’ajoute au répertoire : elle peut ensuite être corrigée par le secrétariat, puis promue, transférée ou retirée par la direction selon les droits existants. Les fiches locales restent distinctes du document PDF de référence ; le retrait conserve l’historique. Une modification distante de la même fiche empêche l’enregistrement d’un formulaire périmé.

La recherche intégrée au menu filtre les seules rubriques autorisées pour le profil, avec accents et synonymes usuels (agenda, budget, matériel…). Elle fonctionne au clavier, dans le menu réduit et sur mobile ; elle conserve les formulaires ouverts et se réinitialise au changement de compte. `Ctrl/Cmd K` garde son rôle de recherche globale des modules et courriers.

Les propositions de circuits sont chargées selon le modèle choisi ; les brouillons de réponses aux demandes de rapports sont repris sans doublon. L’impression de l’organigramme ouvre une vraie vue imprimable du personnel actif. Les saisies des frais et du bureau sont conservées en cas de conflit entre onglets ; une version périmée ou un registre financier corrompu ne peut plus écraser les données existantes.

Interface entièrement revue : navigation latérale rétractable, accès rapide `Ctrl/Cmd K`, tableaux paginés, formulaires repliables, fenêtres de courrier centrées, clavier et focus contenus dans les dialogues. Thèmes graphite et clair adouci, surfaces de verre, chiffres colorés, ligne tricolore et emblème RDC en filigrane sur la connexion. Les barres de défilement horizontales et verticales des pages, tableaux, fenêtres et champs longs suivent les thèmes graphite/carmin, avec un contraste contrôlé et un mode de contraste forcé natif. Le filigrane RDC apparaît dans tous les espaces connectés et les fenêtres, dans les deux thèmes, avec un papier A4 opaque sans filigrane imprimé. Les accents carmin et effets de pression, vague et halo sur les boutons respectent la réduction des mouvements.

Source Sans 3 pour les textes et Plus Jakarta Sans pour les titres sont hébergées localement avec leurs licences SIL OFL et leurs provenances dans `assets/fonts/v9-sources.txt`. L’impression utilise Source Sans 3 Regular/Bold statiques ; les signatures de démonstration gardent une écriture manuscrite. L’emblème est le fichier original fourni par l’utilisateur.

L’**Atlas des services** associe à chaque rattachement reconnu une couleur, un symbole et un code court. Les familles regroupent les divisions ; les bureaux gardent leur propre repère. Le guide filtrable est accessible depuis le profil et les vues de personnel et d’organigramme. Les couleurs ne représentent ni grade, ni autorité, ni permission. Les personnes hors cadre restent distinctes, et un rattachement inconnu est signalé sans inventer de département. Les repères sont repris dans l’annuaire, les décisions et les dotations.

## Références de conception des nouveaux registres

Le registre des décisions reprend le principe action–responsable–échéance–avancement du [suivi d’actions de la Food Standards Agency britannique](https://www.gov.uk/government/publications/actions-arising-board-meeting-18th-june-2025/actions-from-previous-meetings). La référence justificative et la vérification sont des choix de conception de SIGA. Le registre de matériel s’inspire du suivi des lieux, détenteurs et mouvements décrit par le [Service correctionnel du Canada](https://www.canada.ca/fr/service-correctionnel/organisation/lois-reglements-politiques/directives-commissaire/directives-financieres/350-1.html). Ces références étayent les fonctions ; leurs procédures nationales ne sont pas appliquées comme des règles juridiques congolaises.

## Données et limites

Application statique de démonstration. Les noms et rattachements sont ceux du référentiel intégré au fichier fourni ; les opérations, identifiants de connexion, mots de passe, visas, signatures et paiements sont simulés. Ces identifiants ne sont pas des comptes institutionnels. L’emblème ne confère aucune valeur officielle.

Les données restent dans ce navigateur, sans synchronisation ni serveur d’authentification. Ne saisir que des données de démonstration. Pour un usage administratif réel, il faut une API, des autorisations serveur, une base sauvegardée et une solution de signature adaptée.

Les transferts et retraits sont transactionnels : un échec de stockage conserve la saisie, et une modification concurrente ne peut pas être écrasée par un ancien onglet. Les nouvelles fenêtres de transfert/retrait sont protégées lors des mises à jour.

Les registres sont `siga_registry_v1`, `siga_finance_v1`, `siga_office_v1`, `siga_decisions_v1` et `siga_resources_v1`, avec une session `siga_user_v1`. Les données de Palatin restent intactes ; elles ne sont pas fusionnées automatiquement avec les nouvelles identités. Si elles existent, Administration → Sauvegarde propose leur export séparé, y compris les brouillons de l’ancienne version. Les sauvegardes JSON du prototype v8 peuvent être importées dans Administration après validation. Un échec d’écriture ne fait pas avancer le circuit ; les brouillons restent modifiables.

Les dates, durées, références, statuts, acteurs et sauvegardes sont contrôlés. Les lettres enrichies sont nettoyées ; les faux QR de la base ont été remplacés par un suivi local explicitement simulé. Les pièces sont limitées aux PDF, JPEG et PNG de 1,5 Mo ; les aperçus SVG d’exemple proviennent uniquement du générateur local.

## PWA et mises à jour

Le manifeste, les icônes SIGA et le périmètre sont propres à ce projet. Après un premier chargement complet, les ressources restent accessibles hors ligne. L’installation dépend du navigateur ; l’aide à l’installation reste disponible.

Une fenêtre centrale obligatoire apparaît lorsqu’une version est réellement prête. Les saisies sont sauvegardées avant activation puis revérifiées avant rechargement. Courriers, contrôles, formulaires du personnel et de l’administration, pièces en attente, frais, notes, décisions et matériel sont restaurés pour le même compte et le même onglet, sans soumission ni validation automatique. Les mots de passe et PIN sont exclus. En cas d’échec de sauvegarde, la page ne se recharge pas ; un export local est proposé.

Si les nouveaux droits retirent l’accès aux frais à un Agent, son ancienne saisie financière est archivée après vérification d’écriture plutôt que réaffichée. Administration → Sauvegarde permet au Secrétariat et au Directeur d’exporter ces saisies conservées. Les Agents et la Hiérarchie ne peuvent pas lire cet export ; les mises à jour suivantes restent disponibles.

Les caches `courier-rony-*` et l’ID PWA sont conservés pour permettre la mise à jour depuis Palatin. Aucun cache d’une autre application n’est supprimé. Pour chaque livraison, changer `CACHE_NAME` dans `sw.js`.

## Conversion USD / CDF

[ExchangeRate-API](https://www.exchangerate-api.com/docs/free) fournit un taux quotidien indicatif, avec attribution et date visibles. Un taux réel déjà reçu reste utilisable hors ligne avec son statut affiché. Sans taux, aucun cours fictif n’est proposé. Seule une requête fixe de taux est envoyée : ni montant, ni courrier, ni budget ne quitte l’appareil. La conversion ne modifie pas les comptes CDF/USD.

## Développement et publication

Node.js 20 ou ultérieur ; aucune installation de dépendance nécessaire.

```sh
npm run dev
npm run check
npm test
npm run test:contrast
npm run build
```

Le serveur affiche l’adresse locale. `check` vérifie les scripts, ressources et identité PWA ; `test` couvre le moteur SIGA, les registres et la protection des mises à jour ; `build` prépare `dist/`. Les profils de démonstration sont accessibles depuis la connexion.

`test:contrast` nécessite Node.js 22 et Google Chrome/Chromium (`CHROME_PATH` permet un chemin explicite). Il lance un serveur et un navigateur isolés, parcourt les quatre profils, leurs rubriques, onglets et fenêtres, en clair/sombre à 390, 768 et 1440 px. Les taux sont simulés uniquement dans ce test. Le rapport et les captures sont écrits dans `.preview/contrast/`. Les textes, valeurs, placeholders et contenus générés sont contrôlés à 4,5:1 (3:1 pour les grands textes), avec composition des transparences. Les textes hors écran dans les zones défilables restent inspectés. Les fonds impossibles à calculer sont signalés et font échouer le contrôle, au même titre qu’un contraste insuffisant ou un débordement horizontal. Le test des palettes vérifie aussi les paires sémantiques utilisées sur les surfaces et les états.

La CI exécute ce parcours et conserve le rapport. Ces contrôles complètent l’inspection visuelle ; ils ne remplacent pas une revue lorsqu’on ajoute une rubrique ou un nouveau composant graphique. Utiliser les paires `--ink/--surface`, `--mut/--surface` et `--*-text/--*-soft` pour les états, sans fonds clairs inline dans les composants qui changent de thème.

GitHub Pages publie `dist/` depuis GitHub Actions, avec `.nojekyll`, après les tests et le contrôle de contraste. Le job de déploiement dépend du job de vérification : une régression détectée conserve la version publique précédente. La CI lance les vérifications sur les pushes et les pull requests. Le générateur optionnel d’icônes `node scripts/generate-icons.cjs` utilise un Chromium installé (`PALATIN_BROWSER` permet un chemin explicite ; Node.js 22 ou ultérieur pour cet outil seulement).

Les résultats d’opération apparaissent dans une fenêtre centrale, avec état explicite, message et retour au champ concerné après fermeture. Les erreurs restent visibles jusqu’à acquittement ; les succès peuvent se fermer automatiquement après quelques secondes, avec interruption du délai dès une interaction. Les mises à jour obligatoires restent prioritaires. Les animations de clic survivent aux changements d’écran et respectent la préférence de réduction des mouvements. Les frais sont répartis en quatre onglets avec pagination locale, sans recréer les saisies ni modifier les données.
