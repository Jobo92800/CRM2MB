/* ============================================================================
 * API de l'espace thérapeutes.
 *
 * Principe : le token Airtable ne quitte jamais le serveur. La thérapeute
 * saisit le code de son centre, et c'est ce code — et lui seul — qui décide
 * des prospects qu'elle peut lire et modifier. Le centre n'est jamais envoyé
 * par le navigateur : il est déduit du code, ici.
 *
 * Variables d'environnement Netlify :
 *   AIRTABLE_PAT        le token Airtable (déjà configuré sur le site)
 *   CODES_THERAPEUTES   JSON { "code-du-centre": "Nom du centre", ... }
 * ========================================================================== */

const BASE_ID = 'appNML7rJEKiWkuVg';
const TABLE = 'Prospects Master';
const API = 'https://api.airtable.com/v0';

// Les statuts d'un prospect qui reste à appeler. Tout le reste est invisible
// depuis l'espace thérapeutes : converti, perdu, bilan déjà placé, Calendly…
//   Réinscrit     le livret demande de refaire la procédure comme pour un nouveau
//   Bilan annulé  la thérapeute rappelle pour comprendre pourquoi, et reprogrammer
//   À rappeler   elle a répondu et demande qu'on la rappelle, sans heure convenue.
//                Remis aux centres le 6 nov. 2026 : c'est la seule case qui garde
//                la fiche dans la pile sans date.
// « Potentiel » a fait l'aller-retour : sorti le 6 nov. 2026 parce que rien n'en
// sortait, remis le 16 nov. au matin, ressorti le 16 nov. au soir — le bureau a
// tranché, ces 248 fiches ne sont pas le travail des centres. Ne pas le remettre
// sans le lui demander.
// La même liste existe côté CRM sous le nom GESTION_STATUTS : les deux doivent
// rester jumelles, sinon le bureau et les centres ne voient pas les mêmes fiches.
const STATUTS_A_APPELER = ['Nouveau', 'Réinscrit', 'À rappeler', 'R2', 'R3', 'Bilan annulé'];

// Deux soins que le bureau garde pour lui (16 nov. 2026) : les centres ne les
// appellent pas, quel que soit le statut de la fiche. « Calendly » n'est pas un
// soin au sens strict — c'est la marque d'un rendez-vous pris en ligne, que le
// bureau traite lui-même. Jumelle de GESTION_SOINS_EXCLUS dans index.html.
const SOINS_HORS_CENTRES = ['Anti-âge', 'Calendly'];

// Le 16 nov. 2026, la mise à disposition s'est inversée. Avant, le bureau
// ouvrait les fiches une par une chaque matin depuis l'onglet « Gestion centre »
// et les centres ne voyaient rien d'autre ; en pratique les thérapeutes
// rappelaient déjà presque tout le monde, et la corvée ne servait plus à rien.
// Maintenant un centre voit tout ce qui reste à appeler chez lui, sauf ce que le
// bureau a explicitement retiré. Ce champ est la seule exception : vide partout
// au départ, donc tout est visible sans rien migrer. L'ancien « Dispo
// thérapeutes » reste dans la table pour l'historique, et plus personne ne le lit.
const CHAMP_RETIREE = 'Retirée des centres';

// Une fiche dont le rendez-vous Calendly est **devant elle** sort de la pile du
// centre (20 nov. 2026) : la personne a déjà son rendez-vous, l'appeler n'a pas
// de sens. Le statut ne suffisait pas à les écarter : le routage ne passe pas
// toujours la fiche en « Calendly pris », si bien qu'on trouvait des fiches
// encore en « Nouveau » avec un rendez-vous dans trois jours.
//
// C'est la **date** qui décide, et elle seule :
//   - pas de date, ou date passée  -> la fiche reste dans la pile
//   - date du jour ou à venir       -> la fiche disparaît
//
// Ne pas élargir à « toute trace de Calendly ». Mesuré le 20 nov. 2026 : 85
// fiches portaient une trace quelconque, mais **70 avaient un rendez-vous
// passé** et aucune n'était en « Nouveau » — 49 étaient en plein cycle R2/R3 et
// 10 en « Bilan annulé », c'est-à-dire précisément les fiches qu'une thérapeute
// doit rappeler pour reprogrammer. Les écarter cassait le suivi. Décision du
// bureau : un Calendly annulé ou passé reste le travail du centre.
//
// La case « Calendly » et « Statut RDV Calendly » ne servent pas ici : la case
// n'est jamais cochée sans date, et l'état du rendez-vous dit ce qu'il est
// devenu, pas s'il est à venir.
//
// TODAY() est en UTC. Un rendez-vous entre minuit et 1 h du matin, heure de
// Paris, compterait pour la veille ; les créneaux vont de 8 h à 19 h.
//
// Jumelle de gestionCalendlyAVenir() dans index.html.
const SANS_CALENDLY_A_VENIR =
  'OR({RDV Calendly}=BLANK(),IS_BEFORE({RDV Calendly},TODAY()))';

// Trace de l'origine : le bureau doit pouvoir distinguer, dans l'historique
// d'une fiche, un appel passé depuis un centre d'un appel passé par lui-même.
// C'est le serveur qui la pose, jamais le navigateur de la thérapeute.
const CHAMP_DEPUIS_CENTRE = {
  1: 'Appel 1 depuis centre',
  2: 'Appel 2 depuis centre',
  3: 'Appel 3 depuis centre',
};

