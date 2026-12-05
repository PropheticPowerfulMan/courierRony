# SIGA · DANTIC

Système intégré de gestion administrative, fondé sur les prototypes v8 et v9, puis enrichi des améliorations de **DANTIC_SIGA_prototype_v13.html** fourni par l’utilisateur. L’intégration v13 ajoute les présences et le pointage ; le moteur existant, les données, le design et les corrections antérieures sont conservés. La provenance et l’empreinte SHA-256 sont consignées dans `prototype-source.json`.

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
- Présences et pointage, réservés au Secrétariat : quatre listes hebdomadaires, corrections, impressions, bordereaux locaux de transmission, réceptions par division et synthèses mensuelles.
- Priorités & échéances : vue paginée des actions et rendez-vous autorisés, recherche, filtres de période et de rubrique, relances conseillées et export CSV. Les registres conservent leurs circuits et leurs droits.
- Guides pratiques : étapes courtes par profil, recherche et accès aux fonctions concernées, avec diagnostic local dans les réglages.
- Formation du personnel : bibliothèque commune à tous les profils, manuel complet de 220 pages en premier, cinq volumes thématiques, recherche et lecteur PDF intégré sur ordinateur, tablette et mobile, téléchargement des originaux.
- Réglages de chaque compte : identité en lecture seule, mot de passe local personnalisé, préférences d’apparence, densité, accueil et mouvements réduits.
- **Le module Absences est retiré de la navigation et de ses anciens onglets**, à la demande de l’utilisateur. Les modèles de congé, de disponibilité et leurs calculs restent présents.

## Présentation

Les actions du personnel ouvrent une fenêtre centrée et accessible, avec focus immédiat, annulation et protection des saisies non enregistrées. La création d’une fiche l’ajoute au répertoire : elle peut ensuite être corrigée par le secrétariat, puis promue, transférée ou retirée par la direction selon les droits existants. Les fiches locales restent distinctes du document PDF de référence ; le retrait conserve l’historique. Une modification distante de la même fiche empêche l’enregistrement d’un formulaire périmé.

La recherche intégrée au menu filtre les seules rubriques autorisées pour le profil, avec accents et synonymes usuels (agenda, budget, matériel…). Elle fonctionne au clavier, dans le menu réduit et sur mobile ; elle conserve les formulaires ouverts et se réinitialise au changement de compte. `Ctrl/Cmd K` garde son rôle de recherche globale des modules et courriers.

Les propositions de circuits sont chargées selon le modèle choisi ; les brouillons de réponses aux demandes de rapports sont repris sans doublon. L’impression de l’organigramme ouvre une vraie vue imprimable du personnel actif. Les saisies des frais et du bureau sont conservées en cas de conflit entre onglets ; une version périmée ou un registre financier corrompu ne peut plus écraser les données existantes.

Interface entièrement revue : navigation latérale rétractable, accès rapide `Ctrl/Cmd K`, tableaux paginés, formulaires repliables, fenêtres de courrier centrées, clavier et focus contenus dans les dialogues. Thèmes graphite et clair adouci, surfaces de verre, chiffres colorés, ligne tricolore et emblème RDC en filigrane sur la connexion. Les barres de défilement horizontales et verticales des pages, tableaux, fenêtres et champs longs suivent les thèmes graphite/carmin, avec un contraste contrôlé et un mode de contraste forcé natif. Le filigrane RDC apparaît dans tous les espaces connectés et les fenêtres, dans les deux thèmes. Les accents carmin et effets de pression, vague et halo sur les boutons respectent la réduction des mouvements.

Les exports produisent un véritable fichier PDF local avec pdfmake, indépendamment de la largeur du téléphone, de la tablette ou de l’ordinateur. La charte commune inclut l’emblème RDC en en-tête et en filigrane discret, Source Sans 3 incorporée, références, marges A4 et pagination. Courriers, comptes rendus, organigrammes, calendriers, feuilles de présence, bilans de pointage et fiches de remise utilisent le même cadre. Le pointage mensuel est découpé en semaines lisibles, avec identités, réceptions et totaux mensuels conservés. Les tableaux répètent leurs en-têtes et les formats larges restent en paysage.

La fenêtre dédiée propose le téléchargement, l’ouverture et l’impression du PDF composé. L’aperçu HTML garde sa largeur documentaire et dispose d’un zoom adapté ; il ne compresse pas les colonnes pour suivre la largeur d’un écran mobile. Le fichier binaire constitue l’export de référence. L’ancienne impression HTML et les boîtes de marge de Chromium restent disponibles en repli ; les en-têtes et QR du PDF sont dessinés dans le fichier et ne dépendent pas de ces options du navigateur. Aucune donnée documentaire n’est envoyée à un service de génération externe.

