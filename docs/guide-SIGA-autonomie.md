<!-- guide-version: 3.7.0 -->
<!-- guide-date: 4 décembre 2026 -->
<!-- page: Couverture -->
# SIGA
## Comprendre, modifier, vérifier et publier

Guide d’autonomie pour faire évoluer une application administrative, du prototype HTML au projet structuré.

**Édition de formation · version 3.7.0 · 4 décembre 2026**

Ce manuel s’adresse à une personne qui sait utiliser un ordinateur et souhaite apprendre à modifier son propre projet, sans devoir tout reconstruire. Les exemples partent des vrais fichiers de SIGA et emploient des données fictives.

::: focus
Votre objectif : savoir où intervenir, effectuer une petite modification, vérifier son résultat et la publier avec confiance.
:::

**Projet étudié** : PropheticPowerfulMan/courierRony, publié sur GitHub Pages. Le nom du logiciel est SIGA ; le chemin historique `/courierRony/` conserve les installations PWA existantes.

**Emplacement de travail constaté** : `C:/Users/user/Documents/Courier Rony/courierRony`.

L’emblème RDC fourni sert à l’identité visuelle. Ce document est pédagogique : il ne constitue ni un acte officiel ni une certification institutionnelle.

<!-- page: Sommaire et méthode -->
# Votre parcours dans ce manuel

::: toc

## Comment apprendre efficacement

Lisez d’abord les pages 3 à 8 pour comprendre le projet et le lancer. Choisissez ensuite le chapitre correspondant à votre besoin. Terminez chaque changement par les vérifications des pages 21 et 22. Les annexes des pages 26 et 27 expliquent les outils du manuel et proposent un exercice entièrement exécutable.

- **Observer** : reproduire le problème dans l’application.
- **Localiser** : retrouver le fichier qui produit l’écran ou l’action.
- **Modifier** : changer une chose à la fois, sur une branche Git.
- **Vérifier** : essayer le résultat et contrôler les cas interdits.
- **Publier** : laisser les vérifications GitHub réussir avant de conclure.

Les encadrés « À essayer » sont des exercices sur une copie ou un profil de démonstration. Les extraits sont volontairement courts. Un bloc intitulé « exemple pédagogique » n’est pas une fonction déjà présente dans SIGA.

<!-- page: L’évolution réelle du projet -->
# 01 · Du prototype à SIGA

Un prototype HTML peut réunir dans un seul fichier la structure de la page, ses couleurs et son comportement. C’est pratique pour expérimenter. Quand les écrans et les règles augmentent, séparer leurs responsabilités permet de corriger un élément sans toucher à tout le reste.

## Ce que l’historique permet d’affirmer

| Repère Git | Changement observé |
| --- | --- |
| `7771756` | Refonte de Courier Rony et de ses parcours administratifs. |
| `2a41bb9` | Palatin : thème sombre, PWA dédiée et frais du bureau. |
| `32133eb` | Reconstruction sous le nom SIGA à partir du prototype v8. |
| `0885ac2` | Intégration v9 : actions du personnel et restrictions financières. |
| `99c75d2` | Améliorations v13 : présences, pointage et documents avec sceaux. |
| `5f1102e` | Réglages personnels, priorités et PDF indépendants des appareils. |

Ces repères décrivent les commits du dépôt, pas une extraction automatique universelle. La version 3.7.0 ajoute notamment l’aide clavier et approfondit le vérificateur de mot de passe.

`prototype-source.json` consigne le nom du prototype v13 fourni, sa taille, son SHA-256 et les versions précédentes. Il sert à retrouver la provenance ; ce fichier n’exécute pas le prototype.

::: focus
Intégrer une amélioration ne signifie pas remplacer toute l’application. Les ajouts de présence ont été isolés pour conserver les corrections, les dialogues et les données déjà construits.
:::

## À essayer

Dans le terminal du projet, lancez `git log --oneline -12`. Choisissez un commit et consultez `git show --stat 5f1102e` : vous obtenez la liste des fichiers touchés, sans modifier votre travail.

<!-- page: Chaque dossier a une fonction -->
# 02 · La carte des dossiers

La racine est le dossier qui contient `package.json` et `index.html`. Les chemins courts de ce manuel sont relatifs à cette racine.

| Dossier | À quoi il sert ; quand l’ouvrir |
| --- | --- |
| `assets/` | Ressources exécutées ou affichées par le navigateur : JavaScript, CSS, emblème, PDF du guide. |
| `assets/fonts/` | Polices locales, licences et provenance. Évite de dépendre d’un serveur de polices. |
| `assets/icons/` | Icônes SIGA/RDC pour la PWA et les écrans d’accueil. |
| `assets/vendor/` | Bibliothèques tierces figées, licences et empreintes. Ne pas les retoucher comme du code métier. |
| `assets/docs/` | Version PDF publique de ce manuel. Le build copie ce dossier avec les autres assets. |
| `scripts/` | Outils exécutés par Node.js pour servir, contrôler, construire et vérifier le projet. |
| `scripts/lib/` | Fonctions partagées et scénarios utilisés par le contrôle de contraste. |
| `scripts/documentation/` | Générateur et vérificateur reproductibles de ce manuel ; outils Python distincts de l’application. |
| `tests/` | Tests automatisés `.test.cjs` : règles, droits, sauvegardes et comportements. |
| `docs/` | Source Markdown du guide et métadonnées de son édition. Ce n’est pas un écran métier. |
| `.github/workflows/` | Recette GitHub Actions : vérifier puis déployer sur Pages. |
| `.git/` | Historique et références Git. Utiliser les commandes Git, sans éditer ce dossier à la main. |
| `dist/` | Copie publiable produite par `npm run build`. Régénérée : ne pas y corriger les sources. |
| `.preview/` | Rapports et captures de contrôle locaux ; ignorés par Git. |

