# Espace thérapeutes — mode d'emploi

Sous-application d'appels pour les thérapeutes en centre, à côté du CRM du bureau.
L'écran d'appels est un fichier séparé ; le CRM `index.html` lui répond par deux onglets, « Gestion
centre » (ce qu'on leur ouvre) et « Dashboard thérapeutes » (ce qu'elles en font).

- Écran : `therapeutes.html` → https://crmnews.netlify.app/therapeutes.html
- API : `netlify/functions/therapeutes-api.js`
- Habillage : `assets/da-tokens.css` et `assets/mabeautyplus-logo.svg` (DA MAbeautyplus officielle)

**État : en production depuis le 2 novembre 2026.** La variable `CODES_THERAPEUTES` est posée
sur le projet `crmnews` et les cinq centres ont été vérifiés contre le vrai Airtable.
Les codes eux-mêmes ne sont pas dans ce dépôt — ils ont été transmis à part.

## Le principe

À la connexion, la thérapeute donne **son prénom** et **le code de son centre**. Ce code ne sert pas seulement à entrer :
c'est lui qui détermine, côté serveur, les prospects qu'elle a le droit de voir et de modifier.
Le centre n'est jamais envoyé par le navigateur, il est déduit du code dans la fonction Netlify.

Différence majeure avec le CRM du bureau : **le token Airtable ne quitte jamais le serveur.**
Le navigateur de la thérapeute ne le voit jamais.

## Ce qu'elle voit

Uniquement les prospects **que le bureau lui a ouverts**, dans son centre, et dont le statut est
`Nouveau`, `Réinscrit`, `À rappeler`, `R2`, `R3` ou `Bilan annulé`.

`Réinscrit` et `Bilan annulé` ont été ouverts aux centres le 5 nov. 2026 : le livret demande de
refaire la procédure comme pour un nouveau dans le premier cas, et de rappeler pour comprendre
l'annulation dans le second.

`À rappeler` est revenu le 6 nov. 2026, à la place de `Potentiel`. C'est la case du prospect qui a
répondu et demande qu'on le rappelle **sans heure convenue** : la seule suite qui garde la fiche
dans la pile sans ouvrir de champ de date. Le livret le décrit comme un « suivi individualisé selon
la réponse du prospect ». Il a fallu le remettre aussi dans le pipeline du bureau : `STATUTS_MASQUES`
le cachait depuis le 5 nov., ce qui aurait rendu introuvables au bureau les fiches posées par les
centres. La constante existe toujours, vide.

`Potentiel` a fait l'aller-retour, et deux fois. Retiré le 6 nov. 2026 parce que rien n'en sortait
— 170 fiches y dormaient et la pile ne faisait que grossir — il est revenu le 16 nov. au matin,
puis **ressorti le même jour** : le bureau a tranché, ces 248 fiches ne sont pas le travail des
centres. Ne pas le remettre sans le lui demander. Le bouton qui posait ce statut reste `Perdu`.

**Deux soins sont écartés en plus du statut**, depuis le 16 nov. 2026 : `Anti-âge` et `Calendly`.
Le bureau les garde pour lui, quel que soit le statut de la fiche. `Calendly` n'est pas un soin au
sens strict — c'est la marque d'un rendez-vous pris en ligne, que le bureau traite lui-même. La
liste vit dans `SOINS_HORS_CENTRES` (la fonction) et `GESTION_SOINS_EXCLUS` (`index.html`), deux
constantes **jumelles** au même titre que les listes de statuts. Le filtre est appliqué côté
serveur : une fiche `Anti-âge` n'arrive jamais dans le navigateur d'une thérapeute, et la rangée
de pastilles de l'espace d'appels n'en montre donc aucune trace.

**Un rendez-vous Calendly à venir écarte la fiche**, depuis le 20 nov. 2026 et quel que soit son
statut. La personne a déjà son rendez-vous : l'appeler n'a pas de sens, et ça arrivait
régulièrement. Le statut ne suffisait pas — le routage ne passe pas toujours la fiche en
`Calendly pris`, si bien qu'on trouvait des fiches encore en `Nouveau` avec un rendez-vous dans
trois jours.

**C'est la date, et elle seule, qui décide :**

| `RDV Calendly` | La fiche |
|---|---|
| vide | reste dans la pile |
| date passée | reste dans la pile |
| aujourd'hui ou plus tard | disparaît |

`OR({RDV Calendly}=BLANK(),IS_BEFORE({RDV Calendly},TODAY()))`, dans `SANS_CALENDLY_A_VENIR`
(la fonction), jumelle de `gestionCalendlyAVenir()` dans `index.html`. Filtre côté serveur : la
fiche n'arrive jamais dans le navigateur de la thérapeute.

