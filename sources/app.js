'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const borne = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const racine = document.documentElement;
const calme = matchMedia('(prefers-reduced-motion:reduce)'), large = matchMedia('(min-width:980px)');
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 2 && /Mac/.test(navigator.userAgent));
const SON_PC = !MOBILE && !!navigator.mediaDevices?.getDisplayMedia;   // le son du PC n'existe que sur ordinateur
const DOSSIER = 'showDirectoryPicker' in window;                       // Chrome sait écrire dans un dossier
const adresse = id => URL.createObjectURL(new Blob([$(id).textContent], { type: 'text/javascript' }));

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
    oter: (m, k) => op(m, 'readwrite', s => s.delete(k))
  };
})();
let previenu = false;
const garderEnMemoire = (...a) => base.mettre(...a).catch(e => {
  console.error(e);
  if (!previenu) { previenu = true; annoncer(e?.name === 'QuotaExceededError' ? 'La mémoire de l\'appareil est pleine. Supprime des prises.' : 'Ton navigateur empêche la sauvegarde. Tes prises seront perdues à la fermeture.', { duree: 9000 }); }
});

/* Petits réglages */
const R = { vitesse: 150, taille: 0, attend: true, bruit: false, micro: '', source: 'micro', texte: '' };
try { Object.assign(R, JSON.parse(localStorage.getItem('mes-voix') || '{}')); } catch { }
if (!SON_PC) R.source = 'micro';
const noter = () => { try { localStorage.setItem('mes-voix', JSON.stringify(R)); } catch { } };

/* ============ État ============ */
const E = { textes: [], prises: [], bloc: -1, ouverte: null, refaire: null, mode: 'repos', edite: false, jeton: 0, dossier: null, enCours: null };
const texte = () => E.textes.find(t => t.id === R.texte);
const laPrise = id => E.prises.find(p => p.id === id);
const prisesDuTexte = () => E.prises.filter(p => p.texte === R.texte).sort((a, b) => b.cree - a.cree);

const EXEMPLE = 'Appuie sur le bouton rouge et lis ce texte à voix haute.\n\nJe défile quand tu parles, je t\'attends quand tu t\'arrêtes.\n\nTouche une ligne pour n\'enregistrer qu\'elle.\n\nAppuie encore quand tu as fini. Ta prise arrive dans la liste, sans les blancs et au bon volume.';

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
const P = { mots: [], blocs: [], lignes: [], cumul: [0], u: 0, debut: 0, fin: 0, y: 0, vers: null, porte: 0, lus: 0, main: false, doigt: false, finMain: 0, h: 60 };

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
      P.mots.push({ s, p: poids(m) + (i === mots.length - 1 ? 0.6 : 0) });
    });
    P.blocs.push({ p, texte: l.trim(), de, a: P.mots.length });
    p.onclick = () => { if (E.mode === 'repos') choisirBloc(P.blocs.findIndex(b => b.p === p)); };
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
  P.mots.forEach((m, i) => { m.s.classList.toggle('hors', i < de || i >= a); m.s.classList.remove('lu'); });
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
    if (E.mode === 'enregistre' && P.lignes.length) { P.u = borne(avancement(P.y), P.debut, P.fin); marquer(); }
    return true;
  }
  if (E.mode === 'enregistre') {
    const va = !R.attend || (E.enCours?.entendu && son.horloge - son.derniereVoix < 0.9) ? 1 : 0;
    P.porte += (va - P.porte) * (1 - Math.exp(-dt / (va ? 0.1 : 0.22)));
    P.u = Math.min(P.fin, P.u + R.vitesse / 60 * dt * P.porte);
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
$('#titre').onfocus = e => setTimeout(() => e.target.select(), 0);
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
  for (const [m, id] of [['textes', t.id], ...siennes.map(p => ['prises', p.id])]) base.oter(m, id).catch(() => { });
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
  for (const [k, c] of nuit ? [[0, '#01161b'], [.5, '#1d6b7b'], [1, '#01161b']] : [[0, '#0a2f38'], [.5, '#2f8091'], [1, '#0a2f38']]) g.addColorStop(k, c);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let k = -12; k <= 12; k++) {
    const a = k * pas + (tour / rayon) % pas;
    if (Math.abs(a) > 1.5) continue;
    const c = Math.cos(a), px = rayon + Math.sin(a) * rayon, l = Math.max(0.6, 3.6 * c);
    x.fillStyle = `rgba(0,14,18,${0.62 * c + 0.1})`; x.fillRect(px - l / 2, 0, l, H);
    x.fillStyle = `rgba(255,255,255,${0.42 * c * c})`; x.fillRect(px + l / 2, 0, Math.max(0.4, 1.3 * c), H);
  }
  const v = x.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, 'rgba(255,255,255,.22)'); v.addColorStop(.3, 'rgba(255,255,255,0)'); v.addColorStop(1, 'rgba(0,0,0,.28)');
  x.fillStyle = v; x.fillRect(0, 0, W, H);
  x.fillStyle = '#f5391b'; x.fillRect(rayon - 1.25, 0, 2.5, H);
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
const son = { ctx: null, pret: null, fs: 48000, direct: false, flux: null, piste: null, noeud: null, entree: null, source: null, tampon: [], premier: null, horloge: 0, derniereVoix: -9, fond: -55, niveau: 0, fort: 0, histo: new Float32Array(256), hn: 0, actifs: 0, repos: 0, essai: 0 };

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
const reglagesMicro = id => ({ audio: { channelCount: { ideal: 1 }, echoCancellation: false, noiseSuppression: R.bruit, autoGainControl: false, ...(id ? { deviceId: { exact: id } } : {}) } });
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
  Object.assign(son, { flux, piste, source, direct, tampon: [], fond: -55, horloge: 0, derniereVoix: -9, actifs: 0 });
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
  piste.onended = () => { if (son.piste !== piste) return; if (E.mode === 'enregistre') arreter(true); debrancher(); };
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
  let bloc = new Float32Array(1024), n = 0, g = new Float32Array(480), d = g, fin = null, comble = 0, vu = performance.now();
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
        for (let i = 0; i < k; i++) g[i] = (g[i] + d[i]) * 0.5;
      }
      v.close();
      verser(g, k);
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
function veiller() {
  clearTimeout(son.repos);
  if (!son.source) return;
  if (MOBILE) debrancher();
  else son.repos = setTimeout(() => { if (E.mode === 'repos') debrancher(); }, son.source === 'pc' ? 9e5 : 6e4);
}

