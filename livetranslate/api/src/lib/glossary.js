// Glossário da igreja (0018) → instrução da sessão de tradução ao vivo.
// Teste de 16/12 (scratchpad gloss/): o gemini-3.5-live-translate-preview ACEITA systemInstruction
// junto com translationConfig — com a lista, "Redim" virou "Redeem Community Church" e "célula"
// virou "small group", em inglês e em espanhol, também na transcrição do orador (base do PDF).

const MAX_ITENS = 100;
const MAX_TERMO = 80;
const MAX_NOTA = 160;

const limpar = (s, max) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);

/** Lista vinda do banco (qualquer formato) → [{ term, note }] válida. */
export function normalizarGlossario(bruto) {
  if (!Array.isArray(bruto)) return [];
  const vistos = new Set();
  const out = [];
  for (const item of bruto) {
    const term = limpar(item?.term, MAX_TERMO);
    if (!term) continue;
    const k = term.toLowerCase();
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ term, note: limpar(item?.note, MAX_NOTA) });
    if (out.length >= MAX_ITENS) break;
  }
  return out;
}

/** Texto da systemInstruction. null = sem glossário (a sessão abre como sempre abriu). */
export function instrucaoDoGlossario(bruto) {
  const lista = normalizarGlossario(bruto);
  if (!lista.length) return null;
  const linhas = lista.map(({ term, note }) => `- ${term}${note ? ` (${note})` : ''}`);
  return [
    'Church glossary. These are names and terms used in this church.',
    'Write and pronounce names of people, places, the church and ministries exactly as listed — never translate or respell them.',
    'When a line says how to translate a term into a language, use that translation for that language.',
    ...linhas,
  ].join('\n');
}
