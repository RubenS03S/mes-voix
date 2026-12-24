/* ============ Retrouver chaque phrase du texte dans la voix ============
   On ne reconnaît pas les mots : entre deux respirations, on compare la longueur de ce qui est dit et de ce qui est écrit,
   et on garde le chemin le plus probable dans tout le texte. Une phrase reprise, sautée ou laissée au milieu est comprise.
   voix : 1 quand ça parle, tous les 10 ms. mots : [{ d: durée probable (s), fin: 2 au bout d'une phrase, 1 à une virgule }].
   lu(i) : [où en était le défilement à l'instant i, en mots ; 1 si on en est sûr].
   Rend { phrases: [{ a, b, de, fin, bouts: [[a, b, de, fin]…] }], doute } : de a à b (pas de 10 ms), les mots de…fin ; de = -1 : pas dans le texte. */
function accorder(voix, mots, lu) {
  const S = [], N = mots.length, L = N + 1, W = [0], forts = [0], virg = [0], debut = [0];
  for (let i = 0, d = -1; i <= voix.length; i++) if (voix[i]) { if (d < 0) d = i; } else if (d >= 0) { S.push([d, i]); d = -1; }
  const n = S.length, type = i => i === 0 || i === N ? 2 : mots[i - 1].fin;            // ce qui sépare le mot i du précédent
  if (!n || !N || n > 1500 || N > 1800) return null;
  for (let i = 1; i <= N; i++) {
    W.push(W[i - 1] + mots[i - 1].d);
    forts.push(forts[i - 1] + (type(i) === 2 ? 1 : 0)); virg.push(virg[i - 1] + (type(i) === 1 ? 1 : 0));
    debut.push(type(i - 1) === 2 ? i - 1 : debut[i - 1]);
  }
  const suite = i => { do i++; while (type(i) !== 2); return i; }, sauter = (i, k, v) => 2.4 + (W[k] - W[i]) / v * 0.5;
  const dur = S.map(s => (s[1] - s[0]) / 100), trou = S.map((s, j) => j < n - 1 ? (S[j + 1][0] - s[1]) / 100 : 0.4);
  const place = i => { const [x, sur] = lu(i), m = borne(x, 0, N), e = Math.min(N - 1, Math.floor(m)); return [W[e] + (m - e) * mots[e].d, sur]; };
  const ou = S.map(s => { const [a, q] = place(s[0] + 1), [b, sur] = place(s[1] - 1); return [b, sur, q && sur && b - a > 0.12 ? 4 : 0, a, q]; });      // 4 : on sait que ce bout dit des mots du texte
  const juger = (d, e) => { const z = (d - e) / (0.13 + 0.17 * e); return Math.min(z * z / 2, 7); };
  const respirer = (t, g) => t === 2 ? Math.max(0, 0.22 - g) * 3 : t === 1 ? 0.15 + Math.max(0, g - 0.6) * 1.5 : Math.min(4, 0.35 + Math.max(0, g - 0.12) * 4.5);
  /* v : à quelle vitesse il parle. c : le coût pour arriver au mot i après le morceau j ; r : pareil, après être revenu au début de sa phrase. */
  const chercher = v => {
    const K = Array.from({ length: n + 1 }, () => ({ c: new Float32Array(L).fill(Infinity), de: new Int16Array(L), q: new Uint8Array(L), r: new Float32Array(L).fill(Infinity), rde: new Int16Array(L) }));
    const passer = ({ c, de, q }) => { for (let i = 0; i < N;) { const k = suite(i), x = c[i] + sauter(i, k, v); if (x < c[k]) { c[k] = x; de[k] = i; q[k] = 5; } i = k; } };
    K[0].c[0] = 0; passer(K[0]);
    for (let j = 0; j < n; j++) {
      const { c, r } = K[j], z = K[j + 1], d = dur[j], g = trou[j], [la, sur, texte, ici, sur0] = ou[j], poids = sur ? 1.5 : 0.04 * Math.min(d, 2), flou = sur ? 0.5 : 5 * v;
      const loin = i => { const e = (W[i] - la) / flou; return Math.min(e * e / 2, 9) * poids; };
      const mettre = (i, x, de, q) => { if (x < z.c[i]) { z.c[i] = x; z.de[i] = de; z.q[i] = q; } };
      let bas = Infinity;
      for (let i = 0; i < L; i++) { if (c[i] < bas) bas = c[i]; if (r[i] < bas) bas = r[i]; }
      for (let o = 0; o < L; o++) {
        const retour = r[o] < c[o] ? 1 : 0, y = retour ? r[o] : c[o];
        if (y > bas + 14) continue;
        const x = y + (sur0 ? Math.min(((W[o] - ici) / 0.5) ** 2 / 2, 9) * 1.5 : 0);
        mettre(o, x + 1.4 + d + texte + loin(o), o, 3 + retour);                                   // dit en plus
        for (let i = o + 1; i < L; i++) {
          const e = (W[i] - W[o]) / v;
          if (e > d * 2 + 0.7) break;
          mettre(i, x + juger(d, e) + respirer(type(i), g) + (forts[i - 1] - forts[o]) * 1.2 + (virg[i - 1] - virg[o]) * 0.12 + loin(i), o, 1 + retour);
        }
      }
      passer(z);
      if (g > 0.12) for (let i = 1; i < L; i++) { const x = z.c[i] + 3.2, s = debut[i]; if (x < z.r[s]) { z.r[s] = x; z.rde[s] = i; } }
    }
    let c = Infinity, i = -1;
    for (let k = 1; k < L; k++) { const x = K[n].c[k] + (type(k) === 2 ? 0 : 1) + (k < N ? 0.3 : 0); if (x < c) { c = x; i = k; } }
    if (i < 0) return null;
    const m = [];
    for (let j = n, r = false; j >= 0;) {
      const k = K[j];
      if (r) { i = k.rde[i]; r = false; continue; }
      const q = k.q[i], de = k.de[i];
      if (!q) break;
      if (q < 5) { r = q === 2 || q === 4; m.unshift({ j: --j, de: q > 2 ? -1 : de, fin: q > 2 ? -1 : i, retour: r }); }
      i = de;
    }
    return { c: c + (Math.log(v) / 0.3) ** 2 / 2, m, v };
  };
  let m = null;
  const garder = x => { if (x && (!m || x.c < m.c)) m = x; };
  for (const v of [0.62, 0.72, 0.83, 0.95, 1.08, 1.23, 1.4, 1.6]) garder(chercher(v));
  if (!m) return null;
  let e = 0, d = 0;
  for (const b of m.m) if (b.de >= 0) { e += W[b.fin] - W[b.de]; d += dur[b.j]; }
  if (d) garder(chercher(borne(e / d, 0.5, 1.9)));
  /* Les morceaux d'une même phrase ensemble */
  const r = [];
  let p = null;
  for (const b of m.m) {
    const s = S[b.j], bout = [s[0], s[1], b.de, b.fin];
    if (!p || b.retour || (p.fin >= 0 ? type(p.fin) === 2 : b.de >= 0 && dur[b.j - 1] > 0.3)) r.push(p = { a: s[0], b: s[1], de: b.de, fin: b.fin, bouts: [bout] });
    else { p.b = s[1]; p.bouts.push(bout); if (b.de >= 0) { if (p.de < 0) p.de = b.de; p.fin = b.fin; } }
  }
  /* Un petit bruit en plus se range avec sa voisine la plus proche */
  for (let i = 0; i < r.length && r.length > 1; i++) {
    const t = r[i], av = r[i - 1], ap = r[i + 1];
    if (t.de >= 0 || t.b - t.a > 50) continue;
    if (av && (!ap || t.a - av.b <= ap.a - t.b)) { av.b = t.b; av.bouts.push(...t.bouts); } else { ap.a = t.a; ap.bouts.unshift(...t.bouts); }
    r.splice(i--, 1);
  }
  /* Une longue phrase se coupe à ses virgules */
  const couper = p => {
    if (p.b - p.a < 600) return [p];
    let k = -1, x = 0;
    p.bouts.forEach((b, i) => {
      if (!i) return;
      const g = (b[0] - p.bouts[i - 1][1]) / 100, t = p.bouts[i - 1][3] < 0 ? 0 : type(p.bouts[i - 1][3]), l = Math.min(b[0] - p.a, p.b - b[0]) / 100;
      const y = l < 1.8 || g < 0.12 ? 0 : (t === 1 ? 1 : g > 0.35 ? 0.4 : 0) * (0.5 + Math.min(g, 0.8)) * Math.min(1, l * 200 / (p.b - p.a));
      if (y > x) { x = y; k = i; }
    });
    if (k < 0) return [p];
    const moitie = l => { const t = l.filter(b => b[2] >= 0); return { a: l[0][0], b: l.at(-1)[1], de: t.length ? t[0][2] : -1, fin: t.length ? t.at(-1)[3] : -1, bouts: l }; };
    return [...couper(moitie(p.bouts.slice(0, k))), ...couper(moitie(p.bouts.slice(k)))];
  };
  return { phrases: r.flatMap(couper), doute: (m.c - 1.5) / n };
}