`node_modules/` et `test-results/` sont également ignorés. Ils peuvent exister localement, mais ne sont pas nécessaires au fonctionnement courant de SIGA. Le dossier `livrables/`, à côté du dépôt, reçoit une copie du PDF remis à l’utilisateur.

<!-- page: Les fichiers à connaître -->
# 03 · Votre mini-index des sources

| Besoin | Fichiers à examiner en premier |
| --- | --- |
| Page, ordre de chargement | `index.html`, puis `siga-bootstrap.js`. |
| Courriers, référentiel et circuit | `siga-core.js`, complété par `siga-shell.js` et `correspondence.js`. |
| Menu, routes, recherche | `siga-shell.js`, `navigation.js`, `siga-tables.js`. |
| Identité graphique | `siga-design.css`, `siga-base.css`, `typography.css`, `siga-fonts.css`. |
| Filigrane, mouvements, défilement | `siga-watermark.css`, `siga-motion.css`, `siga-scrollbars.css`. |
| Dialogues et retours d’action | `siga-focus.js/.css`, `feedback.js/.css`, `experience.js`. |
| Personnel et repères administratifs | `personnel.js/.css`, `branches.js/.css`, moteur dans `siga-core.js`. |
| Frais et conversion | `finance.js/.css`, `currency.js/.css`. |
| Bureau, décisions, dotations | `office.js/.css`, `decisions.js/.css`, `resources.js/.css`. |
| Présences et pointage | `attendance-roster.js`, `attendance-model.js`, `attendance.js/.css`. |
| Compte et session | `account-seeds.js`, `account-auth.js`, `account-bridge.js`, `account.js/.css`. |
| Aide, priorités, clavier | `workspace-hub.js/.css`, `keyboard.js/.css`. |
| Documents et sceaux | `print-kit.js`, `print-content.js`, `print-pdf.js`, `print-pdf-worker.js`, `document-seal.js`. |
| Vérification publique | `verify.html`, `verify.js/.css`. |
| Installation et reprise | `manifest.webmanifest`, `sw.js`, `pwa.js`, `recovery.js`, `siga-recovery.js`, `offline.html`. |

Sauf indication contraire, les noms JavaScript et CSS du tableau sont dans `assets/`. `theme-init.js` applique l’apparence tôt pour éviter un éclair de thème incorrect. `siga-print.css` et `print-documents.css` règlent les vues documentaires et le repli d’impression HTML.

À la racine, `README.md` décrit le projet, `package.json` ses commandes, `.gitignore` les sorties exclues et `.nojekyll` la publication statique.

<!-- page: Architecture et trajet d’une action -->
# 04 · Qui fait quoi ?

::: architecture

`index.html` charge les scripts dans un ordre explicite. Il n’y a actuellement ni framework compilé, ni API métier, ni base distante. Les modules échangent par des fonctions partagées et des services exposés sur `window`.

## Exemple réel : corriger une fiche de présence

::: action

1. Le bouton de la liste indique une action et l’identifiant de la personne.
2. `attendance.js` ouvre le dialogue centré et recueille la saisie.
3. `attendance-model.js` vérifie le profil actif, les champs et la révision du registre.
4. Le stockage local est écrit puis contrôlé. Un conflit ou une erreur conserve la saisie.
5. L’interface se rafraîchit et le résultat est annoncé. Une impression passe ensuite par le service PDF commun.

::: focus
Un bouton visible n’est pas une autorisation. L’action doit aussi être autorisée au moment où le modèle lit, modifie ou exporte les données.
:::

Les retours de formulaire et la protection PWA relèvent d’autres services communs. Cela évite à chaque module de réinventer ses propres fenêtres et sa propre reprise.

<!-- page: Installer et démarrer sans risque -->
# 05 · Votre premier lancement local

## Préparer l’environnement

Installez Git, un éditeur comme Visual Studio Code et Node.js 22 ou ultérieur pour utiliser aussi les outils navigateur. L’application et ses tests courants n’exigent pas `npm install` : les ressources utilisées sont déjà présentes dans le dépôt.

Si vous possédez déjà la copie de travail indiquée en couverture, ouvrez ce dossier. Pour une copie neuve, utilisez un autre dossier afin d’éviter un dépôt imbriqué.

```powershell
git clone https://github.com/PropheticPowerfulMan/courierRony.git
cd courierRony
node --version
npm run dev
```

Le serveur annonce `http://127.0.0.1:4174/courierRony/`. Gardez le terminal ouvert et visitez cette adresse. Utilisez les profils de démonstration proposés par la page de connexion.

## Comprendre ce que vous voyez

`scripts/serve.cjs` sert les fichiers sans les transformer. Un changement de source est visible après actualisation, sous réserve du cache PWA. Le site `file://` obtenu en double-cliquant sur `index.html` n’est pas le parcours de développement recommandé : certaines API exigent un contexte sûr.

Pour arrêter le serveur, revenez dans son terminal et tapez `Ctrl+C`. Si le port est déjà occupé, employez `node scripts/serve.cjs 4175`, puis ouvrez le port 4175 annoncé. Si PowerShell bloque `npm.ps1`, utilisez `npm.cmd run dev` et les mêmes commandes avec `npm.cmd`, sans changer la politique de sécurité globale.

::: focus
Les données de localhost, celles de GitHub Pages et celles d’un autre navigateur sont distinctes. Un changement de source ne synchronise pas leurs registres.
:::

<!-- page: Une méthode de modification autonome -->
# 06 · Une demande, un changement vérifiable

Prenons une demande : « La carte de mon bureau manque de contraste en mode clair. » Avant de coder, formulez un résultat observable : texte lisible en clair et sombre, sans débordement à 390 px et sans modifier les droits.

## Le cycle en sept étapes

