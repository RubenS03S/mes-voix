'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const borne = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const racine = document.documentElement;
const calme = matchMedia('(prefers-reduced-motion:reduce)'), large = matchMedia('(min-width:980px),(min-width:860px) and (min-height:521px)');
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 2 && /Mac/.test(navigator.userAgent));
const SON_PC = !MOBILE && !!navigator.mediaDevices?.getDisplayMedia;   // le son du PC n'existe que sur ordinateur
const DOSSIER = 'showDirectoryPicker' in window;                       // Chrome sait écrire dans un dossier
const IOS = MOBILE && !/Android/i.test(navigator.userAgent);
const INSTALLABLE = 'onbeforeinstallprompt' in window;                 // Chrome sait installer la page comme un logiciel
const adresse = id => URL.createObjectURL(new Blob([$(id).textContent], { type: 'text/javascript' }));

/* ============ Les 4 couleurs du logo : bleu, violet, orange, vert ============ */
const LOGO = '#2d5ed8 #4957d2 #5c50cb #6c48c3 #7940b9 #994ea9 #be5786 #da6457 #ee7420 #d68100 #b29000 #849c13 #4ea336'.split(' ');
const LOGO_NUIT = '#4d8bff #6a82fe #8279fc #9570f7 #a566f2 #bf6fd8 #df74ab #f47d6e #ff8a35 #eb9d18 #cbb10d #a0c334 #6fd04f'.split(' ');
/* Le même dégradé posé en rond, comme le cercle du logo. Il part du bas et finit en vert. */
function roue(x, cx, cy, nuit) {
  const l = nuit ? LOGO_NUIT : LOGO;
  if (!x.createConicGradient) return l[0];
  const g = x.createConicGradient(Math.PI / 2, cx, cy);
  l.forEach((c, i) => g.addColorStop(0.024 + 0.952 * i / (l.length - 1), c));
  for (const q of [0, 1]) g.addColorStop(q, nuit ? '#12afd8' : '#0081b8');        // le vert rejoint le bleu sans couture
  return g;
}

/* ============ Mémoire : tout reste sur l'appareil ============ */
const base = (() => {
  let db;
  const ouvrir = () => db ??= new Promise((ok, non) => {
    const r = indexedDB.open('mes-voix', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('textes', { keyPath: 'id' });
      r.result.createObjectStore('prises', { keyPath: 'id' });
      r.result.createObjectStore('reglages');
      r.result.createObjectStore('secours', { keyPath: ['prise', 'n'] });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = r.onblocked = () => non(r.error);
  });
  const op = async (m, mode, f) => {
    const d = await ouvrir();
    return new Promise((ok, non) => {
      const t = d.transaction(m, mode), q = f(t.objectStore(m));
      t.oncomplete = () => ok(q?.result);
      t.onerror = t.onabort = () => non(t.error);
    });
  };
  return {
    tout: m => op(m, 'readonly', s => s.getAll()),
    lire: (m, k) => op(m, 'readonly', s => s.get(k)),
    mettre: (m, v, k) => op(m, 'readwrite', s => k === undefined ? s.put(v) : s.put(v, k)),
    oter: (m, k) => op(m, 'readwrite', s => s.delete(k)),
    remplacer: (m, k, v) => op(m, 'readwrite', s => { s.delete(k); return s.put(v); })
  };
})();
let previenu = false;
const garderEnMemoire = (...a) => base.mettre(...a).catch(e => {
  console.error(e);
  if (!previenu) { previenu = true; annoncer(e?.name === 'QuotaExceededError' ? 'La mémoire de l\'appareil est pleine. Supprime des prises.' : 'Ton navigateur empêche la sauvegarde. Tes prises seront perdues à la fermeture.', { duree: 9000 }); }
});

/* Petits réglages */
const R = { vitesse: 150, taille: 0, attend: true, net: true, micro: '', source: 'micro', texte: '' };
try { Object.assign(R, JSON.parse(localStorage.getItem('mes-voix') || '{}')); } catch { }
if (!SON_PC) R.source = 'micro';
const noter = () => { try { localStorage.setItem('mes-voix', JSON.stringify(R)); } catch { } };

/* ============ État ============ */
const E = { textes: [], prises: [], bloc: -1, ouverte: null, refaire: null, mode: 'repos', edite: false, jeton: 0, dossier: null, enCours: null };
const texte = () => E.textes.find(t => t.id === R.texte);
const laPrise = id => E.prises.find(p => p.id === id);
const prisesDuTexte = () => E.prises.filter(p => p.texte === R.texte).sort((a, b) => b.cree - a.cree);

const EXEMPLE = 'Appuie sur le gros bouton bleu et lis ce texte à voix haute.\n\nJe défile quand tu parles, je t\'attends quand tu t\'arrêtes.\n\nTouche une ligne pour n\'enregistrer qu\'elle.\n\nAppuie encore pour faire une pause. Là, touche une phrase pour la refaire, ou continue. Quand tu as fini, appuie sur Terminer.';

/* ============ Noms ============ */
const propre = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').replace(/['’]/g, '-').replace(/[^\w\s.-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 70).replace(/^(con|prn|aux|nul|com\d|lpt\d)$/i, '$1-voix');
const souche = n => n.replace(/-?\d+$/, '') || n;
function prochainNom(t = texte(), sauf) {
  const b = t.base || propre(t.titre) || 'voix';
  let n = 0;
  for (const p of E.prises) if (p.id !== sauf && souche(p.nom).toLowerCase() === b.toLowerCase()) n = Math.max(n, +(p.nom.match(/\d+$/)?.[0] ?? 1));
  return b + '-' + (n + 1);
}
const titreAuto = c => c.trim().split(/\s+/).slice(0, 4).join(' ').replace(/[\s.,;:!?…]+$/, '').slice(0, 32);
const secondes = s => s < 60 ? s.toFixed(1).replace('.', ',') + ' s' : Math.floor(s / 60) + ' min ' + String(Math.round(s % 60)).padStart(2, '0');
const horloge = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

/* ============ Petit mot ============ */
let minuteur;
function annoncer(mot, { action, faire, duree = 4200 } = {}) {
  const a = $('#annonce'), [s, b] = a.children;
  clearTimeout(minuteur);
  a.hidden = true; void a.offsetWidth;
  s.textContent = mot;
  b.hidden = !action;
  if (action) { b.textContent = action; b.onclick = () => { a.hidden = true; faire(); }; duree = Math.max(duree, 7000); }
  a.hidden = false;
  minuteur = setTimeout(() => { a.hidden = true; }, duree);
}

/* ============ Le texte qui défile ============ */
const rideau = $('#rideau'), feuille = $('#feuille'), saisie = $('#saisie');
const P = { mots: [], blocs: [], lignes: [], cumul: [0], u: 0, debut: 0, fin: 0, y: 0, vers: null, porte: 0, lus: 0, decal: 0, place: 0, main: false, doigt: false, finMain: 0, h: 60 };

function assembler(l) {               // « mot ? » reste sur la même ligne que son mot
  const r = [];
  let avant = '';
  for (const m of l.split(/\s+/)) {
    if (/^[«"“(–—-]+$/.test(m)) avant += m + '\u00a0';
    else if (r.length && !avant && /^[?!:;»”")%€…]+$/.test(m)) r[r.length - 1] += '\u00a0' + m;
    else { r.push(avant + m); avant = ''; }
  }
  if (avant) r.push(avant.trim());
  return r;
}
const poids = m => ((m.match(/[\p{L}]/gu)?.length ?? 0) + (m.match(/\d/g)?.length ?? 0) * 3 + 2) / 6.5 + (/[.!?…]["»)\u00a0]*$/.test(m) ? 0.9 : /[,;:]$/.test(m) ? 0.35 : 0);

/* Combien de temps prend un mot, en secondes. Un sigle s'épelle, un chiffre est plus long qu'il en a l'air. */
const duree = m => ((/^\P{L}*\p{Lu}{2,5}\P{L}*$/u.test(m) ? 2.3 : 1) * (m.match(/\p{L}/gu)?.length ?? 0) + (m.match(/\d/g)?.length ?? 0) * 3 + 1.2) * 0.0605;

function composer() {
  const t = texte();
  feuille.textContent = '';
  P.mots = []; P.blocs = []; P.lus = 0;
  let saut = false;
  for (const l of (t?.corps || '').replace(/\r/g, '').split('\n')) {
    if (!l.trim()) { saut = true; continue; }
    const p = document.createElement('p'), mots = assembler(l.trim()), de = P.mots.length;
    if (saut && P.blocs.length) p.className = 'saut';
    saut = false;
    mots.forEach((m, i) => {
      const s = document.createElement('span');
      s.textContent = m.replace(/'/g, '’');
      p.append(s, i < mots.length - 1 ? ' ' : '');
      P.mots.push({ s, p: poids(m) + (i === mots.length - 1 ? 0.6 : 0), d: duree(m), fin: i === mots.length - 1 || /[.!?…]["»)\u00a0]*$/.test(m) ? 2 : /[,;:]["»)\u00a0]*$/.test(m) ? 1 : 0 });
    });
    P.blocs.push({ p, texte: l.trim(), de, a: P.mots.length });
    p.onclick = e => {
      const i = P.blocs.findIndex(b => b.p === p), z = P.blocs[i];
      if (E.mode === 'repos') choisirBloc(i);
      else if (E.mode === 'pause' && (E.bloc < 0 || E.bloc === i)) {
        let mot = z.de, pres = Infinity;
        for (let k = z.de; k < z.a; k++) { const r = P.mots[k].s.getBoundingClientRect(), d = Math.max(r.left - e.clientX, e.clientX - r.right, 0) + 4 * Math.max(r.top - e.clientY, e.clientY - r.bottom, 0); if (d < pres) { pres = d; mot = k; } }
        toucherMot(mot);
      }
    };
    feuille.append(p);
  }
  const moyen = P.mots.reduce((a, m) => a + m.p, 0) / (P.mots.length || 1);
  P.cumul = [0];
  P.mots.forEach((m, i) => { P.cumul[i + 1] = P.cumul[i] + m.p / moyen; });
  feuille.classList.toggle('choix', P.blocs.length > 1);
  E.bloc = -1;
  plage(); mesurer(); cocher();
  rideau.scrollTop = 0; P.y = 0; P.vers = null; feuille.style.transform = '';
}
function mesurer() {
  const w = $('#lecture').clientWidth, h = $('#lecture').clientHeight;
  const taille = Math.round(borne(Math.min(16 + w * 0.0335, 14 + h * 0.08), 26, 62) * Math.pow(1.13, R.taille));
  racine.style.setProperty('--taille', taille + 'px');
  racine.style.setProperty('--ligne-y', Math.round(borne(h * 0.17, 46, 132)) + 'px');
  racine.style.setProperty('--pied', Math.round(h - borne(h * 0.17, 46, 132) - taille * 0.9) + 'px');
  P.h = taille * 1.34;
  P.lignes = [];
  let l;
  P.mots.forEach((m, i) => {
    const y = m.s.offsetTop;
    if (!l || Math.abs(y - l.y) > P.h * 0.5) P.lignes.push(l = { y, de: i, a: i + 1 });
    l.a = i + 1;
  });
}
const ligneDe = u => { let i = 0; while (i < P.lignes.length - 1 && P.cumul[P.lignes[i + 1].de] <= u + 1e-6) i++; return i; };
/* À quelle hauteur doit être la feuille pour l'avancement u (en mots) */
function hauteur(u) {
  if (!P.lignes.length) return 0;
  const i = ligneDe(u), l = P.lignes[i], suite = P.lignes[i + 1], a = P.cumul[l.de], b = P.cumul[l.a];
  const bas = suite && b < P.fin - 1e-6 ? suite.y : l.y + P.h * 0.6;
  return Math.max(0, l.y + borne((u - a) / (b - a || 1), 0, 1) * (bas - l.y) - P.h * 0.5);
}
function avancement(y) {
  let i = 0;
  while (i < P.lignes.length - 1 && P.lignes[i + 1].y <= y + P.h * 0.5) i++;
  const l = P.lignes[i], bas = P.lignes[i + 1]?.y ?? l.y + P.h;
  return P.cumul[l.de] + borne((y + P.h * 0.5 - l.y) / (bas - l.y), 0, 1) * (P.cumul[l.a] - P.cumul[l.de]);
}
function plage() {
  const b = P.blocs[E.bloc], de = b ? b.de : 0, a = b ? b.a : P.mots.length;
  P.debut = P.cumul[de]; P.fin = P.cumul[a]; P.u = P.debut;
  P.stop = null; feuille.classList.remove('vise', 'redit');
  P.mots.forEach((m, i) => { m.s.classList.toggle('hors', i < de || i >= a); m.s.classList.remove('lu', 'vise'); });
  P.lus = de;
  $('#b-tout').hidden = !b;
  prevoir();
}
function choisirBloc(i) {
  E.bloc = i === E.bloc || P.blocs.length < 2 ? -1 : i;
  plage();
  P.vers = E.bloc < 0 ? 0 : Math.max(0, P.lignes[ligneDe(P.debut)].y);
  P.y = rideau.scrollTop;
  reveiller();
}
function cocher() {
  const faits = new Set(prisesDuTexte().filter(p => p.gardee && p.bloc).map(p => p.bloc));
  P.blocs.forEach(b => b.p.classList.toggle('faite', P.blocs.length > 1 && faits.has(b.texte)));
}
function marquer() {
  while (P.lus < P.mots.length && P.cumul[P.lus + 1] <= P.u) P.mots[P.lus++].s.classList.add('lu');
  while (P.lus > 0 && P.cumul[P.lus] > P.u) P.mots[--P.lus].s.classList.remove('lu');
}
function poser(y) {
  P.y = y;
  const e = Math.floor(y);
  rideau.scrollTop = e;
  feuille.style.transform = `translate3d(0,${(e - y).toFixed(2)}px,0)`;
}
function defiler(dt) {                 // renvoie vrai tant que ça bouge
  if (P.main) {
    if (!P.doigt && performance.now() > P.finMain) P.main = false;
    P.y = rideau.scrollTop;
    if ((E.mode === 'enregistre' || (E.mode === 'pause' && !M.choix)) && P.lignes.length) { P.u = borne(avancement(P.y + P.decal), P.debut, P.fin); marquer(); }
    return true;
  }
  if (E.mode === 'enregistre') {
    const va = !R.attend || (E.enCours?.entendu && son.horloge - son.derniereVoix < 0.9) ? 1 : 0;
    P.porte += (va - P.porte) * (1 - Math.exp(-dt / (va ? 0.1 : 0.22)));
    P.u = Math.min(P.stop ?? P.fin, P.u + R.vitesse / 60 * dt * P.porte);
    marquer();
    poser(P.y + (hauteur(P.u) - P.y) * (1 - Math.exp(-dt / 0.24)));
    return true;
  }
  if (P.vers === null) return false;
  const d = P.vers - P.y;
  if (Math.abs(d) < 0.4 || calme.matches) { poser(P.vers); P.vers = null; return false; }
  poser(P.y + d * (1 - Math.exp(-dt / 0.11)));
  return true;
}
const main = doigt => { P.main = true; P.doigt = doigt; P.vers = null; P.finMain = performance.now() + 350; feuille.style.transform = ''; reveiller(); };
rideau.addEventListener('wheel', () => main(false), { passive: true });
rideau.addEventListener('touchstart', () => main(true), { passive: true });
for (const f of ['touchend', 'touchcancel']) rideau.addEventListener(f, () => { P.doigt = false; P.finMain = performance.now() + 350; }, { passive: true });
rideau.addEventListener('scroll', () => { if (P.main) P.finMain = performance.now() + 250; }, { passive: true });

function prevoir() {
  const s = (P.fin - P.debut) / R.vitesse * 60;
  $('#prevu').textContent = P.mots.length ? 'environ ' + (s < 60 ? Math.max(1, Math.round(s)) + ' s' : horloge(s)) : '';
}

/* ============ Écrire, coller, changer de texte ============ */
function editer() {
  if (E.mode !== 'repos' || E.edite) return;
  const haut = rideau.scrollTop;
  saisie.value = texte().corps;
  ecriture(true);
  saisie.scrollTop = haut;
}
function ecriture(oui) {
  E.edite = oui;
  racine.classList.toggle('edite', oui);
  rideau.hidden = oui; saisie.hidden = !oui;
  const vide = !texte().corps.trim();
  $('#b-coller').hidden = !oui || !vide;
  $('#b-modifier').hidden = oui && vide;
  $('#b-modifier span').textContent = oui ? 'Terminé' : 'Modifier';
  $('#b-modifier use').setAttribute('href', oui ? '#i-ok' : '#i-crayon');
  if (oui) $('#b-tout').hidden = true; else saisie.blur();
}
function finirEdition() {
  if (!E.edite) return;
  if (!texte().corps.trim()) { saisie.blur(); return; }
  ecriture(false);
  composer();
}
let attenteTexte;
function sauverTexte() {
  const t = texte();
  clearTimeout(attenteTexte);
  attenteTexte = setTimeout(() => garderEnMemoire('textes', t), 250);
}
function ecrire(c) {
  const t = texte();
  t.corps = c; t.maj = Date.now();
  if (t.auto) { t.titre = titreAuto(c); t.base = propre(t.titre).toLowerCase(); $('#titre').value = t.titre; }
  if (E.edite) { $('#b-coller').hidden = !!c.trim(); $('#b-modifier').hidden = !c.trim(); }
  sauverTexte();
}
saisie.addEventListener('input', e => {
  const collage = e.inputType === 'insertFromPaste' && !texte().corps.trim();
  ecrire(saisie.value);
  if (collage && saisie.value.trim()) finirEdition();
});
function nouveauTexte(corps = '') {
  const t = { id: uid(), titre: '', base: '', auto: true, corps: '', cree: Date.now(), maj: Date.now() };
  E.textes.push(t);
  ouvrirTexte(t.id);
  if (corps) { ecrire(corps); finirEdition(); composer(); }
  garderEnMemoire('textes', t);
  return t;
}
function ouvrirTexte(id) {
  R.texte = id; noter();
  if (E.edite) ecriture(false);
  $('#titre').value = texte().titre;
  E.ouverte = null;
  composer(); listerPrises();
  tiroir(null);
  if (!texte().corps.trim()) editer();
}
async function coller() {
  let c = '';
  try { c = await navigator.clipboard.readText(); } catch { }
  if (c.trim()) { ecrire(c); saisie.value = c; finirEdition(); }
  else { saisie.focus(); annoncer(MOBILE ? 'Appuie longtemps sur la page, puis touche Coller.' : 'Fais Ctrl + V pour coller ton texte.'); }
}
document.addEventListener('paste', e => {
  if (e.target.closest?.('input,textarea') || $('dialog[open]') || E.mode !== 'repos') return;
  const c = e.clipboardData?.getData('text/plain') || '';
  if (!c.trim()) return;
  e.preventDefault();
  if (!texte().corps.trim()) { ecrire(c); finirEdition(); composer(); }
  else { nouveauTexte(c); annoncer('Nouveau texte ajouté. L\'ancien est dans Mes textes.'); }
});
$('#b-coller').onclick = coller;
$('#b-modifier').onclick = () => { if (E.edite) finirEdition(); else { editer(); saisie.focus(); } };
$('#b-tout').onclick = () => choisirBloc(E.bloc);
/* Au clic, tout le nom est sélectionné, sauf si on a déjà commencé à taper */
const toutChoisir = c => { const v = c.value; setTimeout(() => { if (c.value === v) c.select(); }, 0); };
$('#titre').onfocus = e => toutChoisir(e.target);
$('#titre').oninput = e => {
  const t = texte();
  t.titre = e.target.value; t.auto = !t.titre.trim(); t.base = propre(t.titre); t.maj = Date.now();
  sauverTexte();
};
$('#titre').onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); };
$('#titre').onblur = e => { const t = texte(); if (t.auto) { t.titre = titreAuto(t.corps); t.base = propre(t.titre).toLowerCase(); } e.target.value = t.titre; };

const jour = d => { const a = new Date(), n = Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(new Date(d).setHours(0, 0, 0, 0))) / 864e5); return n < 1 ? 'aujourd\'hui' : n === 1 ? 'hier' : 'le ' + new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); };
const combien = n => n ? n + (n > 1 ? ' prises' : ' prise') : 'pas encore de prise';
function listerTextes() {
  const ul = $('#liste-textes');
  ul.textContent = '';
  for (const t of [...E.textes].sort((a, b) => b.maj - a.maj)) {
    const li = document.createElement('li');
    li.innerHTML = '<button type="button" class="aller"><b></b><small></small></button><button type="button" class="outil fin" aria-label="Supprimer ce texte"><svg><use href="#i-jeter"/></svg></button>';
    li.classList.toggle('actuel', t.id === R.texte);
    li.querySelector('b').textContent = t.titre || 'Texte vide';
    li.querySelector('small').textContent = combien(E.prises.filter(p => p.texte === t.id).length) + ', ' + jour(t.maj);
    li.children[0].onclick = () => { $('#d-textes').close(); ouvrirTexte(t.id); };
    li.children[1].onclick = () => supprimerTexte(t);
    ul.append(li);
  }
}
function supprimerTexte(t) {
  const siennes = E.prises.filter(p => p.texte === t.id);
  E.textes = E.textes.filter(x => x !== t);
  E.prises = E.prises.filter(p => p.texte !== t.id);
  for (const [m, id] of [['textes', t.id], ...siennes.map(p => ['prises', p.id]), ...siennes.map(p => ['reglages', 'brut:' + p.id])]) base.oter(m, id).catch(() => { });
  if (R.texte === t.id) { if (E.textes.length) ouvrirTexte([...E.textes].sort((a, b) => b.maj - a.maj)[0].id); else nouveauTexte(); }
  listerTextes();
  $('#d-textes').close();
  annoncer(siennes.length ? 'Texte supprimé avec ses prises.' : 'Texte supprimé.', { action: 'Annuler', faire: () => {
    E.textes.push(t); E.prises.push(...siennes);
    garderEnMemoire('textes', t); siennes.forEach(p => garderEnMemoire('prises', p));
    ouvrirTexte(t.id);
  } });
}
$('#b-textes').onclick = () => { finirEdition(); listerTextes(); $('#d-textes').showModal(); };
$('#b-nouveau').onclick = () => { $('#d-textes').close(); const vide = E.textes.find(t => !t.corps.trim()); if (vide) ouvrirTexte(vide.id); else nouveauTexte(); };

/* ============ Vitesse : la molette ============ */
const molette = $('#molette'), toile = molette.firstElementChild;
let tour = 0;
function dessinerMolette() {
  const r = toile.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), W = r.width, H = r.height;
  if (!W) return;
  toile.width = W * d; toile.height = H * d;
  const x = toile.getContext('2d'), nuit = racine.classList.contains('nuit'), rayon = W / 2, pas = 0.135;
  x.scale(d, d);
  const g = x.createLinearGradient(0, 0, W, 0);
  for (const [k, c] of nuit ? [[0, '#060c1c'], [.5, '#2c52b4'], [1, '#060c1c']] : [[0, '#0f1f4a'], [.5, '#3f74ee'], [1, '#0f1f4a']]) g.addColorStop(k, c);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let k = -12; k <= 12; k++) {
    const a = k * pas + (tour / rayon) % pas;
    if (Math.abs(a) > 1.5) continue;
    const c = Math.cos(a), px = rayon + Math.sin(a) * rayon, l = Math.max(0.6, 3.6 * c);
    x.fillStyle = `rgba(4,10,34,${0.62 * c + 0.1})`; x.fillRect(px - l / 2, 0, l, H);
    x.fillStyle = `rgba(255,255,255,${0.42 * c * c})`; x.fillRect(px + l / 2, 0, Math.max(0.4, 1.3 * c), H);
  }
  const v = x.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, 'rgba(255,255,255,.22)'); v.addColorStop(.3, 'rgba(255,255,255,0)'); v.addColorStop(1, 'rgba(0,0,0,.28)');
  x.fillStyle = v; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ff8a35'; x.fillRect(rayon - 1.5, 0, 3, H);
}
function vitesse(v, dx = 0) {
  const avant = R.vitesse;
  R.vitesse = borne(v, 80, 260);
  if (R.vitesse !== avant) tour += dx || (R.vitesse - avant) * 1.4;
  const n = Math.round(R.vitesse);
  $('#vitesse-valeur').textContent = n;
  molette.setAttribute('aria-valuenow', n);
  molette.setAttribute('aria-valuetext', n + ' mots par minute');
  dessinerMolette(); prevoir(); noter();
}
{
  let x0 = null;
  molette.onpointerdown = e => { x0 = e.clientX; molette.setPointerCapture(e.pointerId); };
  molette.onpointermove = e => { if (x0 === null) return; const dx = e.clientX - x0; x0 = e.clientX; vitesse(R.vitesse + dx * 0.55, dx); };
  molette.onpointerup = molette.onpointercancel = () => { if (x0 !== null) { x0 = null; vitesse(Math.round(R.vitesse)); molette.blur(); } };
  molette.addEventListener('wheel', e => { e.preventDefault(); vitesse(R.vitesse - Math.sign(e.deltaY || -e.deltaX) * 5); }, { passive: false });
  molette.onkeydown = e => { const s = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (s) { e.preventDefault(); e.stopPropagation(); vitesse(R.vitesse + s); } };
}