// Qui a passé l'appel. Le prénom est saisi une fois à la connexion et renvoyé
// à chaque enregistrement : c'est une signature pour le bureau, pas une
// identification — le code est partagé par tout un centre.
const CHAMP_THERAPEUTE = {
  1: 'Appel 1 thérapeute',
  2: 'Appel 2 thérapeute',
  3: 'Appel 3 thérapeute',
};

function nettoyerPrenom(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
}

// Champs du bilan posé au centre. La thérapeute donne la date du rendez-vous,
// le serveur en déduit le statut et les dates qui vont avec.
const CHAMP_BILAN_LE = 'Bilan placé le : ';   // l'espace final fait partie du nom
const CHAMP_DATE_BILAN_PLACE = 'Date Bilan Placé';

// Date du dernier changement de statut. C'est un champ calculé par Airtable
// (« last modified time » restreint au seul champ Statut) : il se met à jour
// tout seul, d'où que vienne le changement — bureau, centre, automatisation ou
// saisie directe dans la table. Personne ne l'écrit, et personne ne le peut.
const CHAMP_STATUT_CHANGE_LE = 'Statut changé le';

// Coché par la thérapeute quand elle laisse un SMS ou un message vocal après un
// premier appel sans réponse. À ne pas confondre avec le champ « SMS », que le
// CRM range dans les automatisations.
// Le message laissé à chaque étape du process. Un champ par étape : le bureau
// doit pouvoir dire lequel est parti, pas seulement qu'il y en a eu un.
const CHAMP_MESSAGE = {
  contact: 'Note vocale envoyée',
  r2: 'SMS R2 envoyé',
  r3: 'SMS R3 envoyé',
};

// Le premier contact se fait en deux appels à 5 minutes d'écart.
const CHAMP_APPEL1_BIS = '1er Appel 2e essai';

// Ce qui conditionne un bilan, vérifié à l'ouverture de l'appel.
const CHAMP_PROXIMITE = 'Habite à proximité';
const CHAMP_VENUE_HEBDO = 'Peut venir chaque semaine';
const CHAMP_ANTECEDENTS = 'Antécédents médicaux';

/* Le pense-bête de la thérapeute : « je la rappelle mardi à 14 h ». Il ne
 * ressemble qu'à « Prochain rappel », et c'est justement pour ça qu'il est à
 * part. « Prochain rappel » appartient au bureau et classe la fiche dans la
 * pile d'appels ; celui-ci ne classe rien, ne déclenche rien, n'est lu par
 * aucune automatisation. Il s'écrit et se lit sur la fiche, point.
 * Demandé le 1er déc. 2026. */
const CHAMP_RAPPEL_THERAPEUTE = 'Rappel thérapeute';

// Les seules suites qu'une thérapeute peut donner à un appel. Elle envoie une
// clé de cette table, jamais un statut : c'est ici, et nulle part ailleurs,
// qu'on décide ce que la clé vaut dans Airtable.
//   r2 / r3 / injoignable  l'échelle des relances, quand elle n'a pas répondu
//   arappeler              elle a répondu et veut être rappelée, sans heure dite
//   perdu                  elle ne veut pas avancer : la fiche quitte la pile
//   bilan                  elle vient au centre, à la date donnée
// `date` marque la seule suite qui réclame une date ; `videRappel` celle qui
// efface un rappel déjà noté. « potentiel » a laissé la place à « perdu » le
// 6 nov. 2026, et « arappeler » a repris la clé « rappel » supprimée la veille.
const SUITES = {
  r2: { statut: 'R2' },
  r3: { statut: 'R3' },
  arappeler: { statut: 'À rappeler', videRappel: true },
  injoignable: { statut: 'Injoignable' },
  perdu: { statut: 'Perdu' },
  bilan: { statut: 'Bilan placé', date: true },
};

// Le centre a déménagé de Cabestany à Pollestres : un code Pollestres doit
// voir les deux libellés, sinon tout l'historique disparaît de sa liste.
const ALIAS_CENTRE = { 'Pollestres': ['Pollestres', 'Cabestany'] };

// Les seuls champs qui sortent d'Airtable. Ce qui n'est pas ici n'est jamais
// envoyé au navigateur : ni montant de cure, ni thérapeute, ni champs webinaire.
const CHAMPS_LUS = [
  'Prénom', 'Nom', 'Téléphone', 'Email',
  'Statut', 'Centre', 'Soins', 'Source', 'Commercial', 'Création',
  '1er Appel', '2ème Appel', '3ème Appel',
  'Répondu Appel 1', 'Répondu Appel 2', 'Répondu Appel 3',
  'R1 :Notes', 'R2 :Notes', 'R3 :Notes',
  'Prochain rappel', 'Commentaire interne', 'Bilan placé le : ', 'Statut changé le',
  // Lus pour « Les résultats du centre » : la trace de l'appel passé depuis un
  // centre, le jour où le bilan a été posé, et ce que le bilan est devenu.
  'Appel 1 depuis centre', 'Appel 2 depuis centre', 'Appel 3 depuis centre',
  'Date Bilan Placé', 'Raison annulation', 'Bilan réalisé', 'Bilan confirmé',
  'Note vocale envoyée', 'SMS R2 envoyé', 'SMS R3 envoyé', '1er Appel 2e essai',
  'Habite à proximité', 'Peut venir chaque semaine', 'Antécédents médicaux',
  CHAMP_RAPPEL_THERAPEUTE,
  'Appel 1 thérapeute', 'Appel 2 thérapeute', 'Appel 3 thérapeute',
  'Quand pouvons-nous vous appelez ? ', 'Objectif principal ?',
  'Combien de kilos souhaitez-vous perdre ?', 'Quel est votre principal problème aujourd\'hui?',
];