1. Vérifiez votre situation avec `git status`. Conservez tout travail déjà présent ; ne le réinitialisez pas à l’aveugle.
2. Créez une branche : `git switch -c amelioration/carte-bureau`.
3. Reproduisez le défaut. Notez le rôle, la rubrique, le thème et la largeur concernés.
4. Inspectez l’élément dans les outils du navigateur. Retrouvez sa classe avec `rg "nom-de-classe" assets` ou la recherche globale de l’éditeur.
5. Modifiez le composant propriétaire et ses variables de thème. Évitez une règle globale qui toucherait toutes les cartes.
6. Contrôlez l’écran et les tests utiles, puis examinez `git diff` : seules les lignes attendues doivent changer.
7. Faites un commit descriptif après vérification, puis suivez la publication de la page 22.

## Lire une erreur utilement

Un message « fonction non définie » suggère une dépendance ou un ordre de scripts. Une erreur de stockage demande de préserver la saisie. Un test de droit en échec demande de corriger la règle, même si le bouton semble bien caché.

::: focus
Ne masquez pas un problème avec un `catch` vide, une réinitialisation du registre ou la suppression du test. Cherchez d’abord la condition qui déclenche l’échec.
:::

L’objectif n’est pas d’éditer le plus de fichiers possible : il est de relier chaque changement à une demande et à une preuve.

<!-- page: Changer le design avec cohérence -->
# 07 · Couleurs, police et effets

## Partir des variables existantes

`siga-design.css` définit les couleurs sémantiques en clair et sous `html[data-theme="dark"]`. Une variable dit à quoi sert une couleur : `--ink` pour le texte, `--surface` pour une surface, `--danger-text` sur `--danger-soft` pour un état d’erreur.

```css
/* Exemple pédagogique : une carte de votre module. */
.mon-module-carte {
  color: var(--ink);
  background: var(--surface-raised);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}
```

Un fond blanc écrit directement dans un composant peut rendre le texte clair illisible en mode sombre. Une transparence de verre doit également rester lisible sur ce qui se trouve derrière.

## Procédure concrète

1. Cherchez la règle et sa position dans la cascade CSS.
2. Réutilisez les paires texte/surface de la charte.
3. Préservez la ligne RDC et le filigrane, avec une opacité discrète.
4. Contrôlez normal, survol, pression, focus et désactivation.
5. Testez les deux thèmes et les mouvements réduits.

Les textes emploient Source Sans 3 et les titres Plus Jakarta Sans, déclarées dans `siga-fonts.css` et `typography.css`. Une autre police nécessite ses fichiers, sa licence, ses déclarations, le cache PWA et une inspection des accents.

Les effets communs se trouvent dans `siga-motion.css`, `experience.js` et `feedback.js`. Conservez l’indicateur de focus clavier. Une animation confirme une interaction ; elle ne doit pas masquer le résultat ou retarder l’action.

<!-- page: Responsive sans informations perdues -->
# 08 · Téléphone, tablette et ordinateur

« Responsive » signifie adapter l’organisation au lieu d’écraser toute la page à la largeur du téléphone. Une colonne de formulaire peut passer sous une autre ; un tableau peut garder sa largeur dans une zone défilable identifiée.

## Votre protocole minimal

| Format d’essai | Ce que vous cherchez |
| --- | --- |
| 390 px | Menu mobile, clavier, labels, boutons accessibles, dialogue entièrement utilisable. |
| 768 px | Tablette portrait : cartes et barre d’outils sans chevauchement. |
| 1440 px | Usage bureau : informations regroupées sans zones vides excessives. |

```css
/* Exemple pédagogique, à adapter au composant. */
.mes-cartes { display: grid; grid-template-columns: 1fr 1fr; }
@media (max-width: 700px) {
  .mes-cartes { grid-template-columns: 1fr; }
}
```

## Réduire le défilement intelligemment

Utilisez recherche, filtres, pagination, onglets et sections repliables. Gardez le total et les critères visibles pour expliquer pourquoi une information ne figure pas sur la page courante. Ne cachez jamais une donnée nécessaire pour la faire « rentrer ».

Les barres de défilement sont harmonisées dans `siga-scrollbars.css`. Préservez leur usage au clavier, le contraste forcé et une largeur praticable ; une barre presque invisible est difficile à découvrir.

::: focus
Un aperçu documentaire et un écran métier n’ont pas les mêmes contraintes. Le PDF reste A4 fixe ; le téléphone offre le zoom et le défilement de sa vue, sans réduire les colonnes du fichier.
:::

<!-- page: Boutons, fenêtres et clavier -->
# 09 · Une action compréhensible

Un bouton doit produire une action, annoncer un résultat et conserver une issue claire en cas d’erreur. Les dialogues centrés doivent avoir un titre, un bouton de fermeture et un retour de focus cohérent.

## Les raccourcis SIGA 3.7

| Windows / Linux | Sur Mac | Effet et limite |
| --- | --- | --- |
| `Ctrl+S` | `Cmd+S` | Enregistrer le formulaire explicite ou le brouillon actif ; jamais transmettre, viser ou payer. |
| `Ctrl+F` | `Cmd+F` | Chercher dans la rubrique si un champ adapté existe ; sinon recherche du navigateur. |
| `Ctrl+K` | `Cmd+K` | Recherche globale des modules et courriers autorisés. |
| `Ctrl+P` | `Cmd+P` | Document du contexte ou choix explicite entre ses éditions ; commande native si aucun document n’est proposé. |
| `F1` ou `Ctrl+/` | `F1` ou `Cmd+/` | Ouvrir l’aide des raccourcis. |
| `Ctrl+Maj+S` | `Cmd+Maj+S` | Aide à l’export ; aucun export arbitraire. |
| `Échap` | `Échap` | Fermer la fenêtre active annulable, avec protection de sa saisie. |

`keyboard.js/.css` porte cette aide et l’aiguillage contextuel. Le navigateur ou le système peut réserver une combinaison, notamment les touches de fonction sur Mac. L’aide visible reste disponible sans raccourci.