/* ============ Le son qui entre ============ */
/* Chrome sait lire le micro directement à la source, sans passer par la sortie son : aucune micro-coupure possible.
   Les autres (iPhone) passent par le capteur. */
const DIRECT = 'MediaStreamTrackProcessor' in window;
const son = { ctx: null, pret: null, fs: 48000, direct: false, flux: null, piste: null, noeud: null, entree: null, source: null, tampon: [], premier: null, horloge: 0, derniereVoix: -9, fond: -55, max: -120, niveau: 0, fort: 0, histo: new Float32Array(256), hn: 0, actifs: 0, repos: 0, essai: 0 };

function contexte() {
  if (!son.pret) {
    let c = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    if (c.sampleRate > 48000) { c.close(); c = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 }); }
    son.ctx = c;
    c.onstatechange = () => { if (E.mode === 'enregistre' && c === son.ctx && c.state !== 'running') arreter(true); };
    const code = $('#js-capteur').textContent, voies = [() => adresse('#js-capteur'), () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(code)];
    son.pret = (async () => {
      if (c.audioWorklet) for (const voie of voies) try { await c.audioWorklet.addModule(voie()); return true; } catch (e) { console.info('capteur', e.name); }
      return false;                              // vieux navigateur : on passe par l'ancienne méthode
    })();
  }
  if (son.ctx.state !== 'running') son.ctx.resume();
  return son.pret;
}
const reglagesMicro = id => ({ audio: { channelCount: { ideal: 2 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(id ? { deviceId: { exact: id } } : {}) } });
async function ouvrirMicro() {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('micro absent'), { name: 'Absent' });
  try { return await navigator.mediaDevices.getUserMedia(reglagesMicro(R.micro)); }
  catch (e) {
    if (R.micro && /Overconstrained|NotFound/.test(e.name)) { R.micro = ''; noter(); return navigator.mediaDevices.getUserMedia(reglagesMicro()); }
    throw e;
  }
}
async function ouvrirSonPC() {
  const o = {
    video: { displaySurface: 'monitor' },
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
    systemAudio: 'include', monitorTypeSurfaces: 'include', selfBrowserSurface: 'exclude', surfaceSwitching: 'include'
  };
  if (window.CaptureController) { o.controller = new CaptureController(); try { o.controller.setFocusBehavior('no-focus-change'); } catch { } }
  return navigator.mediaDevices.getDisplayMedia(o);
}
const REFUS = {
  micro: { NotAllowedError: () => MOBILE ? 'Le micro est refusé. Ferme l\'appli, rouvre-la et touche Autoriser.' : 'Le micro est bloqué. Clique à gauche de l\'adresse de la page pour l\'autoriser.', NotFoundError: () => 'Aucun micro trouvé. Branche-le et réessaie.', NotReadableError: () => 'Ton micro est déjà pris par un autre logiciel. Ferme-le et réessaie.', Absent: () => 'Ce navigateur ne donne pas accès au micro.' },
  pc: { NotAllowedError: () => 'Le son du PC n\'est pas branché. Réessaie quand tu veux.' }
};
async function brancher(source) {
  if (son.source === source && son.piste?.readyState === 'live' && (son.direct || son.ctx?.state === 'running')) return true;
  debrancher();
  const essai = son.essai, module = DIRECT ? null : contexte();
  let flux;
  try { flux = await (source === 'pc' ? ouvrirSonPC() : ouvrirMicro()); }
  catch (e) { console.warn(e); if (essai === son.essai) annoncer((REFUS[source][e.name] || (() => 'Le son n\'a pas démarré. Réessaie.'))(), { duree: 7000 }); return false; }
  if (essai !== son.essai) { flux.getTracks().forEach(t => t.stop()); return false; }
  const piste = flux.getAudioTracks()[0];
  if (!piste) { flux.getTracks().forEach(t => t.stop()); R.sonVu = false; annoncer('Le son n\'était pas activé. Recommence et active l\'audio du système en bas de la fenêtre.', { duree: 9000 }); return false; }
  const direct = DIRECT && !(piste.getSettings?.().sampleRate > 48000), moderne = direct || await (module || contexte());
  if (essai !== son.essai) { flux.getTracks().forEach(t => t.stop()); return false; }
  flux.getVideoTracks().forEach(t => { t.enabled = false; });
  Object.assign(son, { flux, piste, source, direct, tampon: [], fond: -55, max: -120, horloge: 0, derniereVoix: -9, actifs: 0 });
  const premier = new Promise(r => { son.premier = () => r(true); });
  if (direct) { son.fs = piste.getSettings?.().sampleRate || 48000; capterDirect(piste, source, essai); }
  else {
    son.fs = son.ctx.sampleRate;
    son.entree = son.ctx.createMediaStreamSource(new MediaStream([piste]));
    if (moderne) {
      son.noeud = new AudioWorkletNode(son.ctx, 'capteur', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      son.noeud.port.onmessage = e => recevoir(e.data);
    } else {
      son.noeud = son.ctx.createScriptProcessor(1024, 1, 1);
      son.noeud.onaudioprocess = e => recevoir(new Float32Array(e.inputBuffer.getChannelData(0)));
    }
    son.entree.connect(son.noeud).connect(son.ctx.destination);
    if (son.ctx.state !== 'running') await son.ctx.resume();
  }
  piste.onended = () => { if (son.piste !== piste) return; if (E.mode === 'enregistre') E.enCours.suite ? pauser() : arreter(true); debrancher(); };
  const parti = await Promise.race([premier, new Promise(r => setTimeout(r, 4000, false))]);
  if (essai !== son.essai) return false;
  if (!parti) {
    debrancher();
    son.ctx?.close?.().catch?.(() => { }); son.ctx = son.pret = null;          // on repart à neuf au prochain essai
    annoncer(source === 'pc' ? 'Le son du PC ne répond pas. Réessaie.' : MOBILE ? 'Le micro ne répond pas. Réessaie, ou ferme et rouvre l\'appli.' : 'Ton micro ne répond pas. Débranche-le, rebranche-le et réessaie.', { duree: 7000 });
    return false;
  }
  if (source === 'micro') listerMicros();
  return true;
}
function capterDirect(piste, source, essai) {
  const r = new MediaStreamTrackProcessor({ track: piste, maxBufferSize: 500 }).readable.getReader();
  let bloc = new Float32Array(1024), n = 0, g = new Float32Array(480), d = g, fin = null, comble = 0, vu = performance.now(), eg = 0, ed = 0, juge = 0, droite = false;
  const verser = (v, k) => { for (let i = 0; i < k; i++) { bloc[n++] = v ? v[i] : 0; if (n === 1024) { const b = bloc; bloc = new Float32Array(1024); n = 0; recevoir(b); } } };
  const silence = s => verser(null, Math.round(Math.min(s, 60) * son.fs));
  /* Windows n'envoie rien tant que le PC est muet : on compte alors le silence nous-mêmes */
  const garde = setInterval(() => {
    if (essai !== son.essai) return clearInterval(garde);
    if (fin === null && source === 'micro') return;
    const t = (performance.now() - vu) / 1000 - comble;
    if (t > 0.25) { comble += t; silence(t); }
  }, 200);
  (async () => {
    for (;;) {
      const { value: v, done } = await r.read();
      if (done) break;
      if (essai !== son.essai) { v.close(); r.cancel().catch(() => { }); break; }
      const k = v.numberOfFrames, trou = fin === null ? 0 : (v.timestamp - fin) / 1e6 - comble;
      son.fs = v.sampleRate;
      if (trou > 0.03) silence(trou);
      comble = 0; vu = performance.now(); fin = v.timestamp + k / v.sampleRate * 1e6;
      if (g.length < k) g = new Float32Array(k);
      v.copyTo(g, { planeIndex: 0, format: 'f32-planar' });
      if (v.numberOfChannels > 1) {
        if (d.length < k || d === g) d = new Float32Array(k);
        v.copyTo(d, { planeIndex: 1, format: 'f32-planar' });
        if (source === 'pc') for (let i = 0; i < k; i++) g[i] = (g[i] + d[i]) * 0.5;
        else if (juge < v.sampleRate / 4) {                // un micro à deux capsules : on garde la plus forte. Les mélanger creuse la voix, comme dans un bocal
          for (let i = 0; i < k; i++) { eg += g[i] * g[i]; ed += d[i] * d[i]; }
          juge += k; droite = ed > eg * 4;
        }
      }
      const voie = droite && v.numberOfChannels > 1 ? d : g;
      v.close();
      verser(voie, k);
    }
    clearInterval(garde);
  })().catch(e => { console.warn(e); clearInterval(garde); });
}
function debrancher() {
  clearTimeout(son.repos);
  son.essai++;
  son.flux?.getTracks().forEach(t => t.stop());
  son.entree?.disconnect();
  if (son.noeud) { if (son.noeud.port) { son.noeud.port.onmessage = null; son.noeud.port.postMessage(0); } else son.noeud.onaudioprocess = null; son.noeud.disconnect(); }
  Object.assign(son, { flux: null, piste: null, noeud: null, entree: null, source: null, tampon: [], niveau: 0 });
  if (MOBILE) son.ctx?.suspend?.().catch?.(() => { });   // le téléphone rejoue alors dans son vrai haut-parleur
}
/* Le micro reste prêt une minute entre deux prises, puis se ferme */
function veiller(pause) {
  clearTimeout(son.repos);
  if (!son.source) return;
  if (MOBILE && !pause) debrancher();
  else son.repos = setTimeout(() => { if (E.mode === 'repos' || E.mode === 'pause') debrancher(); }, son.source === 'pc' ? 9e5 : 6e4);
}

function recevoir(b) {
  let s = 0, c = 0;
  for (let i = 0; i < b.length; i++) { const v = b[i]; s += v * v; if (v > c) c = v; else if (-v > c) c = -v; }
  const db = 10 * Math.log10(s / b.length + 1e-12), dt = b.length / son.fs;
  son.horloge += dt;
  if (db > son.max) son.max = db;
  son.fond = Math.max(-80, son.fond + (db - son.fond) * (db < son.fond ? 0.25 : 0.0009));
  const parle = db > Math.max(son.fond + 9, -63);
  son.actifs = parle ? Math.min(8, son.actifs + 1) : Math.max(0, son.actifs - 1);
  if (parle && son.actifs >= 3) son.derniereVoix = son.horloge;
  son.fort = c > 0.985 ? 1 : son.fort * 0.985;
  son.niveau = borne((db + 56) / 46, 0, 1);
  son.histo[son.hn++ & 255] = son.niveau;
  if (son.premier) { son.premier(); son.premier = null; }
  const p = E.mode === 'enregistre' ? E.enCours : null;
  if (!p) { son.tampon.push(b); if (son.tampon.length > 16) son.tampon.shift(); if (E.mode !== 'pause') reveiller(); return; }
  p.blocs.push(b); p.lot.push(b);
  p.fs = son.fs;                       // la vraie cadence n'est connue qu'au premier son reçu
  p.temps += dt; p.recu += b.length;
  p.trace.push([p.recu / son.fs, P.u]);
  if (p.suite) M.vif.push(son.niveau);
  if (!p.entendu && son.horloge - son.derniereVoix < 0.1) { p.entendu = true; p.voix = p.temps; }
  if (p.lot.length >= 48) secourir(p);
  if (p.entendu && p.source === 'pc' && son.horloge - son.derniereVoix > 3) p.suite ? pauser() : arreter(true);
  else if (p.temps > (p.entendu ? 1200 : p.source === 'pc' ? 180 : 60)) { if (p.son.length || p.suite) pauser(); else arreter(true); }
  if (document.hidden) afficherTemps(); else reveiller();
}

/* ============ Enregistrer ============ */
const bouton = $('#bouton');
function mode(m) {
  E.mode = m;
  racine.dataset.mode = m;
  const e = $('#etat'), redit = !!E.enCours?.suite, mots = { repos: 'Enregistrer', ouvre: R.source === 'pc' ? 'Choisis ton écran' : 'J\'ouvre le micro', enregistre: redit ? 'C\'est bon' : 'Pause', pause: 'Continuer', traite: 'Je prépare le MP3' };
  e.classList.remove('alerte');
  $('#etat-texte').textContent = mots[m];
  bouton.setAttribute('aria-label', m === 'enregistre' ? (redit ? 'C\'est bon' : 'Mettre en pause') : m === 'ouvre' ? 'Annuler' : m === 'pause' ? 'Continuer d\'enregistrer' : 'Enregistrer');
  document.title = { repos: 'Mes voix', ouvre: 'Mes voix', enregistre: '● J\'enregistre', pause: 'En pause', traite: 'Je prépare le MP3' }[m];
  for (const z of ['#haut', '#prises']) $(z).inert = m === 'enregistre' || m === 'ouvre' || m === 'pause';
  $('#montage').hidden = m !== 'pause' && !redit;             // il voit la place de la phrase qu'il refait
  racine.classList.toggle('redit', redit);
  if (redit) $('#m-aide').textContent = 'Dis ta phrase, puis appuie. Le reste est gardé.';
  if (m === 'pause') P.place = $('#montage').offsetTop + ($('#m-aide').offsetTop || piste.offsetTop) - 22 - parseFloat(racine.style.getPropertyValue('--ligne-y'));      // la place du texte au-dessus de la bande
  else decaler(0);
  requestAnimationFrame(() => { grille.mesurer(); reveiller(); });
}
/* La lumière baisse depuis le bouton quand on enregistre, et revient quand on arrête */
let fondu = null, rattrape = false;
function lumiere(nuit) {
  if (racine.classList.contains('nuit') === nuit) return;
  const poser = () => {
    racine.classList.toggle('nuit', nuit);
    $('meta[name=theme-color]').content = nuit ? '#0f1d3a' : '#ffffff';
    dessinerMolette(); anneau.dessiner(); grille.nuit(nuit);
  };
  if (!document.startViewTransition || calme.matches || document.hidden) return poser();
  racine.classList.toggle('vers-jour', !nuit);
  const r = bouton.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const loin = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 20;
  const c = [`circle(${r.width / 2}px at ${x}px ${y}px)`, `circle(${loin}px at ${x}px ${y}px)`];
  try {
    const t = fondu = document.startViewTransition(poser);
    t.ready.then(() => racine.animate({ clipPath: nuit ? c : c.reverse() }, { duration: nuit ? 620 : 480, easing: nuit ? 'cubic-bezier(.35,0,.2,1)' : 'cubic-bezier(.4,0,.3,1)', fill: 'forwards', pseudoElement: nuit ? '::view-transition-new(root)' : '::view-transition-old(root)' })).catch(() => { });
    t.finished.catch(() => { }).then(() => { if (fondu === t) fondu = null; });
  } catch { poser(); }
}
/* Un clic pendant le fondu n'est jamais perdu */
document.addEventListener('pointerdown', e => { rattrape = false; if (fondu && e.target === racine) { fondu.skipTransition(); fondu = null; rattrape = true; } }, true);
document.addEventListener('click', e => { if (rattrape && e.target === racine) { rattrape = false; document.elementFromPoint(e.clientX, e.clientY)?.closest('button')?.click(); } }, true);

/* Une prise en cours. son : tout ce qui est déjà dit, à 48 kHz ; clair : le même, sans l'écho de la pièce ;
   fil : où en était le défilement du texte à chaque instant ; suite : ce qui revient après la phrase qu'il refait. */
const HZ = 48000, RIEN = new Float32Array(0);
let versions = 0;                                          // un numéro par état du son : jamais deux fois le même
const nouvelle = o => ({ id: uid(), texte: R.texte, source: R.source, fs: son.fs, son: RIEN, clair: RIEN, version: ++versions, fil: [], suite: null, queue: null, neuf: null, pile: [], blocs: [], lot: [], trace: [], recu: 0, n: 0, temps: 0, voix: 0, entendu: false, bloc: E.bloc >= 0 ? P.blocs[E.bloc].texte : null, ...o });
let veille;
async function demarrer(refaire = null) {
  if (E.mode !== 'repos') return;
  if (E.edite) { ecriture(false); composer(); }
  lecteur.pause();
  document.activeElement?.blur?.();
  $('#annonce').hidden = true;
  E.refaire = refaire;
  if (R.source === 'pc' && son.source !== 'pc' && !R.sonVu) { $('#d-son').showModal(); return; }
  const jeton = ++E.jeton;
  $('#temps').textContent = '0:00';
  mode('ouvre');
  let ok = false;
  try { ok = await brancher(R.source); } catch (e) { console.error(e); annoncer('Le son n\'a pas démarré. Réessaie.'); }
  if (jeton !== E.jeton) return;
  if (!ok) { E.refaire = null; mode('repos'); if (!texte().corps.trim()) editer(); return; }
  const cible = refaire && laPrise(refaire);
  if (cible) { const i = P.blocs.findIndex(b => b.texte === cible.bloc); if (i !== E.bloc) { E.bloc = -1; if (i >= 0) choisirBloc(i); else plage(); } }
  P.u = P.debut;
  E.enCours = nouvelle({ blocs: son.tampon.splice(0) });
  E.enCours.lot = [...E.enCours.blocs];
  E.enCours.recu = E.enCours.blocs.reduce((a, b) => a + b.length, 0);
  lancer();
  comparerMicros();
}
/* Le micro est prêt, la prise existe : on capte */
async function lancer() {
  clearTimeout(son.repos);
  P.porte = 0; P.vers = null; P.y = rideau.scrollTop;
  son.derniereVoix = -9; son.actifs = 0; son.fort = 0;
  mode('enregistre'); lumiere(true); afficherTemps();
  try { veille = await navigator.wakeLock?.request('screen'); if (E.mode !== 'enregistre') { veille?.release(); veille = null; } } catch { }
}
/* Copie de secours chaque seconde : si Chrome se ferme, la prise n'est pas perdue */
const depot = p => ({ prise: p.id, n: p.n++, source: p.source, texte: p.texte, bloc: p.bloc });
function secourir(p) {
  const m = unir(p.lot);
  if (!m.length) return;
  p.lot = [];
  base.mettre('secours', { ...depot(p), fs: p.fs, son: m.buffer }).catch(() => { });
}
/* Après une pause ou une coupe, la copie repart de ce qui est gardé */
function resauver(p) {
  p.n = 0; p.lot = [];
  base.remplacer('secours', IDBKeyRange.bound([p.id, 0], [p.id, 1e9]), { ...depot(p), fs: HZ, son: p.son.slice().buffer }).catch(() => { });
}
const oublierSecours = id => base.oter('secours', IDBKeyRange.bound([id, 0], [id, 1e9])).catch(() => { });
function unir(l) {
  if (l.length === 1) return l[0];
  const x = new Float32Array(l.reduce((a, b) => a + b.length, 0));
  let o = 0;
  for (const b of l) { x.set(b, o); o += b.length; }
  return x;
}
/* Tout est monté à 48 kHz, quel que soit le micro */
async function a48(x, fs) {
  if (fs === HZ || !x.length) return x;
  const c = new OfflineAudioContext(1, Math.max(1, Math.round(x.length * HZ / fs)), HZ), b = c.createBuffer(1, x.length, fs), s = c.createBufferSource();
  b.copyToChannel(x, 0); s.buffer = b; s.connect(c.destination); s.start();
  return (await c.startRendering()).getChannelData(0);
}
/* Deux morceaux bout à bout, fondus sur 8 ms : on n'entend pas la coupe */
const FONDU = 384;
function souder(a, b) {
  const f = Math.min(FONDU, a.length, b.length), x = new Float32Array(a.length + b.length - f);
  x.set(a); x.set(b.subarray(f), a.length);
  for (let i = 0; i < f; i++) { const k = (i + 1) / (f + 1); x[a.length - f + i] = a[a.length - f + i] * Math.cos(k * Math.PI / 2) + b[i] * Math.sin(k * Math.PI / 2); }
  return x;
}
/* Le niveau tous les 10 ms, et où ça parle */
function relief(x) {
  const h = 480, n = Math.floor(x.length / h), db = new Float32Array(n), voix = new Uint8Array(n);
  for (let j = 0, i = 0, y = 0, a = 0; j < n; j++) {
    let s = 0;
    for (const f = i + h; i < f; i++) { const v = x[i]; y = 0.987 * (y + v - a); a = v; s += y * y; }
    db[j] = 10 * Math.log10(s / h + 1e-12);
  }
  const t = Float32Array.from(db).sort(), haut = t[Math.floor(n * 0.96)] ?? -120, k = t.findIndex(v => v > -100), fond = Math.min(t[Math.max(0, k) + Math.floor((n - Math.max(0, k)) * 0.08)] ?? -120, haut);
  const seuil = Math.min(Math.max(fond + 8, haut - 36), haut - 11);
  if (haut > -72) for (let j = 0; j < n; j++) voix[j] = db[j] > seuil ? 1 : 0;
  const lisser = (v, plus) => { for (let j = 0, d = 0; j <= n; j++) if (j === n || voix[j] !== v) { if (j - d < plus && d && j < n) voix.fill(1 - v, d, j); d = j + 1; } };
  lisser(1, 4); lisser(0, 9);                            // un clic n'est pas une voix, un petit trou dans un mot n'est pas une pause
  return { db, voix, fond: Math.max(fond, haut - 44), haut };
}
/* Range dans la prise ce qui vient d'être dit : sans le clic, sans les blancs autour */
async function ranger(p, clic) {
  let x = unir(p.blocs), trace = p.trace;
  p.blocs = []; p.lot = []; p.trace = []; p.recu = 0; p.neuf = null;
  if (clic) x = x.subarray(0, Math.max(0, x.length - Math.round(p.fs * 0.06)));
  x = await a48(x, p.fs);
  const r = relief(x), de = r.voix.indexOf(1), a = r.voix.lastIndexOf(1), avant = p.son.length, s = p.suite;
  if (de >= 0) {
    const [tete, queue] = s ? p.air : [avant ? 4800 : 24000, 16800], deb = Math.max(0, de * 480 - tete), fin = Math.min(x.length, (a + 1) * 480 + queue);
    x = x.slice(deb, fin);
    const ecart = p.pile.length ? p.pile.at(-1).vu.haut - r.haut : 0;                       // plus loin du micro, ou un autre jour : même force que le reste
    if (p.pile.at(-1)?.son.length && (p.egal || Math.abs(ecart) > 5)) { const g = borne(10 ** (ecart / 20), 0.05, 200); for (let i = 0; i < x.length; i++) x[i] *= g; }
    if (avant && !s) {                                     // la pause ne s'entend pas : il reste un souffle entre les deux
      const dernier = relief(p.son).voix.lastIndexOf(1);
      if (dernier >= 0) raccourcir(p, Math.min(avant, (dernier + 1) * 480 + 9600));
    }
    const la = p.son.length, f = la ? Math.min(FONDU, la, x.length) : 0;
    const parle = de * 480 - deb, suivi = trace.map(([t, u]) => [t * HZ - deb, u]).filter(([t]) => t >= 0 && t <= x.length);
    if (p.dit) suivi.splice(0, p.dit[1] ? suivi.length : suivi.filter(([t]) => t <= parle + 2880).length, [parle, p.dit[0], 1], ...(p.dit[1] ? [[(a + 1) * 480 - deb, p.dit[1], 1]] : []));
    p.fil = [...p.fil, ...suivi.map(([t, ...u]) => [la - f + t, ...u])];
    p.son = la ? souder(p.son, x) : x;
    if (s) p.neuf = [la - f, p.son.length];
  }
  if (s) {                                                 // il refaisait une phrase : la suite reprend sa place
    const la = p.son.length, f = la ? Math.min(FONDU, la, s.son.length) : 0;
    p.fil = [...p.fil, ...s.fil.map(([t, ...u]) => [la - f + t, ...u])];
    p.son = la ? souder(p.son, s.son) : s.son;
    p.queue = s.clair && la ? { la, clair: s.clair } : null;                                 // sa version nettoyée est déjà prête
    p.suite = null;
  }
  p.version = ++versions;
  return de >= 0;
}
/* Ne garde que le début, jusqu'à s */
function raccourcir(p, s) {
  if (s >= p.son.length) return;
  p.son = p.son.slice(0, s);
  p.clair = p.clair.subarray(0, Math.min(p.clair.length, Math.max(0, s - FONDU)));
  p.fil = p.fil.filter(([t]) => t <= s);
  p.queue = null; p.version = ++versions;
}
function finPrise() {
  const p = E.enCours;
  E.enCours = null;
  veille?.release?.(); veille = null;
  lumiere(false);
  return p;
}
function annulerPrise() {
  if (E.mode === 'ouvre') { E.jeton++; if (E.enCours) { defaire(true); return enPause(M.choix); } debrancher(); E.refaire = null; mode('repos'); revenir(); return; }
  if (E.mode !== 'enregistre' && E.mode !== 'pause') return;
  if (E.mode === 'enregistre' && E.enCours.pile.length) {    // on n'annule que ce qu'il est en train de dire
    const q = E.enCours, redit = !!q.suite;
    Object.assign(q, { blocs: [], lot: [], trace: [] });
    defaire(true); enPause(M.choix);
    return annoncer(redit ? 'J\'ai remis ta phrase d\'avant.' : 'Annulé. Ce que tu as dit avant est toujours là.');
  }
  taire();
  const p = finPrise(), refaire = E.refaire;
  oublierSecours(p.id); veiller();
  E.refaire = null;
  mode('repos'); revenir();
  annoncer(refaire && p.modifie ? 'Rien n\'a été changé.' : 'Prise annulée.', { action: 'La récupérer', faire: async () => {
    if (E.mode !== 'repos') return;
    if (p.texte !== R.texte && E.textes.some(t => t.id === p.texte)) ouvrirTexte(p.texte);
    E.enCours = p; E.refaire = refaire;
    if (p.blocs.length) await ranger(p, true);
    if (!p.son.length) { E.enCours = null; E.refaire = null; return; }
    lumiere(true); enPause();
  } });
}
function revenir() { if (!texte().corps.trim()) return editer(); P.u = P.debut; plage(); P.y = rideau.scrollTop; P.vers = E.bloc < 0 || !P.lignes.length ? 0 : P.lignes[ligneDe(P.debut)].y; reveiller(); }

const atelier = { w: null, n: 0, attente: new Map(), travail(d) {
  if (!this.w) {
    this.w = new Worker(adresse('#js-atelier'));
    this.w.onmessage = e => { this.attente.get(e.data.id)?.(e.data); this.attente.delete(e.data.id); };
    this.w.onerror = e => { console.error(e.message); for (const f of this.attente.values()) f({ erreur: e.message }); this.attente.clear(); this.w = null; };
  }
  return new Promise(ok => { const id = ++this.n; this.attente.set(id, ok); this.w.postMessage({ id, ...d }, [d.son, d.clair].filter(Boolean).map(b => b.buffer)); });
} };
/* Enlève l'écho de ce qui ne l'est pas encore. Dix secondes d'avant servent d'appui. */
async function eclaircir(p) {
  if (!R.net || p.source !== 'micro') return;
  while (p.clair.length < p.son.length && !p.fini) {
    const etat = () => p.version + '/' + p.clair.length, cle = etat(), q = p.queue;
    if (p.travail?.cle !== cle) {
      const de = p.clair.length, d = Math.max(0, de - 480000);
      p.travail = { cle, fait: atelier.travail({ quoi: 'clair', son: p.son.slice(d, q ? q.la : undefined), de: de - d }) };
    }
    const r = await p.travail.fait;
    if (cle !== etat()) continue;                          // le son a changé entre-temps
    if (r.erreur) { console.warn(r.erreur); p.fini = true; return; }                          // tant pis pour l'écho, la prise d'abord
    p.clair = unir([p.clair, r.clair]);
    if (q) { p.clair = souder(p.clair, q.clair); p.queue = null; }
  }
}
/* Terminer : le MP3 */
async function arreter(seul) {
  if (E.mode === 'ouvre') return annulerPrise();
  if (E.mode !== 'enregistre' && E.mode !== 'pause') return;
  const p = E.enCours, direct = E.mode === 'enregistre';
  taire();
  $('#annonce').hidden = true;
  if (direct) {
    E.mode = 'range'; secourir(p);
    const dit = await ranger(p, seul !== true);
    if (E.enCours !== p) return;
    if (!dit && p.pile.length) defaire(true);
  }
  finPrise();
  mode('traite'); veiller();
  await eclaircir(p);
  const r = await atelier.travail({ quoi: 'prise', source: p.source, son: p.son.slice(), clair: p.clair.length && p.clair.length === p.son.length ? p.clair.slice() : null });
  const refaite = E.refaire && laPrise(E.refaire);
  if ((r.erreur || r.vide) && !direct) { E.enCours = p; lumiere(true); enPause(); annoncer(r.vide ? 'Je n\'entends pas de voix dans ce morceau.' : 'Le MP3 n\'a pas pu être fait. Réessaie.', { duree: 7000 }); return; }
  E.refaire = null;
  mode('repos'); revenir();
  if (r.erreur) { annoncer('Le MP3 n\'a pas pu être fait. Ta voix est gardée : ferme et rouvre l\'appli pour la récupérer.', { duree: 9000 }); return; }
  oublierSecours(p.id);
  if (r.vide) { annoncer(p.source === 'pc' ? 'Je n\'ai rien entendu. Lance la voix sur ton PC pendant l\'enregistrement.' : 'Je ne t\'ai pas entendu.', { duree: 9000, ...(p.source === 'micro' ? { action: 'Trouver mon micro', faire: essayerMicro } : {}) }); return; }
  navigator.storage?.persist?.().catch?.(() => { });
  if (p.source === 'micro' && !R.microOk) { R.microOk = true; R.nomMicro = nomMicro(); noter(); }
  const neuf = { mp3: r.mp3, duree: r.duree, ondes: r.ondes, cree: Date.now(), source: p.source, bloc: p.bloc, gardee: false };
  if (refaite) {
    const avant = { ...refaite }, brut = await lireBrut(refaite.id);
    Object.assign(refaite, neuf, { cree: refaite.cree });
    oublierSon(refaite.id);
    garderEnMemoire('prises', refaite); garderBrut(refaite.id, p);
    ouvrirPrise(refaite.id); arrivee(refaite.id);
    annoncer(p.modifie ? 'Prise modifiée.' : 'Prise refaite.', { action: 'Remettre l\'ancienne', faire: () => { Object.assign(refaite, avant); oublierSon(refaite.id); garderEnMemoire('prises', refaite); if (brut) base.mettre('reglages', brut, 'brut:' + refaite.id).catch(() => { }); else oublierBrut(refaite.id); listerPrises(); } });
  } else { garderBrut(p.id, p); ajouterPrise({ id: p.id, texte: p.texte, nom: prochainNom(E.textes.find(t => t.id === p.texte)), fichier: null, ...neuf }); }
  conseiller();
}
/* Le son d'origine reste sur l'appareil : on peut rouvrir une prise, couper dedans, continuer */
const lireBrut = id => base.lire('reglages', 'brut:' + id).catch(() => null);
const oublierBrut = id => base.oter('reglages', 'brut:' + id).catch(() => { });
function garderBrut(id, p) {
  const court = x => Int16Array.from(x, v => Math.round(borne(v, -1, 1) * 32767));
  base.mettre('reglages', { son: court(p.son), clair: p.clair.length === p.son.length ? court(p.clair) : null, fil: p.fil, corps: E.textes.find(t => t.id === p.texte)?.corps, cree: Date.now() }, 'brut:' + id)
    .then(async () => {                                  // les plus vieux laissent la place : 60 sur PC, 15 sur téléphone
      const l = [...E.prises].sort((a, b) => b.cree - a.cree).slice(MOBILE ? 15 : 60);
      for (const q of l) await oublierBrut(q.id);
    }).catch(e => console.warn(e));
}
/* Reprendre une prise terminée : elle se rouvre en pause, avec toutes ses phrases */
async function reprendre(q) {
  if (E.mode !== 'repos' || !q) return;
  finirEdition(); lecteur.pause(); $('#annonce').hidden = true;
  const b = await lireBrut(q.id), long = t => Float32Array.from(t, v => v / 32767);
  let x = b && long(b.son);
  if (!x) try { x = (await new OfflineAudioContext(1, 1, HZ).decodeAudioData(q.mp3.slice(0))).getChannelData(0).slice(); }     // vieille prise : on repart du MP3
  catch (e) { console.warn(e); return annoncer('Cette prise ne s\'ouvre pas.'); }
  if (E.mode !== 'repos') return;
  const i = P.blocs.findIndex(z => z.texte === q.bloc);
  if (i !== E.bloc) { E.bloc = -1; if (i >= 0) choisirBloc(i); else plage(); }
  E.refaire = q.id; R.astuce = 2; noter();
  if (b?.reprise < x.length) x = x.slice(0, b.reprise);     // d'avant : ce qui était après le trait orange n'était pas gardé
  const meme = b && (!b.corps || b.corps === texte().corps);                                    // le texte a changé depuis : on cherche ses phrases de nouveau
  E.enCours = nouvelle({ texte: q.texte, source: q.source, bloc: q.bloc, son: x, clair: b?.clair?.length === x.length ? long(b.clair) : RIEN, fil: meme ? b.fil : [[0, P.debut], [x.length, P.fin]], modifie: true, egal: !b });
  tiroir(null);
  const p = E.enCours, m = morceaux(p), der = m.filter(t => t.fin > 0).at(-1);
  if (m.texte && der) { epingler(p, true); p.fil = [...p.fil.filter(q => q[2]), [p.son.length, P.cumul[der.fin]]]; }      // s'il continue, ce sera après la dernière phrase dite
  lumiere(true); enPause();
}
function ajouterPrise(p) {
  E.prises.push(p);
  garderEnMemoire('prises', p);
  if (p.texte !== R.texte) return;
  E.ouverte = p.id;
  listerPrises(p.id);
  arrivee(p.id);
  if (document.hidden) document.title = '✓ Prise prête';      // il est sur un autre onglet : il le voit en haut
  if ((R.astuce || 0) < 2) { R.astuce = (R.astuce || 0) + 1; noter(); annoncer('Une phrase ratée ? Refais juste celle-là.', { action: 'Reprendre', faire: () => reprendre(laPrise(p.id)), duree: 8000 }); }
}
function afficherTemps() {
  const p = E.enCours;
  if (!p) return;
  const muet = !p.entendu && p.temps > (p.source === 'pc' ? 15 : 4), fort = son.fort > 0.6;
  $('#temps').textContent = horloge((p.suite ? 0 : p.son.length / HZ) + (p.entendu ? p.temps - p.voix : 0));
  const mot = muet ? (p.source === 'pc' ? 'Rien n\'arrive. Lance la voix.' : 'Je ne t\'entends pas') : fort && p.source === 'micro' ? 'Trop fort, recule un peu' : p.source === 'pc' ? 'Je m\'arrête tout seul' : p.suite ? 'C\'est bon' : 'Pause';
  if ($('#etat-texte').textContent !== mot) { $('#etat-texte').textContent = mot; $('#etat').classList.toggle('alerte', muet || (fort && p.source === 'micro')); grille.mesurer(); }
}
const basculer = () => ({ repos: () => demarrer(), ouvre: annulerPrise, enregistre: pauser, pause: continuer })[E.mode]?.();
bouton.onclick = () => { basculer(); bouton.blur(); };
$('#b-annuler').onclick = annulerPrise;
$('#b-son').onclick = () => { R.sonVu = true; noter(); $('#d-son').close(); demarrer(E.refaire); };

if (!DIRECT) document.addEventListener('pointerdown', () => contexte().catch(() => { }), { once: true });
document.addEventListener('keydown', e => {
  const champ = e.target.closest?.('input:not([type=checkbox]),textarea,select'), fenetre = $('dialog[open]');
  if (e.code === 'Space' && !champ && !fenetre && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    if (!e.repeat) { bouton.classList.add('enfonce'); basculer(); }
  } else if (E.mode === 'pause' && !fenetre && !champ && touchePause(e)) e.preventDefault();
  else if (e.key === 'Enter' && E.mode === 'enregistre' && !fenetre) { e.preventDefault(); arreter(); }
  else if (e.key === 'Escape' && !fenetre) {
    if (E.mode === 'enregistre' || E.mode === 'ouvre') { e.preventDefault(); annulerPrise(); }
    else if (E.edite) finirEdition();
    else if (E.bloc >= 0 && !champ) choisirBloc(E.bloc);
  } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !champ && !fenetre) { e.preventDefault(); vitesse(Math.round(R.vitesse) + (e.key === 'ArrowUp' ? 5 : -5)); }
  else if (e.key === 'Enter' && !champ && !fenetre && E.mode === 'repos' && (e.target === document.body || e.target === bouton)) {
    const p = laPrise(E.ouverte);
    if (p && !p.gardee) { e.preventDefault(); garder(p); }
  }
});
document.addEventListener('keyup', e => {
  if (e.code !== 'Space') return;
  bouton.classList.remove('enfonce');
  if (!e.target.closest?.('input:not([type=checkbox]),textarea,select') && !$('dialog[open]')) e.preventDefault();
});
addEventListener('blur', () => bouton.classList.remove('enfonce'));
addEventListener('beforeunload', e => { if (E.mode !== 'repos') { if (E.enCours) secourir(E.enCours); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (E.enCours) secourir(E.enCours); if ((E.mode === 'repos' || E.mode === 'pause') && son.source === 'micro') debrancher(); }
  else { reveiller(); if (E.mode === 'repos') document.title = 'Mes voix'; if (E.mode === 'enregistre') navigator.wakeLock?.request('screen').then(v => { veille = v; }).catch(() => { }); }
});