// Les seuls champs qu'une thérapeute peut écrire.
const CHAMPS_ECRITURE = {
  appel1: '1er Appel', appel2: '2ème Appel', appel3: '3ème Appel',
  repondu1: 'Répondu Appel 1', repondu2: 'Répondu Appel 2', repondu3: 'Répondu Appel 3',
  notes1: 'R1 :Notes', notes2: 'R2 :Notes', notes3: 'R3 :Notes',
  prochainRappel: 'Prochain rappel',
  appel1Bis: CHAMP_APPEL1_BIS,
  messageContact: CHAMP_MESSAGE.contact,
  messageR2: CHAMP_MESSAGE.r2,
  messageR3: CHAMP_MESSAGE.r3,
  habiteProximite: CHAMP_PROXIMITE,
  venueHebdo: CHAMP_VENUE_HEBDO,
  antecedents: CHAMP_ANTECEDENTS,
  rappelTherapeute: CHAMP_RAPPEL_THERAPEUTE,
};

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

function reponse(statusCode, payload) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(payload) };
}

function libellesCentre(centre) {
  return ALIAS_CENTRE[centre] || [centre];
}

function echappeFormule(v) {
  return String(v).replace(/"/g, '\\"');
}

/** Rend le centre associé au code, ou null. Le code n'est jamais renvoyé. */
function centreDuCode(code) {
  if (!code || typeof code !== 'string') return null;
  let table;
  try {
    table = JSON.parse(process.env.CODES_THERAPEUTES || '{}');
  } catch (e) {
    return null;
  }
  const centre = table[code.trim()];
  return typeof centre === 'string' && centre ? centre : null;
}

/** Normalise un enregistrement Airtable pour le navigateur. */
function versProspect(r) {
  const f = r.fields || {};
  const select = (v) => (Array.isArray(v) ? (v[0] || null) : (v || null));
  let centre = select(f['Centre']);
  if (centre === 'Cabestany') centre = 'Pollestres';
  return {
    id: r.id,
    prenom: f['Prénom'] || '',
    nom: f['Nom'] || '',
    telephone: f['Téléphone'] || '',
    email: f['Email'] || '',
    statut: select(f['Statut']),
    centre: centre,
    soin: select(f['Soins']),
    source: select(f['Source']),
    commercial: select(f['Commercial']),
    creation: f['Création'] || null,
    appel1: f['1er Appel'] || null,
    appel2: f['2ème Appel'] || null,
    appel3: f['3ème Appel'] || null,
    repondu1: !!f['Répondu Appel 1'],
    repondu2: !!f['Répondu Appel 2'],
    repondu3: !!f['Répondu Appel 3'],
    notes1: f['R1 :Notes'] || '',
    notes2: f['R2 :Notes'] || '',
    notes3: f['R3 :Notes'] || '',
    depuisCentre1: !!f['Appel 1 depuis centre'],
    depuisCentre2: !!f['Appel 2 depuis centre'],
    depuisCentre3: !!f['Appel 3 depuis centre'],
    dateBilanPlace: f[CHAMP_DATE_BILAN_PLACE] || null,
    raisonAnnulation: select(f['Raison annulation']),
    bilanRealise: !!f['Bilan réalisé'],
    bilanConfirme: !!f['Bilan confirmé'],
    therapeute1: f['Appel 1 thérapeute'] || '',
    therapeute2: f['Appel 2 thérapeute'] || '',
    therapeute3: f['Appel 3 thérapeute'] || '',
    prochainRappel: f['Prochain rappel'] || null,
    bilanLe: f[CHAMP_BILAN_LE] || null,
    statutDepuis: f[CHAMP_STATUT_CHANGE_LE] || null,
    appel1Bis: f[CHAMP_APPEL1_BIS] || null,
    messageContact: !!f[CHAMP_MESSAGE.contact],
    messageR2: !!f[CHAMP_MESSAGE.r2],
    messageR3: !!f[CHAMP_MESSAGE.r3],
    habiteProximite: !!f[CHAMP_PROXIMITE],
    venueHebdo: !!f[CHAMP_VENUE_HEBDO],
    antecedents: f[CHAMP_ANTECEDENTS] || '',
    rappelTherapeute: f[CHAMP_RAPPEL_THERAPEUTE] || null,
    commentaire: f['Commentaire interne'] || '',
    formulaire: {
      quand: f['Quand pouvons-nous vous appelez ? '] || '',
      objectif: f['Objectif principal ?'] || '',
      kilos: f['Combien de kilos souhaitez-vous perdre ?'] || '',
      probleme: f['Quel est votre principal problème aujourd\'hui?'] || '',
    },
  };
}

/* Airtable n'accepte que 5 requêtes par seconde et par base, toutes sources
 * confondues : cette fonction, le CRM du bureau et les automatisations lisent
 * les mêmes bases. Une demande de résultats enchaîne une quinzaine de pages à
 * la suite ; sans pause elle dépasse la limite à elle seule, et Airtable répond
 * 429 (constaté côté bureau le 9 déc. 2026).
 *
 * On espace donc les appels base par base. Mais Netlify coupe la fonction au
 * bout de 10 secondes : les pauses sont plafonnées par un budget, et une fois
 * ce budget dépassé on repasse à pleine vitesse. Mieux vaut frôler la limite
 * d'Airtable que rendre une page blanche à la thérapeute. */
const AT_ESPACE_MS = 220;   // 4,5 appels par seconde et par base
const AT_BUDGET_MS = 5500;  // temps d'attente maximal avant de repasser à pleine vitesse
const AT_FILES = {};
let atDepart = Date.now();

/** Remet le budget à zéro : appelé au début de chaque demande. */
function atNouvelleDemande() { atDepart = Date.now(); }

function atResteDuTemps(marge) { return Date.now() - atDepart < AT_BUDGET_MS - (marge || 0); }

function atTourner(baseId) {
  const f = AT_FILES[baseId];
  if (f.programme || !f.attente.length) return;
  f.programme = true;
  const pause = atResteDuTemps() ? Math.max(0, f.dernier + AT_ESPACE_MS - Date.now()) : 0;
  setTimeout(() => {
    f.dernier = Date.now();
    f.programme = false;
    const suivant = f.attente.shift();
    if (suivant) suivant();
    atTourner(baseId);
  }, pause);
}

/** Attend son tour sur cette base. Une écriture passe devant la file. */
function atSonTour(baseId, prioritaire) {
  return new Promise((resolve) => {
    if (!AT_FILES[baseId]) AT_FILES[baseId] = { dernier: 0, attente: [], programme: false };
    const f = AT_FILES[baseId];
    if (prioritaire) f.attente.unshift(resolve); else f.attente.push(resolve);
    atTourner(baseId);
  });
}

/* Un appel à Airtable : il attend son tour, et se rattrape si Airtable sature
 * ou si le réseau lâche — à condition qu'il reste du temps avant la coupure. */
async function appelAirtable(baseId, url, init, prioritaire) {
  let essais = 0;
  for (;;) {
    await atSonTour(baseId, prioritaire);
    let res = null;
    let panne = null;
    try { res = await fetch(url, init); } catch (e) { panne = e; }
    if (!panne && res.ok) {
      const texte = await res.text();
      try { return JSON.parse(texte); } catch (e) { return null; }
    }
    const statut = panne ? 0 : res.status;
    const rattrapable = !!panne || statut === 429 || statut >= 500;
    if (rattrapable && essais < 2 && atResteDuTemps(2000)) {
      essais++;
      await new Promise((r) => setTimeout(r, statut === 429 ? 1200 : 700));
      continue;
    }
    if (panne) throw panne;
    const texte = await res.text();
    let data = null;
    try { data = JSON.parse(texte); } catch (e) { /* laissé à null */ }
    const err = new Error(statut === 429
      ? 'Airtable est momentanément saturé. Réessayez dans une minute.'
      : ((data && data.error && (data.error.message || data.error.type)) || 'Airtable ' + statut));
    err.statusCode = statut;
    throw err;
  }
}

async function airtable(path, options) {
  const ecriture = !!(options && options.method && options.method !== 'GET');
  return appelAirtable(BASE_ID, API + '/' + BASE_ID + '/' + encodeURIComponent(TABLE) + path, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + process.env.AIRTABLE_PAT,
      ...((options && options.headers) || {}),
    },
  }, ecriture);
}