Dans l’éditeur de courrier, Enregistrer actualise le même brouillon et garde la fenêtre ouverte. Dans les Réglages, il applique la validation normale de l’onglet Sécurité ou Préférences. L’aide d’export propose les vrais boutons PDF, CSV ou JSON disponibles selon le contexte et les droits.

L’impression est bloquée dans les fenêtres Compte, PIN, résultat et mise à jour, même si un mot de passe a été révélé. Transfert, retrait, grade, réception, transmission et vérification gardent leurs boutons explicites.

Les sélections, copier/coller, annuler/rétablir et mises en forme usuelles restent natives. `Ctrl+N` ouvre une nouvelle fenêtre du navigateur. Aucun raccourci ne remplace une confirmation de suppression ou de validation.

Pour vérifier un nouveau bouton, essayez clic, touche Entrée/Espace, double activation rapide, erreur de saisie et Échap après modification. Réutilisez les retours centraux de SIGA et les garde-fous de formulaire.

<!-- page: Ajouter un module sans tout coupler -->
# 10 · Construire une petite rubrique

Commencez par une fonction utile et étroite. Exemple pédagogique : une checklist personnelle de préparation de réunion. Avant de créer un registre, vérifiez si les tâches du bureau ou les décisions répondent déjà au besoin.

## Reprendre un contrat existant

Les modules de service, comme `SigaDecisions`, exposent des opérations de vue et de protection. Examinez l’export de `decisions.js` plutôt que d’en copier aveuglément toute l’interface.

```javascript
// Schéma pédagogique, pas un module livré tel quel.
window.MonModule = {
  render, afterRender, close, hasUnsaved,
  captureDraft, restoreDraft
};
```

1. Écrivez les champs, états et droits attendus sur une page.
2. Isolez le modèle : valider, autoriser, lire et enregistrer.
3. Créez la vue avec des textes et classes propres au module.
4. Ajoutez le nom, l’icône, les mots de recherche et la route dans `siga-shell.js`. Reliez son service ou son rendu selon le modèle choisi.
5. Chargez ses fichiers dans `index.html` avant l’initialisation, puis ajoutez les ressources nécessaires à `sw.js`.
6. Si le module conserve une saisie, raccordez sa capture/reprise à `recovery.js` et aux changements de rubrique.
7. Ajoutez les tests de droits, de champs invalides, de conflit et de reprise. Documentez la fonction dans le README.

::: focus
Une rubrique de synthèse n’a pas forcément besoin d’un registre. « Priorités & échéances » lit les registres autorisés existants sans créer une deuxième copie de leurs actions.
:::

<!-- page: Les droits à plusieurs niveaux -->
# 11 · Contrôler qui peut agir

SIGA distingue notamment les codes `agent`, `sec`, `hier` et `dir`. Une permission dépend aussi de l’état du compte, de son rattachement et du document. « Hiérarchie » n’accorde pas un accès universel.

| Cas observé | Principe à conserver |
| --- | --- |
| Frais de fonctionnement | Secrétariat, Hiérarchie et Directeur ; pas les Agents. |
| Présences et pointage | Secrétariat uniquement, y compris lecture et impression. |
| Personnel | Lecture et modification selon le rôle ; transferts/retraits réservés à la Direction. |
| Compte | Réglages personnels ; identité officielle non modifiable depuis ce panneau. |
| Courriers | Filtrage par auteur, circuit et acteur attendu. |

## Les quatre contrôles à relire

1. **Menu** : `sigaAvailableModules()` ne propose que les rubriques permises.
2. **Navigation** : `sigaNavigate()` refuse une route interdite même si l’URL la demande.
3. **Modèle** : chaque lecture, mutation et export revérifie l’utilisateur actif et son périmètre.
4. **Reprise** : une ancienne saisie ne doit pas réintroduire des données interdites après un changement de droits.

Pour tester, essayez la même opération avec les quatre profils. Testez aussi l’appel du service ou la restauration d’un brouillon interdit : cacher le menu ne suffit pas.

Ces contrôles sont utiles à la démonstration et à sa cohérence. Dans une application statique, ils restent exécutés par le navigateur de l’utilisateur. Un déploiement institutionnel exige des autorisations côté serveur, une base administrée et une authentification adaptée.

<!-- page: Données, sauvegardes et migrations -->
# 12 · Faire évoluer sans effacer

`localStorage` conserve des chaînes dans le navigateur. SIGA y stocke des objets JSON validés. `sessionStorage` conserve la session de l’onglet. IndexedDB conserve notamment la clé technique locale des sceaux.

| Registre métier | Usage |
| --- | --- |
| `siga_registry_v1` | Courriers et données du moteur SIGA. |
| `siga_finance_v1` | Budgets et dépenses. |
| `siga_office_v1` | Tâches, agenda et notes. |
| `siga_decisions_v1` | Instructions et suivi d’actions. |
| `siga_resources_v1` | Matériel et mouvements. |
| `siga_attendance_v1` | Réceptions, corrections et pointage. |

## Ajouter un champ correctement

Exemple pédagogique : une note courte optionnelle sur une fiche. Acceptez d’abord les anciennes fiches sans ce champ. Affichez une valeur vide par défaut ; à l’enregistrement, validez le type et la longueur. Ne remplacez pas le registre complet par les données initiales pour « réparer » ce manque.

Avant une migration, exportez les données de démonstration et testez une copie : ancien format, format courant, objet invalide et stockage indisponible. Une migration doit être explicite, conserver les identifiants et ne pas tourner en boucle à chaque chargement.

SIGA compare aussi l’état lu avec celui encore présent avant d’écrire. Si un autre onglet a modifié la même donnée, le formulaire périmé doit être arrêté avec un message ; sa saisie reste accessible.

::: focus
Une sauvegarde métier n’est pas une sauvegarde des mots de passe ou de la clé privée des sceaux. Effacer les données du navigateur peut perdre des registres et une identité technique locale.
:::

<!-- page: Comptes et mots de passe -->
# 13 · Des réglages personnels maîtrisés