/* ============ En pause : toucher une phrase pour la réécouter, la refaire ou la couper. Le reste ne bouge pas. ============ */
const oreille = new Audio(), piste = $('#m-piste'), bande = $('#m-bande'), dessin = bande.firstElementChild, auDoigt = matchMedia('(pointer:coarse)');
const BORD = 10, SUITE = 78;                               // la marge, et la place de « Suite » au bout
/* choix : [début, fin] de ce qui est choisi, en échantillons ; null : on continue à la suite */
const M = { choix: null, refait: false, depart: null, ici: -1, fin: 0, geste: null, glisse: 0, wav: null, jeton: 0, prepare: false, pps: 1, pose: '', libre: false, vif: [] };
const vueDe = p => p.vu?.version === p.version ? p.vu : (p.vu = { ...relief(p.son), version: p.version });
const plan = () => E.mode === 'pause' ? E.enCours : E.enCours?.pile.at(-1);      // pendant qu'il refait une phrase, on montre encore la prise d'avant

async function pauser() {
  if (E.mode !== 'enregistre') return;
  const p = E.enCours, redit = !!p.suite;
  E.mode = 'range';                                        // le micro n'écrit plus dans la prise
  const dit = await ranger(p, true);
  if (E.enCours !== p) return;
  const rien = !dit && p.pile.length > 0;
  if (rien) defaire(true);                                 // il n'a rien dit : tout redevient comme avant
  if (p.son.length || rien) {
    enPause(rien ? M.choix : p.neuf && couvrir(p, ...p.neuf), !rien && redit);
    if (rien) annoncer(redit ? 'Je n\'ai rien entendu. J\'ai remis ta phrase d\'avant.' : 'Je n\'ai rien entendu de nouveau.');
    return;
  }
  finPrise(); oublierSecours(p.id); veiller();
  E.refaire = null; mode('repos'); revenir();
  annoncer('Je ne t\'ai pas entendu.', { duree: 9000, ...(p.source === 'micro' ? { action: 'Trouver mon micro', faire: essayerMicro } : {}) });
}
function enPause(choix = null, refait = false) {
  const p = E.enCours;
  veiller(true);
  mode('pause');
  M.choix = choix; M.refait = refait; M.depart = null;
  viserTexte(); majMontage(); montrer(true);
  resauver(p); eclaircir(p);
}
/* Le gros bouton : il refait ce qui est choisi, sinon il continue à la suite */
function continuer() {
  if (E.mode !== 'pause') return;
  if (M.choix) return redire();
  const p = E.enCours;
  taire();
  if (M.depart !== null) epingler(p, true);                // il part d'un autre endroit du texte : ce qui est dit ne change plus
  empiler(p);
  p.dit = M.depart === null ? null : [M.depart, null];
  capter(p);
}
/* Refaire ce qui est choisi : la suite attend et reprend sa place après. bout : refaire d'ici jusqu'à la fin. */
function redire(bout) {
  if (E.mode !== 'pause' || !M.choix) return;
  taire();
  const p = E.enCours, v = vueDe(p).voix, [a, z] = M.choix, b = bout === true ? p.son.length : z, mots = M.choix.mots || motsEntre(p, a, b);
  const i = v.indexOf(1, Math.floor(a / 480)) * 480, j = (v.lastIndexOf(1, Math.ceil(b / 480)) + 1) * 480;
  p.dit = mots && [P.cumul[mots[0]], b < p.son.length && /phrase|ajout/.test(quoi()) ? P.cumul[mots[1]] : null];      // les mots qu'il va redire, on les connaît déjà
  if (b < p.son.length) epingler(p, true);
  empiler(p);
  if (b < p.son.length) {
    p.suite = { son: p.son.slice(b), clair: p.clair.length === p.son.length ? p.clair.slice(b) : null, fil: p.fil.filter(([t]) => t >= b).map(([t, ...u]) => [t - b, ...u]) };
    p.air = i >= 0 && i < b && j > a ? [i - a, b - j].map(s => borne(s, 2880, 19200)) : [7200, 7200];      // les mêmes respirations qu'avant autour de la phrase
  }
  raccourcir(p, a);
  if (mots) { P.u = P.depart = P.cumul[mots[0]]; if (p.suite) P.stop = P.cumul[mots[1]]; }
  if (!p.suite) { M.choix = null; viserMots(null); }
  feuille.classList.toggle('redit', !!p.suite && !!mots);
  marquer();
  capter(p);
}
async function capter(p) {
  M.vif = []; $('#annonce').hidden = true;
  const jeton = ++E.jeton;
  if (son.source !== p.source || son.piste?.readyState !== 'live') mode('ouvre');
  let ok = false;
  try { ok = await brancher(p.source); } catch (e) { console.error(e); }
  if (jeton !== E.jeton || E.enCours !== p) return;
  if (!ok) { defaire(true); return enPause(M.choix); }
  son.tampon = [];
  Object.assign(p, { blocs: [], lot: [], trace: [], recu: 0, temps: 0, voix: 0, entendu: false, fs: son.fs });
  lancer();
}