/** Tous les prospects à appeler du centre, sauf les retirés, paginés. */
async function listerProspects(centre) {
  const centres = libellesCentre(centre)
    .map((c) => '{Centre}="' + echappeFormule(c) + '"').join(',');
  const statuts = STATUTS_A_APPELER
    .map((s) => '{Statut}="' + echappeFormule(s) + '"').join(',');
  const soinsExclus = SOINS_HORS_CENTRES
    .map((s) => '{Soins}="' + echappeFormule(s) + '"').join(',');
  const formule = 'AND(OR(' + centres + '),OR(' + statuts + '),NOT({' +
    CHAMP_RETIREE + '}=1),NOT(OR(' + soinsExclus + ')),' +
    SANS_CALENDLY_A_VENIR + ')';

  const champs = CHAMPS_LUS
    .map((f) => 'fields%5B%5D=' + encodeURIComponent(f)).join('&');

  let tous = [];
  let offset;
  do {
    const params = 'pageSize=100&' + champs +
      '&filterByFormula=' + encodeURIComponent(formule) +
      (offset ? '&offset=' + encodeURIComponent(offset) : '');
    const data = await airtable('?' + params, { method: 'GET' });
    tous = tous.concat((data.records || []).map(versProspect));
    offset = data.offset;
    if (tous.length >= 5000) break;
  } while (offset);
  return tous;
}

/** Vérifie que l'enregistrement appartient bien au centre du code. */
async function chargerSiAutorise(recordId, centre) {
  if (!recordId || typeof recordId !== 'string' || !/^rec[A-Za-z0-9]{10,}$/.test(recordId)) {
    const err = new Error('Identifiant invalide');
    err.statusCode = 400;
    throw err;
  }
  const data = await airtable('/' + recordId, { method: 'GET' });
  const prospect = versProspect(data);
  if (libellesCentre(centre).indexOf(prospect.centre) < 0 && prospect.centre !== centre) {
    const err = new Error('Ce prospect n\'appartient pas à votre centre');
    err.statusCode = 403;
    throw err;
  }
  return prospect;
}

