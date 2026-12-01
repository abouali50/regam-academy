# REGAM Academy v0.6

Cette version réunit les comptes et les cours du professeur de v0.5 avec la bibliothèque de mathématiques du 21 novembre 2026. Elle ajoute les devoirs écrits, la remise des réponses et la correction de 0 à 20.

## Essayer sur votre Mac

Node.js 24 LTS, version 24.14 ou ultérieure, doit être installé. Dans Terminal, ouvrez le dossier extrait et lancez :

```bash
npm run check
npm test
npm start
```

Ouvrez [le compte de formation](http://127.0.0.1:4318/academy) ou [la bibliothèque](http://127.0.0.1:4318/library/).
Le fichier [DEPLOIEMENT.md](DEPLOIEMENT.md) explique comment créer les comptes depuis le terminal et configurer un VPS.

## Ce qui fonctionne

- Bibliothèque publique de 25 leçons et 75 exercices corrigés, conservée dans son intégralité.
- Comptes professeur et élève. Les comptes sont créés par l’administrateur au terminal.
- Cours rédigés et publiés par le professeur, progression sauvegardée en base.
- Séances programmées avec un lien HTTPS fourni par le professeur.
- Devoirs avec date limite facultative et fermeture/réouverture par leur auteur.
- Réponse écrite privée de chaque élève. Chaque professeur accède aux réponses de ses propres devoirs.
- Note entière de 0 à 20 et retour écrit. Une réponse révisée efface son ancienne note et redevient « à corriger ».
- Protection contre les envois répétés et les corrections qui viseraient une ancienne réponse.
- Sauvegarde cohérente et restauration des comptes, cours, séances, devoirs, réponses et notes.

L’accès aux devoirs reprend le fonctionnement de v0.5. Tous les élèves du pilote voient les énoncés. Les réponses et les notes de chaque élève sont privées. Les groupes par classe restent à ajouter.

## Langues et vidéos

L’interface du compte propose l’arabe, le français et l’anglais. Le sélecteur est accessible dans l’en-tête et dans les fenêtres de saisie. Il conserve la connexion, les brouillons ouverts et le choix de langue dans le navigateur. On peut aussi utiliser `/academy?lang=ar`, `/academy?lang=fr` ou `/academy?lang=en`.

Les textes rédigés par les utilisateurs restent dans leur langue d’origine. La bibliothèque conserve le contenu existant en darija et les termes français. Sa progression et ses favoris sont stockés dans le navigateur. La progression des cours du professeur, les devoirs et les notes sont stockés dans la base du compte.

La bibliothèque contient 31 vidéos. Sept ont une piste audio. Les 24 autres sont des explications visuelles muettes, identifiées dans la bibliothèque. Les versions complètes en arabe classique, français et anglais ainsi que leur narration restent à produire.

## Installation existante

Une base v0.5 est enrichie au démarrage. Faites une sauvegarde avec l’ancienne version avant le premier démarrage v0.6. Le guide de déploiement contient les commandes de sauvegarde et de restauration. Le module `library-files.cjs` et le dossier `dist/library` doivent être copiés avec les autres fichiers applicatifs.

L’ancien fichier REGAM-Hostinger-Deploy.sh contient la version v0.5. Le présent dossier contient tous les fichiers à utiliser pour une installation ou mise à jour v0.6.

Pour revenir à l’application v0.5, gardez une copie de son code et la sauvegarde réalisée avant la mise à jour. Aucun déploiement VPS n’a été exécuté pendant cette préparation.

## Vérification

Le fichier [VERIFICATION-v0.6.md](VERIFICATION-v0.6.md) précise les tests exécutés et les vérifications encore nécessaires.