`account.js` dessine les onglets Compte, Sécurité, Préférences et Aide. `account-auth.js` contrôle les mots de passe et la session ; `account-bridge.js` les relie au moteur. `account-seeds.js` contient les vérificateurs initiaux de démonstration figés.

## Ce que vérifie la version 3.7

Le checker affiche un pourcentage de conformité et neuf critères : longueur de 15 à 128 caractères Unicode, minuscule, majuscule, chiffre, symbole, absence de caractère de contrôle, absence de suite/répétition prévisible, valeur non courante et absence de dérivé direct du compte ou de SIGA. Les espaces sont acceptés. Une confirmation identique est vérifiée lors de l’enregistrement.

Les quatre classes de caractères sont un **choix local SIGA demandé pour ce parcours**, pas une obligation NIST. NIST SP 800-63B-4 déconseille les règles imposant ces mélanges ; le pourcentage SIGA n’est ni une entropie mesurée ni une garantie contre une fuite.

## Modifier ce parcours sans exposer le secret

1. Changez la politique dans `passwordPolicy()` et ses tests, pas seulement les libellés de l’écran.
2. Gardez la normalisation NFC, le collage et les gestionnaires de mots de passe.
3. Essayez vide, trop court, accents, phrase longue, confirmation différente et valeur courante.
4. Contrôlez l’effacement des champs à la fermeture, à la déconnexion et avant une mise à jour.
5. N’ajoutez jamais le mot de passe à un journal, une capture ou une sauvegarde métier.

Le vérificateur personnalisé utilise PBKDF2-HMAC-SHA256, 600 000 itérations et un sel aléatoire. Ce stockage n’est pas le secret en clair. La session locale est limitée à douze heures et liée à la version du vérificateur. Ces protections restent locales ; il n’existe pas de serveur d’authentification dans ce dépôt.

<!-- page: Courriers et personnel -->
# 14 · Deux parcours à préserver

## Corriger un modèle de courrier

Les modèles et le circuit se trouvent dans `siga-core.js`, les fenêtres et compléments dans `siga-shell.js` et `correspondence.js`. Retrouvez le libellé visible avant de modifier sa définition.

1. Créez un brouillon de démonstration du modèle concerné.
2. Repérez les champs utilisés dans la lettre et leurs règles de validation.
3. Modifiez le libellé ou le rendu sans changer le nom d’un champ déjà enregistré, sauf migration prévue.
4. Reprenez un ancien brouillon ; vérifiez affichage, édition et PDF.
5. Parcourez les acteurs du circuit autorisés. Une correction visuelle ne doit pas avancer le statut.

Les propositions de circuits de l’administration sont documentaires : les modifier ne reprogramme pas automatiquement le moteur de validation.

## Corriger une fiche du personnel

`personnel.js` complète le référentiel et les opérations du moteur. Les fenêtres Voir, Modifier, Créer, Transférer ou Retirer restent centrées et protègent les modifications non enregistrées.

Le retrait est logique : il préserve l’historique au lieu d’effacer une personne déjà liée à des opérations. Un chef protégé ne doit pas être retiré par un raccourci de code. La fiche créée localement devient une fiche éditable, mais ne crée pas à elle seule un compte de connexion.

Le référentiel DANTIC comporte 113 personnes, avec 4 personnes hors cadre dans un ensemble distinct. Les neuf comptes de démonstration ne représentent pas toutes ces personnes. L’Atlas des services (`branches.js`) ajoute des couleurs, symboles et codes de rattachement : ces repères ne confèrent aucun droit.

<!-- page: Les autres registres métier -->
# 15 · Comprendre avant de modifier

| Rubrique | Règle essentielle à essayer |
| --- | --- |
| Présences | 115 lignes du prototype v13 : Documentation 33, Applications 36, Réseaux 34, Secrétariat 12. Ne pas les confondre avec le Personnel. |
| Pointage | Réception par division et semaine ; seules les journées ouvrables reçues sont éligibles. Le congé saisi est informatif. |
| Frais | CDF et USD restent séparés ; une conversion indicative n’est pas une écriture comptable. |
| Bureau | Tâches, agenda et notes selon le périmètre du profil ; ne pas partager une note personnelle par défaut. |
| Décisions | Responsable, échéance, avancement, justification et historique. |
| Matériel | Détenteur, lieu, prêt, retour, maintenance et trace de remise ; pas de droit financier supplémentaire. |
| Priorités | Synthèse des actions autorisées, recherche et pagination ; pas de nouveau registre métier. |

## Deux détails qui évitent des erreurs

La liste Applications conserve la numérotation source : le numéro 22 n’y figure pas. Il ne faut pas renuméroter en supposant une erreur de programmation. Le PDF institutionnel évoqué par le prototype n’était pas fourni : le référentiel reste à vérifier sur cette source.

La réception réelle des présences s’ouvre le vendredi à 16 h, heure de Kinshasa. La simulation reste marquée DÉMO. Après réception, une case ouvrable non cochée est comptée absente selon le prototype ; les jours de congé informatifs ne diminuent pas ce total automatiquement.

`currency.js` ne transmet ni montant ni budget : il demande un taux fixe USD/CDF au fournisseur. Un taux reçu peut être conservé hors ligne avec sa date. Sans taux, n’inventez pas de cours pour remplir l’interface.

Le module Absences reste retiré de la navigation à la demande de l’utilisateur ; les modèles de congé et leurs calculs demeurent disponibles.

<!-- page: PWA et mises à jour -->
# 16 · Installer, mettre à jour, reprendre

Une PWA est une application web que certains navigateurs peuvent installer. Son manifeste décrit son identité ; son service worker prépare des ressources hors ligne. Ce mécanisme n’ajoute pas de synchronisation des registres entre appareils.