**Ne pas élargir à « toute trace de Calendly ».** C'était la première version, et elle était
fausse. Mesure du 20 nov. 2026 : 85 fiches visibles portaient une trace quelconque de Calendly (la
case, la date ou l'état), mais **70 d'entre elles avaient un rendez-vous déjà passé**, et
**aucune n'était en `Nouveau`** :

| Statut des 70 à rendez-vous passé | |
|---|---|
| R2 | 30 |
| R3 | 19 |
| `Bilan annulé` | 10 |
| `À rappeler` | 6 |
| `Réinscrit` | 5 |

Autrement dit : des fiches que les thérapeutes avaient elles-mêmes remises dans le cycle, et dix
`Bilan annulé` qui attendent précisément qu'on rappelle pour reprogrammer. Les écarter cassait le
suivi. **Décision du bureau le 20 nov. 2026 : un Calendly passé ou annulé reste le travail du
centre.** Il n'y avait que 9 fiches avec un rendez-vous devant elles, dont trois en `Nouveau` —
c'est ça, et seulement ça, qu'il fallait retirer.

La case `Calendly` et `Statut RDV Calendly` ne servent pas à ce filtre : la case n'est jamais
cochée sans date (vérifié : les 52 fiches cochées portaient toutes une date), et l'état du
rendez-vous dit ce qu'il est devenu, pas s'il est à venir.

À l'inverse, un `Calendly pris` **posé depuis un centre** n'écrit ni la date ni la case — les KPI
Calendly de la vue Direction doivent rester le reflet des vraies prises de RDV par l'outil. Cette
fiche-là sort par son statut, qui n'est pas dans `STATUTS_A_APPELER`. Les deux mécanismes sont
complémentaires : ne pas en retirer un en croyant que l'autre suffit.

Deux angles morts assumés. `TODAY()` est en UTC : un rendez-vous entre minuit et 1 h du matin,
heure de Paris, compterait pour la veille — les créneaux vont de 8 h à 19 h. Et
`chargerSiAutorise()` ne vérifie que le centre : une thérapeute dont l'onglet est resté ouvert
garde l'identifiant d'une fiche qui vient de prendre un Calendly et peut encore l'enregistrer, le
temps que sa liste se relise (90 s au plus). Elle n'y écrit que ses notes d'appel.

Cette liste existe en deux endroits qui **doivent rester jumeaux** : `STATUTS_A_APPELER` dans la
fonction, et `GESTION_STATUTS` dans `index.html`. Si le bureau peut ouvrir une fiche que l'espace
thérapeutes ne sait pas montrer, elle disparaît sans un mot. Attention aussi au doublon
`'Bilan annulé '` (avec une espace finale) qui traîne dans les options Airtable : aucune fiche ne
le porte, mais la formule ne le capterait pas.

### Ce qu'un centre voit : tout, sauf ce qu'on lui retire

**Le 16 nov. 2026, la règle s'est inversée.** Avant, le bureau ouvrait les fiches une par une
chaque matin depuis l'onglet **Gestion centre** (case `Dispo thérapeutes`) et un centre ne voyait
rien d'autre. En pratique les thérapeutes rappelaient déjà presque tout le monde, et la corvée ne
servait plus à rien.

Maintenant un centre voit **tout ce qui reste à appeler chez lui**, sauf ce que le bureau a
explicitement retiré. L'exception se coche dans le même onglet, sur un nouveau champ
`Retirée des centres` (`fld7H23Lh5QpV5z9l`) : vide partout au départ, donc rien à migrer. Le filtre
reste appliqué **côté serveur**, dans `listerProspects` — forger la requête à la main ne fait pas
apparaître une fiche retirée.

`Dispo thérapeutes` et `Dispo thérapeutes depuis` **restent dans la table** avec leurs anciennes
valeurs, et plus rien ne les lit : ne pas les supprimer, des Zaps et des vues Airtable peuvent
encore s'y référer. Le serveur ne les écrit plus non plus — avant, il décochait la case quand une
fiche quittait la pile ; ce n'est plus utile, le statut suffit à la faire disparaître.

Volumes au 16 nov. 2026, **avant** le retrait de `Potentiel`, `Anti-âge` et `Calendly` : Sérignan
251 fiches, Le Grau-du-Roi 209, Avignon 209, Le Crès 84, Pollestres 77, Cabestany 51. Ces trois
retraits enlèvent environ 341 fiches de l'ensemble (248 `Potentiel`, ~75 `Anti-âge`, ~18
`Calendly`), soit un peu plus d'un tiers. **328 fiches en `Nouveau` n'ont aucun
centre et c'est normal** : ce sont des inscrites au webinaire qui n'ont pas encore pris de
rendez-vous. Le centre se remplit au moment du RDV, et la fiche apparaît alors dans sa pile. Ne
pas les compter comme des leads perdus.

La liste est classée par urgence, et depuis le 6 nov. 2026 **les nouveaux passent devant** :
`Nouveau` et `Réinscrit` que personne n'a encore appelés, puis les rappels en retard, puis les
jamais appelées dont le statut dit le contraire, puis les rappels à venir, puis le reste — les plus
anciennes d'abord à l'intérieur de chaque rang, pour que personne ne reste au fond de la pile
(`priorite()`). Un nouveau à qui on a promis un rappel à une heure à venir attend cette heure : la
promesse passe devant la fraîcheur. Deux autres tris sont proposés : les plus anciennes d'abord, ou
par prénom.

**La pastille de la carte dit depuis quand la fiche porte son statut** (« depuis 6 jours »), parce
que c'est ça qui montre qu'on est en train de l'oublier. Elle remplace depuis le 6 nov. 2026 les
anciens libellés « À rappeler maintenant », « Jamais appelée » et « N appels passés ». Seule
exception, le rappel promis à une heure encore à venir : là c'est l'heure qui s'affiche. La date
vient de `Statut changé le`, calculé par Airtable ; ce champ reste vide tant que le statut n'a
jamais bougé, et c'est alors la création qui fait foi — une fiche née `Nouveau` porte bien ce
statut depuis sa création (`depuisStatut()`).

**La rangée de filtres montre tous les statuts de la pile**, dans l'ordre du process, même à zéro :
la pastille reste en place, grisée, et ne se clique pas (`STATUTS_LISTE`). **Les pastilles ne
portent pas leur compte**, et il n'y a pas de rangée de compteurs au-dessus : voir « 154 à
appeler » et « 51 en retard » en ouvrant l'application décourage avant le premier appel (24 nov.
2026 — `dessinerCompteurs` et `faitAujourdhui` ont été retirés avec). Le compte reste calculé dans
`dessinerFiltres`, il ne sert plus qu'à griser les statuts vides. Avant, elle n'affichait que les
statuts présents et changeait de forme d'un chargement à l'autre — un centre sans réinscrit ne
savait pas que le filtre existait. Un statut inattendu, si le bureau en ajoute un, se glisse à la
fin plutôt que de passer inaperçu.

**Chaque statut a sa teinte**, prise dans la rampe « terrain » de la charte, de la fiche la plus
fraîche à la plus travaillée : Nouveau et Réinscrit (1), Bilan annulé (2), À rappeler (3), R2 (4),
R3 (5) — `À rappeler` a repris le 6 nov. 2026 le cran laissé libre par `Potentiel`. La carte
prend le fond, la pastille de statut et la pastille de filtre prennent le texte (`TEINTES_STATUT`).
Un statut absent de la table reste sur carte blanche — la rampe ne s'invente pas, elle n'a que cinq
crans. Le liseré de gauche continue, lui, de marquer l'urgence : les deux informations se lisent
d'un coup d'œil sans se confondre.

Comme le fond est pris par la teinte, le survol et la sélection se marquent au filet et à l'ombre.
**Ces règles doivent rester après les règles `.teinte-N` dans la feuille de style** : à spécificité
égale, la dernière gagne, et la teinte effacerait le liseré aqua de la carte sélectionnée.

