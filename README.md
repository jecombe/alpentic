# Alpentic

Studio de sites web, d'agents IA et d'automatisations à Bourg-Saint-Maurice.

Ce dépôt contient deux choses :

| Dossier | Quoi | Où ça tourne |
|---|---|---|
| `/` | Le site (Next.js 16) et l'espace client | Le VPS, avec Docker |
| `prospect/` | L'agent de prospection : collecte, étude par Claude, bot Telegram, tableau de bord | Un VPS, avec Docker |

## Adresses

| Quoi | Adresse |
|---|---|
| Le site et l'espace client | https://site.57-131-160-102.sslip.io (domaine gratuit temporaire, en attendant alpentic.com) |
| Tableau de bord de prospection | https://alpentic.57-131-160-102.sslip.io (mot de passe : `DASHBOARD_PASSWORD` du `.env`) |
| Bot Telegram | [@Alpentic_bot](https://t.me/Alpentic_bot) |
| Serveur | `ssh -i ~/.ssh/id_rsa ubuntu@57.131.160.102`, projet dans `/opt/alpentic` (configuration dans `.env`) |
| Déploiements | onglet *Actions* du dépôt GitHub, workflow *Deploy* |

Pour passer sur un vrai domaine : pointe le DNS vers `57.131.160.102`, change `SITE_DOMAIN` (et `DASHBOARD_DOMAIN`, `PUBLIC_URL`) dans `/opt/alpentic/.env`, puis relance le déploiement.

## Le site

```bash
npm install
npm run dev
```

Le chat de diagnostic appelle Claude via Vercel AI Gateway (clé `AI_GATEWAY_API_KEY`). Chaque push sur `main` teste, construit l'image Docker du site et la déploie sur le VPS, à côté de la prospection.

## L'espace client (commande de sites)

Un client crée son compte, choisit une offre, paie un **acompte** (Stripe), suit la fabrication, teste son site sur une **adresse d'aperçu** une fois livré, puis paie le **solde** : le site passe alors en ligne. Les offres, les prix, l'acompte et la TVA se règlent dans `/admin`.

Architecture hexagonale, dans `shop/` :

| Dossier | Rôle |
|---|---|
| `shop/domain` | Règles métier pures : prix, acompte et solde, cycle de vie d'une commande |
| `shop/ports` | Interfaces dont les cas d'usage ont besoin (dépôts, paiement, e-mail, horloge…) |
| `shop/application` | Cas d'usage : comptes, commandes, paiements, admin |
| `shop/adapters` | Implémentations : Drizzle (PostgreSQL), Stripe, Resend, scrypt |
| `shop/testing` | Faux en mémoire de tous les ports, pour les tests unitaires |
| `shop/container.ts` | Seul endroit qui assemble les adaptateurs réels |

Les pages (`app/[lang]/compte`, `commander`, `admin`) et les routes (`app/api/stripe/webhook`, `app/api/compte/verifier`) ne font qu'appeler les cas d'usage.

```bash
docker run -d --name alpentic-pg -e POSTGRES_PASSWORD=test -p 54329:5432 postgres:18-alpine
TEST_DATABASE_URL=postgres://postgres:test@localhost:54329/postgres npm test   # unitaires + Drizzle
npm run db:generate   # après un changement de shop/adapters/drizzle/schema.ts
```

En local, sans `RESEND_API_KEY`, les e-mails (liens de vérification compris) s'affichent dans le terminal. Le premier compte admin : mets ton adresse dans `ADMIN_EMAILS`, inscris-toi, puis clique sur le lien de vérification.

## L'agent de prospection

Chaque nuit, il :

1. **collecte** les établissements de Tarentaise dans l'annuaire officiel des entreprises (hôtels, chalets, restaurants, loueurs de ski, agences, artisans…), et les appels d'offres numériques de Savoie (BOAMP) ;
2. **étudie** une douzaine de prospects avec Claude : recherche web, audit du site, score, offre adaptée, brouillon d'e-mail ;
3. **t'envoie un résumé sur Telegram** à 8 h, avec une carte par brouillon : *Envoyer*, *Modifier* ou *Ignorer*. **Aucun e-mail ne part sans ta validation**, et l'envoi demande une confirmation ;
4. **lit ta boîte mail** (si IMAP est configuré) : il repère les réponses, gère les « stop » et transforme les alertes Codeur.com ou Malt en opportunités ;
5. **prépare les relances** une semaine après un e-mail resté sans réponse.

Tout est visible dans le tableau de bord : prospects, journal de chaque action, tâches, opportunités.

Claude tourne sur **ton abonnement**, sans frais d'API : le conteneur embarque Claude Code, authentifié par un jeton longue durée.

### Mettre en route sur le VPS

Le service s'installe dans `/opt/alpentic`, à côté des autres projets du serveur. Il passe par le Caddy partagé (`/opt/edge`) : le déploiement dépose `/opt/edge/sites/alpentic.caddy`, vérifie la configuration, puis recharge Caddy. Si la configuration est invalide, il revient à la précédente, pour ne jamais casser les autres sites.

1. **Le bot Telegram.** Écris à [@BotFather](https://t.me/BotFather), `/newbot`, et garde le jeton.
2. **Le jeton Claude.** Sur ton Mac : `claude setup-token`, et garde le jeton.
3. **Sur le VPS :**
   ```bash
   sudo mkdir -p /opt/alpentic && sudo chown ubuntu: /opt/alpentic
   # copie deploy/.env.example en /opt/alpentic/.env et remplis-le
   chmod 600 /opt/alpentic/.env
   ```
   Le domaine par défaut, `alpentic.57-131-160-102.sslip.io`, fonctionne tout de suite avec HTTPS. Remplace-le par `prospection.alpentic.com` quand le DNS existera.
   Laisse `TELEGRAM_CHAT_ID` vide au début : après le premier déploiement, écris `/start` à ton bot, il te répond ton identifiant. Mets-le dans `.env`, puis lance `docker compose up -d` dans `/opt/alpentic`.
4. **Dans GitHub** (*Settings > Secrets and variables > Actions*), crée `VPS_HOST`, `VPS_USER` (`ubuntu`) et `VPS_SSH_KEY`. Pour cette dernière, utilise une clé SSH dédiée au déploiement, dont la clé publique est dans `~/.ssh/authorized_keys` du VPS.
5. Pousse sur `main`, ou lance le workflow *Deploy prospection* à la main.

Le déploiement teste le code, construit l'image, la publie sur GitHub Container Registry, met à jour le VPS et vérifie que le service répond.

La base PostgreSQL n'est pas exposée sur internet. Elle est sauvegardée chaque nuit à 4 h dans `/opt/alpentic/backups` (14 jours conservés).

### Commandes utiles

```bash
cd /opt/alpentic
docker compose logs -f prospect                  # suivre l'agent
docker compose exec prospect node src/cli.ts collect   # lancer une tâche à la main
docker compose exec prospect node src/cli.ts enrich 12 45   # étudier des prospects précis
```

Sur Telegram : `/resume`, `/stats`, `/chercher`, `/etudier`, `/pause`, `/reprendre`. Tu peux aussi écrire normalement (« réécris le mail du prospect 12 en plus court ») : l'agent propose l'action et attend ton accord.

### Partager le bot dans un groupe

Tout le monde dans le groupe voit les messages du bot, mais seul toi peux agir. Les autres sont en lecture seule : leurs commandes sont ignorées, et un bouton leur répond « Lecture seule ».

1. Crée un groupe Telegram, ajoutes-y @Alpentic_bot et les personnes à inviter.
2. Écris `/start` dans le groupe : le bot répond l'identifiant du groupe (un nombre négatif).
3. Dans `/opt/alpentic/.env` :
   ```
   TELEGRAM_ADMIN_ID=<ton identifiant, l'ancienne valeur de TELEGRAM_CHAT_ID>
   TELEGRAM_CHAT_ID=<identifiant du groupe>
   ```
   puis `docker compose up -d prospect`.
4. Pour lui parler librement dans le groupe sans répondre à un de ses messages, désactive le mode confidentialité du bot : @BotFather → `/setprivacy` → Disable.

Pour donner des droits à quelqu'un, ajoute `TELEGRAM_USERS=123456789:stats+run` (plusieurs personnes séparées par des virgules). Son identifiant s'affiche quand il écrit `/aide`. Droits possibles :

| Droit | Permet |
|---|---|
| `stats` | `/stats` |
| `run` | `/chercher`, `/etudier`, `/resume` |
| `drafts` | valider, modifier ou ignorer les brouillons, donc envoyer des e-mails |
| `opportunities` | trier les opportunités |
| `admin` | tout, y compris `/pause` et la discussion libre |

### Travailler avec un commercial

Un commercial a un compte lié à son Telegram. Il prend des prospects, les fait avancer avec les mots du métier, et tu vois tout en direct dans le tableau de bord.

**L'ajouter**

1. Tableau de bord → **Équipe** → « Ajouter un commercial » (son prénom).
2. Le lien d'invitation s'affiche **une seule fois** (valable 7 jours, un seul usage). Envoie-le-lui : il l'ouvre, appuie sur *Démarrer* dans Telegram, et son compte est lié. Le groupe est prévenu.
3. Sur sa fiche, coche ses droits et indique l'adresse de son compte sur le site (pour les devis).

| Droit | Permet |
|---|---|
| Prendre des prospects | se servir dans les prospects libres (bouton 🙋 *Je prends*). Sans lui, il ne travaille que ceux que tu lui confies |
| Envoyer les e-mails | valider, modifier ou ignorer les e-mails préparés pour **ses** prospects (ils partent de ton adresse) |
| Faire des devis | créer sur le site, dans `/compte/devis`, des devis payables en ligne pour ses clients |
| Relancer une étude | faire réétudier un de ses prospects par l'agent (consomme l'abonnement Claude) |
| Voir les opportunités | consulter les appels d'offres et missions, en lecture seule |

Sans droit particulier, il peut toujours voir ses prospects, changer leur étape, ajouter des notes et les lâcher. Il ne voit jamais les prospects d'un collègue, ni le journal, ni les réglages.

**Étapes de vente** : 🆕 À contacter, 📵 Pas de réponse, ⏰ À rappeler, 💬 En discussion, 📅 RDV fixé, 📄 Devis envoyé, 🎉 Signé, ❌ Perdu. Le statut du prospect suit (contacté, a répondu, client, perdu) sans jamais reculer. Un RDV, un devis ou une signature est annoncé dans le groupe. *Ne plus contacter* enregistre l'opposition (RGPD) et écarte ses e-mails en attente.

**Ses commandes Telegram** (en privé avec le bot ; s'il les tape dans le groupe, la réponse lui arrive en privé) : `/dispo`, `/mes` (`/mes tout` avec les clos), `/fiche 12`, `/brouillons`, `/stats`, `/connexion`, `/aide`.

**Le site** : `/connexion` lui envoie un lien de connexion au tableau de bord (10 minutes, un seul usage, jamais dans le groupe). Il y retrouve *Mes prospects* et *À prendre*, et sur chaque fiche les mêmes boutons que dans Telegram, plus *Faire un devis* s'il a le droit.

**Ses devis** : son compte client sur le site (vérifié, même adresse que sur sa fiche) ouvre `/compte/devis`. Le client doit déjà avoir un compte. Il ne peut pas descendre sous le prix de départ de l'offre, l'acompte est celui des réglages, et il ne voit que ses devis. Tu reçois un e-mail à chaque devis.

**Le retirer** : *Désactiver* sur sa fiche. Il perd l'accès tout de suite (bot, tableau de bord, devis) et ses prospects en cours redeviennent libres. *Nouveau lien Telegram* délie son ancien compte (téléphone perdu).

### Développer

```bash
cd prospect
npm install
docker run -d --name alpentic-pg -e POSTGRES_PASSWORD=test -p 54329:5432 postgres:18-alpine
npm test           # 86 tests, sur une vraie base PostgreSQL
npm run typecheck
```

Node 26 exécute le TypeScript directement : pas d'étape de compilation.

### Règles de prospection

- Un e-mail ne part qu'après deux appuis dans Telegram, dans la limite de `MAIL_DAILY_CAP` par jour.
- Chaque e-mail indique comment ne plus être contacté. Une réponse « stop » est respectée automatiquement et définitivement.
- Une société n'est contactée qu'une fois, même si elle a plusieurs établissements.
- L'agent n'utilise que des adresses publiées par l'établissement lui-même. Il n'en invente jamais.
- Pas d'aspiration de LinkedIn, Malt ou Facebook : les plateformes passent par leurs alertes e-mail.