| Fichier | Rôle |
| --- | --- |
| `manifest.webmanifest` | Nom, icônes, démarrage, périmètre et raccourcis d’installation. |
| `sw.js` | Version du cache, ressources locales et traitement des requêtes. |
| `assets/pwa.js` | Aide à l’installation et fenêtre obligatoire de mise à jour prête. |
| `assets/recovery.js` | Orchestration de capture/reprise des différents modules. |
| `assets/siga-recovery.js` | Adaptation des formulaires historiques SIGA. |
| `offline.html` | Écran de repli quand la page demandée n’est pas disponible. |

## Livraison d’une nouvelle ressource

1. Ajoutez le fichier à sa place et chargez-le dans `index.html` si nécessaire.
2. Ajoutez au précache les ressources indispensables hors ligne.
3. Changez `CACHE_NAME` dans `sw.js` ; conservez l’identité `/courierRony/` et les caches des autres applications.
4. Essayez une première visite en ligne, puis une vraie navigation hors ligne.
5. Testez la mise à jour avec une saisie non enregistrée ; après rechargement, retrouvez-la sans soumission automatique.

Les mots de passe sont exclus de la reprise. Si une sauvegarde échoue, la page doit rester ouverte et proposer une issue. Le PDF volumineux de ce manuel est un téléchargement public, pas une ressource obligatoire du cache PWA.

<!-- page: Le vrai PDF, du contenu au fichier -->
# 17 · Produire un document stable

Le PDF de référence est composé localement avec pdfmake et des polices incorporées. Il utilise des dimensions A4 en points, indépendantes des 390, 768 ou 1440 pixels de l’écran. Le téléphone ne doit pas comprimer le tableau du fichier.

::: pdfpath

| Source | Ce que vous y changez |
| --- | --- |
| Module métier | Informations et lignes à imprimer, titre, référence, orientation. |
| `print-kit.js` | Fenêtre dédiée et contrat asynchrone ; téléchargement, ouverture et impression. |
| `print-content.js` | Conversion ciblée du contenu interne en éléments documentaires sûrs. |
| `print-pdf.js` | Composition A4, styles, tableaux, en-tête, filigrane et pied. |
| `print-pdf-worker.js` | Génération déportée pour préserver la réactivité de l’interface. |

L’appel `SigaPrint.open(options)` ouvre la fenêtre dans le geste de l’utilisateur. Le contenu peut ensuite attendre le sceau et la génération. `__SIGA_PRINT_READY__` signifie que le binaire est prêt ; les octets, le Blob et l’URL locale sont alors exposés pour les contrôles d’intégration.

Pour modifier un PDF, commencez par son contenu métier, puis la conversion ou le style commun seulement si nécessaire. Gardez toutes les identités, dates, totaux et colonnes. Le pointage mensuel est découpé en semaines lisibles ; les en-têtes de tableaux se répètent.

Les pièces déposées par l’utilisateur gardent leur fichier original. Leurs liens Ouvrir et Télécharger restent disponibles si le lecteur intégré du téléphone ne les affiche pas correctement.

<!-- page: QR, identifiants et contrôles PDF -->
# 18 · Comprendre ce que prouve le QR

Les six familles hors courriers — présence, jeu de listes, pointage, organigramme, calendrier et remise — reçoivent un sceau technique. Les lettres et comptes rendus restent exclus de ce nouveau QR/OID.

`document-seal.js` associe un UUIDv4, sa représentation OID `2.25`, une date déclarée par l’appareil et un SHA-256 du contenu canonique. WebCrypto signe ces métadonnées en ECDSA P-256. Le QR est généré localement par la bibliothèque Nayuki figée.

::: focus
Un sceau mathématiquement cohérent ne certifie pas l’identité institutionnelle. La clé de l’appareil est autodéclarée ; la date n’est pas un horodatage tiers. Scanner ne compare pas automatiquement le texte visible du PDF à son contenu canonique.
:::

Le lecteur `verify.html` reçoit un jeton dans `#s=…`, sans nom ni matricule. Il vérifie la signature sans accéder à la clé privée. La clé privée locale reste dans IndexedDB et ne fait pas partie des sauvegardes métier.

## Votre contrôle après une modification

1. Générez chaque famille touchée et ouvrez réellement le fichier téléchargé.
2. Contrôlez première et dernière page, en-tête, filigrane, pagination et absence de ligne coupée.
3. Copiez le SHA-256 du pied : les 64 caractères doivent être exacts, y compris `ff`.
4. Scannez un QR depuis le PDF rendu ou imprimé ; comparez type, OID et empreinte attendus.
5. Testez le lecteur avec un jeton altéré et avec le réseau coupé après préparation du cache.

Le QR présent dans ce **manuel** est différent : il ouvre seulement sa version publique. L’identifiant d’édition et l’empreinte de sa source sont décrits au colophon ; ce n’est pas un sceau ECDSA de rapport.

<!-- page: Tester ce qui compte -->
# 19 · Les preuves avant publication

Les tests automatisés réduisent les régressions ; ils complètent votre inspection. Un écran peut passer une règle technique et rester peu clair à utiliser. Une belle capture peut, inversement, masquer une action interdite.

| Commande | Résultat attendu |
| --- | --- |
| `npm run check` | Scripts, ressources, polices et identité PWA cohérents. |
| `npm test` | Tous les tests du dossier `tests/` réussissent. |
| `npm run test:contrast` | Parcours Chromium des rôles, thèmes et formats sans contraste non résolu ni débordement. |
| `npm run build` | Site statique produit dans `dist/`. |

Un test ciblé est utile pendant la correction :

```powershell
node --test tests/attendance-model.test.cjs
node --test tests/print-pdf.test.cjs tests/print-kit.test.cjs
```

## Écrire un test utile

Décrivez une règle observable : « un Agent ne peut pas lire les présences », « une écriture échouée conserve la saisie », « un ancien registre sans champ optionnel reste lisible ». Préparez le contexte, déclenchez l’action et vérifiez le résultat attendu.

