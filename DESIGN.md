# Design system Alpentic

Page de démonstration : `/design-system` (non indexée).

## Intention

Un studio basé en Savoie, disponible à distance, qui crée des sites web en 7 jours et
automatise les tâches répétitives des entreprises, en France comme à l'étranger.
Accroche : « Vos tâches, on les automatise. Votre site, on s'en occupe. » (l'automatisation d'abord : c'est le cœur du métier)
Vocabulaire : on parle d'automatisations plutôt que d'IA, jamais de saison ni de station ;
Bourg-Saint-Maurice n'apparaît que dans le pied de page.
Fil rouge visuel : **la nuit**. Les automatisations sont les phares ambre qui travaillent
pendant que tout le monde dort.

L'élément mémorable est une seule scène Three.js (`NightScene`) : une nuée de points
qui reste collée pendant le hero et trois chapitres, et change de forme au scroll.
Tout le reste est calme : neige froide, texte net, très peu d'ornements.

## Logo « La trace »

Page de référence : `/identite` (non indexée) : logo, couleurs, générateur de signature Gmail, fichiers.

- Symbole : trois lignes de crête (opacités 35 / 65 / 100 %), la plus proche inachevée, tracée par le
  phare ambre. Mot-symbole « alpentic » en minuscules, Archivo 400 élargi (wdth 125), point du i = phare.
- Code : `components/logo.tsx` (`LogoMark`, `Wordmark`, `Logo`), géométrie dans `lib/brand.ts`
  (mot-symbole vectorisé, ne pas retoucher à la main).
- `mono` : phare dans la couleur du texte. Obligatoire sous `mix-blend-difference` (barre de navigation),
  où l'ambre virerait au bleu.
- Fichiers : `public/brand/` (SVG, PNG, avatar, bannières e-mail et LinkedIn). Icônes du site :
  `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`, `app/opengraph-image.png`.

## Couleurs

| Jeton | Valeur | Usage |
|---|---|---|
| `paper` | `#edf0f2` | neige, fond clair par défaut |
| `paper-2` | `#dfe4e9` | panneaux, section « Qui est derrière » |
| `chalk` | `#f8fafb` | cartes, texte sur nuit |
| `ink` | `#0a1630` | nuit : hero, chapitres, pied de page, texte |
| `muted` | `#586880` | texte secondaire sur fond clair |
| `glacier` | `#8ea4bf` | texte secondaire sur fond nuit |
| `signal` | `#ffb13b` | ambre des dameuses : agents, bouton principal, heures du journal |

L'ambre sert de **remplissage** ou de texte sur fond nuit, jamais de texte sur fond clair (contraste).

## Typographie

- **Archivo** variable, une seule famille. La largeur (`wdth` 110 → 125) donne la voix des titres,
  la graisse reste fine (250–300). `font-serif` est conservé comme alias de la version élargie.
- Titre du hero (`ProximityTitle`) : les lettres prennent du poids près du curseur, et une vague
  de graisse les traverse une fois à l'arrivée.
- **Geist Mono** uniquement pour le journal des agents (`t-log`).
- `t-label` : Archivo élargi, casse normale (plus de capitales espacées).

## Grille et rythme

- 12 colonnes, gouttière `--gutter` (16 → 32 px), marges latérales = gouttière.
- Espacement vertical des sections : `--section` (96 → 176 px).
- Chaque section commence par `SectionHead` : filet, `(01) Libellé` à gauche, compteur à droite.
- Rayon : 6 px pour les images et panneaux, cercle pour les boutons ronds. Rien d'autre n'est arrondi.

## Composants (`components/ui.tsx`)

- `Lines` : titre révélé ligne par ligne.
- `Label`, `SectionHead` : méta et en-têtes de section.
- `Statement` : paragraphe d'intention, première ligne en retrait, mots qui s'allument au scroll.
- `ArrowLink` : lien souligné qui se redessine, flèche ↗.
- `RoundButton` : bouton rond aimanté (`data-magnetic`).
- `PriceList` : une offre par ligne (nom, contenu, prix en serif).
- `Accordion` : questions entre filets.
- `PageHero` : en-tête des pages intérieures.
- `ServiceIndex` : sommaire des services, fond signal qui monte et fiche qui suit la souris.
- `DiagnosticChat` / `DiagnosticSection` : assistant de diagnostic. Questions guidées (puces), texte qui s'écrit mot à mot, puis réponse de l'IA en streaming (`/api/diagnostic`) et formulaire de devis (`/api/devis`). Panneau `chalk`, bulles utilisateur encre, un seul bouton signal (le devis).

## Navigation

- Barre du haut (non fixe) : `© Alpentic` qui glisse vers « Bourg-Saint-Maurice » au survol,
  liens dont le texte roule (`.roll`) avec un point sous le lien actif.
- Bouton rond aimanté, fixe en haut à droite, qui apparaît après 140 px de scroll (toujours visible sur mobile).
- Panneau latéral encre au bord courbe qui se redresse, liens en serif qui arrivent en cascade, voile sur la page, Échap pour fermer.
- Transition de page (`app/template.tsx`) : rideau encre avec le nom de la page, qui se lève avec un bord arrondi.

## Mouvement

- Courbe principale `--ease-out` `cubic-bezier(0.16, 1, 0.3, 1)`, transitions de 0,5 à 1,3 s.
- Titres : lignes qui montent de leur masque. Paragraphes : fondu + 40 px.
- Défilement doux (Lenis), parallaxe légère sur le logo de pied de page.
- Tout est coupé avec `prefers-reduced-motion`.

## 3D

- Accueil : `NightScene` (components/night-scene.tsx), 28 000 points (15 000 sur mobile) dans un seul
  shader. Quatre formes, choisies par la position des sections `data-chapter` :
  0. massif savoyard en courbes de niveau, parcouru par 9 agents ambre avec traînée ;
  1. fenêtre de site web (bouton en ambre) ;
  2. réseau d'agents (nœuds ambre = agents) ;
  3. flux d'automatisation qui converge vers un agent central.
  Transitions décalées par particule avec un tourbillon, caméra qui passe de la vue plongeante
  à la vue de face, curseur qui écarte les points. Cadrage à droite sur ordinateur, en haut sur
  téléphone (chapitres allongés à 165lvh pour laisser chaque forme seule à l'écran).
- Rendu coupé hors écran et onglet caché ; mouvement réduit = image fixe ; sans WebGL, le ciel CSS suffit.
- `PortraitScene` reste sur la section « Qui est derrière ».

## Langues

- Français sur les adresses sans préfixe (`/web-ia`), anglais sous `/en` (`/en/web-ia`). Les pages vivent dans `app/[lang]/` ; `proxy.ts` réécrit les adresses françaises vers `/fr/…` en interne et renvoie `/fr/…` vers l'adresse sans préfixe.
- Premier passage sur l'accueil : un navigateur qui n'est pas en français part sur `/en`, sauf si le cookie `NEXT_LOCALE` (posé par le sélecteur FR / EN) dit le contraire.
- Chaque page porte ses textes dans deux objets `fr` et `en` ; `en` est typé `typeof fr`, donc une traduction manquante casse la compilation. Contenu partagé : `contentFor(locale)` dans `lib/content.ts`.
- Le chat de diagnostic envoie la langue à l'API : l'IA répond en anglais britannique sur `/en`.
- Pages internes (`/design-system`, `/identite`) : français seulement.
