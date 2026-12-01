# Mettre à jour REGAM Academy

Cette commande met à jour une Academy déjà installée et en ligne par l’installateur de ce dépôt. Elle conserve le domaine, le port, le compte professeur, les mots de passe, les sessions et les données. Elle ne pose aucune question de compte et ne modifie pas Caddy ni les autres sites.

Dans le terminal **root du VPS**, remplacer `COMMIT_COMPLET` par le SHA GitHub complet de la version validée, puis coller ce seul bloc. Le script et l’application sont téléchargés au même commit immuable.

```bash
REGAM_UPDATE_COMMIT=COMMIT_COMPLET; REGAM_UPDATE_HELPER=$(mktemp /tmp/regam-academy-update.XXXXXX.py) && curl --fail --show-error --silent --location --proto '=https' --proto-redir '=https' "https://raw.githubusercontent.com/abouali50/regam-academy/${REGAM_UPDATE_COMMIT}/ops/update-vps.py" -o "$REGAM_UPDATE_HELPER" && python3 "$REGAM_UPDATE_HELPER" --commit "$REGAM_UPDATE_COMMIT"; REGAM_UPDATE_RESULT=$?; test -z "${REGAM_UPDATE_HELPER:-}" || rm -f -- "$REGAM_UPDATE_HELPER"; test "$REGAM_UPDATE_RESULT" -eq 0
```

Pour une préparation sans bascule, ajouter `--plan` après l’argument `--commit "$REGAM_UPDATE_COMMIT"`. Le contrôle télécharge les versions épinglées et lit l’état, les unités et les réponses HTTP. Il ne crée pas de sauvegarde et ne modifie pas la base.

## Ce que la commande vérifie

L’état doit correspondre à une installation gérée avec `phase: live`, et `current` doit désigner son commit enregistré. Les fichiers de la version active sont comparés à l’archive GitHub de ce commit. Les caches Python locaux `__pycache__` sont exclus, car ils ne font pas partie de la release. Les fichiers de configuration et les unités systemd doivent toujours correspondre à ceux de l’installateur, sans surcharge. Le runtime Node isolé existant doit s’exécuter sous l’utilisateur `regamacademy`.

La nouvelle release doit garder `academy-db.cjs` et `ops/academy-admin.cjs` strictement identiques. Une modification de ces fichiers arrête cette mise à jour, car elle demande une procédure de migration distincte. Le script n’installe pas de nouveau runtime et ne touche pas à `/usr/bin/node`.

## Bascule et sauvegarde

Une sauvegarde SQLite cohérente, y compris les transactions du journal WAL, est créée par la commande `backup` existante sous l’utilisateur `regamacademy`. Elle est conservée en mode privé dans `/var/lib/regam-academy/backups/`. L’application reste disponible pendant la préparation et la sauvegarde. Seule la bascule nécessite un bref arrêt du service Academy.

La nouvelle release est préparée avec des répertoires `0755`, des fichiers `0644` et aucun lien symbolique. Le lien `current` et le fichier d’état sont remplacés séparément de façon atomique, sous le même verrou que l’installateur et avec des contrôles contre les modifications concurrentes. L’état conserve ses champs existants et enregistre le commit précédent ainsi que le chemin de sauvegarde.

Le succès est annoncé uniquement après le redémarrage du service, une réponse locale `/healthz` envoyée avec le domaine de production et une réponse HTTPS publique valides.

```text
REGAM Academy mise à jour et vérifiée: https://academy.regamebook.com/
Comptes, mots de passe et données conservés. Sauvegarde: /var/lib/regam-academy/backups/…
```

Relancer la même commande après un succès vérifie la version et ne redémarre pas le service. Aucun compte n’est recréé.

## Si un contrôle échoue

Avant la bascule, l’application reste sur sa version actuelle. En cas d’échec pendant la bascule ou les contrôles HTTP, le script rétablit le code et l’état précédents et vérifie leur remise en service. Il conserve la sauvegarde et la nouvelle release pour une nouvelle tentative.

La base active n’est jamais restaurée automatiquement. Les écritures reçues depuis la sauvegarde restent donc présentes. Si une autre opération a modifié l’état ou `current` pendant la bascule, le script refuse d’écraser ce changement et donne un message de reprise. Après une coupure brutale du VPS ou un `SIGKILL`, une incohérence entre l’état et `current` provoque également un arrêt explicite avant toute nouvelle bascule.

Les régressions de bascule se vérifient sans root, réseau ou systemd avec `python3 -B ops/test-update-vps.py`. Ces tests utilisent de vrais fichiers SQLite et remplacements de fichiers, avec les commandes système et les contrôles HTTP simulés. Le CLI de sauvegarde dispose aussi d’une vérification réelle Node avec transactions WAL, comptes et sessions conservés.
