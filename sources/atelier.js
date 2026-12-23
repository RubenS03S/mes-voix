/* Atelier (tourne à part, sans bloquer l'écran) :
   enlève l'écho de la pièce et le bruit, coupe les blancs, règle le volume, fabrique le MP3. Tout est à 48 kHz. */
'use strict';
const CIBLE = -16;                       // volume visé, en LUFS (norme BS.1770)
const PLAFOND = Math.pow(10, -1.5 / 20); // crête maximale : -1,5 dB
const dB = p => 10 * Math.log10(p + 1e-12);
const borne = (v, a, b) => Math.min(b, Math.max(a, v));

/* Filtres : chacun est une petite recette [b0, b1, b2, a1, a2] ; le son y passe au fil de l'eau, sans copie */
function passe(fs, f, haut) {
  const w = 2 * Math.PI * Math.min(f, fs * 0.45) / fs, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
  const k = (haut ? (1 + c) / 2 : (1 - c) / 2) / a0;
  return [k, haut ? -2 * k : 2 * k, k, -2 * c / a0, (1 - al) / a0];
}
/* Pondération K : l'oreille entend moins les graves que les voix */
function ponderation(fs) {
  let K = Math.tan(Math.PI * 1681.974450955533 / fs), Q = 0.7071752369554196;
  const Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const aigus = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
  K = Math.tan(Math.PI * 38.13547087602444 / fs); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K;
  return [aigus, [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]];
}
function enchainer([p, q, ...reste]) {
  const [a0, a1, a2, a3, a4] = p, [b0, b1, b2, b3, b4] = q || [1, 0, 0, 0, 0], suite = reste.length ? enchainer(reste) : null;
  let y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  const f = v => {
    const o = a0 * v + y1;
    y1 = a1 * v - a3 * o + y2; y2 = a2 * v - a4 * o;
    const r = b0 * o + z1;
    z1 = b1 * o - b3 * r + z2; z2 = b2 * o - b4 * r;
    return r;
  };
  return suite ? v => suite(f(v)) : f;
}
/* Énergie moyenne par pas de h échantillons, après filtrage */
function energie(x, h, recettes) {
  const n = Math.max(1, Math.floor(x.length / h)), e = new Float64Array(n), f = enchainer(recettes);
  for (let j = 0, i = 0; j < n; j++) {
    let s = 0;
    const fin = Math.min(x.length, (j + 1) * h), c = fin - i;
    for (; i < fin; i++) { const v = f(x[i]); s += v * v; }
    e[j] = s / (c || 1);
  }
  return e;
}
const pas100 = (x, fs) => energie(x, Math.round(fs / 10), ponderation(fs));
/* Volume ressenti d'une prise entière (norme BS.1770) */
const volume = (x, fs) => volumePas(pas100(x, fs));
function volumePas(p) {
  const b = [];
  if (p.length < 4) b.push(p.reduce((a, v) => a + v, 0) / p.length);
  else for (let j = 0; j + 4 <= p.length; j++) b.push((p[j] + p[j + 1] + p[j + 2] + p[j + 3]) / 4);
  const moyenne = t => t.reduce((a, v) => a + v, 0) / t.length, L = v => -0.691 + dB(v);
  const g = b.filter(v => L(v) > -70);
  if (!g.length) return -Infinity;
  const seuil = L(moyenne(g)) - 10;
  return L(moyenne(g.filter(v => L(v) > seuil)));
}