Au-dessus de la liste, une pastille par statut, sans compte ; la rangée disparaît quand la pile est
vide, il n'y aurait rien à filtrer. Le filtre et le tri ne sont pas mémorisés
d'une session à l'autre : la journée commence sur la liste complète, classée par urgence.

Sur la fiche : le **statut en cours et depuis quand** (« R2 · depuis 9 jours », en tête du bloc
d'identité), l'identité, le téléphone cliquable, d'où vient le prospect, depuis quand, les réponses
au formulaire Facebook quand il y en a, la note interne du bureau, et l'historique des appels.

L'ancienneté du statut vient de `Statut changé le`, un champ **calculé par Airtable** (« last
modified time » restreint au seul champ `Statut`). Il se met à jour tout seul d'où que vienne le
changement — bureau, centre, automatisation, saisie directe dans la table — et il était déjà
rempli rétroactivement à sa création, d'après l'historique des révisions. Aucune des deux
applications ne l'écrit, et aucune ne le peut.

`Rappel thérapeute` a rejoint `CHAMPS_LUS` et `CHAMPS_ECRITURE` le 1er déc. 2026.
`Appel 1/2/3 depuis centre` et `Date Bilan Placé` ont rejoint `CHAMPS_LUS` le 3 déc. 2026, pour
« Les résultats du centre ».

Jamais envoyés au navigateur : montant de cure, thérapeute, champs webinaire, Calendly, et tout
ce qui ne figure pas dans `CHAMPS_LUS`.

### Quand la liste est relue

L'application ne garde aucune copie : chaque lecture remplace toute la liste par ce que dit
Airtable à cet instant, et la fonction répond en `Cache-Control: no-store`. Elle relit à la
connexion, au bouton **Actualiser**, toutes les **90 s**, et — depuis le 19 nov. 2026 — **dès que
la page revient au premier plan** (`visibilitychange`, `pageshow`, `focus`), avec un garde-fou de
30 s pour ne pas rappeler Airtable à chaque aller-retour.

Ce dernier point n'est pas un confort. iOS et Android **gèlent les minuteries d'un onglet en
arrière-plan** : la thérapeute verrouillait son téléphone, le reprenait vingt minutes plus tard, et
rien ne relisait quoi que ce soit. Elle voyait encore « Nouveau » sur une fiche depuis passée en
« Calendly pris », et appelait quelqu'un qui avait déjà son rendez-vous. Ne pas retirer ces trois
écouteurs en croyant que la minuterie suffit : elle ne tourne que si l'écran est allumé.

Le jeton `#age-liste` dans la barre dit l'âge de ce qui est affiché — « à jour », puis « il y a
N min », et il passe en ambre au-delà de 5 minutes.

### Ce qu'elle tape ne vit pas qu'à l'écran

Une relecture de la liste **redessine la fiche entière** (`dessinerFiche()` refait tout son HTML).
Donc tout champ rempli depuis le dossier Airtable repart à vide à chaque relecture, et le texte
tapé mais pas encore enregistré disparaît. C'est arrivé en production : une thérapeute mettait
plus de 90 secondes à écrire une note d'appel, et la perdait d'un coup sans avoir rien touché.

Depuis le 20 nov. 2026, deux garde-fous, et il faut les deux :

1. **Chaque lettre tapée part dans `etat`.** « Ce qu'il faut retenir » se dessine depuis
   `etat.notes`, pas depuis `p['notes' + n]`, et un `oninput` l'y recopie — exactement comme
   `etat.antecedents` le fait depuis le départ. Même si la fiche est redessinée, le texte revient.
   La correction d'une ancienne note suit la même règle avec `etat.noteBrouillon`.
2. **`charger()` ne redessine pas pendant qu'elle écrit.** `saisieEnCours()` regarde si le curseur
   est dans un champ de `#fiche` et, si oui, la relecture passe son tour. Sans ça, un redessinage
   en pleine saisie **ferme le clavier du téléphone** et fait sauter le curseur, même avec le texte
   gardé en mémoire. Le bouton **Actualiser** passe outre (`charger(true)`) : c'est une demande
   explicite, et le point 1 protège son texte.

**Tout nouveau champ de la fiche se branche sur `etat`, jamais sur le dossier Airtable seul.** Les
boutons, les cases et la date de rendez-vous le font déjà ; c'est la règle de la fiche, pas une
précaution de plus.

Reste un cas, assumé : si elle tape une note sur une personne puis **ouvre la fiche d'une autre**,
le texte non enregistré est perdu. Elle a changé de personne volontairement, et on repart
toujours de ce que porte la fiche ouverte — jamais du brouillon d'une autre.

### Quand le bureau publie une nouvelle version

Une thérapeute qui garde son onglet ouvert toute la journée continue de faire tourner la version
qu'elle a chargée le matin : un correctif déployé à 11 h ne l'atteint pas. Elle n'a aucun moyen de
le savoir, et personne ne va lui demander de recharger sa page cinq fois par jour.

`verifierVersion()` règle ça sans numéro de version à tenir à jour. Netlify sert chaque fichier
avec un **ETag** qui change dès que son contenu change (vérifié : `HEAD` sur
`/therapeutes.html` répond `200` avec son `etag`, sans transférer la page). L'application retient
celui de la page au premier chargement et le recompare à chaque lecture de liste — donc toutes les
90 s et à chaque retour au premier plan. S'il a changé, le bandeau `#bandeau-version` apparaît
sous la barre avec un bouton **Mettre à jour** qui fait un simple `location.reload()`.

**Elle n'est jamais rechargée à sa place.** Elle peut être en train d'écrire une note ou d'avoir
quelqu'un au téléphone : le bandeau attend qu'elle clique. Après le clic, le code du centre étant
dans `localStorage`, elle se retrouve directement dans sa liste, sans ressaisir quoi que ce soit.

Le coût est d'une requête `HEAD` toutes les 90 s, sans corps. Ne pas la remplacer par un `GET` :
ce serait 110 Ko rapatriés toutes les 90 secondes sur le forfait mobile de chaque centre.

## Ce qu'elle peut écrire

Date d'appel, « a répondu » ou non, notes du cycle en cours, la case SMS / vocal, et la suite
qu'elle donne à l'appel.
**Elle ne choisit aucun statut** : ce champ n'est pas dans `CHAMPS_ECRITURE`, et un statut glissé
dans la requête est ignoré.

### Les documents du bureau dans l'application