function recevoir(b) {
  let s = 0, c = 0;
  for (let i = 0; i < b.length; i++) { const v = b[i]; s += v * v; if (v > c) c = v; else if (-v > c) c = -v; }
  const db = 10 * Math.log10(s / b.length + 1e-12), dt = b.length / son.fs;
  son.horloge += dt;
  son.fond = Math.max(-80, son.fond + (db - son.fond) * (db < son.fond ? 0.25 : 0.0009));
  const parle = db > Math.max(son.fond + 9, -63);
  son.actifs = parle ? Math.min(8, son.actifs + 1) : Math.max(0, son.actifs - 1);
  if (parle && son.actifs >= 3) son.derniereVoix = son.horloge;
  son.fort = c > 0.985 ? 1 : son.fort * 0.985;
  son.niveau = borne((db + 56) / 46, 0, 1);
  son.histo[son.hn++ & 255] = son.niveau;
  if (son.premier) { son.premier(); son.premier = null; }
  const p = E.enCours;
  if (!p) { son.tampon.push(b); if (son.tampon.length > 16) son.tampon.shift(); reveiller(); return; }
  p.blocs.push(b); p.lot.push(b);
  p.fs = son.fs;                       // la vraie cadence n'est connue qu'au premier son reçu
  p.temps += dt;
  if (!p.entendu && son.horloge - son.derniereVoix < 0.1) { p.entendu = true; p.voix = p.temps; }
  if (p.lot.length >= 48) secourir(p);
  if (p.entendu && p.source === 'pc' && son.horloge - son.derniereVoix > 3) arreter(true);
  else if (p.temps > (p.entendu ? 1200 : p.source === 'pc' ? 180 : 60)) arreter(true);
  if (document.hidden) afficherTemps(); else reveiller();
}