Pour une nouvelle règle, provoquez d’abord l’échec sans la correction, puis appliquez celle-ci. Ne recopiez pas simplement l’algorithme dans le test : vous pourriez reproduire la même erreur deux fois.

Le contrôle de contraste exige Node.js 22 et Chrome/Chromium. `CHROME_PATH` peut indiquer son chemin. Le rapport est dans `.preview/contrast/`. Vérifiez les textes, focus, tableaux et dialogues en clair/sombre aux trois largeurs, puis les PDF réels et la navigation hors ligne quand ils sont concernés.

<!-- page: GitHub et Pages pas à pas -->
# 20 · Publier une version contrôlée

## Préparer le commit

Après les tests, relisez les différences. N’ajoutez ni captures de travail, ni registre contenant des données personnelles, ni secret. Le PDF public du manuel et sa source sont, eux, des livrables prévus.

```powershell
git status
git diff
git add assets/mon-fichier.css tests/mon-test.test.cjs
git commit -m "Improve office card contrast in both themes"
git push -u origin amelioration/carte-bureau
```

Les noms du `git add` ci-dessus sont illustratifs : choisissez vos vrais fichiers. Pour une branche, ouvrez une pull request, examinez ses contrôles et fusionnez selon votre procédure. Un push sur la branche principale doit être volontaire et autorisé.

## Ce que GitHub exécute réellement

`.github/workflows/checks.yml` lance les contrôles de source, les tests, le parcours de contraste et le build. Le job `deploy` dépend du succès du job `check` et publie `dist/` via GitHub Pages pour les pushes sur `main`.

Ouvrez l’onglet **Actions** du dépôt. Consultez le commit exact et le détail d’une étape rouge avant de relancer. Tant que la livraison échoue, ne présentez pas la nouvelle version comme publiée.

## Contrôler la version publique

Ouvrez l’URL Pages, vérifiez une rubrique modifiée et son rôle interdit, l’actualisation PWA et les ressources hors ligne. Pour un changement PDF, téléchargez un fichier public et vérifiez son contenu. Un commit GitHub réussi n’est pas encore la preuve d’un déploiement Pages terminé.

Pour corriger un défaut livré, préférez un nouveau commit explicite ou `git revert` du commit identifié après analyse ; évitez de réécrire l’historique partagé à l’aveugle.

<!-- page: Exercices guidés -->
# 21 · Trois ateliers pour devenir autonome

## Atelier A · Une carte plus lisible — 15 minutes

Sur une branche d’essai, créez une classe locale pour une carte existante. Utilisez `--ink`, `--surface-raised` et `--line`. Vérifiez clair, sombre, 390 px et focus clavier.

**Preuve attendue** : la carte reste lisible dans les deux thèmes ; le changement ne recolore pas toutes les cartes de l’application. Corrigé page 24.

## Atelier B · Un champ optionnel — 30 minutes

Sur une copie de démonstration, choisissez un modèle que vous avez compris. Concevez une note optionnelle de 120 caractères maximum : modèle, formulaire, affichage, export éventuel et lecture d’un ancien objet sans ce champ.

**Preuve attendue** : texte trop long refusé, ancien objet accepté, saisie conservée si l’écriture échoue. N’ajoutez pas le champ à un registre réel sans migration testée. Corrigé page 24.

## Atelier C · La recette d’un PDF — 20 minutes

Depuis le Secrétariat de démonstration, sélectionnez une semaine et imprimez une liste. Ouvrez le PDF en largeur mobile puis sur ordinateur. Comparez les mêmes lignes et dates, contrôlez les deux pages si nécessaire, puis lisez le QR avec le lecteur public.

**Preuve attendue** : A4 stable, aucune colonne retirée, QR lisible et métadonnées cohérentes. Une lettre de démonstration reste sans ce nouveau sceau. Corrigé page 24.

::: focus
Définissez votre preuve avant d’éditer. Cela transforme « je pense que cela marche » en un résultat reproductible.
:::

<!-- page: Corrigés et dépannage -->
# 22 · Corrigés et diagnostic rapide

## Réponses aux ateliers

**A.** La classe doit être limitée au composant. Les trois variables de la page 9 suivent déjà les thèmes. Si un parent impose `color` ou un fond inline, inspectez la cascade plutôt que d’ajouter plusieurs `!important`. Vérifiez aussi le texte secondaire avec sa paire `--mut/--surface`.

**B.** La valeur absente devient vide à la lecture, sans réinitialisation générale. Le modèle accepte une chaîne de 0 à 120 caractères, l’interface explique la limite et l’export traite cette valeur comme du texte. Un test couvre l’objet ancien et un autre l’échec du stockage. Une note ne doit pas être interprétée comme du HTML libre.

**C.** Le fichier doit provenir du binaire PDF préparé, non d’une capture de l’écran mobile. La semaine choisie figure dans le document ; le lecteur compare ses métadonnées, pas seulement la présence d’un dessin carré. Les courriers ne passent pas par le nouveau sceau des six rapports.

## Si quelque chose ne fonctionne pas

| Symptôme | Première piste concrète |
| --- | --- |
| Ancien design après correction | Chemin ouvert, cache PWA et version de `sw.js`. |
| Bouton sans effet | Console, sélecteur d’action, écouteur monté après le rendu, droit du modèle. |
| Texte invisible dans un thème | Couleur héritée, fond inline, paire sémantique incorrecte. |
| Écriture refusée | Conflit d’onglets, données invalides ou stockage bloqué ; préserver la saisie. |
| Page vide sur Pages | Action GitHub, chemin `/courierRony/`, ressource absente du build. |
| PDF incomplet | Corps produit par le module, conversion ciblée, dernière page et fonte locale. |

Reproduisez un seul cas avec des données fictives, notez les étapes et le message exact. Un bon rapport de défaut permet à une autre personne de le constater sans deviner.

<!-- page: Colophon et références -->
# 23 · Reproduire et prolonger ce guide

## Les sources de ce manuel

