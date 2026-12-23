/* Capteur : récupère le son brut, sans perte, par petits blocs mono */
class Capteur extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bloc = new Float32Array(1024);
    this.n = 0;
    this.actif = true;
    this.port.onmessage = () => { this.actif = false; };
  }
  process(entrees) {
    const [g, d] = entrees[0];
    for (let i = 0; i < 128; i++) {
      this.bloc[this.n++] = g ? (d ? (g[i] + d[i]) * 0.5 : g[i]) : 0;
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