async function modifier(recordId, centre, modifs, therapeute) {
  const avant = await chargerSiAutorise(recordId, centre);

  const fields = {};
  Object.keys(modifs || {}).forEach((cle) => {
    const champ = CHAMPS_ECRITURE[cle];
    if (!champ) return;                       // tout le reste est ignoré
    fields[champ] = modifs[cle];
  });

  // La suite donnée à l'appel est la seule chose qui change le statut d'un
  // prospect depuis un centre. La thérapeute donne une clé et une date : le
  // statut et les dates de suivi sont décidés ici.
  const suite = modifs && modifs.suite;
  const suiteDate = modifs && modifs.suiteDate;
  if (suite) {
    const regle = SUITES[suite];
    if (!regle) {
      const err = new Error('Suite d\'appel inconnue');
      err.statusCode = 400;
      throw err;
    }
    fields['Statut'] = regle.statut;

    // « À rappeler » veut dire « dès que possible », sans heure convenue : un
    // rappel déjà noté ferait dormir la fiche jusqu'à ce jour-là, alors que la
    // thérapeute vient justement de dire qu'il n'y a plus d'heure à attendre.
    if (regle.videRappel) fields['Prochain rappel'] = null;

    if (regle.date) {
      const quand = new Date(suiteDate);
      if (isNaN(quand.getTime())) {
        const err = new Error('Date illisible');
        err.statusCode = 400;
        throw err;
      }
      fields[CHAMP_BILAN_LE] = quand.toISOString();
      fields[CHAMP_DATE_BILAN_PLACE] = new Date().toISOString();
      fields['Prochain rappel'] = null;       // le rendez-vous au centre remplace le rappel
    }
  }

  if (Object.keys(fields).length === 0) {
    const err = new Error('Aucune modification autorisée dans cette demande');
    err.statusCode = 400;
    throw err;
  }

  // Un appel enregistré ici vient forcément d'un centre : on le marque, et on
  // signe du prénom donné à la connexion.
  [1, 2, 3].forEach(function (n) {
    if (!modifs || !modifs['appel' + n]) return;
    fields[CHAMP_DEPUIS_CENTRE[n]] = true;
    fields[CHAMP_THERAPEUTE[n]] = nettoyerPrenom(therapeute);
  });

  const data = await airtable('/' + recordId, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields, typecast: true }),
  });
  return versProspect(data);
}


/* ============================================================================
 * LES RÉSULTATS DU CENTRE — demandé le 3 déc. 2026
 *
 * Ce que la thérapeute voit de son travail : appels, bilans placés, cures,
 * CA et prime. Tout est calculé ICI, et filtré sur le centre déduit du code :
 * le navigateur ne choisit pas son périmètre, et aucun chiffre d'un autre
 * centre ne quitte le serveur.
 *
 * Les règles sont les jumelles de celles du CRM, et doivent le rester :
 *   · appels / bilans / cures  →  therapStats() dans index.html, section
 *     « Dashboard thérapeutes ». Un appel ne compte que s'il porte la trace
 *     « depuis centre » ; un bilan et une cure reviennent à la thérapeute du
 *     DERNIER appel de la fiche, à condition que cet appel vienne d'un centre.
 *   · prime                    →  renderDirPrimesBloc() dans index.html.
 *     2 % du HT de la 1re cure, due seulement si CRM News nomme la même
 *     thérapeute que celle du dernier appel. Jamais sur une déduction.
 * Si l'une des deux bouge, celle-ci bouge aussi, sinon le centre et le bureau
 * n'afficheront pas le même chiffre et c'est le bureau qui aura raison.
 * ========================================================================== */

const CRM_NEWS_BASE_ID = 'appI97jEL2mSCg3Wc';
const TABLE_CLIENTS = 'Clients';

// Prime des thérapeutes, en place depuis le 1er nov. 2026 : 2 % du HT de la
// 1re cure. Les montants de CRM News sont en TTC, d'où la division par 1,2.
const PRIME_TAUX = 0.02;
const PRIME_TVA = 1.2;
const PRIME_DEBUT = new Date(2026, 10, 1);

// Les statuts qui disent qu'un bilan a été posé, même sans date.
// Jumeau de DIR_STATUTS_BILAN dans index.html.
const STATUTS_BILAN = ['Bilan placé', 'Bilan annulé', 'RDV manqué', 'Converti', 'Non convertie'];

// Les périodes proposées. Le navigateur envoie une clé, jamais des dates :
// c'est le serveur qui décide ce que la clé veut dire.
function bornesPeriode(cle) {
  const now = new Date();
  const debutMois = new Date(now.getFullYear(), now.getMonth(), 1);
  if (cle === 'moisdernier') {
    return { start: new Date(now.getFullYear(), now.getMonth() - 1, 1), end: debutMois, libelle: 'Mois dernier' };
  }
  if (cle === '30j') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    return { start: d, end: null, libelle: '30 derniers jours' };
  }
  if (cle === 'tout') {
    return { start: null, end: null, libelle: 'Depuis le début' };
  }
  return { start: debutMois, end: null, libelle: 'Ce mois-ci' };
}

function dansBornes(iso, b) {
  if (!b.start && !b.end) return !!iso;
  if (!iso) return false;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  if (b.start && d < b.start) return false;
  if (b.end && d >= b.end) return false;
  return true;
}

/** Un appel compte pour un centre s'il porte la trace posée par ce serveur. */
function appelDepuisCentre(quand, drapeau, qui) {
  return !!quand && (!!drapeau || !!(qui && String(qui).trim()));
}