Les descriptions viennent du dépôt réel, de son README, de `prototype-source.json`, de l’ordre de chargement dans `index.html`, des scripts et de l’historique Git. Le guide décrit l’état 3.7.0 ; les libellés et fichiers pourront évoluer ensuite.

| Référence primaire | Ce qu’elle documente |
| --- | --- |
| `https://nodejs.org/en/docs` | Exécution des outils Node.js. |
| `https://docs.github.com/en/pages` | Hébergement et déploiement GitHub Pages. |
| `https://pdfmake.github.io/docs/0.3/` | Composition PDF locale utilisée par SIGA. |
| `https://www.nayuki.io/page/qr-code-generator-library` | Génération QR locale et bibliothèque d’origine. |
| `https://pages.nist.gov/800-63-4/sp800-63b.html` | Recommandations sur les secrets ; distinction avec les choix locaux SIGA. |

Le générateur lit la source Markdown, les polices et l’emblème locaux. Il produit le PDF public et une copie dans `livrables/`, à côté du dépôt. Les instructions complètes de régénération sont en page 26 ; elles sont distinctes des commandes Node.js de SIGA.

::: edition

Le QR « Accès au manuel » ouvre la version publique. Il ne signe pas ce document. L’empreinte ci-dessus concerne exactement les octets de la source Markdown ; elle ne désigne pas le SHA-256 du fichier PDF. L’UUID/OID identifie une édition technique et ne vaut pas certification.

<!-- page: Annexe · régénérer le manuel -->
# Annexe A · Votre atelier documentaire

Ces outils Python sont nécessaires uniquement pour refaire ce manuel. Installez Python 3.11 ou ultérieur depuis `https://www.python.org/downloads/`, puis ouvrez un terminal à la racine du dépôt. L’environnement séparé évite de modifier les bibliothèques d’autres projets.

```powershell
python -m venv .venv-docs
$docsPython = ".\.venv-docs\Scripts\python.exe"
& $docsPython -m pip install -r scripts/documentation/requirements.txt
& $docsPython scripts/documentation/generate-guide.py
```

Cette recette n’exige pas d’exécuter `Activate.ps1`. Les versions de ReportLab, Pillow et pypdf sont figées dans `requirements.txt`. Si `python` est introuvable, essayez `py -3` ou le chemin de votre installation. Ne copiez pas `.venv-docs/` dans Git : recréez-le au besoin.

## Installer le moteur de rendu

Le contrôle visuel utilise Poppler, outil distinct de Python. Sous Windows, une distribution communautaire est disponible sur `https://github.com/oschwartz10612/poppler-windows/releases`. Choisissez une archive adaptée, décompressez-la, puis repérez `Library/bin/pdftoppm.exe`. L’origine du projet Poppler est `https://poppler.freedesktop.org/`.

```powershell
& $docsPython scripts/documentation/verify-guide.py `
  --poppler "C:/Outils/poppler/Library/bin/pdftoppm.exe"
```

Adaptez ce chemin à votre dossier réel. Sous Linux, installez le paquet `poppler-utils` de votre distribution ; sous macOS, Poppler est disponible via les gestionnaires de paquets usuels. Si `pdftoppm` est déjà dans PATH, l’option n’est pas nécessaire.

Le contrôle produit `.preview/guide-autonomie/verification.json`, le texte extrait, chaque page PNG et les planches de contact. Examinez **toutes les pages** : marges, accents, tableaux et code. Sans Poppler, le script vous arrête avec une instruction ; ouvrez le PDF dans un lecteur pour une revue manuelle, puis installez le moteur avant d’annoncer un contrôle automatisé complet.

Le fichier `docs/guide-SIGA-edition.json` garde le même UUIDv4 si la source reste identique ; une source modifiée crée une nouvelle édition. Pour publier une correction, régénérez le PDF avant le build. Le manuel n’est pas un service de génération PDF de l’application.

<!-- page: Annexe · un exercice complet -->
# Annexe B · Écrire et tester une fonction

Sur une branche d’essai, créez le dossier `.preview/exercices/`. Ces fichiers restent hors produit et hors Git ; ne connectez aucun registre réel. Dans l’éditeur, enregistrez ce premier fichier sous `libelle.cjs` :

```javascript
function validerLibelle(valeur) {
  if (typeof valeur !== 'string') throw new TypeError('Texte attendu');
  const texte = valeur.trim();
  if (!texte || [...texte].length > 80) {
    throw new RangeError('Utilisez 1 a 80 caracteres');
  }
  return texte;
}
module.exports = { validerLibelle };
```

Créez ensuite `libelle.test.cjs` dans le même dossier :

```javascript
const test = require('node:test');
const assert = require('node:assert/strict');
const { validerLibelle } = require('./libelle.cjs');
test('nettoie un libelle valide', () => {
  assert.equal(validerLibelle('  Reunion  '), 'Reunion');
});
test('refuse une entree invalide', () => {
  assert.throws(() => validerLibelle(''), RangeError);
  assert.throws(() => validerLibelle('x'.repeat(81)), RangeError);
  assert.throws(() => validerLibelle(42), TypeError);
});
```

Exécutez `node --test .preview/exercices/libelle.test.cjs` depuis la racine. Résultat attendu : **2 tests réussis, 0 échec**. Remplacez temporairement `80` par `90` : le second test échoue, car 81 caractères seraient acceptés. Remettez `80` et relancez.

Une **fonction** reçoit une entrée et renvoie une valeur ; `throw` signale une entrée refusée. `assert.equal` compare le résultat ; `assert.throws` exige l’erreur prévue. Ici, `trim()` enlève les espaces aux extrémités et `[...texte].length` compte les points de code Unicode.

**Petit lexique** : HTML structure la page ; CSS règle son apparence ; JavaScript exécute les actions ; JSON transporte des données ; DOM désigne les éléments de la page en mémoire. Un commit mémorise un changement Git ; un test vérifie une attente ; une PWA est une application web installable selon le navigateur.
