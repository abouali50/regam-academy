# REGAM Academy v0.6

Cette version étend REGAM Genius Room v0.4 avec un espace de formation en darija, adapté aux téléphones. Le professeur rédige et publie des leçons, ajoute des liens vers les ressources et planifie des séances Zoom ou Google Meet. Les élèves consultent les leçons publiées et retrouvent leur progression avec le même compte sur un autre appareil.

La version v0.6 ajoute les devoirs, réponses écrites et corrections notées de 0 à 20. Une remise modifiée pendant la période ouverte repasse en attente de correction. Le périmètre correspond à un premier groupe pilote. Les élèves disposant d’un compte voient toutes les leçons publiées et tous les liens des séances. L’administrateur crée les comptes et réinitialise les mots de passe depuis le terminal. Les réunions et leurs éventuels codes d’accès sont gérés dans Zoom ou Meet. Le contenu des leçons est du texte et un lien facultatif.

## Essai sur Mac ou Linux

Installez Node.js 24 LTS, version 24.14 ou ultérieure de la branche 24. Aucune dépendance npm à installer. Depuis le dossier extrait, dans Bash :

```bash
npm run check
npm test
read -r -s -p 'Mot de passe professeur (12 caractères minimum) : ' regam_password
printf '\n'
printf '%s\n' "$regam_password" | node ops/academy-admin.cjs user teacher prof@example.org "Mernissi"
unset regam_password
read -r -s -p 'Mot de passe élève (12 caractères minimum) : ' regam_password
printf '\n'
printf '%s\n' "$regam_password" | node ops/academy-admin.cjs user student eleve@example.org "Élève pilote"
unset regam_password
npm start
```

Ouvrez [l’espace de formation](http://127.0.0.1:4318/academy). L’ancienne entrée est à [l’adresse locale habituelle](http://127.0.0.1:4318/). Dans l’ancienne interface, exportez les missions en JSON puis importez-les dans Genius Room sous la nouvelle adresse si vous souhaitez les transférer. Elles restent stockées dans le navigateur et disposent de leur propre export. Le lien direct `file://` permet toujours d’ouvrir Genius Room depuis `dist/index.html`. L’espace de formation fonctionne via le serveur.

## Publication sur un VPS

Prérequis : VPS Linux avec systemd, Node.js 24 dans le PATH de systemd (par exemple `/usr/bin/node`), Caddy et un sous-domaine dont le DNS pointe vers le VPS. Les ports 80 et 443 sont destinés à Caddy. Le port interne de Node reste sur `127.0.0.1`. Choisissez un port disponible, et indiquez le même dans Caddy et dans le fichier d’environnement.

Depuis le dossier extrait sur le VPS :

```bash
sudo useradd --system --home-dir /var/lib/regam-academy --shell /usr/sbin/nologin regamacademy
sudo install -d -m 0755 /opt/regam-academy
sudo cp -R server.cjs academy-api.cjs academy-db.cjs library-files.cjs dist ops /opt/regam-academy/
sudo install -m 0644 ops/regam-academy.service ops/regam-backup.service ops/regam-backup.timer /etc/systemd/system/
sudo install -m 0600 /dev/null /etc/regam-academy.env
sudoedit /etc/regam-academy.env
```

Indiquez ces trois lignes en remplaçant le sous-domaine d’exemple :

```dotenv
REGAM_ORIGIN=https://academy.example.org
REGAM_PORT=4318
REGAM_DB=/var/lib/regam-academy/academy.sqlite
```

Ajoutez le bloc de `ops/Caddyfile.example` pour le sous-domaine choisi à votre configuration Caddy existante. Gardez les autres sites dans le Caddyfile. Validez, puis activez le service :

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl daemon-reload
sudo systemctl enable --now regam-academy
sudo systemctl reload caddy
curl --fail https://academy.example.org/healthz
```

Pour créer les comptes sur le VPS, suivez le même exemple Bash que pour l’essai local. Remplacez la partie `node ops/academy-admin.cjs` après le pipe par :

```bash
sudo -u regamacademy env REGAM_DB=/var/lib/regam-academy/academy.sqlite node /opt/regam-academy/ops/academy-admin.cjs
```

Le premier compte à essayer est celui du professeur. Publiez un cours et planifiez une séance, puis ouvrez un profil de navigateur séparé pour une connexion élève. La commande `user` avec le même email et le même rôle réinitialise aussi le mot de passe et invalide les sessions précédentes.

## Sauvegarde et restauration

Activez la structure de sauvegarde et lancez une première copie :

```bash
sudo systemctl enable --now regam-backup.timer
sudo systemctl start regam-backup.service
sudo journalctl -u regam-backup.service -n 20 --no-pager
```

Le service produit chaque jour à 03 h, heure du Maroc, une copie cohérente dans `/var/lib/regam-academy/backups`. La base continue de fonctionner pendant la copie. Ces fichiers contiennent des données scolaires et des comptes. Restreignez l’accès, prévoyez une rétention selon vos besoins et copiez-les aussi vers un stockage chiffré séparé du serveur.

Restaurez d’abord dans un fichier neuf, en remplaçant le nom d’exemple par la sauvegarde exacte :

```bash
sudo -u regamacademy node /opt/regam-academy/ops/academy-admin.cjs restore \
  /var/lib/regam-academy/backups/academy-AAAAMMJJTHHMMSSZ.sqlite \
  /var/lib/regam-academy/academy-restored.sqlite
```

Vérifiez la copie dans un environnement isolé avec un compte autorisé. Pour basculer le VPS sur la copie, arrêtez le service, changez uniquement `REGAM_DB` dans `/etc/regam-academy.env`, puis redémarrez le service et vérifiez `/healthz`. Gardez l’ancien fichier pour un retour en arrière. La restauration invalide les sessions de la copie. Les comptes se reconnectent avec le mot de passe valable au moment de la sauvegarde.

## Suite du développement

- Groupes et inscriptions par classe pour ouvrir la plateforme à plusieurs cohortes.
- Pièces jointes aux devoirs et relevés de notes par groupe.
- Envoi d’invitations par email, gestion des comptes par l’équipe et notifications de séance.
- Mise à disposition des supports PDF, vidéos et replays selon les droits d’accès.