/* Où commence et où finit la voix, en ignorant clics, souffles et bruit de fond */
function reperer(x, fs) {
  const h = Math.round(fs / 100), n = Math.floor(x.length / h) - 1;
  if (n < 12) return null;
  const niveaux = (...r) => { const e = energie(x, h, r); return Float32Array.from({ length: n }, (_, i) => dB((e[i] + e[i + 1]) / 2)); };
  /* Trames totalement muettes (micro qui démarre, son du PC à l'arrêt) : elles ne disent rien du bruit de fond */
  const muet = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = i * h + 1, f = k + 2 * h - 1; k < f; k++) { const v = x[k] - x[k - 1]; s += v * v; } muet[i] = s / (2 * h) < 1e-11 ? 1 : 0; }
  /* bas = le passage de 150 ms le plus calme : le bruit de la pièce s'il y a un blanc, sinon la voix elle-même */
  const seuils = (v, sous) => {
    const t = Float32Array.from(v).sort(), haut = t[Math.min(n - 1, n * 0.95 | 0)];
    let bas = Infinity, s = 0, c = 0;
    for (let i = 0; i < n; i++) { if (muet[i]) { s = c = 0; continue; } s += v[i]; if (++c > 15) { s -= v[i - 15]; c = 15; } if (c === 15 && s / 15 < bas) bas = s / 15; }
    bas = Math.max(-95, Math.min(bas, haut));
    return { bas, haut, seuil: Math.min(Math.max(bas + 7, haut - sous, -76), haut - 20 > bas + 4 ? haut - 20 : haut - 8) };
  };
  const doux = passe(fs, 110, true), grave = passe(fs, 800, false);
  const corps = niveaux(doux, passe(fs, 3500, false)), aigu = niveaux(passe(fs, 3500, true)), chant = niveaux(doux, grave, grave);
  const g = seuils(corps, 34), a = seuils(aigu, 27), c = seuils(chant, 34);
  if (c.haut < -68 || (c.haut - c.bas < 6 && g.haut - g.bas < 6)) return null;
  const actif = i => corps[i] > g.seuil || aigu[i] > a.seuil;
  const chante = i => chant[i] > Math.max(c.haut - 24, c.bas + 5);
  const compte = (f, i, j) => { let k = Math.max(0, i), t = 0; for (; k < Math.min(n, j); k++) if (f(k)) t++; return t; };
  /* une syllabe tient au moins 70 ms ; un clic de touche ou de souris, jamais */
  const syllabe = (i, j) => { let c = 0; for (let k = Math.max(0, i); k < Math.min(n, j); k++) if ((c = chante(k) ? c + 1 : 0) >= 6) return true; return false; };
  let d = -1, f = -1;
  for (let i = 0; i < n; i++) if (actif(i) && compte(actif, i, i + 15) >= 9 && syllabe(i, i + 26)) { d = i; break; }
  if (d < 0) return null;
  for (let i = n - 1; i > d; i--) if (actif(i) && compte(actif, i - 14, i + 1) >= 9 && syllabe(i - 36, i + 1)) { f = i; break; }
  if (f < 0) return null;
  for (let k = 0; k < 7 && d > 0 && (corps[d - 1] > g.bas + 5 || aigu[d - 1] > a.bas + 5); k++) d--;
  for (let k = 0; k < 18 && f < n - 1 && (corps[f + 1] > g.bas + 5 || aigu[f + 1] > a.bas + 5); k++) f++;
  return [Math.max(0, (d - 8) * h), Math.min(x.length, (f + 2 + 24) * h)];
}

/* Dans la prise : remonte ce qui est dit trop bas, calme ce qui est trop fort */
function egaliser(x, fs) {
  const p = pas100(x, fs), n = p.length;
  if (n < 12) return;
  const L = volumePas(p), g = new Float64Array(n).fill(NaN);
  for (let j = 0; j < n; j++) {
    let s = 0, c = 0;
    for (let k = Math.max(0, j - 4); k <= Math.min(n - 1, j + 4); k++) { s += p[k]; c++; }
    const l = -0.691 + dB(s / c);
    if (l > L - 12) g[j] = borne((L - l) * 0.55, -4, 4);
  }
  let av = -1;
  for (let j = 0; j < n; j++) if (!isNaN(g[j])) {
    for (let k = av + 1; k < j; k++) g[k] = av < 0 ? g[j] : g[av] + (g[j] - g[av]) * (k - av) / (j - av);
    av = j;
  }
  if (av < 0) return;
  for (let k = av + 1; k < n; k++) g[k] = g[av];
  const lisse = g.map((_, j) => { let s = 0, c = 0; for (let k = -6; k <= 6; k++) { const q = j + k; if (q >= 0 && q < n) { const w = Math.exp(-k * k / 14); s += g[q] * w; c += w; } } return Math.pow(10, s / c / 20); });
  const h = Math.round(fs / 10);
  for (let i = 0; i < x.length; i++) {
    const q = i / h - 0.5, j = borne(Math.floor(q), 0, n - 1), k = Math.min(n - 1, j + 1), r = borne(q - j, 0, 1);
    x[i] *= lisse[j] + (lisse[k] - lisse[j]) * r;
  }
}

/* Monte ou baisse le son, en retenant les pointes 4 ms avant qu'elles arrivent.
   Rend l'énergie obtenue par pas de 100 ms ; n'écrit dans x que si on le demande. */