Les pièces déjà déposées gardent leurs octets d’origine. Leur fenêtre propose aussi **Ouvrir le document** et **Télécharger l’original**, pour utiliser le lecteur de l’appareil quand l’aperçu intégré est incomplet. Les droits sont revérifiés après la préparation du fichier.

Source Sans 3 pour les textes et Plus Jakarta Sans pour les titres sont hébergées localement avec leurs licences SIL OFL et leurs provenances dans `assets/fonts/v9-sources.txt`. L’impression utilise Source Sans 3 Regular/Bold statiques ; les signatures et zones de visa de démonstration restent explicitement identifiées. L’emblème est le fichier original fourni par l’utilisateur.

## Identifiants et QR des documents hors courriers

Les éditions de listes de présence, jeux de listes, bilans de pointage, organigrammes, calendriers et fiches de remise reçoivent un sceau technique. Les courriers et lettres restent exclus de ce nouveau mécanisme ; leur circuit et leur suivi existants sont conservés.

Chaque édition reçoit un UUIDv4, suivant le format de la [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562.html), et sa représentation numérique `2.25.<UUID converti en entier décimal>` selon l’usage des UUID dans les OID décrit par [ITU-T X.667](https://www.itu.int/rec/T-REC-X.667). Ces identifiants ne constituent ni un agrément ni une certification par ces organismes.

Le sceau associe le type du document, son UUID/OID, une date déclarée par l’appareil, une empreinte SHA-256 et la clé publique de l’appareil. La signature utilise ECDSA P-256 et SHA-256 via WebCrypto. L’empreinte porte sur une représentation canonique de l’édition SIGA — type, titre, référence, orientation et corps HTML — et non sur les octets du fichier PDF produit par le navigateur. Une modification de ce contenu canonique peut être contrôlée avec `verifyDocument` ; scanner le QR ne compare pas, à lui seul, le texte visible du PDF.

La clé privée est conservée localement dans IndexedDB, sous l’identité propre à ce projet `courier-rony-siga-document-seal-v1`, et n’est pas incluse dans le QR ni dans les exports JSON métier. La clé publique est embarquée dans le jeton : la vérification ne consulte aucune clé privée. Cette clé est autodéclarée par l’appareil et n’est pas certifiée par une autorité. Une signature mathématiquement cohérente n’établit donc pas l’identité institutionnelle de l’émetteur et ne remplace pas une signature institutionnelle. Une anomalie d’horloge future est signalée distinctement de la validité cryptographique ; la date n’est pas un horodatage tiers.

Le QR contient une URL de [vérification publique SIGA](https://propheticpowerfulman.github.io/courierRony/verify.html) avec un jeton dans le fragment `#s=…`. Ce jeton compact ne contient ni nom, ni matricule, ni contenu du document. La page fonctionne sans connexion à un compte, n’envoie pas le jeton à un serveur, ne permet aucun téléversement et affiche « Sceau technique cohérent » lorsque la signature et les métadonnées correspondent. Son empreinte de clé est affichée pour une comparaison indépendante. La page et son lecteur sont inclus dans le cache PWA après un chargement complet de SIGA.

La génération QR locale utilise la version 1.8.0 de la bibliothèque de Project Nayuki, sous licence MIT, sans requête à un générateur externe. L’URL source exacte, l’empreinte SHA-256 et la licence conservée sont documentées dans [assets/vendor/NOTICE.md](assets/vendor/NOTICE.md).

## Atlas des services

L’**Atlas des services** associe à chaque rattachement reconnu une couleur, un symbole et un code court. Les familles regroupent les divisions ; les bureaux gardent leur propre repère. Le guide filtrable est accessible depuis le profil et les vues de personnel et d’organigramme. Les couleurs ne représentent ni grade, ni autorité, ni permission. Les personnes hors cadre restent distinctes, et un rattachement inconnu est signalé sans inventer de département. Les repères sont repris dans l’annuaire, les décisions et les dotations.

## Références de conception des nouveaux registres

Le registre des décisions reprend le principe action–responsable–échéance–avancement du [suivi d’actions de la Food Standards Agency britannique](https://www.gov.uk/government/publications/actions-arising-board-meeting-18th-june-2025/actions-from-previous-meetings). La référence justificative et la vérification sont des choix de conception de SIGA. Le registre de matériel s’inspire du suivi des lieux, détenteurs et mouvements décrit par le [Service correctionnel du Canada](https://www.canada.ca/fr/service-correctionnel/organisation/lois-reglements-politiques/directives-commissaire/directives-financieres/350-1.html). Ces références étayent les fonctions ; leurs procédures nationales ne sont pas appliquées comme des règles juridiques congolaises.

## Comptes et réglages personnels

Le bouton **Réglages** est présent dans chaque espace connecté et dans le profil du menu. Son organisation reprend les cartes de compte et le vérificateur visuel de la référence KCS Nexus AI fournie dans l’espace local, en conservant l’identité graphique SIGA. Les quatre rubriques sont Compte, Sécurité, Préférences et Aide. L’identité officielle n’est pas modifiée depuis ces réglages.

Le changement de mot de passe exige le secret actuel, le nouveau et sa confirmation. Le vérificateur local accepte 15 à 128 caractères Unicode normalisés en NFC, les espaces, le collage et les gestionnaires de mots de passe ; il rejette des valeurs courantes ou prévisibles. Les critères visibles demandent aussi une majuscule, une minuscule, un chiffre et un caractère spécial (ponctuation ou symbole). Un espace ne remplace pas ce dernier. Les mots de passe personnalisés déjà enregistrés restent utilisables ; les nouvelles règles s’appliquent au changement.

Les indicateurs expliquent la conformité aux règles locales, sans prétendre mesurer une entropie exacte ni consulter un registre exhaustif de fuites. La longueur, Unicode/NFC et l’ergonomie reprennent des principes de [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) ; les quatre classes obligatoires sont un choix local demandé pour rapprocher SIGA de KCS Nexus AI, distinct de la politique de composition recommandée par NIST. Le stockage s’appuie sur le [guide OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

Un vérificateur PBKDF2-HMAC-SHA256 à 600 000 itérations et sel aléatoire est conservé pour chaque mot de passe personnalisé. Les secrets personnalisés ne sont stockés ni en clair ni dans les exports métier. Les identifiants et mots de passe initiaux des neuf profils restent des exemples publics ; après personnalisation, leur ancien mot de passe et le bouton de remplissage démo ne permettent plus la connexion à ce compte sur cet appareil.

Les vérificateurs initiaux de démonstration sont figés dans `account-seeds.js` : le chargement et le build ne les régénèrent pas. Toute évolution du catalogue de comptes doit prévoir sa migration, sans remplacer les secrets personnalisés existants.

Les tentatives répétées sont temporairement limitées. La session est propre à l’onglet, limitée à douze heures et liée à la version du vérificateur ; un changement de mot de passe invalide les anciennes sessions des autres onglets. Les échecs de stockage et les modifications concurrentes sont contrôlés. Une ancienne session fondée uniquement sur l’identifiant doit se reconnecter ; ses brouillons de travail restent conservés pour le même compte.

Le thème (clair, sombre ou système), la densité, la rubrique d’accueil et la réduction des mouvements sont enregistrés par compte. Les champs de mot de passe sont effacés à la fermeture, à la déconnexion et lorsqu’une mise à jour est prête. Ils restent exclus de la reprise même après leur affichage en texte. Seules les préférences non sensibles peuvent être reprises ; une mise à jour attend la fin d’une vérification du compte en cours.

Ces protections restent **locales à une application de démonstration**. Elles ne constituent ni une authentification serveur, ni un chiffrement des registres, ni une certification de conformité. Une personne contrôlant le navigateur ou les fichiers du site peut modifier leur fonctionnement ; un usage institutionnel nécessite toujours un serveur, ses autorisations et sa politique de sécurité.

## Raccourcis et formation

L’aide clavier est accessible dans la barre supérieure, avec `F1` ou `Ctrl/Cmd + /`. `Ctrl/Cmd + S` enregistre le formulaire actif lorsqu’un enregistrement explicite est disponible. Les transmissions, visas, paiements, retraits et autres opérations de validation gardent leurs commandes dédiées. `Ctrl/Cmd + K` ouvre la recherche globale ; `Ctrl/Cmd + F` et `Ctrl/Cmd + P` utilisent la recherche et le document du contexte lorsque celui-ci le permet. Les commandes natives de sélection, copie, collage, annulation et mise en forme restent disponibles. L’aide indique les formats d’export réellement proposés par la rubrique pour `Ctrl/Cmd + Maj + S`.

Le [guide technique PDF](assets/docs/SIGA-guide-autonomie.pdf), proposé dans **Guides pratiques**, explique l’architecture, la séparation du prototype en modules, les exercices de modification et le parcours de tests puis de publication. Sa [source éditable](docs/guide-SIGA-autonomie.md) accompagne le projet. Il reste distinct des manuels d’utilisation destinés au personnel.

## Formation du personnel

Chaque tableau de bord dispose de son bouton **Formation du personnel · Manuels & parcours**, identifiable dans une rubrique dédiée du menu. Un accès est aussi proposé sur l’accueil, dans les guides, l’aide des raccourcis et l’assistance des réglages. La recherche du menu et `Ctrl + K` permettent de retrouver cet espace. Le raccourci PWA ouvre directement `?source=courier-rony-shortcut&section=training` après connexion.

**Commencer ici : Manuel d’utilisation complet** est le document de référence. Les cinq volumes sont des découpes thématiques du même manuel, pour retrouver rapidement un sujet :

| Document | Contenu | Pages |
| --- | --- | ---: |
| Manuel complet | Ensemble des 100 procédures et 128 captures 4K | 220 |
| Volume 1 | Prise en main et rédaction des courriers | 62 |
| Volume 2 | Circuit, pièces, rapports et personnel | 49 |
| Volume 3 | Frais et organisation du bureau | 48 |
| Volume 4 | Décisions, matériel et présences | 46 |
| Volume 5 | Administration, compte, PWA, PDF et aide | 50 |

Le lecteur affiche une page à la fois dans le tableau de bord : pagination, zoom, sommaire et accès au fichier original. Les fichiers PDF approuvés du 4 décembre 2026 sont conservés sans recomposition ni modification des octets ; leurs tailles et empreintes SHA-256 sont vérifiées par `npm run check` à partir du catalogue `assets/docs/training/catalog.json`. L’accès à la documentation ne modifie aucun droit sur les registres métier.

`npm run test:training` ouvre un navigateur jetable pour contrôler les cinq profils représentatifs (Agent, Secrétariat, Chef de bureau, Chef de division et Directeur), les formats ordinateur/tablette/mobile en clair et sombre, la lecture des vrais PDF, leurs liens internes, le téléchargement, les erreurs réseau et le retour hors ligne. La CI exécute ce parcours avant toute publication ; le rapport et quelques captures sont conservés dans l’artefact `siga-formation`.

Le catalogue et ses couvertures sont légers. Les **175 Mo de PDF ne sont jamais précachés par le service worker** et aucun manuel n’est demandé à l’ouverture de la bibliothèque : la lecture ou le téléchargement doit être choisi. Une connexion est nécessaire pour charger un document qui n’est pas disponible dans le navigateur ; le téléchargement volontaire permet de conserver son fichier sur l’appareil. Le lecteur utilise la distribution officielle locale PDF.js sous Apache-2.0, documentée dans [la notice des dépendances](assets/vendor/NOTICE.md), sans CDN d’exécution. Les requêtes PDF restent hors du service worker pour préserver les transferts HTTP par plages lorsque l’hébergeur les propose.

## Données et limites

Le registre de présence comporte les 115 entrées intégrées au prototype v13 fourni : Documentation 33, Applications 36, Réseaux 34 et Secrétariat 12. Il reste distinct du répertoire Personnel de 113 entrées. Les numéros sources sont conservés, y compris l’absence du numéro 22 dans Applications ; aucune identité ni aucun compte n’est inventé. Le document PDF cité par le prototype n’ayant pas été fourni avec cette version, ces listes sont présentées comme des données du prototype, à vérifier sur la source institutionnelle.

La réception est enregistrée pour la semaine et la division sélectionnées. La réception réelle s’ouvre le vendredi à 16 h, heure de Kinshasa ; la simulation porte explicitement la mention DÉMO. Seules les journées ouvrables des listes reçues sont éligibles au pointage : une semaine non reçue reste en attente. Après réception, une case non cochée est comptée comme absence selon le fonctionnement du prototype. Les jours de congé saisis sont informatifs et ne réduisent pas automatiquement les absences. Les bordereaux sont des traces locales ; ils n’envoient aucun message.

Application statique de démonstration. Les noms et rattachements sont ceux du référentiel intégré au fichier fourni ; les opérations, identifiants de connexion, mots de passe, visas, signatures et paiements sont simulés. Ces identifiants ne sont pas des comptes institutionnels. L’emblème ne confère aucune valeur officielle.

Les données restent dans ce navigateur, sans synchronisation ni serveur d’authentification. Ne saisir que des données de démonstration. Pour un usage administratif réel, il faut une API, des autorisations serveur, une base sauvegardée et une solution de signature adaptée.

Les transferts et retraits sont transactionnels : un échec de stockage conserve la saisie, et une modification concurrente ne peut pas être écrasée par un ancien onglet. Les nouvelles fenêtres de transfert/retrait sont protégées lors des mises à jour.

Les registres sont `siga_registry_v1`, `siga_finance_v1`, `siga_office_v1`, `siga_decisions_v1`, `siga_resources_v1` et `siga_attendance_v1`. Les réglages et vérificateurs locaux sont séparés dans `courier-rony:siga-account-auth:v1`, avec la session d’onglet `courier-rony:siga-account-session:v1`. Aucun nouveau registre métier n’est créé par la vue Priorités. Le registre de présence reste distinct des autres registres. Les données de Palatin restent intactes ; Administration → Sauvegarde propose leur export séparé si elles existent. Les sauvegardes JSON du prototype v8 peuvent être importées après validation. Un échec d’écriture ne fait pas avancer le circuit ; les brouillons restent modifiables.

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