/** Les appels d'une fiche, dans l'ordre. Jumeau de therapAppels(). */
function appelsDe(p) {
  return [
    { n: 1, quand: p.appel1, repondu: p.repondu1, qui: p.therapeute1, centre: appelDepuisCentre(p.appel1, p.depuisCentre1, p.therapeute1), message: p.messageContact, bis: p.appel1Bis },
    { n: 2, quand: p.appel2, repondu: p.repondu2, qui: p.therapeute2, centre: appelDepuisCentre(p.appel2, p.depuisCentre2, p.therapeute2), message: p.messageR2, bis: null },
    { n: 3, quand: p.appel3, repondu: p.repondu3, qui: p.therapeute3, centre: appelDepuisCentre(p.appel3, p.depuisCentre3, p.therapeute3), message: p.messageR3, bis: null },
  ].filter((a) => !!a.quand);
}

function dernierAppel(p) {
  return appelsDe(p).reduce((garde, a) => (!garde || new Date(a.quand) > new Date(garde.quand)) ? a : garde, null);
}

/** Le téléphone sous la forme qui sert de clé entre les deux bases. */
function telNormalise(t) {
  if (!t) return '';
  const c = String(t).replace(/[^0-9+]/g, '');
  if (c.indexOf('0033') === 0) return '+33' + c.slice(4);
  if (c.charAt(0) === '+') return c;
  if (c.charAt(0) === '0') return '+33' + c.slice(1);
  return c;
}

/** Requête sur une autre base que Prospects Master. */
async function airtableBase(baseId, table, path) {
  return appelAirtable(baseId, API + '/' + baseId + '/' + encodeURIComponent(table) + path, {
    headers: { Authorization: 'Bearer ' + process.env.AIRTABLE_PAT },
  }, false);
}

/* Les fiches du centre qui ont servi sur la période : un appel, ou un bilan
 * posé. Sur « Depuis le début » il n'y a pas de filtre de date, et la lecture
 * est plafonnée — un espace d'appels n'est pas un entrepôt. */
async function listerPourStats(centre, bornes) {
  const centres = libellesCentre(centre)
    .map((c) => '{Centre}="' + echappeFormule(c) + '"').join(',');

  let formule = 'OR(' + centres + ')';
  if (bornes.start) {
    const depuis = bornes.start.toISOString().slice(0, 10);
    const apres = ['1er Appel', '2ème Appel', '3ème Appel', CHAMP_DATE_BILAN_PLACE, CHAMP_BILAN_LE]
      .map((c) => 'IS_AFTER({' + c + '},"' + depuis + '")').join(',');
    formule = 'AND(' + formule + ',OR(' + apres + '))';
  }

  const champs = CHAMPS_LUS.map((f) => 'fields%5B%5D=' + encodeURIComponent(f)).join('&');

  let tous = [];
  let offset;
  let pages = 0;
  do {
    const params = 'pageSize=100&' + champs +
      '&filterByFormula=' + encodeURIComponent(formule) +
      (offset ? '&offset=' + encodeURIComponent(offset) : '');
    const data = await airtable('?' + params, { method: 'GET' });
    tous = tous.concat((data.records || []).map(versProspect));
    offset = data.offset;
    pages++;
  } while (offset && pages < 40);
  return { prospects: tous, tronque: !!offset };
}

/* Les fiches clientes de CRM News, pour ce centre seulement. Même lecture que
 * le CRM : les neuf colonnes de cure, le bilan payant, l'avoir. */
async function listerClients(centre) {
  const centres = libellesCentre(centre)
    .map((c) => '{Centre}="' + echappeFormule(c) + '"').join(',');
  const formule = 'OR(' + centres + ')';
  const colonnes = ['Tel_norm', 'date de création', 'Date validation', 'Date bilan',
    'Montant Cure', 'Montant cure 2', 'Montant cure 3', 'Montant cure 4', 'Montant cure 5',
    'Montant cure 6', 'Montant cure 7', 'Montant cure 8', 'Montant cure 9',
    'Bilan seul', 'Avoir', 'Centre', 'Thérapeute'];
  const champs = colonnes.map((f) => 'fields%5B%5D=' + encodeURIComponent(f)).join('&');

  let tous = [];
  let offset;
  let pages = 0;
  do {
    const params = 'pageSize=100&' + champs +
      '&filterByFormula=' + encodeURIComponent(formule) +
      (offset ? '&offset=' + encodeURIComponent(offset) : '');
    const data = await airtableBase(CRM_NEWS_BASE_ID, TABLE_CLIENTS, '?' + params);
    tous = tous.concat((data.records || []).map((r) => {
      const f = r.fields || {};
      let renouvellements = 0;
      let nbCures = 0;
      const c1 = parseFloat(f['Montant Cure']);
      if (!isNaN(c1) && c1 > 0) nbCures++;
      ['Montant cure 2', 'Montant cure 3', 'Montant cure 4', 'Montant cure 5',
       'Montant cure 6', 'Montant cure 7', 'Montant cure 8', 'Montant cure 9'].forEach((k) => {
        const v = parseFloat(f[k]);
        if (!isNaN(v)) { renouvellements += v; if (v > 0) nbCures++; }
      });
      const cure1 = (f['Montant Cure'] != null && f['Montant Cure'] !== '') ? parseFloat(f['Montant Cure']) : null;
      const bilanSeul = (f['Bilan seul'] != null && f['Bilan seul'] !== '') ? parseFloat(f['Bilan seul']) : null;
      return {
        id: r.id,
        tel: f['Tel_norm'] || '',
        // Date de la VENTE, pas de la fiche : règle commune aux trois tableaux
        // de bord. Seuls les renouvellements prennent la date de validation.
        venteLe: f['Date validation'] || f['Date bilan'] || f['date de création'] || null,
        dateCure1: (renouvellements > 0 ? f['date de création'] : (f['Date validation'] || f['Date bilan'] || f['date de création'])) || null,
        cure1: cure1,
        renouvellements: renouvellements,
        nbCures: nbCures,
        bilanSeul: bilanSeul,
        avoir: parseFloat(f['Avoir']) || 0,
        therapeute: f['Thérapeute'] || '',
      };
    }));
    offset = data.offset;
    pages++;
  } while (offset && pages < 40);
  return tous;
}