**Ils sont servis tels quels : ce sont les PDF du bureau**, pas des retranscriptions. Le bouton
**Documents** de la barre ouvre un panneau par-dessus l'espace, et seules les pages du document
choisi s'affichent — ni barre d'outils, ni volet de miniatures. Une seule version circule donc —
la sienne, celle que les thérapeutes ont aussi sur papier — et une nouvelle version se répercute en
remplaçant le fichier, sans toucher au code.

La liste vit dans la constante **`DOCUMENTS`**, dans l'ordre des onglets :

| Onglet | Fichier | Ce que c'est |
| --- | --- | --- |
| Process commercial | `assets/livret-commercial-therapeutes.pdf` | Le livret de formation du bureau, 22 pages (version du 16 nov. 2026) |
| Pressodynamie | `assets/fiche-medecin-pressodynamie.pdf` | Fiche d'information Starvac, 1 page |
| Luxothérapie | `assets/fiche-medecin-luxotherapie.pdf` | Fiche d'information Luxopuncture, 1 page |
| Électrostimulation | `assets/fiche-medecin-electrostimulation.pdf` | Fiche d'information I-Shape, 1 page |

Les trois fiches ont été ajoutées le 9 nov. 2026. Elles ne sont pas faites pour la cliente : elles
sont **à remettre à son médecin**, pour qu'il écarte une contre-indication avant que le protocole
commence. Chacune décrit l'appareil, ce que dit la littérature, et la liste des contre-indications.

**Le livret est remis à jour en remplaçant le fichier, et seulement lui.** À chaque nouvelle
version, comparer les deux PDF mot pour mot (`pdftotext -layout` puis `diff`) : les quatre scripts
recopiés dans `MESSAGES` doivent rester identiques, sinon il faut les reprendre dans le code.

**Version du 16 nov. 2026.** Elle ajoute les modalités de paiement et le prix du bilan en page 20 :
règlement en 4 fois par carte, voire 10 ou 12 fois ; premier rendez-vous d'une heure offert si une
cure démarre, facturé **129 €** sinon. Les scripts de `MESSAGES` sont inchangés.

Deux choses de la version du 9 nov. ont disparu en chemin, sans que ce soit demandé — ce PDF a
visiblement été reconstruit depuis un master plus ancien :

- le bloc **« Traçabilité obligatoire — votre prénom à chaque étape »** de la page 12 ;
- le tarif « 59 € par séances, cures de 12, 15 ou 20 séances », revenu à « 59 € par prestation ».

Rien à changer dans le code pour autant : ces deux passages appartiennent au discours d'appel, qui a
quitté l'application le 6 nov. 2026. Et l'exigence du prénom reste, livret ou pas : elle fait vivre
`Appel N thérapeute`, donc le Dashboard thérapeutes et la mention « par X » des cartes.

**Ajouter un document** tient en deux gestes : poser le PDF dans `assets/` et ajouter une entrée à
`DOCUMENTS` (`cle`, `onglet`, `surtitre`, `titre`, `phrase`, `fichier`, `ouvrir`, `pages`). Rien
d'autre : l'onglet, l'en-tête, le lien « Ouvrir à part » et le dessin des pages en découlent.

**Chaque document garde ses pages pour la session** (`etatsDocs`), et le dessin va jusqu'au bout
même si la thérapeute change d'onglet ou referme le panneau : le passage suivant est immédiat. Le
panneau rouvre sur le dernier document lu.

**`chargerPdfJs` garde sa promesse** (`pdfJsEnRoute`). Sans cela — défaut trouvé le 9 nov. 2026 en
basculant vite d'un onglet à l'autre — deux documents demandés coup sur coup posaient chacun leur
balise `<script>`, pdf.js s'exécutait deux fois, et les documents déjà ouverts restaient suspendus
sur un ouvrier remplacé : aucune page ne s'affichait plus, sans la moindre erreur en console.

Il a d'abord été retranscrit dans une constante `LIVRET`, le 6 nov. 2026 ; remplacé le même jour
par le PDF, à la demande du bureau. La retranscription dérivait du fichier au premier changement,
et les chiffres n'étaient déjà plus les mêmes des deux côtés.

**On ne confie pas le PDF au lecteur du navigateur**, et donc pas d'`<iframe>` du tout. Deux
raisons, dans cet ordre :

1. Le lecteur arrive avec sa barre d'outils, son volet de miniatures et son gris d'atelier, au
   milieu d'un espace de travail qui suit la charte. Les paramètres d'affichage (`#toolbar=0`,
   `#navpanes=0`) ne servent plus à rien : Chrome les ignore, et le cadre reste blanc — essayé le
   6 nov. 2026.
2. `netlify.toml` met `X-Frame-Options: DENY` sur tout le site, et `DENY` interdit le cadre même à
   sa propre origine (vérifié : `contentDocument` est nul). Il aurait donc fallu passer par un blob
   de toute façon.

**Les pages sont dessinées par pdf.js** (3.11.174, cdnjs), puis aplaties en JPEG et affichées comme
des images empilées. L'aplatissement est ce qui rend la chose tenable : vingt-deux toiles ouvertes
coûteraient des centaines de méga-octets, vingt-deux images en coûtent six, et le navigateur décide
seul de ce qu'il garde décodé. Mesuré : première page en 0,4 s, les vingt-deux en 12 s — elles
arrivent pendant qu'elle lit — puis réouverture immédiate, 4 Mo de tas JS.

**Si pdf.js ne se charge pas** — CDN coupé, réseau d'un centre qui filtre — on retombe sur un grand
lien qui ouvre le document dans le lecteur du système. C'est la seule dépendance externe de
l'application avec la feuille de style de la charte ; elle doit rester facultative.

Les PDF sont en revanche **servis publiquement** : l'espace thérapeutes s'ouvre avec un code, pas
ses fichiers statiques. `robots.txt` interdit l'indexation de tout le site, mais qui connaît l'URL
peut lire le livret. Si cela devient gênant, la parade est de les faire passer par la fonction,
derrière le code du centre, en base64. Les trois fiches médecin sont en revanche faites pour sortir
du centre : elles ne portent aucune mention interne.

Les textes restés dans le code sont ceux de l'appel, et eux seuls. Les crochets (`[Prénom]`,
`[Votre prénom]`, `[Nom du centre]`, `[Ville]`, `[Nom de famille]`) sont remplis à l'affichage par
`remplir()` ; ce qui reste inconnu s'affiche en clair, pour qu'elle voie le trou à combler.