/* Chaque changement peut se défaire */
function empiler(p) {
  p.pile.push({ son: p.son, clair: p.clair, fil: p.fil, queue: p.queue, version: p.version, vu: vueDe(p), choix: M.choix });
  while (p.pile.length > 40 || (p.pile.length > 1 && p.pile.reduce((a, e) => a + e.son.length, 0) > (MOBILE ? 1.5e7 : 6e7))) p.pile.shift();
}
function defaire(muet) {
  const p = E.enCours, e = p?.pile.pop();
  if (!e) return;
  taire();
  const { choix, ...avant } = e;
  Object.assign(p, avant, { suite: null, neuf: null });
  M.choix = choix; M.refait = false;
  if (muet !== true) { viserTexte(); majMontage(); if (choix) montrer(); resauver(p); eclaircir(p); }
}
function couper() {
  if (E.mode !== 'pause' || !M.choix) return;
  const p = E.enCours, v = vueDe(p).voix, n = p.son.length, q = quoi();
  if (q === 'ajout') return;
  let [a, b] = M.choix.map(s => s < 960 ? 0 : s > n - 960 ? n : s);
  if (q === 'morceau') [a, b] = [a, b].map(s => s && s < n ? calmer(p, s) : s);
  else if (a && b < n) {                                   // une phrase entière ou un blanc : il reste une respiration normale entre les voisines
    const av = (v.lastIndexOf(1, Math.floor(a / 480)) + 1) * 480, ap = v.indexOf(1, Math.ceil(b / 480)) * 480;
    if (av && ap > 0 && a - av + ap - b > 21600) { a = Math.max(av, Math.min(a, av + 9600)); b = Math.min(ap, Math.max(b, ap - 9600)); }
  }
  if (b - a < 960) return;
  taire(); epingler(p, true); empiler(p);
  const A = p.son.subarray(0, a), B = p.son.subarray(b), long = b - a + Math.min(FONDU, A.length, B.length);
  p.clair = p.clair.length === n ? souder(p.clair.subarray(0, a), p.clair.subarray(b)) : p.clair.subarray(0, Math.min(p.clair.length, Math.max(0, a - FONDU)));
  p.fil = [...p.fil.filter(([t]) => t <= a), ...p.fil.filter(([t]) => t >= b).map(([t, ...u]) => [t - long, ...u])];
  p.son = souder(A, B); p.queue = null; p.version = ++versions;
  M.choix = null; M.refait = false;
  viserTexte(); majMontage(); resauver(p); eclaircir(p); reveiller();
  annoncer({ phrase: 'Phrase coupée.', blanc: 'Blanc coupé.', morceau: 'Morceau coupé.' }[q], { action: 'Annuler', faire: () => { if (E.enCours === p && E.mode === 'pause') defaire(); } });
}
/* Le creux le plus calme autour de s : on ne coupe jamais au milieu d'un mot */
function calmer(p, s, m = 9) {
  const { db } = vueDe(p), c = Math.round(s / 480);
  let k = c, bas = Infinity;
  for (let i = Math.max(0, c - m); i <= Math.min(db.length - 1, c + m); i++) { const v = db[i] + Math.abs(i - c) * 0.7; if (v < bas) { bas = v; k = i; } }
  return borne(k * 480 + 240, 0, p.son.length);
}

/* La prise en phrases, bord à bord : d'après le texte s'il le suit, sinon d'après ses respirations */
function morceaux(p) {
  const v = vueDe(p);
  if (v.morceaux) return v.morceaux;
  const z = P.blocs[E.bloc], de = z ? z.de : 0, mots = P.mots.slice(de, z ? z.a : undefined);
  const r = mots.length ? accorder(v.voix, mots, i => { const [u, sur] = pointA(p, i * 480); return [motA(u) - de, sur]; }) : null, m = [];
  m.texte = !!r && (r.doute < 0.7 || p.fil.some(q => q[2]));
  const l = m.texte ? r.phrases.map(t => ({ ...t, de: t.de < 0 ? -1 : t.de + de, fin: t.de < 0 ? -1 : t.fin + de, bouts: t.bouts.map(([a, b, d, f]) => [a, b, d < 0 ? -1 : d + de, f + de]) })) : souffles(v.voix);
  l.forEach((t, i) => {
    const av = l[i - 1], g = av ? t.a - av.b : 0;
    t.s0 = 0; t.s1 = p.son.length;
    if (av && g < 90) t.s0 = av.s1 = calmer(p, (av.b + t.a) * 240, Math.min(9, g >> 1));
    else if (av) { av.s1 = (av.b + 25) * 480; t.s0 = (t.a - 25) * 480; m.push({ blanc: true, s0: av.s1, s1: t.s0 }); }      // un long silence se voit et se touche aussi
    m.push(t);
  });
  v.morceaux = m;
  epingler(p);
  return m;
}
/* Une phrase reconnue garde ses mots, même quand on change ce qu'il y a autour. La dernière attend : elle n'est peut-être pas finie. */
function epingler(p, tout) {
  const m = morceaux(p), l = m.filter(t => !t.blanc).slice(0, tout ? undefined : -1), fin = l.length ? l.at(-1).b * 480 : 0;
  if (m.texte && fin) p.fil = [...l.flatMap(t => t.bouts.flatMap(([a, b, d, f]) => d < 0 ? [] : [[a * 480, P.cumul[d], 1], [b * 480, P.cumul[f], 1]])), ...p.fil.filter(([t]) => t > fin)];
}
function souffles(voix) {
  const l = [];
  for (let i = 0; i < voix.length; i++) if (voix[i]) {
    const d = l.at(-1), g = d ? i - d.b : 99;
    if (g > 25 || (g > 11 && i - d.a > 250)) l.push({ a: i, b: i + 1 }); else d.b = i + 1;
  }
  return l;
}
/* Les phrases entières qui vont de a à b */
function couvrir(p, a, b) {
  const l = morceaux(p).filter(m => !m.blanc && Math.min(m.s1, b) - Math.max(m.s0, a) > Math.min(9600, (m.s1 - m.s0) / 3));
  return l.length ? [l[0].s0, l.at(-1).s1] : null;
}
const quoi = () => { const c = M.choix, t = c && morceaux(E.enCours).find(m => m.s0 === c[0] && m.s1 === c[1]); return !c ? 'suite' : c.mots ? 'ajout' : !t ? 'morceau' : t.blanc ? 'blanc' : 'phrase'; };

