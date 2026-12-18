// Corta a fala do orador em trechos de ~3 a 12 s, sempre numa pausa (17/12/2026).
//
// Trecho curto = legenda e voz rápidas; cortar numa pausa = frase inteira para traduzir. Quanto mais longo
// o trecho já está, menor a pausa aceita. Medido em 12 min do sermão de 25/10: mediana 4,4 s, 90% até 8,4 s.
//
// Recebe PCM16 mono 16 kHz em quadros inteiros de 20 ms e chama, na ordem: inicio(), audio(buffer), fim().
// Silêncio não é enviado (não custa), e o começo leva 300 ms de antes para não comer a primeira sílaba.

const QUADRO = 640;            // 20 ms em bytes
const PRE_ROLL = 15;           // quadros guardados antes da fala (300 ms)
const JANELA = 500;            // quadros para medir o volume da fala (10 s)

/** Pausa mínima (ms) para fechar um trecho que já dura `dur` ms. */
const pausaPara = dur => (dur < 1500 ? 900 : dur < 3500 ? 600 : dur < 6000 ? 320 : dur < 9000 ? 180 : dur < 12000 ? 80 : 20);
const LIMITE = 14000;          // sem pausa nenhuma: corta no quadro mais baixo que aparecer

export class CortadorPorPausa {
  constructor({ inicio, audio, fim }) {
    Object.assign(this, { inicio, audio, fim });
    this.niveis = [];
    this.antes = [];
    this.falando = false;
    this.dur = 0; this.silencio = 0; this.voz = 0;
    this.limiar = 150; this.n = 0;
  }

  medir(q) {
    let s = 0;
    for (let j = 0; j + 1 < q.length; j += 4) { const v = q.readInt16LE(j); s += v * v; }
    const rms = Math.sqrt(s / (q.length / 4));
    this.niveis.push(rms);
    if (this.niveis.length > JANELA) this.niveis.shift();
    if (++this.n % 25 === 0) {
      // fala alta (percentil 90) × chão de ruído (percentil 10): o limiar fica perto do chão
      const o = [...this.niveis].sort((a, b) => a - b);
      const alto = o[Math.floor(o.length * 0.9)], chao = o[Math.floor(o.length * 0.1)];
      this.limiar = Math.max(60, Math.min(chao * 2.5, alto * 0.3), alto * 0.06);
    }
    return rms;
  }

  bloco(pcm) {
    let lote = [];
    const despejar = () => { if (lote.length) this.audio(Buffer.concat(lote)); lote = []; };
    for (let i = 0; i + QUADRO <= pcm.length; i += QUADRO) {
      const q = pcm.subarray(i, i + QUADRO);
      const temVoz = this.medir(q) > this.limiar;
      if (!this.falando) {
        this.antes.push(q);
        if (this.antes.length > PRE_ROLL) this.antes.shift();
        this.voz = temVoz ? this.voz + 1 : 0;
        if (this.voz >= 2) {   // 40 ms seguidos: um estalo não abre trecho
          this.falando = true; this.silencio = 0; this.dur = this.antes.length * 20;
          this.inicio();
          lote = this.antes; this.antes = [];
        }
        continue;
      }
      lote.push(q);
      this.dur += 20;
      this.silencio = temVoz ? 0 : this.silencio + 20;
      if (this.silencio >= pausaPara(this.dur) || this.dur >= LIMITE) {
        despejar();
        this.fim();
        this.falando = false; this.voz = 0;
        this.antes = [];
      }
    }
    despejar();
  }

  terminar() { if (this.falando) { this.falando = false; this.fim(); } this.antes = []; this.voz = 0; }
}