/* Ce que le bilan est devenu, lu sur le statut d'aujourd'hui.
 *
 * « Bilan placé le : » et « Date Bilan Placé » ne sont jamais effacés : une
 * fiche qui repart en R2 après une annulation garde la trace de son ancien
 * rendez-vous. Le bilan compte quand même — elle l'avait obtenu, c'est sa
 * performance, et c'est ce que compte le bureau — mais la liste doit dire ce
 * qu'il est devenu, sinon une thérapeute attend une cliente qui ne viendra pas.
 * Constaté le 8 déc. 2026 sur Juana Pastor : bilan posé le 1er pour le 8 à
 * 16 h, annulée pour empêchement personnel à 15 h 43, repassée en R2. */
function etatDuBilan(p, maintenant) {
  var s = p.statut || '';
  if (s === 'Converti') return 'cure';
  if (s === 'Non convertie') return 'venue';
  if (s === 'Bilan annulé') return 'annule';
  if (s === 'RDV manqué') return 'noshow';
  if (s === 'Bilan placé') {
    if (p.bilanRealise) return 'venue';
    return (p.bilanLe && new Date(p.bilanLe) >= maintenant) ? 'avenir' : 'attente';
  }
  // R2, À rappeler, Injoignable, Perdu, Nouveau… : le bureau ou le centre l'a
  // remise dans la pile après coup.
  return 'repartie';
}

/* Le calcul. Rien n'y entre qui ne soit déjà filtré sur le centre. */
function calculerStats(prospects, clients, bornes) {
  const par = {};
  const total = { appels: 0, jointes: 0, messages: 0, essais2: 0, fiches: 0,
    bilans: 0, cures: 0, ca: 0, prime: 0 };
  // Qui a placé le bilan, par fiche cliente : sert à la condition de prime.
  const placeusePar = {};
  const parTel = {};
  prospects.forEach((p) => {
    const t = telNormalise(p.telephone);
    if (t.length >= 11) parTel[t] = p;
  });

  function ligne(nom) {
    const brut = (nom || '').trim();
    const k = brut.toLowerCase() || '\u0000';
    if (!par[k]) par[k] = { nom: brut || 'Sans prénom', signe: !!brut,
      appels: 0, jointes: 0, messages: 0, essais2: 0, fiches: 0,
      bilans: 0, cures: 0, ca: 0,
      primeCures: 0, primeHT: 0, primeBrute: 0, primeReprise: 0, prime: 0 };
    const g = par[k];
    // « caroll » un jour, « Caroll » le lendemain : on garde la plus soignée.
    if (brut && brut !== g.nom && brut.charAt(0) === brut.charAt(0).toUpperCase()
        && g.nom.charAt(0) !== g.nom.charAt(0).toUpperCase()) g.nom = brut;
    return g;
  }

  const bilans = [];
  const maintenant = new Date();

  prospects.forEach((p) => {
    const dansP = appelsDe(p).filter((a) => a.centre && dansBornes(a.quand, bornes));
    if (dansP.length) {
      total.fiches++;
      const vues = {};
      dansP.forEach((a) => {
        const g = ligne(a.qui);
        total.appels++; g.appels++;
        if (a.repondu) { total.jointes++; g.jointes++; }
        if (a.message) { total.messages++; g.messages++; }
        if (a.bis) { total.essais2++; g.essais2++; }
        const cle = (a.qui || '').trim().toLowerCase();
        if (!vues[cle]) { vues[cle] = true; g.fiches++; }
      });
    }

    // Ce que l'appel du centre a produit. Seules les fiches dont le DERNIER
    // appel vient d'un centre lui reviennent : si le bureau a reparlé à la
    // cliente après, c'est lui qui a posé le bilan.
    const dern = dernierAppel(p);
    if (!dern || !dern.centre) return;
    const g = ligne(dern.qui);

    const posee = p.dateBilanPlace || p.bilanLe;
    const aBilan = !!p.dateBilanPlace || !!p.bilanLe || STATUTS_BILAN.indexOf(p.statut) >= 0;
    if (aBilan && dansBornes(posee, bornes)) {
      total.bilans++; g.bilans++;
      bilans.push({ prospect: p, par: g.nom, quand: posee, etat: etatDuBilan(p, maintenant) });
    }
    const t = telNormalise(p.telephone);
    if (t.length >= 11) placeusePar[t] = (dern.qui || '').trim();
  });

  clients.forEach((c) => {
    const tel = telNormalise(c.tel);
    const prem = dansBornes(c.dateCure1, bornes);
    const rach = c.renouvellements > 0 && dansBornes(c.venteLe, bornes);
    if (!prem && !rach) return;

    const nomCrm = (c.therapeute || '').trim();
    const placeuse = (placeusePar[tel] || '').trim();
    // Sans nom dans CRM News, on retombe sur la thérapeute du dernier appel
    // pour le COMPTAGE — jamais pour la prime.
    const g = ligne(nomCrm || placeuse);

    if (prem) {
      if (c.cure1 != null && c.cure1 > 0) { g.cures++; g.ca += c.cure1; total.cures++; total.ca += c.cure1; }
    }
    if (rach) {
      const n = Math.max(0, c.nbCures - ((c.cure1 != null && c.cure1 > 0) ? 1 : 0));
      g.cures += n; g.ca += c.renouvellements;
      total.cures += n; total.ca += c.renouvellements;
    }

    // ---- Prime ----
    // On n'utilise JAMAIS le repli « thérapeute du dernier appel » ici : il
    // rendrait la condition « même thérapeute » vraie par construction, et on
    // afficherait une prime due sur une déduction.
    if (prem && c.cure1 > 0 && c.dateCure1 && new Date(c.dateCure1) >= PRIME_DEBUT
        && nomCrm && placeuse && placeuse.toLowerCase() === nomCrm.toLowerCase()) {
      const gp = ligne(nomCrm);
      const htCure = c.cure1 / PRIME_TVA;
      const htAvoir = (c.avoir || 0) / PRIME_TVA;
      gp.primeCures++;
      gp.primeHT += htCure;
      gp.primeBrute += htCure * PRIME_TAUX;
      gp.primeReprise += htAvoir * PRIME_TAUX;
    }
  });

  const liste = Object.keys(par).map((k) => {
    const g = par[k];
    // Un avoir peut dépasser les primes du mois : le net reste négatif, c'est
    // une reprise, pas un zéro à cacher.
    g.prime = g.primeBrute - g.primeReprise;
    return g;
  }).filter((g) => g.appels > 0 || g.bilans > 0 || g.cures > 0)
    .sort((a, b) => (b.appels + b.cures * 3) - (a.appels + a.cures * 3));

  total.prime = liste.reduce((s, g) => s + g.prime, 0);

  bilans.sort((a, b) => new Date(b.quand || 0) - new Date(a.quand || 0));

  return { total, therapeutes: liste, bilans: bilans.slice(0, 300), bilansTotal: bilans.length };
}

