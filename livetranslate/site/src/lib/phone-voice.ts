/**
 * VOZ DO CELULAR (17/12/2026) — o próprio aparelho do ouvinte lê a legenda em voz alta
 * (speechSynthesis do navegador), sem voz de IA e sem custo de áudio.
 *
 * Cuidados que o navegador exige:
 *  - iPhone só fala se a PRIMEIRA fala nascer de um toque → `destravar()` roda dentro do clique;
 *  - o Chrome corta falas longas (~15 s) → pedaços curtos, um por vez;
 *  - `onend` às vezes não vem → relógio de segurança por pedaço;
 *  - com a tela apagada o celular para de falar (limite do aparelho) → a tela fica acesa (wake lock).
 */
const MAX_PEDACO = 180;
/** Nomes que os aparelhos usam para os nossos códigos, em ordem de preferência. */
const ALIAS: Record<string, string[]> = {
  'pt-BR': ['pt-br', 'pt'], 'zh-Hans': ['zh-cn', 'cmn-hans-cn', 'zh-hans', 'cmn-cn'], 'fil': ['fil-ph', 'fil', 'tl-ph', 'tl'],
  'es': ['es-us', 'es-mx', 'es-419', 'es'], 'en': ['en-us', 'en'], 'ar': ['ar-sa', 'ar'],
};
const BCP47: Record<string, string> = {
  'en': 'en-US', 'es': 'es-US', 'pt-BR': 'pt-BR', 'fr': 'fr-FR', 'de': 'de-DE', 'it': 'it-IT', 'nl': 'nl-NL', 'zh-Hans': 'zh-CN',
  'ko': 'ko-KR', 'ja': 'ja-JP', 'ru': 'ru-RU', 'uk': 'uk-UA', 'ar': 'ar-SA', 'hi': 'hi-IN', 'vi': 'vi-VN', 'fil': 'fil-PH',
};
const norma = (s: string) => s.replace(/_/g, '-').toLowerCase();

/** Melhor voz instalada para o idioma (as "natural/premium/enhanced" primeiro); null se não houver. */
export function escolherVoz(vozes: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  const boa = (v: SpeechSynthesisVoice) =>
    (/natural|premium|enhanced|neural|siri|online/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0) + (v.default ? 1 : 0)
    - (/compact|eloquence|espeak/i.test(v.name + v.voiceURI) ? 3 : 0);
  for (const a of ALIAS[lang] ?? [norma(lang)]) {
    const c = vozes.filter(v => norma(v.lang) === a || (!a.includes('-') && norma(v.lang).startsWith(a + '-')));
    if (c.length) return c.sort((x, y) => boa(y) - boa(x))[0];
  }
  return null;
}

/** Divide em pedaços que o navegador fala sem cortar, de preferência na pontuação. */
export function pedacos(texto: string, max = MAX_PEDACO): string[] {
  const out: string[] = [];
  let resto = texto.trim();
  while (resto.length > max) {
    const janela = resto.slice(0, max);
    let c = Math.max(...['. ', '! ', '? ', '; ', ', ', '。', '，', '、', '؟ ', '، '].map(p => { const i = janela.lastIndexOf(p); return i < 0 ? -1 : i + p.length; }));
    if (c < max / 3) c = janela.lastIndexOf(' ') + 1;
    if (c <= 0) c = max;
    out.push(resto.slice(0, c).trim());
    resto = resto.slice(c).trim();
  }
  if (resto) out.push(resto);
  return out;
}

export class PhoneVoice {
  private fila: string[] = [];
  private atual: SpeechSynthesisUtterance | null = null;   // referência viva: o Chrome recolhe a fala e o onend some
  private guarda = 0;
  private pausada = false;
  private falhas = 0;

  constructor(private lang: string, private ev: { onPrecisaToque?: (v: boolean) => void; onSemVoz?: (v: boolean) => void } = {}) {}

  private get synth(): SpeechSynthesis | null { return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null; }

  /** Chamar DENTRO do toque, antes de qualquer await. */
  static destravar() {
    const s = window.speechSynthesis;
    if (!s) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    s.resume();
    s.speak(u);
  }

  /** Confere se o aparelho tem voz no idioma (a lista chega atrasada no Chrome). */
  async verificar() {
    const s = this.synth;
    if (!s) { this.ev.onSemVoz?.(true); return; }
    for (let i = 0; i < 15 && !s.getVoices().length; i++) await new Promise(r => setTimeout(r, 200));
    const vozes = s.getVoices();
    // lista vazia = aparelho que não informa as vozes: tenta falar assim mesmo
    this.ev.onSemVoz?.(vozes.length > 0 && !escolherVoz(vozes, this.lang));
  }

  falar(texto: string) {
    if (this.pausada || !this.synth) return;
    this.fila.push(...pedacos(texto));
    // ficou para trás (a voz do aparelho é mais lenta que o pastor): pula para o presente;
    // o trecho pulado continua na legenda
    if (this.fila.length > 6) this.fila.splice(0, this.fila.length - 4);
    this.proximo();
  }

  private proximo() {
    const s = this.synth;
    if (!s || this.atual || this.pausada) return;
    const texto = this.fila.shift();
    if (!texto) return;
    const vozes = s.getVoices();
    const voz = escolherVoz(vozes, this.lang);
    if (vozes.length && !voz) { this.fila = []; return; }   // sem voz no idioma: só legenda (nunca ler com sotaque de outra língua)
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = voz?.lang ? voz.lang.replace('_', '-') : (BCP47[this.lang] ?? this.lang);
    if (voz) u.voice = voz;
    u.rate = this.fila.length >= 3 ? 1.35 : this.fila.length >= 1 ? 1.2 : 1.05;   // acelera para alcançar
    let acabou = false;
    const fim = (ok: boolean) => {
      if (acabou || this.atual !== u) return;
      acabou = true;
      clearTimeout(this.guarda);
      this.atual = null;
      if (!ok && ++this.falhas >= 2) { this.ev.onPrecisaToque?.(true); this.falhas = 0; }
      this.proximo();
    };
    u.onstart = () => {
      this.falhas = 0;
      this.ev.onPrecisaToque?.(false);
      clearTimeout(this.guarda);
      this.guarda = window.setTimeout(() => { s.cancel(); fim(true); }, 6000 + texto.length * 220);
    };
    u.onend = () => fim(true);
    u.onerror = e => {
      // política do navegador: precisa de um toque
      if (e.error === 'not-allowed') { this.ev.onPrecisaToque?.(true); this.falhas = 0; }
      fim(e.error === 'interrupted' || e.error === 'canceled' || e.error === 'not-allowed');
    };
    this.atual = u;
    // não começou em 4 s = navegador segurou a fala
    this.guarda = window.setTimeout(() => { s.cancel(); fim(false); }, 4000);
    s.speak(u);
  }

  pausar(v: boolean) {
    this.pausada = v;
    if (v) this.calar();
    else PhoneVoice.destravar();   // sempre vem de um toque
  }

  calar() {
    this.fila = [];
    this.atual = null;
    clearTimeout(this.guarda);
    this.synth?.cancel();
  }
}