- **`MESSAGES`** — le message à laisser quand personne ne décroche, choisi par
  `ETAPE_DU_STATUT` d'après le statut du prospect : note vocale (Nouveau, Réinscrit), SMS R2,
  SMS R3, SMS de reprise (Bilan annulé). Un statut absent de `ETAPE_DU_STATUT` n'a pas de message
  figé. Le SMS de reprise n'a pas de texte figé dans le livret : on affiche la consigne,
  **on n'invente pas de script**.

Pas de bouton « copier » : le téléphone des thérapeutes n'est pas relié à leur ordinateur.

**Le panneau se referme d'un clic à côté de la carte** (`#docs`, classe `.voile`), ou par Échap,
ou par le bouton Fermer : c'est le geste le plus court pour revenir aux informations du client. Un
clic *dans* la carte ne ferme rien — le test porte sur `e.target === this`. Le panneau se redessine
à chaque ouverture, pour que les crochets portent le prénom du prospect ouvert à cet instant-là.

**Le discours a quitté la fiche le 6 nov. 2026.** Il y vivait dans un pliant qui, déplié, ajoutait
près de 800 pixels entre l'identité de la personne et le formulaire d'appel. La carte des
vérifications reste, elle, repliée (`details.pliant`) et doit le rester ; sa barre annonce son état
(« Rien de validé », « Un point sur deux », « Les deux points sont validés ») pour qu'on sache sans
ouvrir.

**Le SMS de dernière relance (étape 5) n'est pas proposé pendant l'appel.** Une fiche passée en
« Injoignable » quitte la liste du centre, et à R3 le message à envoyer est celui de R3 — en montrer
deux dans le même appel reviendrait à multiplier les relances, ce que le livret interdit. Le texte
dort dans `MESSAGES.injoignable` et se lit dans le PDF : il attend qu'on décide qui l'envoie, le
bureau ou le centre si on lui ouvre le statut.

### « À rappeler le » — le pense-bête du centre

Depuis le 1er déc. 2026, la fiche porte une carte **« À rappeler le »** : un champ de date et
d'heure que la thérapeute remplit quand elle a eu quelqu'un au téléphone et qu'on lui a dit
« rappelez-moi mardi vers 14 h ».

**Ce rappel n'est branché sur rien.** Il ne change pas le statut, ne classe pas la fiche, ne la
fait pas remonter dans la liste, n'entre dans aucun tri ni aucune pastille, et aucune
automatisation ne le lit. Il n'a rien à voir avec les deux autres dates du même nom :

| | À qui il appartient | Ce qu'il déclenche |
| --- | --- | --- |
| `Prochain rappel` | au bureau | classe la fiche dans la pile d'appels (`priorite()`), effacé par `arappeler` et par `bilan` |
| `RDV Calendly` | au tunnel d'inscription | le rendez-vous téléphonique avec une commerciale |
| `Rappel thérapeute` | **au centre** | rien : il s'affiche, c'est tout |

C'est pour cette raison qu'il a son propre champ Airtable, `Rappel thérapeute`
(`fldrvGRQdrn7BG8Mk`, date-heure, Europe/Paris) : le mélanger à `Prochain rappel` aurait fait
dormir des fiches dans la pile d'appels sans que personne l'ait demandé.

**Il s'enregistre seul.** La carte a son propre bouton « Enregistrer le rappel » et son lien
« Effacer », sur le modèle de la correction d'une note : la requête ne porte que
`rappelTherapeute`, sans date d'appel, sans statut, sans suite — donc sans marque
`Appel N depuis centre` ni signature. On peut poser ou corriger la date sans avoir d'appel à
déclarer, et le bouton reste grisé tant que rien n'a changé. Une valeur vide envoie `null`, qui
efface le champ.

