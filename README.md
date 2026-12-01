# REGAM Academy v0.6

Plateforme éducative indépendante de REGAM Live.

Cette livraison reprend le contenu de `REGAM-Academy-v0.6.zip`. Elle réunit les comptes professeur et élève, les cours publiés, le suivi de progression, les liens de séances, les devoirs écrits et leur correction notée de 0 à 20.

La bibliothèque fournie contient 25 leçons et 75 exercices corrigés. Parmi ses 31 vidéos, sept ont une piste audio et 24 sont des explications visuelles muettes. L’interface des comptes professeur et élève est disponible en arabe, en français et en anglais. Les groupes par classe et les narrations complètes dans les trois langues restent à développer.

## Choisir une langue

Le sélecteur de langue est disponible en haut de l’espace Academy et dans les fenêtres de saisie. Il traduit les menus, formulaires, messages, dates et nombres de l’interface. Le choix reste enregistré dans le navigateur. Les adresses `/academy?lang=fr`, `/academy?lang=en` et `/academy?lang=ar` permettent d’ouvrir directement la langue voulue. L’arabe est la langue initiale lorsqu’aucun choix n’est enregistré.

Changer de langue conserve la connexion et les textes en cours de saisie. Les cours rédigés par les professeurs, les réponses, les commentaires et les noms restent dans leur langue d’origine. La bibliothèque intégrée garde ses explications en darija et sa terminologie mathématique en français.

## Installation sur un VPS

L’installateur est dans [`ops/install-vps.sh`](ops/install-vps.sh). Il télécharge une révision Git précise de ce dépôt, installe un runtime Node.js 24 dédié, prépare le service, la base SQLite et les sauvegardes, puis configure le domaine dans Caddy. Il demande les identifiants du premier professeur dans le terminal. Le mot de passe n’est pas écrit dans un fichier de configuration.

La procédure complète et les vérifications de déploiement figurent dans [`ops/INSTALL-VPS.md`](ops/INSTALL-VPS.md). La commande de démarrage doit préciser un identifiant de commit complet et le domaine de l’académie.

Prérequis de cette procédure : Ubuntu ou Debian avec systemd, accès administrateur, Caddy opérationnel et un domaine pointant vers le VPS. Le serveur applicatif écoute sur l’interface locale, derrière HTTPS.

Pour une installation déjà gérée, utilisez la procédure dédiée [`ops/UPDATE-VPS.md`](ops/UPDATE-VPS.md). La mise à jour des langues conserve les comptes et la base existante, réalise une sauvegarde et vérifie le nouveau serveur avant de confirmer la version.

## Vérification locale

Node.js 24 LTS, version 24.14 ou ultérieure de la branche 24. Aucune dépendance npm à installer.

```bash
npm run check
npm test
npm start
```

L’espace de formation se trouve à `http://127.0.0.1:4318/academy`, et la bibliothèque à `http://127.0.0.1:4318/library/`. Les comptes de test se créent avec l’outil décrit dans [`DEPLOIEMENT.md`](DEPLOIEMENT.md).

Le test de parcours multilingue utilise deux comptes temporaires, une base jetable et un serveur local. Avec Python Playwright et Chromium installés dans l’environnement de développement :

```bash
python3 tests/academy-languages.browser.py
```

Les variables `REGAM_TEST_NODE` et `REGAM_TEST_CHROMIUM` permettent de préciser les exécutables. L’option `--screenshots /chemin/de/verification` enregistre les vues testées sur ordinateur et mobile. Ces outils de vérification ne sont pas requis sur le VPS.

## Documentation de la version

- [`README-Academy.md`](README-Academy.md) : fonctionnalités et limites de v0.6.
- [`DEPLOIEMENT.md`](DEPLOIEMENT.md) : administration, base de données et restauration.
- [`VERIFICATION-v0.6.md`](VERIFICATION-v0.6.md) : vérifications consignées lors de la préparation de l’archive.

Ce dépôt contient le code et les supports de diffusion. Les mots de passe, comptes, données scolaires et sauvegardes appartiennent au serveur de l’académie et ne doivent pas être ajoutés au dépôt.
