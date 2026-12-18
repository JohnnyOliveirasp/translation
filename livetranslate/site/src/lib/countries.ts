// Países oferecidos no cadastro (0009: o país decide a moeda — BR paga em BRL, o resto em USD).
// Nomes vêm do próprio navegador (Intl.DisplayNames) no idioma do site: nada de dicionário.
export const COUNTRY_CODES = [
  'US', 'BR', 'CA', 'MX', 'GT', 'HN', 'SV', 'NI', 'CR', 'PA', 'DO', 'PR', 'CU',
  'CO', 'VE', 'EC', 'PE', 'BO', 'CL', 'AR', 'PY', 'UY',
  'PT', 'ES', 'GB', 'IE', 'FR', 'DE', 'IT', 'NL', 'BE', 'CH',
  'AO', 'MZ', 'CV', 'ZA', 'NG', 'GH', 'KE',
  'AU', 'NZ', 'JP', 'KR', 'PH', 'IN', 'AE', 'IL',
] as const;

export function countryName(code: string, loc: string): string {
  try { return new Intl.DisplayNames([loc], { type: 'region' }).of(code) ?? code; } catch { return code; }
}

/** Lista ordenada pelo nome no idioma do site. */
export function countryOptions(loc: string): { code: string; name: string }[] {
  return COUNTRY_CODES.map(code => ({ code, name: countryName(code, loc) }))
    .sort((a, b) => a.name.localeCompare(b.name, loc));
}

// País sugerido no cadastro: pelo FUSO do aparelho (18/12 — antes era pelo idioma e brasileiro nos EUA virava BR,
// o que decide a moeda da cobrança). Fuso desconhecido → cai no idioma, como antes. A pessoa sempre pode trocar.
const FUSOS_US = /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Juneau|Sitka|Nome|Adak|Metlakatla|Yakutat|Boise|Detroit|Menominee|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)|Pacific\/Honolulu)$/;
const FUSO_PAIS: Record<string, string> = { 'America/Mexico_City': 'MX', 'America/Tijuana': 'MX', 'America/Monterrey': 'MX', 'America/Cancun': 'MX', 'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'Europe/Lisbon': 'PT', 'Europe/London': 'GB', 'Europe/Madrid': 'ES', 'America/Argentina/Buenos_Aires': 'AR', 'America/Bogota': 'CO', 'America/Santiago': 'CL', 'America/Lima': 'PE' };
export const defaultCountry = (lang: string) => {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* sem fuso */ }
  if (/^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Boa_Vista|Rio_Branco|Araguaina|Maceio|Santarem|Noronha|Eirunepe)$/.test(tz)) return 'BR';
  if (FUSOS_US.test(tz)) return 'US';
  if (FUSO_PAIS[tz]) return FUSO_PAIS[tz];
  return lang === 'pt' ? 'BR' : lang === 'es' ? 'MX' : 'US';
};
