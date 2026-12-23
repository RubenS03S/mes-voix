/* Capteur : récupère le son brut, sans perte, par petits blocs mono */
class Capteur extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bloc = new Float32Array(1024);
    this.n = 0;
    this.eg = this.ed = this.juge = 0;
    this.droite = false;
    this.actif = true;
    this.port.onmessage = () => { this.actif = false; };
  }
  process(entrees) {
    const [g, d] = entrees[0];
    if (d && this.juge < 100) {            // deux capsules : on garde la plus forte, les mélanger creuserait la voix
      for (let i = 0; i < 128; i++) { this.eg += g[i] * g[i]; this.ed += d[i] * d[i]; }
      this.juge++; this.droite = this.ed > this.eg * 4;
    }
    for (let i = 0; i < 128; i++) {
      this.bloc[this.n++] = (this.droite ? d : g)?.[i] ?? 0;
      if (this.n === 1024) {
        this.port.postMessage(this.bloc, [this.bloc.buffer]);
        this.bloc = new Float32Array(1024);
        this.n = 0;
      }
    }
    return this.actif;
  }
}
registerProcessor('capteur', Capteur);
