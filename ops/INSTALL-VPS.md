# Installation indépendante de REGAM Academy v0.6

Cet installateur concerne le dépôt **abouali50/regam-academy**. Il ne modifie aucun
projet REGAM Live. Il cible un VPS Linux x86_64 avec Python 3.12+, systemd et un
Caddy système actif utilisant `/etc/caddy/Caddyfile` et son API locale par défaut.
Le terminal doit être ouvert en root.

## Une commande, une version précise

Après publication, remplacez `COMMIT_COMPLET` par le SHA GitHub exact de la release.
Ne mettez pas `main`, un nom de branche ou un SHA abrégé.

```bash
bash -c 'set -euo pipefail; regam_ref=COMMIT_COMPLET; regam_script="$(mktemp)"; trap '\''rm -f -- "$regam_script"'\'' EXIT; curl -fsSL --proto "=https" --proto-redir "=https" "https://raw.githubusercontent.com/abouali50/regam-academy/$regam_ref/ops/install-vps.sh" -o "$regam_script"; bash "$regam_script" --commit "$regam_ref" --domain academy.regamebook.com'
```

L'installateur demande l'email du professeur et son mot de passe, avec confirmation.
Le mot de passe est lu dans le terminal, masqué, et transmis sur l'entrée standard
du programme de création de compte. Il n'est ni écrit dans un fichier ni placé dans
la ligne de commande. Le nom affiché est Mernissi, modifiable avec `--name`.

`--plan` effectue les contrôles de configuration sans installer, démarrer ou créer
de compte. Les fichiers temporaires de validation sont supprimés.

### Ancienne Academy statique sur le même domaine

L'option `--replace-static-academy` permet une seule transition précise. Elle exige
les deux marqueurs `REGAM_BAC_MATHS_V1`, un état de déploiement correspondant au
domaine, sa release et son jeton de contrôle, puis le bloc statique exact dans
`/etc/caddy/regam-bac-maths.d/site.caddy`. L'installateur retire uniquement l'unique
ligne `import /etc/caddy/regam-bac-maths.d/site.caddy` de la configuration candidate.
Il conserve les fichiers statiques, l'ancien état et le snippet. Toute différence,
tout second import ou toute autre collision de domaine provoque un arrêt.

Cette option ne reconnaît aucun projet REGAM Live comme cible. Sans elle, un
domaine existant non géré par le nouvel installateur est toujours refusé.

## Ce qui est installé

- Runtime Node.js 24.23.0 isolé sous `/opt/regam-node-v24.23.0`, après vérification
  SHA256 de l'archive officielle. Ses répertoires publics et son binaire ont les
  droits `0755`, même lorsque l'extraction utilise `umask 077`. Son exécution comme
  utilisateur non privilégié est vérifiée avant de demander les identifiants.
  Le Node global n'est pas remplacé et les données privées gardent leurs droits.
- Code du commit sous `/opt/regam-academy/releases/<commit>` et lien `current`.
- Base durable `/var/lib/regam-academy/academy.sqlite`, utilisateur `regamacademy`.
- Service `regam-academy` et sauvegarde quotidienne `regam-academy-backup.timer`,
  à 03 h dans le fuseau Africa/Casablanca. Le service, les sauvegardes et la commande
  `regam-academy-admin` utilisent le chemin absolu du runtime isolé.
- Un bloc Caddy propre au domaine choisi, sans remplacer un site existant.

Le compte professeur permet de publier les cours et devoirs. Les comptes élèves
sont créés avec `regam-academy-admin user student EMAIL NOM`, mot de passe transmis
sur stdin comme expliqué dans `DEPLOIEMENT.md`. Les comptes existants ne sont pas
réinitialisés lorsque la même commande d'installation est répétée.

## Contrôles et reprise

Un ancien service, une base, un utilisateur système ou une configuration inconnue
provoque un arrêt avant les modifications d'installation. Un domaine déjà servi
par Caddy, même dans un import ou un hôte générique correspondant, est également
refusé, sauf la transition statique explicitement décrite ci-dessus. L'état actif
Caddy doit correspondre au fichier sur disque.

La configuration candidate complète est adaptée et validée avant sa publication
atomique. Les autres sites sont conservés. Une erreur de rechargement ou de contrôle
entraîne la restauration du Caddyfile précédent. Les données Academy nouvellement
créées sont conservées pour une reprise de la même commande.

La lecture des candidats est compatible avec les versions anciennes de Caddy
qui ne reconnaissent pas `adapt --config -`. Elle utilise un fichier temporaire
privé adjacent au Caddyfile afin de conserver les imports relatifs et imbriqués.
L'original est adapté avant et pendant cette présence pour détecter une capture
par un import glob. Dans ce cas, le fichier est supprimé avant l'essai d'un autre
nom. Aucun service n'est rechargé pour ces contrôles et les candidats sont toujours
supprimés.

Caddy ajoute automatiquement le chemin de son fichier source dans
`file_server.hide`. Pour le candidat uniquement, son chemin temporaire exact est
remplacé par celui du vrai Caddyfile dans ce seul champ. Les comparaisons ignorent
uniquement l'ordre des listes `file_server.hide`, que certaines versions de Caddy
produisent dans un ordre variable. Toute autre différence reste contrôlée. Le JSON
actif brut est conservé sans normalisation pour la sauvegarde et le rollback.

Si le DNS ne pointe pas vers ce VPS, le serveur est installé mais l'installateur
indique clairement que le site public n'est pas encore vérifié. Il affiche l'adresse
IPv4 nécessaire pour l'enregistrement A et signale un éventuel AAAA incohérent.
Corrigez le DNS puis relancez la même commande.

Cette première version gère l'installation et la répétition du **même commit**.
Elle refuse une mise à jour implicite vers un autre commit ou un autre domaine.
Une procédure de migration et de sauvegarde dédiée est nécessaire pour une future
mise à jour de la base.

Pour réparer seulement l'installateur après un arrêt ayant déjà créé son état,
conservez le `--commit` applicatif enregistré. Téléchargez le helper Python corrigé
depuis son nouveau commit et exécutez-le directement avec l'ancien `--commit`.
Le bootstrap `.sh` de l'ancien commit téléchargerait encore l'ancien helper.
Cette reprise ne change pas la release applicative, son manifeste ou les comptes.