function pousser(x, fs, gain, ecrire) {
  const N = Math.round(fs * 0.004), n = x.length, relache = 1 - Math.exp(-1 / (fs * 0.07));
  const h = Math.round(fs / 10), p = new Float64Array(Math.max(1, Math.floor(n / h))), k = enchainer(ponderation(fs));
  const F = N + 1, iq = new Int32Array(F), vq = new Float32Array(F), M = new Float32Array(N);   // file tournante des 4 ms à venir
  let tete = 0, queue = 0, nb = 0, env = 1, somme = 0, avant = 0, s = 0, c = 0, j = 0, q = 0;
  for (let t = 0; t < n + N; t++) {
    let e = 1;
    if (t < n) {
      const a = x[t], v = Math.max(Math.abs(a), Math.abs(a + avant) * 0.6366) * gain, besoin = v > PLAFOND ? PLAFOND / v : 1;
      avant = a;
      e = env = besoin < env ? besoin : env + (1 - env) * relache;
    }
    while (nb) { const d = queue ? queue - 1 : N; if (vq[d] < e) break; queue = d; nb--; }
    iq[queue] = t; vq[queue] = e; if (++queue === F) queue = 0; nb++;
    if (iq[tete] <= t - N) { if (++tete === F) tete = 0; nb--; }
    const m = vq[tete];
    somme += m - M[q]; M[q] = m; if (++q === N) q = 0;
    if (t < N) continue;
    const i = t - N, r = gain * Math.min(1, somme / N), z = k(x[i]) * r;
    if (ecrire) x[i] = borne(x[i] * r, -PLAFOND, PLAFOND);
    s += z * z;
    if (++c === h) { if (j < p.length) p[j++] = s / h; s = 0; c = 0; }
  }
  if (j < p.length) p[j] = s / (c || 1);
  return p;
}
function regler(x, fs) {
  let g = Math.pow(10, borne(CIBLE - volume(x, fs), -30, 45) / 20);
  for (let essai = 0; essai < 8; essai++) {
    const ecart = CIBLE - volumePas(pousser(x, fs, g, false));
    if (!isFinite(ecart) || Math.abs(ecart) < 0.08) break;
    g *= Math.pow(10, borne(ecart * 1.4, -6, 6) / 20);
  }
  pousser(x, fs, g, true);
}

/* ---- L'écho de la pièce et le bruit de fond : echo.c, compilé pour le navigateur ---- */
const octets = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const demi = h => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * m / 1024; };   // nombre sur 16 bits
let echo;
async function ouvrirEcho() {
  if (echo === undefined) try {
    const e = (await WebAssembly.instantiate(octets(ECHO), { env: { cosinus: Math.cos, sinus: Math.sin } })).instance.exports;
    const h = new Uint16Array(octets(POIDS).buffer), p = e.reserver(h.length * 4);
    new Float32Array(e.memory.buffer, p, h.length).set(Float32Array.from(h, demi));
    e.poids(p);
    echo = { e, base: e.marque() };
  } catch (x) { console.warn(x); echo = null; }          // vieux navigateur : la prise se fait quand même, sans ce nettoyage
  return echo;
}
/* Rend x[de…] sans la pièce ni le bruit, à la même longueur. Ce qui est avant « de » sert d'appui.
   Par tranches de 20 s : la voix bouge un peu devant le micro, et la mémoire reste petite. */