/* ============ Enregistrer ============ */
const bouton = $('#bouton');
function mode(m) {
  E.mode = m;
  racine.dataset.mode = m;
  const e = $('#etat'), mots = { repos: 'Enregistrer', ouvre: R.source === 'pc' ? 'Choisis ton écran' : 'J\'ouvre le micro', enregistre: 'Arrêter', traite: 'Je prépare le MP3' };
  e.classList.remove('alerte');
  $('#etat-texte').textContent = mots[m];
  bouton.setAttribute('aria-label', m === 'enregistre' || m === 'ouvre' ? 'Arrêter' : 'Enregistrer');
  document.title = { repos: 'Mes voix', ouvre: 'Mes voix', enregistre: '● J\'enregistre', traite: 'Je prépare le MP3' }[m];
  for (const z of ['#haut', '#prises']) $(z).inert = m === 'enregistre' || m === 'ouvre';
  requestAnimationFrame(() => { grille.mesurer(); reveiller(); });
}
/* La lumière baisse depuis le bouton quand on enregistre, et revient quand on arrête */
let fondu = null, rattrape = false;
function lumiere(nuit) {
  const poser = () => {
    racine.classList.toggle('nuit', nuit);
    $('meta[name=theme-color]').content = nuit ? '#07313b' : '#ffffff';
    dessinerMolette(); grille.nuit(nuit);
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
  mode('ouvre');
  let ok = false;
  try { ok = await brancher(R.source); } catch (e) { console.error(e); annoncer('Le son n\'a pas démarré. Réessaie.'); }
  if (jeton !== E.jeton) return;
  if (!ok) { E.refaire = null; mode('repos'); if (!texte().corps.trim()) editer(); return; }
  const cible = refaire && laPrise(refaire);
  if (cible) { const i = P.blocs.findIndex(b => b.texte === cible.bloc); if (i !== E.bloc) { E.bloc = -1; if (i >= 0) choisirBloc(i); else plage(); } }
  clearTimeout(son.repos);
  P.u = P.debut; P.porte = 0; P.vers = null; P.y = rideau.scrollTop;
  son.derniereVoix = -9; son.actifs = 0; son.fort = 0;
  E.enCours = { id: uid(), texte: R.texte, source: R.source, fs: son.fs, blocs: son.tampon.splice(0), lot: [], n: 0, temps: 0, voix: 0, entendu: false, bloc: E.bloc >= 0 ? P.blocs[E.bloc].texte : null };
  E.enCours.lot = [...E.enCours.blocs];
  mode('enregistre'); lumiere(true); afficherTemps();
  try { veille = await navigator.wakeLock?.request('screen'); if (E.mode !== 'enregistre') veille?.release(); } catch { }
}
/* Copie de secours chaque seconde : si Chrome se ferme, la prise n'est pas perdue */
function secourir(p) {
  const total = p.lot.reduce((a, b) => a + b.length, 0);
  if (!total) return;
  const m = new Float32Array(total);
  let o = 0;
  for (const b of p.lot) { m.set(b, o); o += b.length; }
  p.lot = [];
  base.mettre('secours', { prise: p.id, n: p.n++, fs: p.fs, source: p.source, texte: p.texte, bloc: p.bloc, son: m.buffer }).catch(() => { });
}
const oublierSecours = id => base.oter('secours', IDBKeyRange.bound([id, 0], [id, 1e9])).catch(() => { });

function finPrise() {
  const p = E.enCours;
  E.enCours = null;
  veille?.release?.(); veille = null;
  lumiere(false);
  return p;
}
function annulerPrise() {
  if (E.mode === 'ouvre') { E.jeton++; debrancher(); }
  else if (E.mode === 'enregistre') { oublierSecours(finPrise().id); annoncer('Prise annulée.'); veiller(); }
  else return;
  E.refaire = null;
  mode('repos'); revenir();
}
function revenir() { if (!texte().corps.trim()) return editer(); P.u = P.debut; plage(); P.y = rideau.scrollTop; P.vers = E.bloc < 0 || !P.lignes.length ? 0 : P.lignes[ligneDe(P.debut)].y; reveiller(); }

const atelier = { w: null, n: 0, attente: new Map(), travail(d) {
  if (!this.w) {
    this.w = new Worker(adresse('#js-atelier'));
    this.w.onmessage = e => { this.attente.get(e.data.id)?.(e.data); this.attente.delete(e.data.id); };
    this.w.onerror = e => { console.error(e.message); for (const f of this.attente.values()) f({ erreur: e.message }); this.attente.clear(); this.w = null; };
  }
  return new Promise(ok => { const id = ++this.n; this.attente.set(id, ok); this.w.postMessage({ id, ...d }, d.blocs.map(b => b.buffer)); });
} };

async function arreter(seul) {
  if (E.mode === 'ouvre') return annulerPrise();
  if (E.mode !== 'enregistre') return;
  const p = finPrise();
  secourir(p);
  mode('traite'); veiller();
  const r = await atelier.travail({ blocs: p.blocs, fs: p.fs, source: p.source, clic: seul !== true });
  const refaite = E.refaire && laPrise(E.refaire);
  E.refaire = null;
  mode('repos'); revenir();
  if (r.erreur) { annoncer('Le MP3 n\'a pas pu être fait. Ta voix est gardée : ferme et rouvre l\'appli pour la récupérer.', { duree: 9000 }); return; }
  oublierSecours(p.id);
  if (r.vide) { annoncer(p.source === 'pc' ? 'Je n\'ai rien entendu. Lance la voix sur ton PC pendant l\'enregistrement.' : 'Je ne t\'ai pas entendu. Vérifie ton micro dans les réglages.', { duree: 7000 }); return; }
  navigator.storage?.persist?.().catch?.(() => { });
  const neuf = { mp3: r.mp3, duree: r.duree, ondes: r.ondes, cree: Date.now(), source: p.source, bloc: p.bloc, gardee: false };
  if (refaite) {
    const avant = { ...refaite };
    Object.assign(refaite, neuf, { cree: refaite.cree });
    oublierSon(refaite.id);
    garderEnMemoire('prises', refaite);
    ouvrirPrise(refaite.id); arrivee(refaite.id);
    annoncer('Prise refaite.', { action: 'Reprendre l\'ancienne', faire: () => { Object.assign(refaite, avant); oublierSon(refaite.id); garderEnMemoire('prises', refaite); listerPrises(); } });
  } else ajouterPrise({ id: p.id, texte: p.texte, nom: prochainNom(E.textes.find(t => t.id === p.texte)), fichier: null, ...neuf });
}
function ajouterPrise(p) {
  E.prises.push(p);
  garderEnMemoire('prises', p);
  if (p.texte !== R.texte) return;
  E.ouverte = p.id;
  listerPrises(p.id);
  arrivee(p.id);
  if (document.hidden) document.title = '✓ Prise prête';      // il est sur un autre onglet : il le voit en haut
}
function afficherTemps() {
  const p = E.enCours;
  if (!p) return;
  const muet = !p.entendu && p.temps > (p.source === 'pc' ? 15 : 4), fort = son.fort > 0.6;
  $('#temps').textContent = horloge(p.entendu ? p.temps - p.voix : 0);
  const mot = muet ? (p.source === 'pc' ? 'Rien n\'arrive. Lance la voix.' : 'Je ne t\'entends pas') : fort && p.source === 'micro' ? 'Trop fort, recule un peu' : p.source === 'pc' ? 'Je m\'arrête tout seul' : 'Arrêter';
  if ($('#etat-texte').textContent !== mot) { $('#etat-texte').textContent = mot; $('#etat').classList.toggle('alerte', muet || (fort && p.source === 'micro')); grille.mesurer(); }
}
const basculer = () => E.mode === 'repos' ? demarrer() : arreter();
bouton.onclick = () => { basculer(); bouton.blur(); };
$('#b-annuler').onclick = annulerPrise;
$('#b-son').onclick = () => { R.sonVu = true; noter(); $('#d-son').close(); demarrer(E.refaire); };

if (!DIRECT) document.addEventListener('pointerdown', () => contexte().catch(() => { }), { once: true });
document.addEventListener('keydown', e => {
  const champ = e.target.closest?.('input:not([type=checkbox]),textarea,select'), fenetre = $('dialog[open]');
  if (e.code === 'Space' && !champ && !fenetre && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    if (!e.repeat) { bouton.classList.add('enfonce'); basculer(); }
  } else if (e.key === 'Escape' && !fenetre) {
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
addEventListener('beforeunload', e => { if (E.mode === 'enregistre' || E.mode === 'traite') { if (E.enCours) secourir(E.enCours); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (E.enCours) secourir(E.enCours); if (E.mode === 'repos' && son.source === 'micro') debrancher(); }
  else { reveiller(); if (E.mode === 'repos') document.title = 'Mes voix'; if (E.mode === 'enregistre') navigator.wakeLock?.request('screen').then(v => { veille = v; }).catch(() => { }); }
});

/* Source : mon micro ou le son du PC */
function source(s) {
  if (E.mode !== 'repos') return;
  if (s !== R.source) debrancher();
  R.source = s; noter();
  $('#source').classList.toggle('pc', s === 'pc');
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
<button type="button" class="refaire outil"><svg><use href="#i-refaire"/></svg>Refaire</button>
<button type="button" class="jeter outil" aria-label="Supprimer"><svg><use href="#i-jeter"/></svg></button></div></div>`;
  const q = s => v.querySelector(s), id = p.id, moi = () => laPrise(id), champ = q('input');
  q('.corps').onclick = e => { if (E.ouverte !== id) { e.preventDefault(); ouvrirPrise(id); } };
  q('.ecouter').onclick = e => { e.stopPropagation(); if (E.ouverte !== id) ouvrirPrise(id); jouer(moi()); e.currentTarget.blur(); };
  const viser = e => { const r = q('.onde').getBoundingClientRect(), f = borne((e.clientX - r.left) / r.width, 0, 0.999); jouer(moi(), f); };
  q('.onde').onclick = e => { if (E.ouverte === id) { e.stopPropagation(); viser(e); } };
  champ.onfocus = () => setTimeout(() => champ.select(), 0);
  champ.onkeydown = e => { if (e.key === 'Enter') { champ.blur(); } else if (e.key === 'Escape') { champ.value = moi().nom; champ.blur(); } };
  champ.onchange = () => renommer(moi(), champ.value);
  q('.garder').onclick = e => { garder(moi()); e.currentTarget.blur(); };
  q('.envoyer').onclick = () => envoyer(moi());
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
/* Le point rouge part du bouton et va se ranger dans la liste */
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
    x.strokeStyle = (i + 0.5) / n <= lu ? '#f5391b' : lu >= 0 ? 'rgba(11,74,87,.3)' : 'rgba(11,74,87,.62)';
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

async function choisirDossier() {
  try {
    const d = await showDirectoryPicker({ id: 'mes-voix', mode: 'readwrite', startIn: 'music' });
    E.dossier = d;
    base.mettre('reglages', d, 'dossier').catch(() => { });
    montrerDossier();
    return d;
  } catch (e) {
    if (e.name !== 'AbortError') { console.warn(e); annoncer('Ce dossier est refusé par Chrome. Crée un dossier à toi et choisis-le.', { duree: 7000 }); }
    return null;
  }
}
async function dossierPret() {
  if (!E.dossier) return choisirDossier();
  try {
    if (await E.dossier.queryPermission({ mode: 'readwrite' }) === 'granted' || await E.dossier.requestPermission({ mode: 'readwrite' }) === 'granted') return E.dossier;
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
  const v = vues.get(p.id), fin = () => { vues.delete(p.id); v?.remove(); if (E.ouverte === p.id) E.ouverte = null; listerPrises(); if (!prisesDuTexte().length || $('#prises').dataset.tiroir === 'apercu') tiroir(null); };
  if (v && !calme.matches) v.animate([{ height: v.offsetHeight + 'px', opacity: 1 }, { height: 0, marginBottom: 0, opacity: 0 }], { duration: 260, easing: 'ease-in' }).onfinish = fin; else fin();
  annoncer('Prise supprimée.', { action: 'Annuler', faire: () => { E.prises.push(p); garderEnMemoire('prises', p); if (p.texte === R.texte) { E.ouverte = p.id; listerPrises(p.id); if (!large.matches) tiroir('plein'); } } });
}
function montrerDossier() {
  const n = E.dossier?.name;
  $('#b-dossier').hidden = $('#l-dossier').hidden = !auDossier();
  $('#b-dossier').classList.toggle('mis', !!n);
  $('#b-dossier span').textContent = n || 'Choisir le dossier';
  $('#b-dossier').title = n ? 'Les MP3 vont dans ' + n + '. Clique pour changer.' : '';
  $('#r-dossier').textContent = n || 'Pas encore choisi';
  $('#r-dossier-b').textContent = n ? 'Changer' : 'Choisir';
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
  try { m = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId && !['default', 'communications'].includes(d.deviceId)); } catch { }
  s.textContent = '';
  s.append(new Option('Celui de l\'appareil', ''), ...m.map((d, i) => new Option(d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || 'Micro ' + (i + 1), d.deviceId)));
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
$('#r-bruit').onchange = async e => { R.bruit = e.target.checked; noter(); debrancher(); if (R.source === 'micro' && await brancher('micro')) battre(); };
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
let installation;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installation = e; $('#l-installer').hidden = false; });
addEventListener('appinstalled', () => { $('#l-installer').hidden = true; });
$('#r-installer').onclick = async () => { await installation?.prompt(); $('#l-installer').hidden = true; };
$$('dialog').forEach(d => d.addEventListener('close', () => document.activeElement?.blur?.()));
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); }));

/* ============ La grille : ta voix part du bouton et traverse les trous ============ */
const grille = (() => {
  const c = $('#grille'), x = c.getContext('2d');
  let W = 0, H = 0, d = 1, cx = 0, cy = 0, r0 = 0, anneaux = [], g = 2.6, noir = 0, but = 0, fonds = [];
  function mesurer() {
    const r = c.getBoundingClientRect(), b = bouton.getBoundingClientRect();
    if (!r.width) return;
    W = r.width; H = r.height; d = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(W * d); c.height = Math.round(H * d);
    cx = b.left + b.width / 2 - r.left; cy = b.top + b.height / 2 - r.top;
    const pas = W < 980 ? 12.5 : 15;
    g = W < 980 ? 2.1 : 2.6; r0 = b.width / 2 + pas * 0.95;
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
    fonds = [false, true].map(fondDe);
    peindre();
  }
  /* Les trous eux-mêmes, dessinés une seule fois pour le jour et pour la nuit */
  function fondDe(nuit) {
    const o = document.createElement('canvas'), y = o.getContext('2d');
    o.width = c.width; o.height = c.height; y.scale(d, d);
    const tous = (r, dy, coul) => { y.fillStyle = coul; y.beginPath(); for (const { pts } of anneaux) for (let i = 0; i < pts.length; i += 2) { y.moveTo(pts[i] + r, pts[i + 1] + dy); y.arc(pts[i], pts[i + 1] + dy, r, 0, 7); } y.fill(); };
    if (nuit) { tous(g, 0.9, 'rgba(255,255,255,.1)'); tous(g, 0, '#03191f'); }
    else { tous(g, 1, '#fff'); tous(g, 0, 'rgba(6,38,45,.25)'); tous(g * 0.8, 0.5, 'rgba(6,38,45,.17)'); }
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
      const v = vif ? niveauA(0) : 0, a = x.createRadialGradient(cx, cy, r0 * 0.8, cx, cy, r0 * 1.95);
      a.addColorStop(0, `rgba(255,70,34,${noir * (0.16 + 0.5 * v)})`); a.addColorStop(0.45, `rgba(255,70,34,${noir * (0.05 + 0.16 * v)})`); a.addColorStop(1, 'rgba(255,70,34,0)');
      x.fillStyle = a; x.fillRect(0, 0, W, H);
    }
    if (son.source || max) for (const { R, pts } of anneaux) {
      const l = R - r0;
      let v = niveauA(l / 1050) * Math.exp(-l / Math.max(330, W * 0.42));
      if (vif) v = Math.max(v, (0.2 + 0.1 * Math.sin(t / 420)) * Math.exp(-l / 26));
      else v *= 0.8;
      if (v < 0.025) continue;
      max = Math.max(max, v);
      const k = Math.min(1, v * (1.5 + noir)), r = g * (0.78 + 0.8 * v), e = noir * Math.min(1, v * 1.35);
      x.fillStyle = `rgba(255,${Math.round(62 + 26 * noir + 130 * e * e)},${Math.round(32 + 22 * noir + 130 * e * e)},${k})`;
      x.beginPath();
      for (let i = 0; i < pts.length; i += 2) { x.moveTo(pts[i] + r, pts[i + 1]); x.arc(pts[i], pts[i + 1], r, 0, 7); }
      x.fill();
    }
    return max;
  }
  return {
    mesurer, nuit(n) { but = n ? 1 : 0; if (document.startViewTransition || calme.matches) noir = but; reveiller(); },
    battre(t, dt) { if (noir !== but) noir = Math.abs(but - noir) < 0.01 ? but : noir + (but - noir) * (1 - Math.exp(-dt / 0.12)); const m = peindre(t); return noir !== but || m > 0.02 || E.mode === 'enregistre' || !!son.source; }
  };
})();

/* ============ Le cœur : ne tourne que quand quelque chose bouge ============ */
let tourne = false, avant = 0;
function reveiller() { if (!tourne) { tourne = true; avant = performance.now(); requestAnimationFrame(battement); } }
function battement(t) {
  const dt = borne((t - avant) / 1000, 0, 0.06);
  avant = t;
  let encore = defiler(dt);
  encore = grille.battre(t, dt) || encore;
  if (E.enCours) { afficherTemps(); encore = true; }
  if (joue && !lecteur.paused) { const p = laPrise(joue); if (p) onde(p); encore = true; }
  if (encore) requestAnimationFrame(battement); else tourne = false;
}
let attenteTaille;
new ResizeObserver(() => { cancelAnimationFrame(attenteTaille); attenteTaille = requestAnimationFrame(() => { mesurer(); grille.mesurer(); dessinerMolette(); prisesDuTexte().forEach(onde); if (E.mode === 'enregistre') poser(hauteur(P.u)); }); }).observe($('#lecture'));

/* ============ Départ ============ */
(async () => {
  racine.dataset.mode = 'repos';
  racine.classList.toggle('sans-pc', !SON_PC);
  if (MOBILE || !DOSSIER) $('#l-dossier').hidden = true;
  $('#l-bruit').hidden = !navigator.mediaDevices?.getSupportedConstraints?.().noiseSuppression;
  $('#r-attend').checked = R.attend; $('#r-bruit').checked = R.bruit;
  source(R.source);
  let secours = [];
  try {
    [E.textes, E.prises, secours] = await Promise.all([base.tout('textes'), base.tout('prises'), base.tout('secours')]);
    const [logo, dossier] = await Promise.all([base.lire('reglages', 'logo'), base.lire('reglages', 'dossier')]);
    montrerLogo(logo || null); E.dossier = dossier || null;
  } catch (e) { console.error(e); montrerLogo(null); annoncer('Ton navigateur empêche la sauvegarde. Tes prises seront perdues à la fermeture.', { duree: 9000 }); }
  if (!E.textes.length) { const t = { id: uid(), titre: 'essai', base: 'essai', auto: false, corps: EXEMPLE, cree: Date.now(), maj: Date.now() }; E.textes.push(t); garderEnMemoire('textes', t); }
  if (!texte()) R.texte = [...E.textes].sort((a, b) => b.maj - a.maj)[0].id;
  montrerDossier();
  await document.fonts.ready;
  ouvrirTexte(R.texte);
  vitesse(R.vitesse); grille.mesurer();
  racine.classList.add('pret');
  /* Un lien peut arriver avec un texte dedans : page#texte=nom%0Atexte (rien ne part sur internet) */
  const lien = location.hash.match(/^#texte=(.+)/);
  if (lien) try {
    const [titre, ...lignes] = decodeURIComponent(lien[1]).split('\n'), corps = lignes.join('\n').trim();
    history.replaceState(null, '', location.pathname);
    const deja = E.textes.find(t => t.titre === titre && t.corps === corps);
    if (deja) ouvrirTexte(deja.id);
    else if (corps) { const t = nouveauTexte(corps); t.titre = titre; t.auto = false; t.base = propre(titre); $('#titre').value = titre; sauverTexte(); }
  } catch (e) { console.warn(e); }
  /* Prise coupée par une fermeture : on la récupère */
  const lots = new Map();
  for (const s of secours) (lots.get(s.prise) || lots.set(s.prise, []).get(s.prise)).push(s);
  for (const [id, l] of lots) {
    l.sort((a, b) => a.n - b.n);
    const { fs, source: src, texte: tx, bloc } = l.at(-1), r = await atelier.travail({ blocs: l.map(s => new Float32Array(s.son)), fs, source: src });
    if (r.erreur) continue;
    await oublierSecours(id);
    if (r.vide) continue;
    const t = E.textes.find(q => q.id === tx) || texte();
    ajouterPrise({ id: uid(), texte: t.id, nom: prochainNom(t), fichier: null, mp3: r.mp3, duree: r.duree, ondes: r.ondes, cree: Date.now(), source: src, bloc, gardee: false });
    annoncer('J\'ai récupéré ta prise interrompue.', { duree: 6000 });
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