/* Le texte et la voix se suivent */
const luA = (p, s) => pointA(p, s)[0];                     // où en était le défilement
function pointA(p, s) {                                    // pareil, et si on en est sûr
  const f = p.fil;
  if (!f.length) return [P.debut, 0];
  let a = 0, b = f.length;
  while (a < b) { const c = (a + b) >> 1; if (f[c][0] >= s) b = c; else a = c + 1; }
  const pres = ([t, , q]) => q && Math.abs(t - s) < 2880;   // à moins de 60 ms d'un point sûr
  if (!a) return [f[0][1], pres(f[0]) ? 1 : 0];
  if (a === f.length) return [f.at(-1)[1], pres(f.at(-1)) ? 1 : 0];
  const [t0, u0, q0] = f[a - 1], [t1, u1, q1] = f[a];
  return [u0 + (u1 - u0) * borne((s - t0) / (t1 - t0 || 1), 0, 1), (q0 && q1) || pres(f[a - 1]) || pres(f[a]) ? 1 : 0];
}
function motA(u) {
  let a = 0, b = P.mots.length;
  while (a < b) { const c = (a + b + 1) >> 1; if (P.cumul[c] <= u) a = c; else b = c - 1; }
  return a < P.mots.length ? a + borne((u - P.cumul[a]) / (P.cumul[a + 1] - P.cumul[a]), 0, 1) : a;
}
function uA(p, s) {                                        // ce qui est dit à cet instant
  const m = morceaux(p), k = s / 480;
  let u = null;
  if (m.texte && k < m.at(-1).b) for (const t of m) for (const [a, b, de, fin] of t.bouts || []) {
    if (de < 0) continue;
    if (k < a) return u ?? P.cumul[de];
    u = P.cumul[fin];
    if (k < b) return P.cumul[de] + (u - P.cumul[de]) * (k - a) / (b - a);
  }
  return luA(p, s);
}
function motsEntre(p, a, b) {
  const m = morceaux(p);
  let de = Infinity, fin = -1;
  if (m.texte) for (const t of m) for (const [x, y, d, f] of t.bouts || []) {
    const i = Math.max(a / 480, x), j = Math.min(b / 480, y);
    if (d < 0 || j - i < 3) continue;
    de = Math.min(de, d + Math.round((f - d) * (i - x) / (y - x))); fin = Math.max(fin, d + Math.round((f - d) * (j - x) / (y - x)));
  }
  return fin > de ? [de, fin] : null;
}
/* Les mots de ce qui est choisi ressortent dans le texte */
function viserMots(m) {
  feuille.classList.toggle('vise', !!m);
  P.mots.forEach((w, i) => w.s.classList.toggle('vise', !!m && i >= m[0] && i < m[1]));
}
function viserTexte(fige) {
  const p = E.enCours, c = M.choix, m = c && (c.mots || motsEntre(p, ...c));
  P.stop = null; feuille.classList.remove('redit');
  viserMots(m);
  if (!fige) aller(m ? P.cumul[m[0]] : c ? uA(p, c[0]) : luA(p, p.son.length), m && P.cumul[m[1]]);
}
function aller(u, fin) {
  if (!P.lignes.length) return;
  P.main = false; P.u = borne(u, P.debut, P.fin);
  marquer();
  let v = hauteur(P.u), d = 0;
  if (E.mode === 'pause') {                                // en pause il voit aussi ce qui est avant, pour le toucher. Une phrase choisie reste entière à l'écran.
    const k = ligneDe(P.u), y = P.lignes[k].y, bas = fin ? P.lignes[ligneDe(fin - 0.001)].y - y : 0, libre = P.place - P.h - bas;
    v = Math.max(0, y - Math.max(0, P.u >= P.fin - 0.01 ? libre : Math.min(libre, P.place * 0.36))); d = y - v;
  }
  P.y = P.vers === null ? rideau.scrollTop : P.y; P.vers = v; decaler(d);
  reveiller();
}
/* La flèche orange suit la ligne où il en est */
const decaler = d => { if (P.decal !== d) { P.decal = d; $('#repere').style.translate = `0 ${Math.round(d)}px`; } };
/* Il touche un mot du texte : ça choisit la phrase où il l'a dit. Une phrase sautée ira à sa place. Pas encore arrivé là : il reprendra la lecture à cet endroit. */
function toucherMot(w) {
  const p = E.enCours, m = morceaux(p), u = P.cumul[w];
  let t = m.texte ? m.filter(t => t.de <= w && w < t.fin).at(-1) : null, d = w, f = w + 1;
  if (!m.texte && u < luA(p, p.son.length)) { const f = p.fil.findLast(([, v]) => v <= u + 0.5); t = f && m.filter(t => !t.blanc && t.s0 <= f[0]).at(-1); }
  if (t) return choisir([t.s0, t.s1]);
  while (d > 0 && P.mots[d - 1].fin !== 2) d--;
  while (f < P.mots.length && P.mots[f - 1].fin !== 2) f++;
  const k = m.texte ? m.findIndex(t => t.de >= f) : -1;
  if (k >= 0) return choisir(Object.assign(m[k - 1]?.blanc ? [m[k - 1].s0, m[k - 1].s1] : [m[k].s0, m[k].s0], { mots: [d, f] }));
  choisir(null);
  M.depart = P.cumul[d];
  aller(M.depart);
}
function choisir(c, muet) {
  if (E.mode !== 'pause') return;
  taire(); M.choix = c; M.refait = false; M.depart = null;
  viserTexte(); majMontage(); montrer();
  if (c && !muet && quoi() === 'phrase') entendre(...c);
}
/* Phrase d'avant, phrase d'après */
function voisine(sens) {
  if (E.mode !== 'pause') return;
  const l = morceaux(E.enCours).filter(m => !m.blanc), [a, b] = M.choix || [Infinity, Infinity];
  const t = sens < 0 ? l.filter(t => t.s1 <= a + 960).pop() || l[0] : l.find(t => t.s0 >= b - 960);
  choisir(t ? [t.s0, t.s1] : null);
}

/* Réécouter, déjà sans l'écho */
function enWav(x) {
  const n = x.length, v = new DataView(new ArrayBuffer(44 + n * 2)), g = Math.min(300, 10 ** ((-17 - relief(x).haut) / 20));
  [...'RIFF    WAVEfmt '].forEach((c, i) => v.setUint8(i, c.charCodeAt(0)));
  [...'data'].forEach((c, i) => v.setUint8(36 + i, c.charCodeAt(0)));
  v.setUint32(4, 36 + n * 2, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, HZ, true); v.setUint32(28, HZ * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); v.setUint32(40, n * 2, true);
  const o = new Int16Array(v.buffer, 44);
  for (let i = 0; i < n; i++) { const y = x[i] * g, a = Math.abs(y); o[i] = 32767 * (a < 0.7 ? y : Math.sign(y) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28))); }
  return new Blob([v.buffer], { type: 'audio/wav' });
}
async function entendre(a, b) {
  const p = E.enCours;
  if (E.mode !== 'pause' || b - a < 480) return;
  taire();
  const jeton = M.jeton, v = p.version;
  M.libre = false;
  if (son.source === 'micro') debrancher();                // sinon un casque Bluetooth passe en qualité téléphone
  if (M.wav?.p !== p || M.wav.v !== v) {
    if (IOS && !M.wav) { oreille.src = URL.createObjectURL(enWav(new Float32Array(480))); oreille.play().catch(() => { }); }      // l'iPhone n'autorise le son que sur un doigt posé
    M.prepare = true; majMontage();
    await eclaircir(p);
    if (jeton !== M.jeton || E.enCours !== p || p.version !== v) return;
    M.prepare = false;
    if (M.wav) URL.revokeObjectURL(M.wav.url);
    M.wav = { p, v, url: URL.createObjectURL(enWav(p.clair.length === p.son.length ? p.clair : p.son)) };
    oreille.src = M.wav.url;
  }
  M.ici = a; M.fin = b;
  oreille.currentTime = a / HZ;
  oreille.play().catch(e => { if (e.name !== 'AbortError') { console.warn(e); annoncer('Lecture impossible. Réessaie.'); } });
  reveiller();
}
function taire() {
  M.jeton++; M.prepare = false;
  if (!oreille.paused) oreille.pause();
  if (M.ici >= 0) { M.ici = -1; if (E.mode === 'pause') viserTexte(); }
}
for (const f of ['play', 'pause', 'ended']) oreille.addEventListener(f, () => { if (E.mode === 'pause') { if (f === 'ended') taire(); majMontage(); reveiller(); } });
function battreMontage() {
  const p = E.enCours, c = M.choix, g = M.geste, L = piste.clientWidth;
  if (M.ici >= 0 && !oreille.paused) {
    M.ici = Math.max(M.ici, oreille.currentTime * HZ);
    if (M.ici >= M.fin) { taire(); majMontage(); }
    else {
      if (!c || M.ici < c[0] - 960 || M.ici > c[1] + 960) { feuille.classList.remove('vise'); aller(uA(p, M.ici)); } else feuille.classList.toggle('vise', !!motsEntre(p, ...c));
      const x = X(M.ici) - piste.scrollLeft, d = (x - L * 0.4) * 0.09;
      if (!M.libre && (x > L * 0.72 || x < 20)) piste.scrollLeft += Math.abs(d) < 1 ? Math.sign(d) : d;
    }
  }
  if (g?.bouge) {                                          // il tire un bord jusqu'au bout de l'écran : la bande avance
    const r = piste.getBoundingClientRect(), x = g.x < r.left + 34 ? g.x - r.left - 34 : g.x > r.right - 34 ? g.x - r.right + 34 : 0;
    if (x) { const a = piste.scrollLeft; piste.scrollLeft += borne(x, -34, 34) * 0.3; if (piste.scrollLeft !== a) tirer(); }
  }
  dessinerMontage();
  return M.ici >= 0 || !!g?.bouge;
}

/* ---- La bande : une case par phrase, l'onde derrière, et « Suite » au bout ---- */
const X = s => BORD + s / HZ * M.pps;
function poserTuiles() {
  const p = plan(), m = morceaux(p), L = piste.clientWidth, n = p.son.length, cle = [p.version, L, auDoigt.matches].join();
  if (cle !== M.pose) {
    M.pose = cle;
    const d = m.filter(t => !t.blanc).map(t => (t.s1 - t.s0) / HZ).sort((a, b) => a - b), tient = (L - 2 * BORD - SUITE) / Math.max(n / HZ, 0.6), petite = d[d.length >> 2] || 1;
    M.pps = Math.max(tient, Math.min(...(auDoigt.matches ? [66 / petite, 58] : [48 / petite, 44])));      // chaque phrase reste assez large pour se toucher : une longue prise défile
    piste.classList.toggle('defile', M.pps > tient);
    bande.style.width = Math.ceil(X(n) + BORD + SUITE) + 'px';
    dessin.style.width = L + 'px';
    const f = document.createDocumentFragment();
    let k = 0;
    m.forEach((t, i) => {
      const b = document.createElement('button'), s = document.createElement('span'), mots = t.de >= 0 ? P.mots.slice(t.de, t.fin).map(w => w.s.textContent).join(' ') : '';
      b.type = 'button'; b.tabIndex = -1; b.dataset.i = i; b.className = t.blanc ? 'blanc' : '';
      if (!t.blanc) k++;
      s.textContent = t.blanc ? '' : mots || (m.texte ? '…' : k);
      b.setAttribute('aria-label', t.blanc ? 'Blanc de ' + secondes((t.s1 - t.s0) / HZ) : mots || 'Phrase ' + k);
      b.style.left = X(t.s0) + 1.5 + 'px'; b.style.width = Math.max(6, X(t.s1) - X(t.s0) - 3) + 'px';
      b.append(s); f.append(b);
    });
    $('#m-phrases').replaceChildren(f);
    colorier();
  }
}
function colorier() {
  const m = morceaux(plan()), c = M.choix;
  [...$('#m-phrases').children].forEach((b, i) => { const t = m[i], oui = !!c && c[1] > c[0] && t.s0 >= c[0] - 960 && t.s1 <= c[1] + 960; b.classList.toggle('choisie', oui); b.setAttribute('aria-pressed', oui); });
}
function majMontage() {
  const p = E.enCours;
  if (E.mode !== 'pause' || !p) return;
  poserTuiles(); colorier();
  const c = M.choix, q = quoi(), joue = M.ici >= 0 || M.prepare, long = c ? secondes((c[1] - c[0]) / HZ) : '';
  $('#m-aide').textContent = { suite: p.son.length ? 'Touche une phrase pour la refaire, ou continue.' : 'Il n\'y a plus rien. Recommence.', phrase: M.refait ? 'C\'est fait. Écoute, ou refais-la encore.' : 'Refais-la, le reste ne bouge pas.', blanc: `Un blanc de ${long}. Coupe-le, ou parle ici.`, morceau: `Morceau de ${long}. Tire les bords pour ajuster.`, ajout: 'Pas encore dite. Elle ira à sa place.' }[q];
  const mot = { suite: 'Continuer', phrase: 'Refaire cette phrase', blanc: 'Parler ici', morceau: 'Refaire ce morceau', ajout: 'Ajouter cette phrase' }[q];
  if ($('#etat-texte').textContent !== mot) { $('#etat-texte').textContent = mot; bouton.setAttribute('aria-label', mot); grille.mesurer(); }
  $('#m-ecouter span').textContent = M.prepare ? 'Je prépare' : joue ? 'Stop' : 'Écouter';
  $('#m-ecouter use').setAttribute('href', joue ? '#i-pause' : '#i-lire');
  $('#m-ecouter').hidden = !p.son.length;
  $('#m-couper').hidden = !c || q === 'ajout';
  $('#m-bout').hidden = !c || q === 'blanc' || q === 'ajout' || c[1] >= p.son.length;
  $('#m-defaire').hidden = !p.pile.length;
  $('#m-suite').classList.toggle('choisie', !c); $('#montage').classList.toggle('choix', !!c);
  $('#m-ecouter').setAttribute('aria-label', M.prepare ? 'Je prépare' : joue ? 'Stop' : 'Écouter'); $('#m-ecouter').classList.toggle('attend', M.prepare);
  $('#temps').textContent = horloge(p.son.length / HZ);
  dessinerMontage();
}
/* Amène ce qui est choisi sous les yeux */
function montrer(vite) {
  const c = M.choix, L = piste.clientWidth, g = piste.scrollLeft, a = c ? X(c[0]) : bande.offsetWidth - SUITE, b = c ? X(c[1]) : bande.offsetWidth;
  const v = a < g + 30 ? a - 46 : b > g + L - 30 ? Math.min(a - 30, b - L + (c ? 46 : 0)) : g;
  if (v !== g) piste.scrollTo({ left: v, behavior: vite || calme.matches ? 'auto' : 'smooth' });
}
function dessinerMontage() {
  const p = plan(), L = piste.clientWidth, H = dessin.clientHeight;
  if (!p || !L || $('#montage').hidden) return;
  poserTuiles();
  const d = Math.min(2, devicePixelRatio || 1), x = dessin.getContext('2d'), g = piste.scrollLeft, n = p.son.length, c = M.choix, refait = E.mode !== 'pause';
  if (dessin.width !== Math.round(L * d) || dessin.height !== Math.round(H * d)) { dessin.width = Math.round(L * d); dessin.height = Math.round(H * d); }
  x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, L, H);
  x.lineCap = 'round'; x.lineWidth = 3;
  const v = vueDe(p), titre = H > 70 ? 24 : 0, milieu = (H + titre) / 2, haut = H - titre - 22, par = HZ / 480 / M.pps;
  const barre = (px, h) => { x.beginPath(); x.moveTo(px - g, milieu - h / 2); x.lineTo(px - g, milieu + h / 2); x.stroke(); };
  for (let k = Math.max(0, Math.floor((g - BORD) / 5)); ; k++) {
    const px = BORD + k * 5 + 2.5, a = Math.floor(k * 5 * par), b = Math.max(a + 1, Math.ceil((k * 5 + 5) * par)), s = (k * 5 + 2.5) * par * 480;
    if (px > g + L || s >= n) break;
    const dans = c && s >= c[0] && s <= c[1];
    if (refait && dans) continue;
    let m = -200;
    for (let j = a; j < b && j < v.db.length; j++) if (v.db[j] > m) m = v.db[j];
    x.globalAlpha = refait ? 0.3 : c && !dans ? 0.5 : M.ici >= 0 && s > M.ici ? 0.6 : 1;
    x.strokeStyle = dans ? '#ffb27d' : LOGO_NUIT[Math.round(borne(s / n, 0, 1) * (LOGO_NUIT.length - 1))];
    barre(px, Math.max(0.5, borne((m - v.fond) / (v.haut - v.fond || 1), 0, 1.06) ** 1.35 * haut));
  }
  if (refait && c && c[1] > c[0]) {                                       // la phrase qu'il refait se dessine en direct
    const de = X(c[0]) + 8, N = Math.max(1, Math.floor((X(c[1]) - X(c[0]) - 14) / 5)), t = M.vif, q = Math.max(1, t.length * 0.0213 * M.pps / 5 / N);
    x.globalAlpha = 1; x.strokeStyle = '#ff8a35';
    for (let k = 0; k < N; k++) { const i = Math.floor(k * 5 * q / M.pps / 0.0213), j = Math.max(i + 1, Math.floor((k + 1) * 5 * q / M.pps / 0.0213)); if (i >= t.length) break; barre(de + k * 5 + 2.5, Math.max(0.5, Math.max(...t.slice(i, j)) ** 1.2 * haut)); }
  }
  x.globalAlpha = 1;
  for (const [id, s, oui] of [['#m-g', c?.[0], c && (!refait || c[0] === c[1])], ['#m-d', c?.[1], c && !refait && c[1] > c[0]], ['#m-tete', M.ici, M.ici >= 0]]) { const e = $(id); e.hidden = !oui; if (oui) e.style.transform = `translateX(${X(s).toFixed(1)}px)`; }
}
/* À la souris, un glissé choisit juste un bout. Au doigt, une longue bande défile et les bords orange se tirent. */
function tirer() {
  const g = M.geste, p = E.enCours, t = borne(Math.round((g.x - bande.getBoundingClientRect().left - BORD) / M.pps * HZ), 0, p.son.length);
  let s = t, pres = 9 / M.pps * HZ;
  for (const m of morceaux(p)) for (const b of [m.s0, m.s1]) if (Math.abs(b - t) < pres) { pres = Math.abs(b - t); s = b; }       // les bords des phrases attirent
  M.choix = s < g.fixe ? [s, g.fixe] : [g.fixe, s]; M.refait = false;
  viserTexte(true); majMontage();
}
piste.onpointerdown = e => {
  if (E.mode !== 'pause' || e.button) return;
  const bord = M.choix?.mots ? -1 : ['m-d', 'm-g'].indexOf(e.target.id);
  if (bord < 0 && (e.target.closest('#m-suite') || (e.pointerType !== 'mouse' && piste.classList.contains('defile')))) return;
  M.geste = { x: e.clientX, x0: e.clientX, bouge: bord >= 0, fixe: bord >= 0 ? M.choix[bord] : borne(Math.round((e.clientX - bande.getBoundingClientRect().left - BORD) / M.pps * HZ), 0, E.enCours.son.length) };
  if (bord >= 0) { e.preventDefault(); piste.setPointerCapture(e.pointerId); taire(); }
};
piste.onpointermove = e => {
  const g = M.geste;
  if (!g || E.mode !== 'pause') return;
  g.x = e.clientX;
  if (!g.bouge) { if (Math.abs(g.x - g.x0) < 7) return; g.bouge = true; piste.setPointerCapture(e.pointerId); taire(); }
  tirer(); reveiller();
};
piste.onpointerup = piste.onpointercancel = () => {
  const g = M.geste;
  M.geste = null;
  if (!g?.bouge || E.mode !== 'pause') return;
  M.glisse = performance.now();                            // le clic qui suit n'en est pas un
  if (M.choix[1] - M.choix[0] < 2400) M.choix = null;
  viserTexte(); majMontage();
};
bande.onclick = e => {
  if (E.mode !== 'pause' || performance.now() - M.glisse < 90) return;
  const b = e.target.closest('button');
  b?.blur();
  if (!b) return;
  if (b.id === 'm-suite') return choisir(null);
  const t = morceaux(E.enCours)[b.dataset.i], c = M.choix;
  if (c && c[0] === t.s0 && c[1] === t.s1 && (M.ici >= 0 || M.prepare)) { taire(); return majMontage(); }
  choisir([t.s0, t.s1]);
};
piste.addEventListener('scroll', reveiller, { passive: true });
piste.addEventListener('touchmove', () => { M.libre = true; }, { passive: true });
piste.addEventListener('wheel', e => {
  if (!piste.classList.contains('defile')) return;
  M.libre = true;
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); piste.scrollLeft += e.deltaY; }
}, { passive: false });
$('#m-ecouter').onclick = e => {
  e.currentTarget.blur();
  const n = E.enCours.son.length, c = M.choix, q = quoi();
  if (M.ici >= 0 || M.prepare) {
    const t = M.ici >= 0 && M.fin === n && morceaux(E.enCours).filter(m => !m.blanc && m.s0 <= M.ici).at(-1);
    if (t) return choisir([t.s0, t.s1], true);             // il s'arrête sur une phrase : c'est celle qu'il veut refaire
    taire(); return majMontage();
  }
  if (!c) entendre(0, n);
  else if (q === 'morceau') entendre(...c);
  else entendre(Math.max(0, c[0] - (M.refait || /blanc|ajout/.test(q) ? 72000 : 0)), /blanc|ajout/.test(q) ? Math.min(n, c[1] + 72000) : n);      // à partir de là, avec un peu d'élan pour juger le raccord
};
$('#m-couper').onclick = e => { e.currentTarget.blur(); couper(); };
$('#m-bout').onclick = e => { e.currentTarget.blur(); redire(true); };
$('#m-defaire').onclick = e => { e.currentTarget.blur(); defaire(); };
$('#b-finir').onclick = e => { e.currentTarget.blur(); arreter(); };
/* Les touches pendant la pause */
function touchePause(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') return defaire(), true;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  switch (e.key) {
    case 'Enter': arreter(); return true;
    case 'ArrowLeft': voisine(-1); return true;
    case 'ArrowRight': voisine(1); return true;
    case 'Backspace': case 'Delete': couper(); return true;
    case 'Escape': choisir(null); return true;
  }
  return false;
}