**Où il se voit** : en étiquette dans l'en-tête de la fiche, en étiquette mauve sur la carte de la
liste (sans changer l'ordre), et dans la carte elle-même. Les collègues du même centre le voient
aussi — c'est le rappel du centre, pas celui d'une personne.

### « Les résultats du centre » — ses chiffres, et ses fiches de bilan

Demandé le 3 décembre 2026. Un bouton **« Mes résultats »** dans la barre ouvre un panneau qui
montre au centre ce qu'il a fait : appels passés, personnes jointes, bilans placés, cures vendues,
CA des cures et primes, pour la période choisie (ce mois-ci, mois dernier, 30 jours, depuis le
début). Un tableau donne la même chose thérapeute par thérapeute, la ligne de celle qui est
connectée en surbrillance. Dessous, **les bilans qu'elle a placés** : une liste cliquable qui ouvre
la fiche de la cliente **en lecture seule** — ces fiches ont quitté la pile d'appels, il n'y a plus
rien à y enregistrer, on les relit avant que la personne vienne au centre.

**Un centre ne voit que son centre, et c'est le serveur qui le garantit.** Le navigateur envoie
`action: "stats"` et rien d'autre : le centre est déduit du code, et les deux requêtes Airtable
partent avec un filtre `{Centre}` construit ici. Aucun enregistrement d'un autre centre n'entre
dans le calcul, donc aucun n'en sort — pas même caché dans la réponse.

Les règles de comptage sont les **jumelles de celles du CRM**, et doivent le rester, sinon le
centre et le bureau n'afficheront pas le même chiffre et c'est le bureau qui aura raison :

| Ce qui est compté | La jumelle dans `index.html` |
|---|---|
| appels, jointes, bilans, cures | `therapStats()`, section « Dashboard thérapeutes » |
| prime | `renderDirPrimesBloc()`, vue Direction |

Un appel ne compte que s'il porte la trace « depuis centre ». Un bilan et une cure reviennent à la
thérapeute du **dernier appel** de la fiche, à condition que ce dernier appel vienne d'un centre.
La prime est de 2 % du HT de la 1re cure (montants CRM News en TTC, donc divisés par 1,2), due
seulement si CRM News nomme **la même** thérapeute que celle du dernier appel — jamais sur une
déduction — et seulement depuis le 1er novembre 2026. Un avoir en reprend 2 %.

Le panneau dit en toutes lettres que **le montant affiché est un calcul, pas un bulletin** : c'est
le bureau qui arrête ce qui est versé.

**CRM News est une seconde base** (`appI97jEL2mSCg3Wc`, table `Clients`), lue elle aussi filtrée
sur le centre. Si le jeton du serveur n'y a pas accès, le panneau reste lisible : les appels et les
bilans s'affichent, les colonnes cures / CA / prime disparaissent, et un message dit au centre quoi
demander au bureau. À vérifier en mise en service : le `AIRTABLE_PAT` de Netlify doit avoir la base
CRM News dans ses droits, sinon ni le CA ni les primes n'apparaîtront.

**Ce que le bilan est devenu.** Repéré le 8 décembre 2026 : la liste montrait « RDV 08/12 à 16:00 »
pour une cliente qui avait annulé le matin même. `Bilan placé le : ` et `Date Bilan Placé` ne sont
jamais effacés — une fiche qui repart en R2 après une annulation garde la trace de son ancien
rendez-vous. Le bilan **reste compté** (elle l'avait obtenu, c'est sa performance, et c'est ce que
compte le bureau), mais chaque ligne porte désormais son état d'aujourd'hui, calculé côté serveur
par `etatDuBilan()` à partir du statut :

| État | Statut de la fiche | Ce que la thérapeute lit |
|---|---|---|
| `avenir` | Bilan placé, RDV à venir | Rendez-vous à venir — « RDV **le** 19/12 » |
| `attente` | Bilan placé, RDV passé | RDV passé · suite non notée |
| `annule` | Bilan annulé | Annulé, avec la raison |
| `noshow` | RDV manqué | Non venue |
| `repartie` | R2, À rappeler, Injoignable, Perdu… | Repartie dans la pile, + le statut du jour |
| `venue` | Non convertie, ou Bilan réalisé | Venue au centre |
| `cure` | Converti | Venue · cure signée |

La liste est rangée en trois groupes — **À venir**, **À reprendre**, **Venues au centre** — et le
compte se lit « 26 placés · 2 à venir · 10 à reprendre · 14 venues ». Seul l'état `avenir` écrit
« RDV **le** » : partout ailleurs c'est « RDV **du** », pour qu'on n'attende personne pour rien.

`Raison annulation`, `Bilan réalisé` et `Bilan confirmé` ont rejoint `CHAMPS_LUS` à cette occasion.

La lecture est plafonnée à 4 000 fiches par période ; au-delà le panneau le dit et invite à
resserrer la période.

**« Airtable est momentanément saturé. Réessayez dans une minute. »** Ce message remplace depuis
le 10 déc. 2026 une erreur technique illisible. Airtable n'accepte que 5 requêtes par seconde et
par base, toutes sources confondues : l'espace thérapeutes, le CRM du bureau et les automatisations
lisent les mêmes bases. Les résultats du centre en demandent une quinzaine à la suite ; ils sont
désormais espacés, et un refus passager est rattrapé tout seul. Si le message apparaît quand même,
il n'y a rien à réparer : attendre une minute et rouvrir « Mes résultats » suffit.

### Ce qu'il faut vérifier

Trois points que le livret fait valider avant de placer un bilan : `Habite à proximité`,
`Peut venir chaque semaine` (cases) et `Antécédents médicaux` (texte libre). Le point de vigilance
du livret accompagne les antécédents : cancer de moins de 5 ans → avis médical avant le
rendez-vous, et un appel 15 jours après. Le CRM les affiche sous « Vérifié au téléphone ».

**Les trois ne sont plus au même endroit depuis le 12 nov. 2026.** Les deux cases restent dans le
pliant « Ce qu'il faut vérifier », en haut : ce sont des conditions à connaître avant de proposer un
bilan. Les **antécédents médicaux sont descendus dans la carte de l'appel**, juste sous « Ce qu'il
faut retenir », avec leur alerte — parce qu'ils s'apprennent pendant l'appel et se notent dans la
foulée, pas dans un pliant qu'il aurait fallu rouvrir. Le champ garde son `id`
(`champ-antecedents`) et son branchement ; seule sa place a changé.

### Le premier contact se fait en deux appels

Le livret demande deux appels à cinq minutes d'écart avant la note vocale. Au cycle 1, deux boutons
horodatent chaque essai : le premier alimente `1er Appel`, le second `1er Appel 2e essai`. Le CRM
affiche le second essai en pastille à côté du premier appel.

**Depuis le 12 nov. 2026, le second appel commande tout le reste.** Tant qu'il n'est pas noté et que
personne n'a décroché (`premierContactIncomplet`, `deuxiemeAppelManque`) :

- le texte de la note vocale ne s'affiche pas — à sa place, une phrase qui dit ce qu'il reste à faire ;
- la carte de relance (R2) est désactivée et ne se coche plus d'elle-même ;
- **l'enregistrement reste possible**, et c'est le point : la thérapeute note son premier appel,
  passe à autre chose, et revient cinq minutes plus tard. Sans suite choisie, la fonction ne touche
  pas au statut : la fiche reste en `Nouveau`.

**`premierContactIncomplet` porte deux bornes, et elles ne sont pas décoratives.**

1. **Le statut doit être `Nouveau` ou `Réinscrit`** (`STATUTS_NEUFS`). Une fiche rangée en
   « À rappeler », « Bilan placé » ou autre après un seul appel a été tranchée par la thérapeute :
   on ne lui réclame pas un second essai derrière.
2. **Le premier appel doit être postérieur à la mise en ligne** (`DEPUIS_LE_2E_ESSAI`, le
   12 nov. 2026 à 15h00). Avant, l'application ne notait pas le second essai : son absence sur un
   vieil appel ne veut pas dire qu'il en manque un.

Sans ces bornes — c'était le cas à la mise en ligne, corrigé le 13 nov. 2026 — **tous les anciens R2
appelés une fois repartaient à « Appel 1 »** : l'historique montrait leur appel, la fiche réclamait
un second essai à cinq minutes, et le discours du premier contact s'affichait devant une cliente
déjà relancée. Le champ `1er Appel 2e essai` n'existait pas avant le 6 nov. 2026, et il est resté
facultatif jusqu'au 12 : la très grande majorité des fiches en base ne l'ont pas. Toute règle qui
lit son absence doit se borner dans le temps.

À son retour, la fiche est **en tête de la liste** — `priorite` lui donne le rang 0 avec une clé
négative, donc la plus récemment commencée d'abord : c'est celle qu'on revient terminer. L'étiquette
dit « Le 2e appel reste à passer », et l'historique aussi. Le bouton du premier appel revient coché,
à son heure, et **verrouillé** : il est en base, le décocher à l'écran ne le déferait pas en face.
Quand elle coche le second appel, la note vocale apparaît et R2 se coche — `majPremierContact()` met
ces trois choses à jour sans redessiner la fiche, pour ne pas lui effacer ses notes en cours.

Deux détails qui ont coûté un bogue chacun : `enregistrerAppel` **ne réécrit jamais `1er Appel`**
quand la fiche en porte déjà un (sinon la reprise écrasait l'heure du premier appel), et après
l'enregistrement `etat.essai1/essai2` repartent de la fiche enregistrée et non de zéro (sinon le
bouton revenait vierge et verrouillé, l'air indisponible au lieu de fait).

Une cliente qui décroche clôt le premier contact à elle seule : `repondu1` à vrai suffit, le second
appel n'a plus lieu d'être.

### Qui s'en est occupé en dernier

`dernierePersonne(p)` rend la thérapeute qui a signé l'appel le plus récent — pas la première, pas
celle du cycle en cours : la **plus récente des trois**, en comparant les dates. Elle s'affiche à
deux endroits : une pastille « par X » sur la carte de la liste, pour le voir sans ouvrir la fiche,
et une ligne « Dernier appel au centre » dans la carte d'identité, avec la date.

Une fiche que seul le bureau a appelée n'affiche personne : les appels du bureau n'ont pas de
signature (`Appel N thérapeute` n'est écrit que par `therapeutes-api`). C'est l'information juste —
aucun centre ne l'a encore prise en main — et non un trou à combler.

### Corriger la note d'un appel déjà enregistré

**Depuis le 12 nov. 2026, chaque appel passé porte un lien « Modifier la note »** dans l'historique.
Il ouvre la note sur place ; « Enregistrer la note » n'envoie **que** `notesN`. Rien d'autre ne
bouge, et ce n'est pas un hasard : `modifier`, dans la fonction, n'écrit `Appel N depuis centre` et
`Appel N thérapeute` que pour les cycles dont la requête porte la date d'appel. Une correction
laisse donc l'appel à son heure, à sa date et à la signature de celle qui l'a passé — y compris
quand c'est une autre thérapeute qui corrige.

**Le cycle en cours n'a pas ce lien** : il se saisit dans le formulaire juste en dessous, et deux
champs pour la même note se marcheraient dessus. Seuls les cycles strictement avant
`prochainCycle(p)` sont corrigeables.

L'historique vit dans son propre conteneur (`#historique`) et se redessine seul
(`dessinerHistorique`) : corriger une note **n'efface pas** la saisie d'appel en cours — ni les
notes tapées, ni les antécédents, ni le résultat, ni la suite choisie. Redessiner toute la fiche le
ferait, puisque ces champs ne vivent dans `etat` qu'au moment de l'enregistrement.

### La case du message

Quand elle coche « Pas de réponse », le message de l'étape s'affiche avec sa case. Un champ
Airtable par étape — `Note vocale envoyée`, `SMS R2 envoyé`, `SMS R3 envoyé` — parce que le bureau
doit pouvoir dire **lequel** est parti, pas seulement qu'il y en a eu un. Tant que la case n'est pas
cochée, le texte à côté du bouton d'enregistrement le rappelle. C'est un rappel, pas un verrou :
l'appel s'enregistre dans tous les cas.

**À ne pas confondre avec le champ `SMS`**, que le CRM range dans les « automations actives » : y
écrire depuis un centre ferait croire au bureau qu'une automatisation est partie.

### La suite de l'appel

Sous « Et maintenant ? », quatre cartes d'option — aucune n'est obligatoire. Elle envoie une clé
(`modifs.suite`), et une date (`modifs.suiteDate`) pour les seules suites datées ; c'est `SUITES`,
dans la fonction, qui décide du statut. Le navigateur n'en décide jamais, et une clé inconnue est
refusée en 400.

| Carte | Clé | Statut posé | Date | Reste dans sa liste |
| --- | --- | --- | --- | --- |
| R2 | `r2` | `R2` | non | oui |
| R3 | `r3` | `R3` | non | oui |
| Injoignable | `injoignable` | `Injoignable` | non | non |
| À rappeler | `arappeler` | `À rappeler` | non | oui |
| Perdu | `perdu` | `Perdu` | non | non |
| Bilan placé | `bilan` | `Bilan placé` | oui | non |

`À rappeler` (6 nov. 2026) est la seule suite qui **efface** un rappel déjà noté (`videRappel` dans
`SUITES`) : elle veut dire « dès que possible, sans heure convenue », et une date laissée en place
ferait dormir la fiche jusqu'à ce jour-là. Dans la liste, la fiche remonte au rang des rappels à
honorer, départagée par l'ancienneté du statut : celle qui attend depuis le plus longtemps passe
devant (`priorite()`). Le liseré est rose comme un retard, mais le rang s'appelle `rappeler` et non
`retard` : la distinction servait au compteur « en retard », retiré depuis, et reste juste.

`Perdu` a remplacé `Potentiel` le 6 nov. 2026. C'est la seule carte destructrice de l'espace : elle
archive le prospect côté bureau (le pipeline masque `Perdu` et `Injoignable`). Elle reste à sa
place, en deuxième, parce que rien ne part sans le second clic sur « Enregistrer l'appel » et que
le résumé de la carte annonce la sortie de la liste.

**La première carte suit l'échelle des relances** et dépend du statut du prospect : `R2` par
défaut, `R3` quand il est déjà en R2, `Injoignable` quand il est en R3 (`suitesPour()` dans
`therapeutes.html`). Le bouton se transforme donc tout seul d'un appel au suivant : la thérapeute
n'a jamais à savoir où elle en est. Le serveur, lui, honore la clé qu'on lui donne sans vérifier
la progression — les six statuts sont tous légitimes.

**« Pas de réponse » coche cette carte d'elle-même** (`etat.suiteAuto`) : le cas courant ne demande
alors qu'un geste. Repasser sur « Elle a répondu » la décoche, mais seulement si c'est l'appli qui
l'avait cochée — un choix fait à la main n'est jamais défait.

`Bilan placé` écrit en plus `Bilan placé le : ` à la date donnée, `Date Bilan Placé` à maintenant,
et efface `Prochain rappel` : le rendez-vous au centre remplace le rappel. Sans date, rien n'est
envoyé — un rendez-vous sans heure ne veut rien dire. Sans choix de suite, l'appel est enregistré
et la fiche reste telle quelle.

Les clés `rappel`, `calendlyPris` et l'ancien `bilanPlaceLe` ont été **supprimées** le 5 nov. 2026
et ne sont pas revenues : `arappeler` est une clé neuve, qui ne pose aucune date. Les anciennes
renvoient une erreur 400, qu'un rechargement de page règle.

Chaque appel enregistré ici est marqué `Appel N depuis centre` et signé du prénom dans
`Appel N thérapeute`. Le bureau voit la pastille « Sophie · centre » à côté de la date, dans
l'historique de la fiche. C'est le serveur qui pose la marque et la signature : le navigateur de
la thérapeute ne peut pas les retirer.

Le prénom se **choisit dans une liste**, il ne se tape plus : la constante `THERAPEUTES` en haut
du script donne l'équipe de chaque centre. La saisie libre produisait « caroll » et « Caroll »,
soit deux personnes différentes dans le suivi du bureau — pour une seule. L'écran de connexion
montre tous les centres (le centre n'est connu qu'après le code) ; une fois connectée, la barre du
haut ne propose plus que son équipe. `RENFORT` tient à part les prénoms du bureau qui viennent
tenir un centre quand une thérapeute est malade : ils apparaissent sous « Renfort du bureau »,
dans tous les centres, sans appartenir à aucun. **Quand une thérapeute arrive ou s'en va, c'est cette
constante qu'il faut modifier.** Une option « Autre… » rend le champ libre, pour qu'une nouvelle
venue puisse travailler le jour même sans attendre une mise à jour — c'est la seule porte par
laquelle une orthographe inattendue peut encore entrer.

Le prénom est gardé dans le navigateur (`mabeautyplus_therapeutes_prenom`) et
modifiable à tout moment depuis la barre du haut. Tant qu'il est vide, le champ s'ouvre en
évidence et prend le curseur — c'est le cas des thérapeutes déjà connectées avant que la
signature existe, qui ne repassent pas par l'écran de connexion. « Quitter » l'efface, puisque le poste du centre
est partagé. **Ce n'est pas une identification** : le code appartient à tout le centre, donc le
prénom est une signature de bonne foi, pas une preuve.

## Ce que le bureau en voit

Deux onglets du CRM, et eux seuls, parlent des centres :

- **Gestion centre** montre ce qu'un centre a à appeler, et sert à en **retirer** une fiche quand
  le bureau veut la garder pour lui. Depuis le 16 nov. 2026 il n'y a plus rien à ouvrir : un
  retrait est l'exception, pas la règle.
- **Dashboard thérapeutes** raconte ce qu'elles en ont fait : les appels passés, celles qui ont
  répondu, les bilans placés, les cures et le CA — centre par centre, puis thérapeute par
  thérapeute, avec le détail des fiches derrière chaque ligne. Il montre aussi la pile encore
  ouverte aujourd'hui : combien de fiches attendent, combien de rappels sont en retard, combien
  n'ont jamais été appelées.

Un appel n'entre dans ce dashboard que si la fiche porte la trace `Appel N depuis centre`, posée
par le serveur — jamais par le navigateur d'une thérapeute. Les appels du bureau n'y sont pas.
Un bilan placé et une cure reviennent au centre et à la thérapeute du **dernier** appel de la
fiche : si le bureau a rappelé après, le résultat ne lui revient plus. Ce sont les mêmes
conventions que la section « Thérapeutes en centre » de la vue Direction.

**Angle mort, à connaître avant de s'étonner d'un chiffre :** la table d'archive
« Perdu / Injoignable » ne porte aucun de ces champs (`FN_HORS_ARCHIVE`). Une fiche qu'un centre a
appelée puis perdue sort des comptes dès qu'elle y est rangée. L'écran le dit en bas de page.

## Mise en service

1. Choisir un code par centre, long et non devinable (pas « pollestres2026 ») :

```bash
node -e "console.log(require('crypto').randomBytes(9).toString('base64url'))"
```

2. Poser la variable sur Netlify — **Site configuration → Environment variables**, ou en ligne
   de commande depuis ce dossier (déjà lié au projet `crmnews`) :

```bash
netlify env:set CODES_THERAPEUTES '{"CODE-POLLESTRES":"Pollestres","CODE-SERIGNAN":"Sérignan","CODE-LE-CRES":"Le Crès","CODE-AVIGNON":"Avignon","CODE-GRAU":"Le Grau-du-Roi"}'
```

Les libellés de centre à droite doivent être **exactement** ceux d'Airtable. `Pollestres` ouvre
aussi l'historique `Cabestany` (alias `ALIAS_CENTRE`).

3. Déployer, puis transmettre à chaque centre son code et le lien.

4. **Rien à ouvrir.** Depuis le 16 nov. 2026, un centre voit tout ce qui reste à appeler chez lui
   dès qu'il se connecte. Si une fiche ne doit pas y arriver, le bureau la retire depuis
   « Gestion centre ».

Pour changer un code (départ d'une thérapeute, code qui circule), il suffit de refaire l'étape 2 :
l'ancien code cesse de fonctionner au redéploiement, sans toucher à Airtable.

## Ce qui reste ouvert

- **Pas de création de prospect** : écarté volontairement. À rouvrir si les centres reçoivent
  des appels entrants.
- La thérapeute ne peut pas poser de date de RDV au centre : elle place le bilan, le bureau
  fixe l'horaire.
- **Elle ne peut toujours rien programmer dans l'agenda du bureau.** La carte « À rappeler »
  revenue le 6 nov. 2026 pose le statut sans heure, et la carte « Calendly pris » reste retirée :
  rien ne part dans l'agenda des commerciales depuis un centre. Le « À rappeler le » du
  1er déc. 2026 ne change pas cela — c'est un pense-bête du centre, dans son propre champ, que le
  process ne lit pas. À rouvrir si le besoin revient : la mécanique de la date est intacte côté
  serveur (`SUITES`, champ `date`).
- Le statut n'est pas affiché sur les cartes de la liste, seulement sur la fiche ouverte.
- **« Les miennes » n'est pas un cloisonnement.** Le code est partagé par tout un centre et le
  prénom n'est qu'une signature : la bascule « Les miennes / Tout le centre » est un confort de
  lecture, pas une séparation entre collègues. Le cloisonnement, le vrai, est entre centres.
