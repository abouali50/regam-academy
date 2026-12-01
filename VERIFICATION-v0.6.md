# Vérifications de REGAM Academy v0.6

Préparation du 30 novembre 2026.

- Les 26 tests Node.js passent. Ils couvrent les 24 tests existants, le flux de devoirs et la migration d’une base ancienne.
- Les contrôles de syntaxe des modules applicatifs passent.
- Le test de devoirs utilise un vrai serveur HTTP, plusieurs comptes et une base SQLite. Il vérifie la confidentialité des réponses, les droits du professeur, les soumissions répétées, une correction devenue obsolète, une nouvelle réponse après correction, la fermeture/réouverture et la restauration des devoirs avec leurs notes.
- Les fichiers vidéo sont servis avec des réponses partielles HTTP 206. Les tests vérifient également HEAD, les plages invalides et le refus d’un accès hors des fichiers de bibliothèque.
- Un parcours DOM avec JSDOM, branché sur le vrai serveur HTTP, a été exécuté. Il couvre connexion, validation des champs, fermeture d’un brouillon, publication d’un devoir, réponse élève, note et commentaire professeur, lecture depuis une autre session et conservation du texte après expiration de session. Ce contrôle ne mesure pas le rendu visuel ni le comportement natif des fenêtres modales.
- L’audit statique de la configuration UI est exécuté en mode strict. Il ne remplace pas une vérification d’accessibilité en navigateur.
- La bibliothèque contient 25 leçons, 75 exercices et 31 fichiers vidéo. FFprobe confirme une piste audio sur sept vidéos et l’absence de piste audio sur les 24 autres.
- La connexion au navigateur local n’a pas abouti. L’ouverture du fichier de prévisualisation a été refusée par la politique du navigateur distant. La vérification visuelle sur ordinateur et téléphone reste à faire.
- Aucun déploiement sur le VPS n’a été réalisé. Les accès SSH et l’état du domaine public restent à vérifier.