/* Source : mon micro ou le son du PC */
function source(s) {
  if (E.mode !== 'repos') return;
  if (s !== R.source) debrancher();
  R.source = s; noter();
  $('#source').classList.toggle('pc', s === 'pc'); racine.classList.toggle('source-pc', s === 'pc');
  $$('#source button').forEach(b => { const oui = b.dataset.source === s; b.setAttribute('aria-checked', oui); b.tabIndex = oui ? 0 : -1; });
}
$$('#source button').forEach(b => { b.onclick = () => { source(b.dataset.source); b.blur(); }; b.onkeydown = e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.stopPropagation(); const s = R.source === 'pc' ? 'micro' : 'pc'; source(s); $(`[data-source=${s}]`).focus(); } }; });

/* ============ Les prises ============ */
const vues = new Map(), liste = $('#liste');
const lecteur = new Audio();
let joue = null;
const sons = new Map();
const sonDe = p => { if (!sons.has(p.id)) sons.set(p.id, URL.createObjectURL(new Blob([p.mp3], { type: 'audio/mpeg' }))); return sons.get(p.id); };
function oublierSon(id) { if (joue === id) { lecteur.pause(); lecteur.removeAttribute('src'); joue = null; } if (sons.has(id)) { URL.revokeObjectURL(sons.get(id)); sons.delete(id); } }

function vue(p) {
  let v = vues.get(p.id);
  if (v) return v;
  v = document.createElement('li');
  v.className = 'prise';
  v.innerHTML = `<div class="corps"><button type="button" class="ecouter" aria-label="Écouter"><svg><use href="#i-lire"/></svg></button>
<label class="nom"><input type="text" maxlength="70" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" aria-label="Nom de la prise"></label><span class="duree"></span>
<canvas class="onde"></canvas><i class="sceau"><svg><use href="#i-ok"/></svg></i></div>
<div class="actes"><div><button type="button" class="garder relief"><svg><use href="#i-ok"/></svg><span>Garder</span></button><p class="range"><span></span></p>
<button type="button" class="envoyer outil"><svg><use href="#i-envoyer"/></svg>Envoyer</button>
<button type="button" class="reprendre outil" title="Refaire une phrase, couper, ou continuer"><svg><use href="#i-micro"/></svg>Reprendre</button>
<button type="button" class="refaire outil" title="Tout refaire depuis le début"><svg><use href="#i-refaire"/></svg>Refaire</button>
<button type="button" class="jeter outil" aria-label="Supprimer"><svg><use href="#i-jeter"/></svg></button></div></div>`;
  const q = s => v.querySelector(s), id = p.id, moi = () => laPrise(id), champ = q('input');
  q('.corps').onclick = e => { if (E.ouverte !== id) { e.preventDefault(); ouvrirPrise(id); } };
  q('.ecouter').onclick = e => { e.stopPropagation(); if (E.ouverte !== id) ouvrirPrise(id); jouer(moi()); e.currentTarget.blur(); };
  const viser = e => { const r = q('.onde').getBoundingClientRect(), f = borne((e.clientX - r.left) / r.width, 0, 0.999); jouer(moi(), f); };
  q('.onde').onclick = e => { if (E.ouverte === id) { e.stopPropagation(); viser(e); } };
  champ.onfocus = () => toutChoisir(champ);
  champ.onkeydown = e => { if (e.key === 'Enter') { champ.blur(); } else if (e.key === 'Escape') { champ.value = moi().nom; champ.blur(); } };
  champ.onchange = () => renommer(moi(), champ.value);
  q('.garder').onclick = e => { garder(moi()); e.currentTarget.blur(); };
  q('.envoyer').onclick = () => envoyer(moi());
  q('.reprendre').onclick = e => { e.currentTarget.blur(); reprendre(moi()); };
  q('.refaire').onclick = e => { e.currentTarget.blur(); demarrer(id); };
  q('.jeter').onclick = e => { e.currentTarget.blur(); jeter(moi()); };
  vues.set(p.id, v);
  return v;
}
function majPrise(p) {
  const v = vue(p), q = s => v.querySelector(s), champ = q('input');
  v.classList.toggle('ouverte', E.ouverte === p.id);
  v.classList.toggle('gardee', !!p.gardee);
  v.classList.toggle('joue', joue === p.id && !lecteur.paused);
  if (document.activeElement !== champ) champ.value = p.nom;
  champ.tabIndex = E.ouverte === p.id ? 0 : -1;
  q('.duree').textContent = secondes(p.duree);
  q('.ecouter use').setAttribute('href', joue === p.id && !lecteur.paused ? '#i-pause' : '#i-lire');
  q('.ecouter').setAttribute('aria-label', (joue === p.id && !lecteur.paused ? 'Pause : ' : 'Écouter ') + p.nom);
  q('.garder').hidden = !!p.gardee;
  q('.range').hidden = !p.gardee;
  q('.range span').textContent = p.fichier?.libelle ? 'Dans ' + p.fichier.libelle : 'Gardée';
  q('.envoyer').hidden = !p.gardee || !partageable();
  onde(p);
}
function listerPrises(nouvelle) {
  const siennes = prisesDuTexte();
  const reste = new Set(siennes.map(p => p.id));
  for (const [id, v] of vues) if (!reste.has(id)) { v.remove(); vues.delete(id); }
  siennes.forEach((p, i) => { const v = vue(p); if (liste.children[i] !== v) liste.insertBefore(v, liste.children[i] || null); majPrise(p); });
  $('#rien').hidden = !!siennes.length;
  majPas();
  $('#compte').textContent = siennes.length || '';
  $('#compte2').textContent = siennes.length || '';
  cocher();
  if (nouvelle && !calme.matches) {
    const v = vues.get(nouvelle), h = v.offsetHeight;
    v.animate([{ height: 0, marginBottom: 0, opacity: 0 }, { height: h + 'px', marginBottom: '10px', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.9,.25,1)' });
  }
}
function ouvrirPrise(id) {
  const avant = E.ouverte;
  E.ouverte = id;
  for (const x of [avant, id]) { const p = x && laPrise(x); if (p && vues.has(x)) { majPrise(p); setTimeout(() => laPrise(x) && vues.has(x) && onde(p), 320); } }
}
/* Un point part du bouton et va se ranger dans la liste */
function arrivee(id) {
  if (!large.matches && $('#prises').dataset.tiroir !== 'plein') tiroir('apercu');
  const v = vues.get(id);
  if (!v) return;
  liste.scrollTop = 0;
  if (calme.matches || document.hidden) return;
  const cible = v.querySelector('.ecouter');
  requestAnimationFrame(() => {
    const a = bouton.getBoundingClientRect(), b = cible.getBoundingClientRect(), n = document.createElement('i');
    n.id = 'vol';
    document.body.append(n);
    const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + b.width / 2, y1 = (large.matches ? b.top + b.height / 2 : Math.min(b.top + b.height / 2, y0 - 120));
    const pts = Array.from({ length: 13 }, (_, i) => { const t = i / 12, k = 1 - t, cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - 60; return { transform: `translate(${k * k * x0 + 2 * k * t * cx + t * t * x1}px,${k * k * y0 + 2 * k * t * cy + t * t * y1}px) scale(${1.4 - t * 0.7})`, opacity: t > 0.9 ? 0 : 1 }; });
    n.animate(pts, { duration: 520, easing: 'cubic-bezier(.45,.05,.35,1)' }).onfinish = () => { n.remove(); cible.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 300 }); };
  });
}

/* La forme de la voix */
function onde(p) {
  const c = vues.get(p.id)?.querySelector('.onde');
  if (!c) return;
  const W = c.clientWidth, H = c.clientHeight;
  if (!W) return;
  const d = Math.min(2, devicePixelRatio || 1), x = c.getContext('2d'), pas = 5, n = Math.floor(W / pas);
  if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
  x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H);
  const lu = joue === p.id ? (lecteur.currentTime / p.duree) : -1;
  x.lineCap = 'round'; x.lineWidth = 3;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = Math.floor(i / n * p.ondes.length); k < Math.max(Math.floor((i + 1) / n * p.ondes.length), Math.floor(i / n * p.ondes.length) + 1); k++) v = Math.max(v, p.ondes[k] || 0);
    const h = Math.max(0.5, Math.pow(v / 100, 1.15) * (H - 4)) / 2;
    x.strokeStyle = (i + 0.5) / n <= lu ? LOGO[Math.round(i / n * (LOGO.length - 1))] : lu >= 0 ? 'rgba(15,29,58,.2)' : 'rgba(45,94,216,.58)';
    x.beginPath(); x.moveTo(i * pas + 2.5, H / 2 - h); x.lineTo(i * pas + 2.5, H / 2 + h); x.stroke();
  }
}
function jouer(p, f) {
  if (E.mode !== 'repos' || !p) return;
  if (joue === p.id && f === undefined && !lecteur.paused) { lecteur.pause(); return; }
  if (son.source === 'micro') debrancher();      // sinon un casque Bluetooth passe en qualité téléphone
  const avant = joue;
  if (joue !== p.id) { joue = p.id; lecteur.src = sonDe(p); }
  if (f !== undefined) {
    const aller = () => { lecteur.currentTime = f * p.duree; };
    if (lecteur.readyState) aller(); else lecteur.addEventListener('loadedmetadata', aller, { once: true });
  }
  else if (lecteur.ended) lecteur.currentTime = 0;
  lecteur.play().catch(e => { if (e.name !== 'AbortError') { console.warn(e); annoncer('Lecture impossible. Réessaie.'); } });
  if (avant && avant !== p.id && laPrise(avant)) majPrise(laPrise(avant));
}
for (const f of ['play', 'pause', 'ended']) lecteur.addEventListener(f, () => { const p = laPrise(joue); if (f === 'ended') { joue = null; } if (p) majPrise(p); reveiller(); });

/* ============ Garder, renommer, supprimer ============ */
const fichierDe = p => new File([p.mp3], p.nom + '.mp3', { type: 'audio/mpeg' });
const partageable = () => { try { return MOBILE && !!navigator.canShare?.({ files: [new File([new Uint8Array(4)], 'a.mp3', { type: 'audio/mpeg' })] }); } catch { return false; } };
const auDossier = () => DOSSIER && !MOBILE;