async function stats(centre, periodeCle) {
  const bornes = bornesPeriode(periodeCle);

  // CRM News porte le CA et la prime. Si le token du serveur n'y a pas accès,
  // la page doit rester lisible : on rend les appels et les bilans, et on dit
  // franchement ce qui manque.
  //
  // Les deux lectures partent ensemble : ce sont deux bases différentes, donc
  // deux limites de débit séparées. Les faire l'une après l'autre ne protégeait
  // de rien et doublait l'attente de la thérapeute.
  const [fiches, cote] = await Promise.all([
    listerPourStats(centre, bornes),
    listerClients(centre).then(
      (r) => ({ clients: r, crm: 'ok' }),
      (e) => ({ clients: [], crm: (e.statusCode === 403 || e.statusCode === 404) ? 'noaccess' : 'err' })),
  ]);
  const prospects = fiches.prospects;
  const tronque = fiches.tronque;
  const clients = cote.clients;
  const crm = cote.crm;

  const r = calculerStats(prospects, clients, bornes);
  return {
    centre,
    periode: periodeCle || 'mois',
    libelle: bornes.libelle,
    crmNews: crm,
    tronque,
    total: r.total,
    therapeutes: r.therapeutes,
    bilansTotal: r.bilansTotal,
    bilans: r.bilans.map((b) => ({ par: b.par, quand: b.quand, etat: b.etat, prospect: b.prospect })),
  };
}

exports.handler = async (event) => {
  atNouvelleDemande();
  // Pas d'en-tête CORS : l'API n'est appelable que depuis les pages du site.
  if (event.httpMethod !== 'POST') {
    return reponse(405, { error: 'Méthode non autorisée' });
  }
  if (!process.env.AIRTABLE_PAT) {
    return reponse(500, { error: 'Configuration incomplète : AIRTABLE_PAT manquant' });
  }
  if (!process.env.CODES_THERAPEUTES) {
    return reponse(500, { error: 'Configuration incomplète : CODES_THERAPEUTES manquant' });
  }

  let req;
  try {
    req = JSON.parse(event.body || '{}');
  } catch (e) {
    return reponse(400, { error: 'Requête illisible' });
  }

  const centre = centreDuCode(req.code);
  if (!centre) {
    return reponse(401, { error: 'Code inconnu' });
  }

  try {
    if (req.action === 'connexion') {
      return reponse(200, { centre });
    }
    if (req.action === 'liste') {
      return reponse(200, { centre, prospects: await listerProspects(centre) });
    }
    if (req.action === 'stats') {
      return reponse(200, await stats(centre, req.periode));
    }
    if (req.action === 'modifier') {
      return reponse(200, { prospect: await modifier(req.recordId, centre, req.modifs, req.therapeute) });
    }
    return reponse(400, { error: 'Action inconnue' });
  } catch (e) {
    const code = e.statusCode && e.statusCode >= 400 && e.statusCode < 600 ? e.statusCode : 502;
    return reponse(code, { error: e.message || 'Erreur inattendue' });
  }
};