async function nettoyer(x, de = 0) {
  const o = await ouvrirEcho(), n = x.length, y = x.slice(de);
  if (!o || n < 4800) return y;
  const { e, base } = o, PAS = 960000, AVANT = 480000, APRES = 24000, FONDU = 2400;
  for (let a = de; a < n; a += PAS) {
    const d = Math.max(0, a - AVANT), f = Math.min(n, a + PAS + APRES), l = f - d;
    e.rendre(base);
    const p = e.reserver(l * 4 + 16);
    new Float32Array(e.memory.buffer, p, l).set(x.subarray(d, f));
    e.piece(p, l, borne(Math.round(l / 5120), 6, 20), 2, 3);
    e.voix(p, l, 0.12);
    const z = new Float32Array(e.memory.buffer, p, l), fin = Math.min(n, a + PAS + FONDU);
    for (let i = a; i < fin; i++) {                        // les tranches se fondent l'une dans l'autre
      const q = a > de && i - a < FONDU ? (i - a) / FONDU : 1;
      y[i - de] = q < 1 ? y[i - de] * (1 - q) + z[i - d] * q : z[i - d];
    }
  }
  e.rendre(base);
  return y;
}
/* Le timbre : on rapproche doucement la voix de celle d'un micro tenu près de la bouche (4 dB au plus) */
const TIERS = [100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000];
const DE_PRES = [54.4, 57.7, 56.8, 60.2, 60.3, 59, 62.1, 62.1, 60.5, 56.8, 53.7, 53, 52, 50.2, 50.6, 50.5, 50.2, 49.6, 49.5, 48.7];   // Byrne 1994, un peu plus clair
function timbrer(x) {
  if (!echo || x.length < 24000) return;
  const { e, base } = echo, B = 1025, pas = 48000 / 2048;
  e.rendre(base);
  const p = e.reserver(x.length * 4), q = e.reserver(B * 4);
  new Float32Array(e.memory.buffer, p, x.length).set(x);
  e.spectre(p, x.length, q);
  const s = new Float32Array(e.memory.buffer, q, B).slice(), milieu = t => t.slice(5, 16).reduce((a, v) => a + v, 0) / 11;
  const L = TIERS.map(f => { let a = 0; for (let k = Math.round(f / 1.1225 / pas); k <= Math.round(f * 1.1225 / pas); k++) a += s[k]; return dB(a); });
  const ecart = L.map((v, i) => DE_PRES[i] - milieu(DE_PRES) - v + milieu(L)), m = ecart.length - 1;
  const g = ecart.map((v, i) => borne((ecart[Math.max(0, i - 1)] + 2 * v + ecart[Math.min(m, i + 1)]) / 4 * 0.45, -4, 3.5));
  new Float32Array(e.memory.buffer, q, B).set(Float32Array.from({ length: B }, (_, k) => { const t = borne(Math.log2(Math.max(1, k * pas) / 100) * 3, 0, m - 1e-3), i = Math.floor(t); return 10 ** ((g[i] + (g[i + 1] - g[i]) * (t - i)) / 20); }));
  e.teinte(p, x.length, q);
  x.set(new Float32Array(e.memory.buffer, p, x.length));
  e.rendre(base);
}

let lame;
async function mp3(x, fs) {
  lame ??= await WasmMediaEncoder.createEncoder('audio/mpeg', octets(LAME));
  lame.configure({ sampleRate: fs, channels: 1, bitrate: 192, outputSampleRate: fs === 44100 ? 44100 : 48000 });
  const parts = [];
  for (let i = 0; i < x.length; i += 46080) parts.push(lame.encode([x.subarray(i, i + 46080)]).slice());
  parts.push(lame.finalize().slice());
  const r = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { r.set(p, o); o += p.length; }
  return r.buffer;
}

/* La prise finie. son : le son du micro tel quel (il dit où commence et où finit la voix) ; clair : le même, nettoyé */
async function finir({ son, clair, source }) {
  const fs = 48000;
  let s = 0;
  for (const v of son) s += v;
  s /= son.length || 1;
  for (let i = 0; i < son.length; i++) son[i] -= s;
  const r = reperer(son, fs);
  if (!r) return { vide: true };
  const x = (clair || son).slice(r[0], r[1]);
  if (source === 'micro') {
    const f = enchainer([passe(fs, 70, true)]);          // grondements
    for (let i = 0; i < x.length; i++) x[i] = f(x[i]);
    if (clair) timbrer(x);
  }
  const entree = Math.min(x.length, Math.round(fs * 0.012)), sortie = Math.min(x.length, Math.round(fs * 0.09));
  for (let i = 0; i < entree; i++) x[i] *= i / entree;
  for (let i = 0; i < sortie; i++) x[x.length - 1 - i] *= i / sortie;
  if (source === 'micro') egaliser(x, fs);
  regler(x, fs);
  const N = 140, ondes = new Array(N).fill(0), pas = x.length / N;
  let crete = 0;
  for (let i = 0; i < x.length; i++) {
    const v = Math.abs(x[i]), k = Math.min(N - 1, i / pas | 0);
    if (v > ondes[k]) ondes[k] = v;
    if (v > crete) crete = v;
  }
  return {
    mp3: await mp3(x, fs), duree: x.length / fs, ondes: ondes.map(v => Math.round(v / (crete || 1) * 100)),
    coupe: [r[0] / fs, (son.length - r[1]) / fs], lufs: volume(x, fs), crete: 20 * Math.log10(crete || 1e-9)
  };
}

if (typeof self !== 'undefined' && typeof postMessage === 'function') onmessage = async e => {
  const { id, quoi, ...d } = e.data;
  try {
    const r = quoi === 'clair' ? { clair: await nettoyer(d.son, d.de) } : await finir(d);
    postMessage({ id, ...r }, r.mp3 ? [r.mp3] : r.clair ? [r.clair.buffer] : []);
  } catch (err) { postMessage({ id, erreur: String(err && err.message || err) }); }
};