const cache = d => d.name.startsWith('.');         // un dossier caché : il n'y retrouverait pas ses MP3
/* L'icône du bureau était rangée dans « .icone », elle a déménagé : on enlève ce dossier, seulement s'il ne contient rien d'autre */
async function menage(d) {
  try { const v = await d.getDirectoryHandle('.icone'); await v.removeEntry('Mes voix.ico').catch(() => { }); await d.removeEntry('.icone'); } catch { }
}
async function choisirDossier() {
  try {
    const pris = await showDirectoryPicker({ id: 'mes-mp3', mode: 'readwrite', startIn: 'music' });
    if (cache(pris)) { annoncer(`« ${pris.name} » n’est pas fait pour tes MP3. Choisis « Mes voix », sans entrer dedans.`, { duree: 9000 }); return null; }
    const d = E.dossier = await pris.getDirectoryHandle('Mes voix', { create: /^musi(c|que)$/i.test(pris.name) }).catch(() => pris);      // il a pris Musique : ça va dans Musique, Mes voix
    base.mettre('reglages', d, 'dossier').catch(() => { });
    montrerDossier();
    menage(d);
    return d;
  } catch (e) {
    if (e.name === 'AbortError') annoncer('Pas de dossier choisi. Quand Chrome demande, clique sur « Autoriser ».', { duree: 6000 });
    else { console.warn(e); annoncer('Ce dossier est refusé par Chrome. Crée un dossier à toi et choisis-le.', { duree: 7000 }); }
    return null;
  }
}
async function dossierPret() {
  if (!E.dossier) return choisirDossier();
  try {
    if (await E.dossier.queryPermission({ mode: 'readwrite' }) === 'granted' || await E.dossier.requestPermission({ mode: 'readwrite' }) === 'granted') { menage(E.dossier); return E.dossier; }
    annoncer('Chrome a besoin de ton accord pour écrire dans le dossier.');
    return null;
  } catch (e) { console.warn(e); return choisirDossier(); }
}
const existe = (d, f) => d.getFileHandle(f).then(() => true, e => { if (e.name === 'NotFoundError') return false; if (e.name === 'TypeMismatchError') return true; throw e; });
async function ecrireFichier(d, p) {
  let nom = p.nom;
  const sien = p.fichier && p.fichier.libelle === d.name ? p.fichier.nom : null;
  const memeFichier = sien && sien.toLowerCase() === (nom + '.mp3').toLowerCase();   // Windows confond majuscules et minuscules
  if (!memeFichier) {                             // jamais d'écrasement d'un autre fichier
    let n = +(nom.match(/\d+$/)?.[0] ?? 1);
    while (await existe(d, nom + '.mp3')) nom = souche(p.nom) + '-' + ++n;
  }
  const fichier = memeFichier ? sien : nom + '.mp3';
  const h = await d.getFileHandle(fichier, { create: true }), w = await h.createWritable();
  await w.write(p.mp3); await w.close();
  if (sien && !memeFichier) await d.removeEntry(sien).catch(() => { });
  const change = nom !== p.nom;
  p.nom = nom;
  p.fichier = { nom: fichier, libelle: d.name };
  return change;
}
function telecharger(p) {
  const a = document.createElement('a');
  a.href = sonDe(p); a.download = p.nom + '.mp3';
  document.body.append(a); a.click(); a.remove();
}
async function envoyer(p) {
  try { await navigator.share({ files: [fichierDe(p)] }); return true; }
  catch (e) { if (e.name !== 'AbortError') { console.warn(e); telecharger(p); return true; } return false; }
}
let occupe = false;
async function garder(p) {
  if (!p || occupe || E.mode !== 'repos') return;
  const champ = vues.get(p.id)?.querySelector('input');
  if (champ && document.activeElement === champ) champ.blur();
  occupe = true;
  try {
    if (auDossier()) {
      const d = await dossierPret();
      if (!d) return;
      const change = await ecrireFichier(d, p);
      annoncer(change ? `Ce nom existait déjà : enregistrée sous ${p.nom}.mp3` : `${p.nom}.mp3 est dans ${d.name}`);
    } else if (partageable()) { if (!await envoyer(p)) return; }
    else { telecharger(p); annoncer(`${p.nom}.mp3 est dans tes téléchargements`); }
    p.gardee = true;
    garderEnMemoire('prises', p).catch(() => { });
    majPrise(p); cocher();
    suivant(p);
  } catch (e) {
    console.warn(e);
    if (e.name === 'NotFoundError') { E.dossier = null; montrerDossier(); annoncer('Le dossier a disparu. Appuie encore sur Garder pour en choisir un autre.', { duree: 7000 }); }
    else annoncer('Le MP3 n\'a pas pu être enregistré dans le dossier. Réessaie.', { duree: 7000 });
  } finally { occupe = false; }
}
/* Une ligne gardée : on passe à la suivante */
function suivant(p) {
  if (!large.matches && $('#prises').dataset.tiroir === 'apercu') setTimeout(() => { if (E.mode === 'repos' && $('#prises').dataset.tiroir === 'apercu') tiroir(null); }, 900);
  if (E.bloc < 0 || P.blocs[E.bloc]?.texte !== p.bloc) return;
  const i = P.blocs.findIndex((b, k) => k > E.bloc && !b.p.classList.contains('faite'));
  if (i >= 0) choisirBloc(i);
}
async function renommer(p, v) {
  const nom = propre(v) || p.nom, t = texte();
  if (nom === p.nom) return majPrise(p);
  p.nom = nom;
  t.base = souche(nom); garderEnMemoire('textes', t);
  if (p.gardee && p.fichier && E.dossier && p.fichier.libelle === E.dossier.name) {
    try { if (await dossierPret()) { await ecrireFichier(E.dossier, p); annoncer(`Renommée dans le dossier : ${p.nom}.mp3`); } } catch (e) { console.warn(e); p.gardee = false; }
  }
  garderEnMemoire('prises', p);
  majPrise(p);
}
function jeter(p) {
  if (p.gardee && p.fichier && E.dossier && p.fichier.libelle === E.dossier.name) {
    const v = vues.get(p.id), c = document.createElement('div');
    c.className = 'confirme';
    c.innerHTML = '<p>Supprimer aussi le MP3 de ton dossier ?</p><button type="button">Garder le MP3</button><button type="button" class="tout">Supprimer les deux</button>';
    c.children[1].onclick = () => retirer(p);
    c.children[2].onclick = async () => { try { const d = await dossierPret(); if (!d) return; await d.removeEntry(p.fichier.nom); p.gardee = false; p.fichier = null; } catch (e) { console.warn(e); } retirer(p); };
    v.append(c);
    setTimeout(() => document.addEventListener('pointerdown', e => { if (!c.contains(e.target)) c.remove(); }, { once: true }), 0);
    return;
  }
  retirer(p);
}
function retirer(p) {
  oublierSon(p.id);
  E.prises = E.prises.filter(x => x !== p);
  base.oter('prises', p.id).catch(() => { });
  const brut = lireBrut(p.id).then(b => { oublierBrut(p.id); return b; });
  const v = vues.get(p.id), fin = () => { vues.delete(p.id); v?.remove(); if (E.ouverte === p.id) E.ouverte = null; listerPrises(); if (!prisesDuTexte().length || $('#prises').dataset.tiroir === 'apercu') tiroir(null); };
  if (v && !calme.matches) v.animate([{ height: v.offsetHeight + 'px', opacity: 1 }, { height: 0, marginBottom: 0, opacity: 0 }], { duration: 260, easing: 'ease-in' }).onfinish = fin; else fin();
  annoncer('Prise supprimée.', { action: 'Annuler', faire: () => { E.prises.push(p); garderEnMemoire('prises', p); brut.then(b => { if (b) base.mettre('reglages', b, 'brut:' + p.id).catch(() => { }); }); if (p.texte === R.texte) { E.ouverte = p.id; listerPrises(p.id); if (!large.matches) tiroir('plein'); } } });
}
function montrerDossier() {
  const n = E.dossier?.name;
  $('#b-dossier').hidden = $('#l-dossier').hidden = !auDossier();
  $('#b-dossier').classList.toggle('mis', !!n);
  $('#b-dossier span').textContent = n || 'Choisir le dossier';
  $('#b-dossier').title = n ? 'Les MP3 vont dans ' + n + '. Clique pour changer.' : '';
  $('#r-dossier').textContent = n || 'Pas encore choisi';
  $('#r-dossier-b').textContent = n ? 'Changer' : 'Choisir';
  majPas();
}
$('#b-dossier').onclick = $('#r-dossier-b').onclick = choisirDossier;

/* Tiroir des prises (téléphone) */
function tiroir(v) { const a = $('#prises'); if (v) a.dataset.tiroir = v; else delete a.dataset.tiroir; if (v) setTimeout(() => prisesDuTexte().forEach(onde), 60); }
$('#b-prises').onclick = () => tiroir($('#prises').dataset.tiroir === 'plein' ? null : 'plein');
$('#b-tiroir').onclick = () => tiroir(null);
rideau.addEventListener('pointerdown', () => { if (!large.matches && $('#prises').dataset.tiroir === 'apercu') tiroir(null); });

/* ============ Réglages ============ */
async function listerMicros() {
  const s = $('#r-micro');
  let m = [];
  let defaut = '';
  try {
    const tous = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId);
    m = tous.filter(d => !['default', 'communications'].includes(d.deviceId));
    defaut = nomPropre(tous.find(d => d.deviceId === 'default')?.label || '');
  } catch { }
  s.textContent = '';
  s.append(new Option('Celui de l\'appareil' + (defaut ? ' (' + defaut + ')' : ''), ''), ...m.map((d, i) => new Option(nomPropre(d.label) || 'Micro ' + (i + 1), d.deviceId)));
  s.value = m.some(d => d.deviceId === R.micro) ? R.micro : '';
}
$('#b-reglages').onclick = async () => {
  finirEdition(); lecteur.pause();
  $('#d-reglages').showModal();
  listerMicros();
  if (R.source === 'micro' && E.mode === 'repos' && await brancher('micro').catch(() => false)) { if (!$('#d-reglages').open) return veiller(); battre(); }
};
function battre() { $('#r-niveau').value = son.niveau; if ($('#d-reglages').open && son.source === 'micro') requestAnimationFrame(battre); else $('#r-niveau').value = 0; }
$('#d-reglages').onclose = veiller;
$('#r-micro').onchange = async e => { R.micro = e.target.value; noter(); debrancher(); if (await brancher('micro')) battre(); };
$('#r-net').onchange = e => { R.net = e.target.checked; noter(); };
$('#r-attend').onchange = e => { R.attend = e.target.checked; noter(); };
const taille = d => { R.taille = borne(R.taille + d, -4, 5); noter(); mesurer(); P.y = rideau.scrollTop; };
$('#plus-petit').onclick = () => taille(-1);
$('#plus-grand').onclick = () => taille(1);
function montrerLogo(src) {
  const l = $('#logo');
  l.classList.toggle('mis', !!src);
  l.textContent = '';
  if (src) { const i = new Image(); i.alt = 'Ton logo'; i.src = src; l.append(i); } else { const s = document.createElement('span'); s.textContent = 'Ton logo'; l.append(s); }
  l.title = src ? 'Changer de logo' : 'Mettre ton logo';
  $('#r-logo').textContent = src ? 'En haut à gauche' : 'Pas encore mis';
  $('#r-logo-b').textContent = src ? 'Changer' : 'Choisir';
  $('#r-logo-non').hidden = !src;
}
$('#logo').onclick = $('#r-logo-b').onclick = () => $('#f-logo').click();
$('#r-logo-non').onclick = () => { base.oter('reglages', 'logo').catch(() => { }); montrerLogo(null); };
$('#f-logo').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const u = URL.createObjectURL(f), i = new Image();
    i.src = u; await i.decode();
    const w = i.naturalWidth || 480, h = i.naturalHeight || 480, k = Math.min(1, 640 / w, 240 / h), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height);
    URL.revokeObjectURL(u);
    const src = c.toDataURL('image/png');
    montrerLogo(src); garderEnMemoire('reglages', src, 'logo');
  } catch (err) { console.warn(err); annoncer('Cette image ne s\'ouvre pas. Prends un PNG ou un JPG.'); }
};
addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.closest?.('input,textarea')) scrollTo(0, 0); }, 60));

/* ============ Le premier jour : installer l'appli, choisir le dossier, essayer le micro ============ */
let installation = null, essai = null, aFini = false;
const enAppli = matchMedia('(display-mode: standalone)');
const installee = () => enAppli.matches || navigator.standalone === true || !!R.installee;
const MOTS_PAS = {
  appli: () => IOS ? ['Mets-la sur ton écran d\'accueil', 'Dans Safari : Partager, puis « Sur l\'écran d\'accueil ».'] : ['Installe l\'appli', MOBILE ? 'Une icône sur ton téléphone.' : 'Une icône sur ton PC.'],
  dossier: () => ['Dossier de tes MP3', 'Puis clique sur Autoriser.'],
  micro: () => ({
    ecoute: ['Parle', !son.piste ? 'Si Chrome demande, clique sur « Autoriser ».' : nomMicro() ? 'J\'écoute ' + nomMicro() + '.' : 'Les points en bas bougent avec ta voix.'],
    cherche: ['Continue de parler', 'Je cherche le bon micro.'],
    rien: ['Je n\'entends rien', 'Parle plus fort, puis réessaie.'],
    coupe: ['Je n\'entends rien', 'Ton micro a l\'air coupé. Rallume-le et réessaie.']
  })[essai] || ['Essaie ton micro', 'Dis quelque chose.']
};
const FAITS_PAS = { appli: () => ['Appli installée', ''], dossier: () => ['Dossier choisi', E.dossier?.name || ''], micro: () => ['Micro prêt', R.nomMicro || 'Je t\'entends bien.'] };
function majPas() {
  const fait = { appli: installee(), dossier: !!E.dossier, micro: !!R.microOk }, tous = $$('#pas li').filter(l => !l.hidden);
  const reste = tous.filter(l => !fait[l.dataset.pas]), vide = !prisesDuTexte().length;
  if (!reste.length && !$('#debut').hidden && vide) aFini = true;
  const montre = vide && (!!reste.length || aFini);
  $('#debut').hidden = !montre;
  racine.classList.toggle('debute', montre && !!reste.length);
  $('#prises h2').firstChild.data = !montre ? 'Prises ' : !reste.length ? 'Tout est prêt' : IOS ? 'Pour démarrer' : ['Plus qu\'un clic', 'Encore 2 clics', 'Prêt en 3 clics'][reste.length - 1];
  for (const l of tous) {
    const p = l.dataset.pas, b = l.querySelector('button'), [gros, petit] = (fait[p] ? FAITS_PAS : MOTS_PAS)[p]();
    l.classList.toggle('fait', fait[p]);
    l.querySelector('b').textContent = gros; l.querySelector('small').textContent = petit;
    l.querySelector('use').setAttribute('href', fait[p] ? '#i-ok' : { appli: MOBILE ? '#i-tel' : '#i-installer', dossier: '#i-dossier', micro: '#i-micro' }[p]);
    b.className = l === reste[0] ? 'relief' : 'outil';
    b.hidden = fait[p] || (p === 'appli' && IOS) || (p === 'micro' && (essai === 'ecoute' || essai === 'cherche'));
    if (p === 'micro') b.textContent = essai ? 'Réessayer' : 'Essayer';
  }
  $('#mot-rien').innerHTML = !montre ? 'Tes prises arrivent ici.<br>Écoute, refais, garde.' : reste.length ? 'Ensuite, tes prises arrivent ici.' : (MOBILE ? 'Appuie sur le gros bouton et lis.' : 'Appuie sur Espace et lis.') + '<br>Ta prise arrive ici.';
}
async function installer() {
  if (!installation) return annoncer(MOBILE ? 'Ouvre le menu de Chrome, puis « Ajouter à l\'écran d\'accueil ».' : 'Clique sur « Installer », en haut à droite dans la barre d\'adresse de Chrome.', { duree: 9000 });
  const demande = installation;
  installation = null;
  try { await demande.prompt(); } catch (e) { console.warn(e); }
}
/* Le micro : celui de l'appareil d'abord. S'il n'entend rien, tous les autres sont écoutés en même temps
   et celui qui entend la voix prend la place. */
const nomPropre = t => { const l = t.replace(/^(par défaut|default|communications)(\s*-\s*|$)/i, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, ''); return l.match(/^micro(?:phone)? \((?:\d+- ?)?(.+)\)$/i)?.[1] || l; };
const nomMicro = () => nomPropre(son.piste?.label || '');
const COPIE_DU_PC = /mixage|stereo mix|\bcable\b|vb-audio|voicemeeter|loopback|steam streaming|what u hear|wave out/i;      // ces entrées-là entendent la musique du PC, pas la voix
async function autresMicros(avecLeMien) {
  const ctx = new AudioContext(), t = new Float32Array(2048), actuel = son.piste?.label || '', ouverts = [];
  let fini = false;
  const poser = (flux, m) => {
    const oreille = new AnalyserNode(ctx, { fftSize: t.length });
    ctx.createMediaStreamSource(flux).connect(oreille);
    ouverts.push({ flux, oreille, fond: -55, fort: -120, voix: 0, suite: [], ...m });
  };
  const liste = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'audioinput' && d.deviceId && !['default', 'communications'].includes(d.deviceId) && !COPIE_DU_PC.test(d.label) && !(d.label && actuel.endsWith(d.label)));
  if (avecLeMien && liste.length && son.flux) poser(son.flux, { mien: true, nom: nomMicro() });
  for (const d of liste) navigator.mediaDevices.getUserMedia(reglagesMicro(d.deviceId)).then(flux => {
    if (fini) return flux.getTracks().forEach(p => p.stop());
    poser(flux, { id: d.deviceId, nom: nomPropre(d.label) });
  }, () => { });
  return {
    nombre: liste.length, ouverts,
    trouver() {
      for (const m of ouverts) {
        m.oreille.getFloatTimeDomainData(t);
        const db = 10 * Math.log10(t.reduce((a, v) => a + v * v, 0) / t.length + 1e-12);
        m.suite.push(db);
        m.fond = Math.max(-80, m.fond + (db - m.fond) * (db < m.fond ? 0.6 : 0.004));
        if (db > Math.max(m.fond + 9, -63)) { m.voix++; m.fort = Math.max(m.fort, db); }
      }
      return ouverts.some(m => m.voix >= 10) ? ouverts.filter(m => m.voix >= 5).sort((a, b) => (b.fort - b.fond) - (a.fort - a.fond))[0].id : null;
    },
    fermer() { fini = true; ouverts.forEach(m => m.mien || m.flux.getTracks().forEach(p => p.stop())); ctx.close(); }
  };
}
/* Une seule fois, pendant une prise : un autre micro entend-il plus net ? Près de la bouche, la voix ressort bien du silence ; loin, la pièce la noie. */
let meilleur = null;
async function comparerMicros() {
  if (MOBILE || R.compare || R.source !== 'micro') return;
  const l = await autresMicros(true), t0 = performance.now(), parle = () => Math.max(0, ...l.ouverts.map(m => m.voix));
  if (!l.nombre) { R.compare = true; noter(); }
  while (l.nombre && E.mode === 'enregistre' && performance.now() - t0 < 15000 && parle() < 55) { await new Promise(r => setTimeout(r, 80)); l.trouver(); }
  l.fermer();
  if (!l.nombre || parle() < 25) return;
  R.compare = true; noter();
  const net = m => { const t = m.suite.slice().sort((a, b) => a - b), q = k => t[Math.floor(t.length * k)] ?? -120; return q(0.9) - q(0.2); };
  const mien = l.ouverts.find(m => m.mien), autre = l.ouverts.filter(m => !m.mien && m.fort > -60 && m.voix >= 20).sort((a, b) => net(b) - net(a))[0];
  if (mien && autre && net(autre) > net(mien) + 5) meilleur = { id: autre.id, nom: autre.nom };
}
function conseiller() {
  const m = meilleur;
  meilleur = null;
  if (m) annoncer(`« ${m.nom} » t’entend plus net que ton micro actuel.`, { duree: 20000, action: 'Le prendre', faire: () => {
    R.micro = m.id; R.nomMicro = m.nom; noter(); debrancher();
    annoncer('C\'est fait. Refais ta prise, elle sera plus nette.');
  } });
}
async function essayerMicro() {
  if (E.mode !== 'repos' || essai === 'ecoute' || essai === 'cherche') return;
  const dire = e => {
    essai = e; majPas();
    if (!e || !$('#debut').hidden) return;                                   // le panneau du premier jour le dit déjà
    const rate = e === 'rien' || e === 'coupe', [gros, petit] = MOTS_PAS.micro();
    annoncer(`${gros}. ${petit}`, { duree: 16000, ...(rate ? { action: 'Réessayer', faire: essayerMicro } : {}) });
  };
  const libre = () => E.mode === 'repos' && son.source === 'micro';
  source('micro');
  dire('ecoute');
  if (!await brancher('micro')) return dire(null);
  dire('ecoute');                                                            // le nom du micro est connu
  const debut = performance.now(), passe = () => performance.now() - debut;
  let voix = 0, autres = null, mieux = null;
  while (libre() && voix < 9 && !mieux && passe() < (MOBILE ? 10000 : 16000)) {
    await new Promise(r => setTimeout(r, 80));
    if (son.horloge - son.derniereVoix < 0.15) voix++;
    if (!autres && !MOBILE && voix < 4 && passe() > 3000) { autres = await autresMicros(); if (libre()) dire('cherche'); }
    if (voix < 4) mieux = autres?.trouver();                                 // le sien entend quelque chose : on lui laisse sa chance
  }
  autres?.fermer();
  if (!libre()) return dire(null);                                           // il a lancé une prise ou changé de source
  if (mieux) { R.micro = mieux; debrancher(); if (!await brancher('micro')) return dire(null); }
  if (voix < 9 && !mieux) { const zero = son.max < -90; if (!$('dialog[open]')) debrancher(); return dire(zero ? 'coupe' : 'rien'); }
  R.microOk = true; R.nomMicro = nomMicro(); noter();
  dire(null);
  if ($('#debut').hidden) annoncer(`Je t’entends bien${R.nomMicro ? ' avec ' + R.nomMicro : ''}. Recommence ta prise.`, { duree: 7000 });
  setTimeout(() => { if (E.mode === 'repos' && !$('dialog[open]')) debrancher(); }, 1600);
}
$('[data-pas=appli] button').onclick = $('#r-installer').onclick = installer;
$('[data-pas=dossier] button').onclick = async () => { if (await choisirDossier() && !R.microOk) essayerMicro(); };   // un seul clic : le micro suit le dossier
$('[data-pas=micro] button').onclick = essayerMicro;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installation = e; if (enAppli.matches) return; if (R.installee) { R.installee = false; noter(); } $('#l-installer').hidden = false; majPas(); });
addEventListener('appinstalled', () => { installation = null; R.installee = true; noter(); $('#l-installer').hidden = true; navigator.storage?.persist?.().catch?.(() => { }); majPas(); });
enAppli.addEventListener?.('change', () => { if (enAppli.matches) $('#l-installer').hidden = true; majPas(); });
$$('dialog').forEach(d => d.addEventListener('close', () => document.activeElement?.blur?.()));
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); }));

