// DEPOIMENTOS EM VÍDEO — página /testimonials (22/09/2026, pedido do Johnny):
// SÓ vídeos reais de quem usa o produto. Nada de amostra aqui.
//
// Os arquivos de vídeo NÃO ficam no git (pesam): sobem direto para o servidor em
//   /mnt/volume/livetranslate/site/assets/testimonials/<id>.mp4  (+ <id>.jpg como capa)
// O deploy do site (tar por cima) não apaga o que já está lá. Alternativa: `youtube: 'ID'`.
//
// Para adicionar um vídeo: um objeto abaixo + scp do .mp4 e .jpg + push (a Action publica).
import type { Txt } from './testimonials';

export type VideoTestimonial = {
  id: string;                 // slug: vira o nome do arquivo (assets/testimonials/<id>.mp4 / .jpg)
  name: string;               // quem fala
  role: Txt;                  // cargo, por idioma do site
  org: string;                // igreja · cidade
  spoken: 'en' | 'es' | 'pt'; // idioma falado no vídeo (mostra a bandeirinha/etiqueta)
  langs?: string[];           // idiomas que a igreja traduz (rótulos livres)
  quote?: Txt;                // uma frase do vídeo, opcional
  youtube?: string;           // se hospedado no YouTube, o ID (ex.: 'dQw4w9WgXcQ'); senão usa o .mp4 local
  portrait?: boolean;         // vídeo em pé (celular): o card fica 9:16 em vez de 16:9
  date?: string;              // 'AAAA-MM-DD'
};

export const GOOGLE_REVIEW_URL = '';   // link "Escreva uma avaliação" do Perfil da Empresa no Google — o botão aparece quando preenchido

export const VIDEO_TESTIMONIALS: VideoTestimonial[] = [
  // 16/12/2026 — pastor titular da Redeem (vertical, 1min15). Arquivos em assets/testimonials/chris-ogden.{mp4,jpg}.
  {
    id: 'chris-ogden', name: 'Pastor Chris Ogden',
    role: { en: 'Lead Pastor', es: 'Pastor principal', pt: 'Pastor titular' },
    org: 'Redeem Community Church · Winter Garden, FL', spoken: 'en', langs: ['15 languages'], portrait: true, date: '2026-12-16',
    quote: {
      en: 'We have the most important message in the history of the world, and we want everyone to hear that good news. I could not recommend it more.',
      es: 'Tenemos el mensaje más importante de la historia del mundo y queremos que todos escuchen esa buena noticia. No podría recomendarlo más.',
      pt: 'Temos a mensagem mais importante da história do mundo, e queremos que todos ouçam essa boa notícia. Não poderia recomendar mais.',
    },
  },
  // 10/12/2026 — Winston (Redeem), mesmo depoimento em inglês e em português. Ele trabalha com interpretação.
  {
    id: 'winston-en', name: 'Winston',
    role: { en: 'Interpreter', es: 'Intérprete', pt: 'Intérprete' },
    org: 'Redeem Community Church · Winter Garden, FL', spoken: 'en', langs: ['Português', 'Español', 'हिन्दी', '한국어', '中文'], portrait: true, date: '2026-12-10',
    quote: {
      en: 'Not only is it an AI interpretation app — it understands the rhythms of the service: it pauses when there’s a song and comes back when somebody is speaking again.',
      es: 'No es solo una app de interpretación con IA: entiende el ritmo del culto, hace una pausa cuando hay una canción y vuelve cuando alguien habla otra vez.',
      pt: 'Não é só um app de interpretação com IA: ele entende o ritmo do culto, pausa quando tem música e volta quando alguém fala de novo.',
    },
  },
  {
    id: 'winston-pt', name: 'Winston',
    role: { en: 'Interpreter', es: 'Intérprete', pt: 'Intérprete' },
    org: 'Redeem Community Church · Winter Garden, FL', spoken: 'pt', langs: ['Português', 'Español', 'हिन्दी', '한국어'], portrait: true, date: '2026-12-10',
    quote: {
      en: 'The experience has been great in terms of interpretation accuracy — and I work with this too. Great product, your church will love it.',
      es: 'La experiencia ha sido excelente en precisión de interpretación, y yo también trabajo con esto. Gran producto, a su iglesia le va a gustar mucho.',
      pt: 'A experiência tem sido ótima em termos de precisão de interpretação, e eu trabalho com isso também. Ótimo produto, a sua igreja vai gostar bastante.',
    },
  },
  // 1º depoimento real (gravado 22/09/2026, 1min28, vertical). O Johnny vai subir no YouTube:
  // Publicado no canal do site como Short.
  {
    id: 'marcus-livoni', name: 'Pastor Marcus Livoni',
    role: { en: 'Pastor', es: 'Pastor', pt: 'Pastor' },
    org: 'Ministério Celebrando a Recuperação (Celebrate Recovery) · Orlando, FL', spoken: 'pt', langs: ['Português'], portrait: true, date: '2026-09-22',
    quote: {
      en: 'Two taps and you are already hearing the service in Portuguese — and reading it too. For us it was a fundamental tool.',
      es: 'Dos toques y ya estás escuchando el culto en portugués, y leyéndolo también. Para nosotros fue una herramienta fundamental.',
      pt: 'Dois cliques e você já começa a ouvir o culto em português, e ler também. Para a gente foi uma ferramenta fundamental.',
    },
    youtube: 'DUv5XURmJGs',   // https://www.youtube.com/shorts/DUv5XURmJGs (22/09/2026)
  },
];