/* ============ La grille : ta voix part du bouton et traverse les trous ============ */
const grille = (() => {
  const c = $('#grille'), x = c.getContext('2d');
  let W = 0, H = 0, d = 1, cx = 0, cy = 0, r0 = 0, anneaux = [], g = 2.6, noir = 0, but = 0, fonds = [], roues = [], halo = null, loin0 = 0;
  function mesurer() {
    const r = c.getBoundingClientRect(), b = bouton.getBoundingClientRect();
    if (!r.width) return;
    W = r.width; H = r.height; d = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(W * d); c.height = Math.round(H * d);
    cx = b.left + b.width / 2 - r.left; cy = b.top + b.height / 2 - r.top;
    const pas = large.matches ? 15 : 12.5;
    g = large.matches ? 2.6 : 2.1; r0 = b.width / 2 + pas * 0.95;
    const zones = $$('.plage,#etat').map(z => z.getBoundingClientRect()).filter(z => z.width).map(z => ({ x: z.left - r.left - 15, y: z.top - r.top - 11, w: z.width + 30, h: z.height + 22, q: 20 }));
    const dedans = (px, py) => zones.some(z => { const dx = Math.max(z.x + z.q - px, px - (z.x + z.w - z.q), 0), dy = Math.max(z.y + z.q - py, py - (z.y + z.h - z.q), 0); return px > z.x && px < z.x + z.w && py > z.y && py < z.y + z.h && Math.hypot(dx, dy) < z.q; });
    anneaux = [];
    const loin = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    for (let R = r0, k = 0; R < loin + pas; R += pas, k++) {
      const n = Math.round(2 * Math.PI * R / pas), pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i + (k % 2) / 2) / n * 2 * Math.PI - Math.PI / 2, px = cx + R * Math.cos(a), py = cy + R * Math.sin(a);
        if (px > -4 && px < W + 4 && py > 9 && py < H - 7 && !dedans(px, py)) pts.push(px, py);
      }
      if (pts.length) anneaux.push({ R, pts });
    }
    fonds = [false, true].map(fondDe); roues = [false, true].map(n => roue(x, cx, cy, n)); halo = haloDe();
    anneau.mesurer();
    peindre();
  }
  /* Les trous eux-mêmes, dessinés une seule fois pour le jour et pour la nuit */
  function fondDe(nuit) {
    const o = document.createElement('canvas'), y = o.getContext('2d');
    o.width = c.width; o.height = c.height; y.scale(d, d);
    const tous = (r, dy, coul) => { y.fillStyle = coul; y.beginPath(); for (const { pts } of anneaux) for (let i = 0; i < pts.length; i += 2) { y.moveTo(pts[i] + r, pts[i + 1] + dy); y.arc(pts[i], pts[i + 1] + dy, r, 0, 7); } y.fill(); };
    if (nuit) { tous(g, 0.9, 'rgba(255,255,255,.12)'); tous(g, 0, '#060d1f'); }
    else { tous(g, 1, '#fff'); tous(g, 0, 'rgba(15,29,58,.23)'); tous(g * 0.8, 0.5, 'rgba(15,29,58,.15)'); }
    return o;
  }
  /* La lueur aux 4 couleurs autour du bouton, préparée une seule fois */
  function haloDe() {
    const R = loin0 = r0 * 2.5, o = document.createElement('canvas'), y = o.getContext('2d'), a = y.createRadialGradient(R / 2, R / 2, r0 * 0.4, R / 2, R / 2, R / 2);
    o.width = o.height = R;
    y.fillStyle = roue(y, R / 2, R / 2, true); y.fillRect(0, 0, R, R);
    for (const [q, v] of [[0, 1], [0.12, 0.8], [0.3, 0.42], [0.55, 0.15], [0.8, 0.035], [1, 0]]) a.addColorStop(q, `rgba(0,0,0,${v})`);
    y.globalCompositeOperation = 'destination-in'; y.fillStyle = a; y.fillRect(0, 0, R, R);
    return o;
  }
  const niveauA = age => { const q = age / 0.0213, i = Math.floor(q), f = q - i, lire = k => k < son.hn && k < 250 ? son.histo[(son.hn - 1 - k) & 255] : 0; return lire(i) * (1 - f) + lire(i + 1) * f; };
  function peindre(t = 0) {
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
    if (!fonds[0]) return 0;
    x.globalAlpha = 1 - noir; x.drawImage(fonds[0], 0, 0);
    x.globalAlpha = noir; x.drawImage(fonds[1], 0, 0);
    x.globalAlpha = 1; x.setTransform(d, 0, 0, d, 0, 0);
    let max = 0;
    const vif = E.mode === 'enregistre';
    if (noir > 0.02) {
      x.globalAlpha = noir * (0.34 + 0.6 * (vif ? niveauA(0) : 0));
      x.drawImage(halo, cx - loin0, cy - loin0, loin0 * 2, loin0 * 2);
      x.globalAlpha = 1;
    }
    if (son.source && E.mode !== 'pause') for (const { R, pts } of anneaux) {
      const l = R - r0;
      let v = niveauA(l / 1050) * Math.exp(-l / Math.max(330, W * 0.42));
      if (vif) v = Math.max(v, (0.2 + 0.1 * Math.sin(t / 420)) * Math.exp(-l / 26));
      else v *= 0.85;
      if (v < 0.025) continue;
      max = Math.max(max, v);
      const r = g * (0.78 + 0.8 * v), e = noir * v;
      x.beginPath();
      for (let i = 0; i < pts.length; i += 2) { x.moveTo(pts[i] + r, pts[i + 1]); x.arc(pts[i], pts[i + 1], r, 0, 7); }
      x.globalAlpha = Math.min(1, v * (1.6 + noir)); x.fillStyle = roues[noir > 0.5 ? 1 : 0]; x.fill();
      if (e > 0.3) { x.globalAlpha = Math.min(0.6, (e - 0.3) * 1.1); x.fillStyle = '#fff'; x.fill(); }
    }
    x.globalAlpha = 1;
    return max;
  }
  return {
    mesurer, nuit(n) { but = n ? 1 : 0; if (document.startViewTransition || calme.matches) noir = but; reveiller(); },
    battre(t, dt) { if (noir !== but) noir = Math.abs(but - noir) < 0.01 ? but : noir + (but - noir) * (1 - Math.exp(-dt / 0.12)); const m = peindre(t); return noir !== but || m > 0.02 || E.mode === 'enregistre' || (!!son.source && E.mode !== 'pause'); }
  };
})();

/* ============ L'anneau du logo : il se remplit pendant que tu lis, plein = texte fini ============ */
const anneau = (() => {
  const c = $('#anneau'), x = c.getContext('2d'), TROU = 0.15, DE = Math.PI / 2 + TROU, LONG = Math.PI * 2 - TROU * 2;
  let T = 0, d = 1, m = 0, R = 0, ep = 0, roues = [], vu = 1, angle = 0, trace = '';
  function mesurer() {
    const w = c.clientWidth, b = bouton.clientWidth;
    if (!w || !b) return;
    d = Math.min(2, devicePixelRatio || 1); T = w; m = T / 2;
    c.width = c.height = Math.round(T * d);
    const puits = parseFloat(getComputedStyle(bouton).getPropertyValue('--puits')) || 13;
    ep = puits * 0.5; R = b / 2 - puits * 0.52;
    roues = [false, true].map(n => roue(x, m, m, n));
    trace = ''; dessiner();
  }
  const arc = (a, b, l, coul, dy = 0, op = 1) => { x.globalAlpha = op; x.lineWidth = l; x.strokeStyle = coul; x.beginPath(); x.arc(m, m + dy, R, a, b); x.stroke(); };
  function dessiner() {
    if (!T) return;
    const nuit = racine.classList.contains('nuit'), traite = E.mode === 'traite', n = nuit && E.mode === 'enregistre' ? son.niveau : 0;
    const cle = [nuit, traite, vu.toFixed(3), angle.toFixed(2), n.toFixed(2)].join();
    if (cle === trace) return;
    trace = cle;
    x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, T, T); x.lineCap = 'round';
    arc(DE, DE + LONG, ep + 1.6, nuit ? '#050b1a' : '#b9c3d8', nuit ? 0 : -0.4);
    if (traite) { x.translate(m, m); x.rotate(angle); x.translate(-m, -m); }
    const f = traite ? 0.4 : vu, a = DE + LONG * f, coul = roues[nuit ? 1 : 0];
    if (f < 0.004) return;
    if (nuit) { arc(DE, a, ep * 3.6, coul, 0, 0.1 + 0.16 * n); arc(DE, a, ep * 2.1, coul, 0, 0.18 + 0.22 * n); }
    else arc(DE, a, ep, 'rgba(8,16,44,.4)', 1.2);
    arc(DE, a, ep, coul);
    arc(DE + 0.03, Math.max(DE + 0.03, a - 0.03), ep * 0.26, '#fff', -ep * 0.16, 0.5);        // le reflet, toujours vers le haut
    if (nuit && !traite && f < 0.996) { x.globalAlpha = 1; x.fillStyle = '#fff'; x.beginPath(); x.arc(m + Math.cos(a) * R, m + Math.sin(a) * R, ep * 0.42, 0, 7); x.fill(); }
    x.globalAlpha = 1;
  }
  return { mesurer, dessiner, battre(t, dt) {
    const lit = (E.mode === 'enregistre' || E.mode === 'pause') && P.fin > P.debut, [de, a] = P.stop ? [P.depart, P.stop] : [P.debut, P.fin], but = lit ? borne((P.u - de) / (a - de || 1), 0, 1) : 1;
    vu = calme.matches || Math.abs(but - vu) < 0.0015 ? but : vu + (but - vu) * (1 - Math.exp(-dt / (lit ? 0.12 : 0.2)));
    if (E.mode === 'traite') angle += dt * 7.5; else angle = 0;
    dessiner();
    return vu !== but || E.mode === 'traite' || E.mode === 'enregistre';
  } };
})();

/* ============ Le cœur : ne tourne que quand quelque chose bouge ============ */
let tourne = false, avant = 0;
function reveiller() { if (!tourne) { tourne = true; avant = performance.now(); requestAnimationFrame(battement); } }
function battement(t) {
  const dt = borne((t - avant) / 1000, 0, 0.06);
  avant = t;
  let encore = defiler(dt);
  encore = grille.battre(t, dt) || encore;
  encore = anneau.battre(t, dt) || encore;
  if (E.mode === 'enregistre') { afficherTemps(); if (E.enCours?.suite) dessinerMontage(); encore = true; }
  if (E.mode === 'pause') encore = battreMontage() || encore;
  if (joue && !lecteur.paused) { const p = laPrise(joue); if (p) onde(p); encore = true; }
  if (encore) requestAnimationFrame(battement); else tourne = false;
}
let attenteTaille;
new ResizeObserver(() => { cancelAnimationFrame(attenteTaille); attenteTaille = requestAnimationFrame(() => { mesurer(); grille.mesurer(); dessinerMolette(); prisesDuTexte().forEach(onde); if (E.mode === 'enregistre') poser(hauteur(P.u)); else if (E.mode === 'pause') { mode('pause'); viserTexte(); majMontage(); } dessinerMontage(); }); }).observe($('#lecture'));

/* Un lien peut arriver avec un texte dedans : page#texte=nom%0Atexte (rien ne part sur internet) */
function recevoirLien(h) {
  const lien = h.match(/^#texte=(.+)/);
  if (lien) try {
    const [titre, ...lignes] = decodeURIComponent(lien[1]).split('\n'), corps = lignes.join('\n').trim();
    history.replaceState(null, '', location.pathname);
    const deja = E.textes.find(t => t.titre === titre && t.corps === corps), vus = R.liens || [];
    if (deja) { if (!vus.includes(lien[1])) ouvrirTexte(deja.id); }
    else if (corps && !(enAppli.matches && vus.includes(lien[1]))) { const t = nouveauTexte(corps); t.titre = titre; t.auto = false; t.base = propre(titre); $('#titre').value = titre; sauverTexte(); }
    if (!vus.includes(lien[1])) { R.liens = [...vus, lien[1]].slice(-20); noter(); }
  } catch (e) { console.warn(e); }
}

/* Une seule fenêtre à la fois : la dernière ouverte prend la place, sauf si l'autre est en train d'enregistrer */
const ici = uid(), fil = enAppli.matches && 'BroadcastChannel' in window ? new BroadcastChannel('mes-voix') : null;
if (fil) fil.onmessage = async ({ data: d }) => {
  if (d.occupe === ici) annoncer('Mes voix enregistre déjà dans une autre fenêtre.', { duree: 8000 });
  if (!d.ouvre) return;
  if (E.mode !== 'repos') return fil.postMessage({ occupe: d.ouvre });
  clearTimeout(attenteTexte);
  if (texte()) await base.mettre('textes', texte()).catch(() => { });
  window.close();
};

/* ============ Départ ============ */
(async () => {
  racine.dataset.mode = 'repos';
  racine.classList.toggle('sans-pc', !SON_PC);
  if (MOBILE || !DOSSIER) $('#l-dossier').hidden = true;
  $('[data-pas=dossier]').hidden = !auDossier();
  $('[data-pas=appli]').hidden = !INSTALLABLE && !IOS;
  if (enAppli.matches && !R.installee) { R.installee = true; noter(); }
  $('#r-attend').checked = R.attend; $('#r-net').checked = R.net;
  source(R.source);
  if (fil) { fil.postMessage({ ouvre: ici }); await new Promise(r => setTimeout(r, 120)); }   // l'autre fenêtre range son texte avant qu'on lise
  let secours = [];
  try {
    [E.textes, E.prises, secours] = await Promise.all([base.tout('textes'), base.tout('prises'), base.tout('secours')]);
    const [logo, dossier] = await Promise.all([base.lire('reglages', 'logo'), base.lire('reglages', 'dossier')]);
    montrerLogo(logo || null); E.dossier = dossier && !cache(dossier) ? dossier : null;
  } catch (e) { console.error(e); montrerLogo(null); annoncer('Ton navigateur empêche la sauvegarde. Tes prises seront perdues à la fermeture.', { duree: 9000 }); }
  for (const t of E.textes) if (/^Appuie sur le (bouton rouge|gros bouton bleu) et lis[^]*Appuie encore (quand tu as fini\. Ta prise arrive|pour faire une pause, reculer ou couper)/.test(t.corps)) { t.corps = EXEMPLE; garderEnMemoire('textes', t); }   // l'exemple d'avant
  if (!E.textes.length) { const t = { id: uid(), titre: 'essai', base: 'essai', auto: false, corps: EXEMPLE, cree: Date.now(), maj: Date.now() }; E.textes.push(t); garderEnMemoire('textes', t); }
  if (!texte()) R.texte = [...E.textes].sort((a, b) => b.maj - a.maj)[0].id;
  montrerDossier();
  await document.fonts.ready;
  ouvrirTexte(R.texte);
  vitesse(R.vitesse); grille.mesurer();
  racine.classList.add('pret');
  recevoirLien(location.hash);
  window.launchQueue?.setConsumer(l => { if (l.targetURL && E.mode === 'repos') recevoirLien(new URL(l.targetURL).hash); });   // lien ouvert alors que l'appli tourne déjà
  /* Prise coupée par une fermeture : on la récupère */
  const lots = new Map();
  for (const s of secours) (lots.get(s.prise) || lots.set(s.prise, []).get(s.prise)).push(s);
  for (const [id, l] of lots) {
    l.sort((a, b) => a.n - b.n);
    const { source: src, texte: tx, bloc } = l.at(-1), bouts = [];
    for (let i = 0, j; i < l.length; i = j) { for (j = i; j < l.length && l[j].fs === l[i].fs;) j++; bouts.push(await a48(unir(l.slice(i, j).map(s => new Float32Array(s.son))), l[i].fs)); }
    const p = nouvelle({ source: src, son: unir(bouts) });
    await eclaircir(p);
    const r = await atelier.travail({ quoi: 'prise', source: src, son: p.son.slice(), clair: p.clair.length === p.son.length ? p.clair.slice() : null });
    if (r.erreur) continue;
    await oublierSecours(id);
    if (r.vide) continue;
    const t = E.textes.find(q => q.id === tx) || texte(), neuve = uid();
    p.fil = [[0, P.debut], [p.son.length, P.fin]];
    garderBrut(neuve, p);
    ajouterPrise({ id: neuve, texte: t.id, nom: prochainNom(t), fichier: null, mp3: r.mp3, duree: r.duree, ondes: r.ondes, cree: Date.now(), source: src, bloc, gardee: false });
    annoncer('J\'ai récupéré ta prise interrompue.', { duree: 6000 });
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
