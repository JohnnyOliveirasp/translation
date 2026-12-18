# Concorrentes, recursos que faltam e escada de preços — 16/12/2026

*Atualiza `pesquisa-concorrentes-2026-08-25.md` (global) e `pesquisa-concorrentes-brasil-2026-09-22.md` (Brasil). Não repete o que já está lá; mostra o que mudou, o que falta no produto e uma proposta de preços com conta de custo.*
*Todas as páginas foram consultadas em **16/12/2026**. Legenda: **[oficial]** = página do próprio fornecedor; **[terceiros]** = blog, review ou agregador (pode estar desatualizado); **[não verificado]** = não deu para confirmar.*

---

## 0. Resumo em 1 minuto

1. **O nicho continua lotando.** O guia da ChurchTechToday (23/11/2026) já lista **37 ferramentas** de tradução para igreja. Novas em 2026: Livefy (lançada em jul/2026), LiveTransVoice (abr/2026), Speakfire, CaptionKit, Selah Translate, SermonLM, VoxLive.
2. **Os preços de entrada caíram.** A Hope cobra US$ 39,99 por 10 h com até 5 idiomas. A Breeze cobra £ 11 por semana com idiomas ilimitados. A Kaleo começa em US$ 24 [terceiros]. Na outra ponta, a LiveTranslator.pro **subiu** (o Pro foi de US$ 89 para US$ 189) e a Palabra cobra US$ 60 por mês por 3 h.
3. **As big techs avançaram.** O Google Meet passou a ter tradução de voz em 63 idiomas e trocou o modelo para o **Gemini 4 Live Translate** (03/12/2026), mas **não funciona em transmissão ao vivo**. O Teams tem o "Interpreter agent", com 20 h por usuário por mês dentro da licença Copilot. Nenhum dos dois serve para o culto presencial com QR.
4. **O recurso que mais nos falta é a legenda no telão / OBS / ProPresenter.** 7 ou mais concorrentes têm. Logo atrás vem o **glossário** (8 ou mais têm), e o nosso FAQ **já promete glossário, que não existe no código**.
5. **Alerta de preço no Brasil:** o dólar foi de R$ 5,16 (set) para **~R$ 5,69** (PTAX de 04/12). Com isso, os planos em reais **ficam no zero a zero ou dão prejuízo quando a igreja usa o teto inteiro**: o Starter R$ 249 (12 h) fica em ~2% no teto e -14% com a tolerância; o Growth R$ 499 (30 h) fica em -13% no teto. É preciso ajustar o teto em reais ou o preço (seção 5).
6. **Inconsistência no nosso site:** a landing diz "Unlimited Sundays", "no hourly billing" e "fair use up to 30 hours". O teto real do Starter é **12 horas-idioma**, o que dá cerca de 6 cultos de 1 h em 2 idiomas. É preciso corrigir o texto (seção 6).

---

## 1. O que temos hoje (conferido nos arquivos)

| Item | Situação | Onde conferi |
|---|---|---|
| Voz traduzida + legenda no celular, via QR, sem app e sem conta | Sim | landing `dictionary.ts`, `Listen.tsx` |
| Worship Sense (pausa sozinho no louvor) | Sim | `site/src/lib/worship-sense.ts` |
| PDF do sermão por idioma, por e-mail, com alfabetos variados | Sim | `api/src/lib/sermon-pdf.js`, `pdf-chromium.js` |
| Resumo / perguntas para pequenos grupos no PDF | **Não** (planejado em PLANEJAMENTO §5, não implementado; nada no `sermon-pdf.js`) | grep |
| Glossário de nomes e termos | **Não existe no código**, mas o FAQ (`faq.a2`) promete | grep `gloss` só acha docs e dicionário |
| Telão / OBS | **Não há página** (o PLANEJAMENTO §6 diz "pronto na gaveta", mas não existe rota em `site/src/pages`) | glob |
| Multi-igreja, convite de operadores, logo, modo privado, contagem de ouvintes, trial sem cartão, Stripe US + BR, teto de horas-idioma + pacote extra | Sim | HANDOFF §22–24 |
| Planos | Starter US$ 69,90 / R$ 249 (12 h-idioma); Growth US$ 119 / R$ 499 (30 h-idioma); Congregation sem teto / sob consulta; tolerância de +20%; pacote de 10 h por US$ 39 / R$ 199, válido 3 meses | HANDOFF §24 e `Pricing.tsx` |

---

## 2. Preços dos concorrentes (atualizado em 16/12/2026)

> Atenção ao comparar. Uns contam **hora de culto** (todos os idiomas juntos), outros contam **hora por idioma** (como nós). 1 h de culto em 3 idiomas = 1 h para Sunflower, OneAccord, Hope e MyOpenDoor, mas = 3 h para Glossa, Aurelo, os créditos da Hope, Church Translation e nós.

### 2.1 Nativos de igreja (concorrência direta)

| Produto | Planos e preço | Horas / idiomas / ouvintes | Fonte |
|---|---|---|---|
| **Hope Translator** (EUA) | Free US$ 0 (30 min); Stream Starter **US$ 19,99/mês** (US$ 167/ano); Growth 10 h **US$ 39,99** (US$ 335/ano); Growth 20 h US$ 69,99; Growth 40 h US$ 129,99; Scale US$ 99,99; Enterprise US$ 499,99 (50 h). 30% de desconto no anual | Starter 5 h, até 2 idiomas, **até 10 ouvintes de voz**; Growth 10 h, até 5 idiomas, 50 ouvintes de voz; Scale 5 h, idiomas ilimitados, 100 ouvintes de voz. Excedente: **US$ 0,05 por minuto por idioma (US$ 3/h-idioma)**. Legenda no celular, **OBS e ProPresenter em todos os planos**, multi-sala | [oficial] https://hopetranslator.com/pricing |
| **Breeze Translate** (UK) | Basic **£ 6/semana** (1 culto de domingo); Abundant Sundays **£ 11/semana** (todos os cultos de domingo, idiomas ilimitados); Abundant All Week £ 15/semana; Captioning £ 2/semana; conta grátis sem prazo | ~200 idiomas; Natal e Páscoa incluídos; sem contrato. **Mudou desde set** (era US$ 8/15/20 por semana) | [oficial] https://www.breezetranslate.com/pricing |
| **Voco** (UK) | Starter ≈ US$ 8/sem (≈ US$ 296/ano); Church ≈ US$ 16/sem (≈ US$ 593/ano); Pro ≈ US$ 29/sem (≈ US$ 1.092/ano); 20% de desconto no anual; trial de 7 dias | Starter ~90 min/semana; Church ~5 h/semana, OBS e ProPresenter, 3 usuários; Pro ilimitado, API para Stream Deck, PDF do transcript. Ouvintes ilimitados | [oficial] https://voco.church/pricing |
| **MyOpenDoor Translate** | Try US$ 19,99 (2 h, 1 idioma, 50 ouvintes); Starter **US$ 59** (US$ 49 no anual; 4 h; 1 idioma; 100 ouvintes; excedente US$ 15/h); Church **US$ 179** (US$ 149 no anual; 6 h; 3 idiomas; excedente US$ 25/h); Congregation **US$ 469** (20 h; 5 idiomas; excedente US$ 40/h); Multi-Site US$ 1.299 (60 h; 7 idiomas). Anual = 2 meses grátis + 15% de horas a mais. 15% de desconto para nonprofit. **Clonagem de voz é add-on pago** | Sem taxa de setup | [oficial] https://myopendoortranslate.com/pricing |
| **OneAccord** | **A partir de US$ 150/mês por 5 h** (≈ 1 culto/semana); mais horas, idiomas e campi sob cotação; sem setup | 60+ idiomas; ProPresenter, OBS (lower third), **modo moderação** (revisa o texto antes de traduzir), multi-campus simultâneo, URL com a marca da igreja, API para Bitfocus Companion / Stream Deck, transcript para baixar; "200+ igrejas". Excedente de US$ 28/h [terceiros, concorrente] | [oficial] https://www.oneaccord.com/ |
| **Sunflower AI** | Basic **US$ 90/mês** (7,5 h, 5 idiomas, h extra US$ 40); Pro **US$ 200/mês** (30 h, 10 idiomas); 1 mês grátis sem cartão | 83 idiomas; legenda sobre ProPresenter / Proclaim / PowerPoint; upload de roteiro e vocabulário; traduz também as músicas | [terceiros] https://www.vozo.ai/blogs/sermon-translation-software (set/2026). Site oficial não encontrado |
| **Palabra.ai** | Starter **US$ 60/mês** (US$ 45 no anual), 3 h; Pro **US$ 200** (US$ 150 no anual), 10 h; Team **US$ 1.000** (US$ 500 no anual), 50 h; Business e Eventos sob consulta; **API speech-to-speech US$ 0,04/min** | 60+ idiomas; **clonagem da voz do pastor** e **isolamento de música** desde o Starter; glossário; YouTube Live / OBS / vMix como entrada; ouvintes ilimitados nos planos de evento | [oficial] https://palabra.ai/industries/church e https://palabra.ai/pricing |
| **Glossa** | Pré-pago **US$ 5/h por idioma**; mensal a partir de **US$ 99 (25 h)**, US$ 299 (100 h), US$ 499 (250 h); trial de ~4 h | **App nativo**; voz clonada do orador; "música e silêncio não contam"; ProPresenter por iframe | [terceiros] https://learnofchrist.com/resources/glossa e App Store https://apps.apple.com/us/app/id6759844333 |
| **LiveTranslator.pro** (nome parecido com o nosso) | Basic **US$ 99** (300 min, 1 idioma); Pro **US$ 189** (700 min, até 3 idiomas); Enterprise **US$ 299** (1.500 min, até 4 idiomas). **Subiu** (o Pro era US$ 89) | Ouvintes ilimitados | [oficial] https://livetranslator.pro/pricing |
| **Kaleo** | Starter US$ 24 (5 h, 2 idiomas, h extra US$ 2); Pro US$ 49 (10 h, 4 idiomas, h extra US$ 3); Unlimited US$ 149 | 150+ idiomas; trial de 4 h | [terceiros] https://learnofchrist.com/resources/kaleo-ai (ago/2026). Site oficial fora do ar (erro 522) |
| **Aurelo** (DE) | Free 2 h/mês; €49 (10 h), €89 (20 h), €199 (50 h) [preços de ago/2026, **não reconfirmados**] | App desktop; OBS, vMix, ProPresenter, Stream Deck; traduz letra cantada; funciona com receptores existentes | [terceiros] https://churchtechtoday.com/live-translation-for-churches/ (página de preços dá 404) |
| **Church Translation** (churchtranslation.org) | Por uso: **US$ 0,01 por 150 caracteres por idioma** (≈ US$ 3,33 por culto de 1 h por idioma); 50 mil caracteres grátis | Ouvintes ilimitados; app iOS / Android opcional; **Keyword Booster** (glossário); revisar e corrigir o transcript; **desliga sozinho o idioma sem ouvinte** (economia) | [oficial] https://churchtranslation.featurebase.app/help/articles/9341805-pricing-and-whats-included |
| **Maestra** | Live Premium US$ 79/mês (180 min de tradução por idioma); Business US$ 159 (360 min/idioma ou 180 min de dublagem); Business Plus US$ 359; **Eventos a partir de US$ 799/dia (5 idiomas)**; Organizations US$ 449/mês | Clonagem de voz; glossário; QR | [oficial] https://maestra.ai/pricing |
| **Wordly** | Pacotes anuais: Starter 10 h, Pro 25 h, Pro+ 50 h, Corporate 100 h, Corporate+ 250 h, Enterprise 500 h+. **"Cerca de US$ 1.000 por 10 h"** (≈ US$ 100/h); 10–30% de desconto por volume; **+10% para nonprofit** do Pro em diante; contrato de 12 meses | Glossário e blocklist em todos; transcript; resumos; voice transcripts; Zoom / Teams / Meet / WebEx; legenda em telão; add-ons (Caption Bridge, Video Captions…). Igreja: Start 10 h/mês, Expand 25 h/mês, Wide Adoption 50 h/mês, sem preço público | [oficial] https://www.wordly.ai/pricing e https://www.wordly.ai/church-translation |
| **spf.io** | Sob cotação (nenhum preço público) | IA + humano; tradução de slides do ProPresenter (mai/2026); modo supervisionado; Keyword Booster + lista "Não traduzir" | [terceiros] Vozo e ChurchTechToday (a página de preços dá 404) |
| **Sermon Live** | US$ 49 (só texto) / US$ 147 (texto + áudio), 10 h, 1 idioma | Replay de vídeo com dublagem e sincronia labial (2026) | [terceiros] https://learnofchrist.com/resources/sermon-live |
| **Livefy** (novo, jul/2026) | Por hora por idioma; plano Church a partir de 10 h/mês; 4 h grátis sem cartão; valores **não encontrados** | Legenda em 109 idiomas, voz em 67; não guarda áudio | [terceiros] https://alternativeto.net/software/livefy/about/ e ChurchTechToday |
| ChurchTranslator.AI | A partir de US$ 39/mês (6 h, 2 idiomas); hora extra US$ 4,50 | — | [terceiros] https://www.softwareadvice.com.au/software/763399/ChurchTranslator-AI |
| VoxLive | Starter US$ 29/mês (20 h, legenda, 50 ouvintes) | Mostra o texto bíblico nos planos maiores | [terceiros] https://voxlive.pages.dev/pricing.html |
| LiveSunday | Captions US$ 49 (10 h); Pro US$ 79 (15 h) | Lower thirds para live; API | [terceiros] https://www.capterra.com/p/10038961/LiveSunday/ |
| Selah Translate, SermonLM, Speakfire, CaptionKit, Linguify, LiveVoice, Streamlingo (a partir de €44) | Preço não encontrado / só trial | SermonLM: "Church Lobby" de replay e sala para intérprete humano. Linguify / LiveVoice: canal de intérprete humano + IA. Selah: <500 ms (alegação) | [terceiros] ChurchTechToday |

### 2.2 Corporativos / eventos

| Produto | Preço | Fonte |
|---|---|---|
| **Interprefy** | Sob cotação. Plano anual de no mínimo 10 h; desconto por faixa; não renova sozinho; hora não usada **não acumula**; debita em blocos de 5 min; taxa de onboarding. Estimativa de terceiros: IA a US$ 10–60/h [não verificado] | [oficial] https://ai.interprefy.com/en/pricing/interprefy-plans.md; [terceiros] https://aitoolsatlas.ai/tools/interprefy/pricing |
| **KUDO** | Nenhum valor publicado. Pay-as-you-go ou plano mensal por horas; anual a partir de 50 h/ano. Licença de igreja por sala (ago/2026) sem valor | [oficial] https://kudoway.com/pricing; [terceiros] https://maestra.ai/blogs/kudo-alternatives |
| **Boostlingo** | Só cotação | [oficial] https://boostlingo.com/pricing/ |
| **AI-Media LEXI Voice** | **US$ 30/h por idioma** + assinatura LEXI (legenda cobrada à parte) | [oficial] https://www.ai-media.tv/our-products/lexi-ai-powered-captioning-tool-kit/lexi-voice/ |
| **Clevercast (Polyglossia)** | AI multilingual a partir de **€ 690/mês** (5 h de IA, 8 idiomas); On-site AI a partir de € 490/mês | [oficial] https://www.clevercast.com/pricing/ |
| **Microsoft Teams – Interpreter agent** | Incluído na licença Microsoft 365 Copilot: **20 h por usuário por mês** de interpretação de voz para voz; reuniões até 1.000 pessoas. Valor da licença Copilot não conferido | [oficial] https://learn.microsoft.com/en-us/microsoftteams/interpreter-agent-teams |
| **Google Meet – tradução de voz** | Incluído no Workspace Business Standard/Plus, Enterprise e Google AI Pro/Ultra. 63 idiomas; **Gemini 4 Live Translate desde 03/12/2026**; 90 min por reunião nos planos base. **Não funciona em transmissão ao vivo** | [oficial] https://workspaceupdates.googleblog.com/2026/10/real-time-speech-translation-in-google-Meet-expands-to-63-languages-with-automatic-language-detection.html e https://workspaceupdates.googleblog.com/2026/12/faster-more-accurate-real-time-speech-translation-in-Google-Meet-with-Gemini-4-Live-Translate.html |

### 2.3 Ferramentas de "conteúdo do sermão" (não traduzem, mas cobram pelo que poderíamos incluir)

- **Pulpit AI** (Subsplash): transforma o sermão em resumo, perguntas para pequenos grupos e devocional diário. Plano Basic de ~US$ 39/mês (5 sermões) [terceiros]. Fonte: https://subsplash.com/pulpit-ai
- **Pastors.ai**: US$ 30/mês (5 sermões); devocional de 5 dias, perguntas para grupos, legendas para redes sociais [terceiros]. Fonte: https://www.capterra.com/p/10033548/Pastors-ai/

**Leitura:** igreja americana já paga US$ 30–40 por mês **só** por resumo e perguntas. Nós temos a transcrição e poderíamos incluir isso no PDF quase de graça.

---

## 3. Matriz de recursos

✅ = tem · ➖ = parcial ou add-on · ❌ = não tem / não divulga · ? = não confirmado

| Recurso | **LiveTranslate** | Wordly | OneAccord | Hope | Palabra | Sunflower | MyOpenDoor | Voco | Breeze | Glossa | Aurelo | spf.io | Maestra | Church Transl. | **Nº que têm** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Voz traduzida no celular | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ? | ✅ | ✅ | ✅ | ✅ | ✅ | ? | quase todos |
| Legenda no celular, QR, sem app | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ app | ✅ | ✅ | ✅ | ✅ | todos |
| Ouvintes ilimitados | ✅ | ? | ? | ❌ (10–1000 na voz) | ➖ | ? | ➖ | ✅ | ✅ | ✅ | ✅ | ? | ? | ✅ | — |
| **Pausa automática no louvor** | ✅ **Worship Sense** | ❌ (mute manual) | ❌ | ❌ | ➖ isola música | ❌ (traduz a música) | ❌ | ❌ | ❌ | ➖ "música não conta" | ➖ traduz a letra | ❌ | ❌ | ➖ desliga idioma sem ouvinte | — |
| **Legenda no telão / tela da sala** | ❌ | ✅ | ✅ | ✅ | ? | ✅ | ? | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ? | **10+** |
| **ProPresenter** | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ | ? | ✅ | ? | ✅ iframe | ✅ | ✅ | ? | ? | **7** |
| **OBS / overlay para a live** | ❌ | ✅ | ✅ | ✅ | ✅ (entrada) | ? | ? | ✅ | ? | ? | ✅ | ? | ✅ | ? | **7** |
| **Glossário / vocabulário** | ❌ (FAQ promete!) | ✅ | ➖ "treinado em Bíblia" | ? | ✅ | ✅ | ? | ? | ? | ? | ? | ✅ | ✅ | ✅ | **6–8** |
| Transcript / PDF pós-culto | ✅ PDF por e-mail | ✅ | ✅ | ? | ✅ | ? | ✅ "sermon notes" | ✅ PDF | ? | ? | ? | ✅ | ✅ | ✅ | 8+ |
| **Resumo + perguntas para grupos** | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ➖ notes | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | 1 (+ Pulpit AI e Pastors.ai à parte) |
| **Áudio / vídeo dublado para replay** | ❌ | ✅ voice transcripts | ❌ | ❌ | ➖ dublagem sob cotação | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | 3–4 (+ Sermon Live, SermonLM) |
| **Clonagem da voz do pastor** | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ➖ add-on | ❌ | ❌ | ✅ | ➖ Enterprise | ❌ | ✅ | ❌ | **5** |
| Moderação / correção ao vivo | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ✅ frase a frase | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ➖ depois | 3 |
| **Canal de intérprete humano / voluntário** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | 6+ fora da tabela (Interactio, LiveVoice, Linguify, SermonLM, KUDO, Boostlingo) |
| Multi-campus / várias salas | ➖ Congregation, sob consulta | ✅ | ✅ | ✅ | ✅ | ? | ✅ | ✅ | ✅ | ? | ? | ✅ | ? | ? | 8+ |
| API / Stream Deck / Companion | ❌ | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ | ✅ Pro | ❌ | ❌ | ✅ | ? | ✅ | ❌ | 6 |
| App nativo (opcional) | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ (operador) | ✅ | ✅ | ✅ | 7 |
| Zoom / Teams | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | 4 |
| Plano grátis permanente | ❌ (só trial) | ❌ | ❌ | ✅ 30 min | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ 2 h | ❌ | ✅ | ➖ crédito | 4 |
| Cobra em R$ / suporte em PT | ✅ (único) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | **só nós** |

**Recursos que 3 ou mais concorrentes têm e nós não:** legenda no telão (10+), ProPresenter (7), OBS / overlay (7), glossário (6–8), multi-campus publicado (8+), API / Stream Deck (6), app nativo (7), clonagem de voz (5), canal de intérprete humano (6+), replay dublado (3–4), moderação ao vivo (3).

**Sobre o Worship Sense:** continua sendo **o único que detecta o louvor e pausa sozinho, sem operador**. Mas a concorrência já "fala do assunto": a Palabra isola a música, a Glossa não cobra a música, a Aurelo e a Sunflower traduzem a letra, a Church Translation desliga o idioma sem ouvinte. A LiveTranslator.pro dizia "mute no louvor" em set/2026 (não deu para confirmar se é automático). Não dá mais para dizer "ninguém trata música". O correto é dizer **"o único que pausa sozinho"**.

---

## 4. TOP recursos para construir

Critério: (valor para a igreja × quantos concorrentes têm) ÷ esforço. Esforço: P = pequeno (dias), M = médio (1–3 semanas), G = grande (mês ou mais).

| # | Recurso | O que é, em linguagem simples | Quem tem | Por que a igreja liga | Esforço | Aumenta custo? |
|---|---|---|---|---|---|---|
| **1** | **Legenda no telão + link para OBS / ProPresenter** | Uma página `livetranslate.church/{igreja}/tela` que mostra a legenda grande (1 ou 2 idiomas lado a lado), com fundo transparente. O técnico cola o link no OBS ("browser source") ou numa TV. | Wordly, OneAccord, Hope, Voco, Sunflower, Aurelo, spf.io, Maestra, Glossa, Breeze (10+) | Idoso sem celular lê no telão; quem assiste a live vê a legenda; é o primeiro item que o técnico de som pergunta. Hoje é "o básico" do mercado | **P** (a legenda já existe na página do ouvinte; é outra tela com outro estilo) | **Não**. Reaproveita a tradução que já está aberta. Um idioma no telão sem ninguém no celular abre uma sessão (US$ 3/h) |
| **2** | **Glossário da igreja** | No painel, a igreja cadastra nomes (pastor, igreja, bairro, termos) e como devem sair em cada idioma. Entra nas instruções da IA ao vivo e na limpeza do PDF. | Wordly (o melhor), Palabra, Sunflower, spf.io, Maestra, Church Translation, KUDO, Interprefy | Objeção nº 2 do pastor: "vai errar o meu nome / a Escritura?". **O nosso FAQ já diz que temos**, e hoje isso é uma promessa falsa | **P–M** (tabela + tela + texto na instrução da sessão + substituição no PDF) | Não (alguns tokens a mais) |
| **3** | **Resumo + perguntas para pequenos grupos no PDF** | No fim do PDF do sermão: resumo em 5 linhas, 3 pontos principais, versículos citados e 5 perguntas para célula, em cada idioma. | Wordly (resumos), e Pulpit AI e Pastors.ai cobram **US$ 30–39/mês só por isso** | Pastor e líder de célula usam a semana toda; transforma o PDF em motivo para pagar o Growth; ótimo argumento no Brasil (célula é forte) | **P** (uma chamada a mais de LLM sobre o texto que já temos) | Centavos por culto |
| **4** | **Canal de intérprete humano / voluntário** | A igreja que já tem intérprete voluntário (ex.: espanhol) liga um microfone e esse idioma sai com a voz dele, sem IA. Os outros idiomas continuam na IA. | Interactio, LiveVoice, Linguify, SermonLM, KUDO, Boostlingo, spf.io | Responde "vamos substituir nosso intérprete?" (FAQ 5). Muita igreja brasileira tem voluntário bilíngue. Mantém o "coração" | **M** (outra fonte de áudio na sala LiveKit + tela no celular do intérprete) | **Diminui**: idioma humano não gasta Gemini |
| **5** | **Replay: áudio traduzido do sermão para ouvir depois** | Depois do culto, um MP3 por idioma (a voz da IA que foi ao ar), com link no e-mail do PDF e no painel. Dá para mandar pelo WhatsApp. | Wordly (Voice Transcripts), Sermon Live (vídeo dublado), SermonLM (Church Lobby), Maestra | Quem faltou ouve no carro; igreja manda para família no exterior; vira podcast em espanhol | **P–M** (gravar a faixa de saída que já existe; guardar; **não gravar no modo privado**) | Pouco: armazenamento de ~30 MB por culto por idioma |

**Logo depois (bom, mas não agora):**
- **6. Integração ProPresenter "de verdade"** (traduzir os slides): a spf.io e a Sunflower fazem. O item 1 já cobre 80% do uso. Esforço M–G. O PLANEJAMENTO diz "ProPresenter: NÃO", e mantemos.
- **7. Botões para Stream Deck / Companion** (começar e parar a transmissão): OneAccord, Voco, Aurelo. Esforço P. Agrada ao técnico.
- **8. Desligar sozinho o idioma sem ouvinte**: a Church Translation faz. **É recurso de margem.** Conferir se a nossa ponte já fecha quando o último ouvinte sai (ela abre sob demanda, em `session-manager.request()`). Esforço P.
- **9. Modo moderação** (voluntário corrige antes de traduzir): OneAccord, spf.io, MyOpenDoor. Esforço M. Aumenta o atraso. Baixa prioridade.
- **10. Clonagem da voz do pastor**: Palabra, Glossa, Maestra, MyOpenDoor (add-on), Aurelo. **Esforço G e custo alto** (a API da Palabra cobra US$ 0,04/min, ≈ US$ 2,40/h; a ElevenLabs sai mais caro). Só como **add-on pago**, no plano mais alto, depois.
- **Não fazer agora:** app nativo, Zoom / Teams (Google e Microsoft já dão de graça), Planning Center (ninguém do nicho tem; pouco pedido).

---

## 5. Escada de preços proposta

### 5.1 Premissas de custo (marcar como estimativa)

| Item | Valor usado | Observação |
|---|---|---|
| Gemini Live translate | **US$ 3,00 por hora-idioma** (US$ 0,05/min) | Medido. O Gemini 4 Live Translate saiu no Meet em 03/12/2026; **o preço da API pode mudar** |
| Plano B: OpenAI gpt-realtime-translate | US$ 2,04 por hora-idioma (US$ 0,034/min) | 32% mais barato; qualidade ainda não testada em culto real |
| Horas-idioma por culto | **1,1 h por idioma** (a Redeem gasta 2–2,5 h-idioma por culto com 2 idiomas) | Já considera a economia do Worship Sense |
| Custo fixo (Hetzner US$ 30–60 + Supabase US$ 25 + domínio Supabase US$ 10 + Resend US$ 0–20 + domínio US$ 2) | **~US$ 90/mês no total → US$ 4,50 por igreja, supondo 20 igrejas** | **Estimativa.** Com 5 igrejas seriam US$ 18 cada |
| Stripe EUA | 2,9% + US$ 0,30 por cobrança + **0,7% do Stripe Billing** (assinaturas) | [oficial] https://stripe.com/pricing |
| Stripe Brasil | **3,99% + R$ 0,39** (cartão nacional) + 0,7% Billing; Pix 1,19%; boleto R$ 3,45 | [oficial] https://stripe.com/br/pricing |
| Câmbio | **US$ 1 = R$ 5,70** (PTAX de 04/12/2026: R$ 5,69) | https://brapi.dev/mercado/indicadores/dolar-ptax. Em set era R$ 5,16 |
| Imposto | **Não incluído.** A conta BR é de pessoa física (carnê-leão de até 27,5% sobre o lucro) | Margem abaixo é **bruta** |

**Cenários de uso:**
- **Leve:** 2 cultos × 2 idiomas × 1,1 = **4,4 h-idioma** → US$ 13,20 de IA
- **Típico:** 4 cultos × 2,5 idiomas × 1,1 = **11 h-idioma** → US$ 33
- **Pesado:** 8 cultos (2 por domingo) × 5 idiomas × 1,1 = **44 h-idioma** → US$ 132

### 5.2 Primeiro: os planos de HOJE, com o dólar a R$ 5,70

| Plano atual | Leve | Típico | No teto (100%) | No teto + 20% de tolerância |
|---|---|---|---|---|
| Starter US$ 69,90 (12 h) | 71% | 42% | 38% | ~28% |
| Growth US$ 119 (30 h) | 81% | 65% | 17% | ~2% |
| **Starter R$ 249 (12 h)** = US$ 43,70 | 55% | 9% | **~2%** | **-14%** |
| **Growth R$ 499 (30 h)** = US$ 87,50 | 75% | 52% | **-13%** | **-33%** |
| Pacote US$ 39 / 10 h | — | — | 19% | — |
| **Pacote R$ 199 / 10 h** = US$ 34,90 | — | — | **10%** | — |

**Conclusão:** nos EUA, os preços de hoje se sustentam. **No Brasil, quem usar o teto todo dá prejuízo**, porque o dólar subiu 10% desde setembro e o Gemini é cobrado em dólar. O conserto mais simples, sem mexer no preço da vitrine, é **baixar o teto em reais**. Também dá para usar o Plano B (OpenAI) nas igrejas BR, se a qualidade passar no teste.

### 5.3 Escada proposta

| Degrau | **EUA** mensal / anual | **Brasil** mensal / anual | Horas-idioma incluídas (≈ cultos de 1 h) | Idiomas ao mesmo tempo | O que inclui |
|---|---|---|---|---|---|
| **Teste grátis** (já existe) | US$ 0, 30 dias, sem cartão | R$ 0, 30 dias | limitar a **6 h-idioma** no teste (custo máximo de US$ 18) | 2 | Tudo do Starter |
| **Lite** *(novo)* | **US$ 29,90** / US$ 299 por ano | **R$ 149** / R$ 1.490 por ano | **4 h** (≈ 4 cultos em 1 idioma ou 2 em 2) | 2 | Voz + legenda, Worship Sense, PDF, 1 operador |
| **Starter** | **US$ 69,90** (igual) / US$ 699 | **R$ 249** (igual) / R$ 2.490 | EUA **12 h**; BR **8 h** (≈ 4 cultos em 2 idiomas, ou 7 em 1) | 2 | + legenda no telão / OBS (item 1), glossário (item 2), 3 operadores |
| **Growth** ("mais escolhido") | **US$ 119** (igual) / US$ 1.190 | **R$ 499** (igual) / R$ 4.990 | EUA **30 h**; BR **20 h** | 5 | + resumo e perguntas para células (item 3), replay em áudio (item 5), suporte prioritário no domingo |
| **Ministério** *(novo, com preço público no lugar do "Congregation sob consulta")* | **US$ 249** / US$ 2.490 | **R$ 1.190** / R$ 11.900 | EUA **60 h**; BR **45 h** (cabe o cenário pesado: 2 cultos por domingo em 5 idiomas) | 8 | + multi-campus / 2 cultos ao mesmo tempo, canal de intérprete humano (item 4), marca própria, URL com o nome da igreja |
| **Rede / Enterprise** | sob consulta (referência: **~US$ 4 por h-idioma**, contrato anual, mais de 100 h) | sob consulta (~R$ 25 por h-idioma) | 100 h ou mais | ilimitado | + clonagem de voz como add-on, SLA, onboarding |
| **Evento / Conferência** *(novo, avulso)* | **US$ 299 por dia** (até 40 h-idioma; ex.: 8 h × 5 idiomas); US$ 699 o fim de semana (3 dias) | **R$ 1.490 por dia** (até 30 h-idioma); R$ 3.490 o fim de semana | por evento | 5–8 | Tudo, com 1 h de ensaio por vídeo chamada |
| **Pacote extra de horas** | **US$ 49 / 10 h** (hoje US$ 39), válido 3 meses | **R$ 279 / 10 h** (hoje R$ 199) | +10 h | — | — |

**Anual:** 10× o mensal (2 meses grátis, ≈ 17%). O mercado dá de 17% (MyOpenDoor) a 30% (Hope); a Voco dá 20%. O anual pago de uma vez paga a taxa do Stripe uma vez só e segura a igreja.

### 5.4 Margem bruta de cada degrau (preço − IA − Stripe − US$ 4,50 de custo fixo)

| Degrau | Leve (4,4 h) | Típico (11 h) | Pesado (44 h) | No teto |
|---|---|---|---|---|
| Lite US$ 29,90 | 36% (já no teto) | acima do teto | — | 40% (4 h) |
| Lite R$ 149 (US$ 26,10) | 27% | acima do teto | — | 32% (4 h) |
| Starter US$ 69,90 | 71% | 42% | — | 38% (12 h) |
| Starter R$ 249, teto de 8 h | 55% | acima do teto → compra pacote | — | 30% (8 h) |
| Growth US$ 119 | 81% | 65% | acima do teto | 17% (30 h) |
| Growth R$ 499, teto de 20 h | 75% | 52% | — | 22% (20 h) |
| Ministério US$ 249 | 89% | 81% | **41%** | 22% (60 h) |
| Ministério R$ 1.190 (US$ 208,80), teto de 45 h | — | 77% | **30%** | 28% (45 h) |
| Evento US$ 299/dia | — | 73% (24 h) | — | 57% (40 h) |
| Evento R$ 1.490/dia (US$ 261) | — | 68% (24 h) | — | 62% (30 h) |
| Pacote US$ 49 / 10 h | — | — | — | 35% |
| Pacote R$ 279 / 10 h (US$ 49) | — | — | — | 35% |

*Exemplo da conta (Starter EUA, uso típico): IA 11 h × US$ 3 = 33,00; Stripe 2,9% + 0,30 + 0,7% = 2,82; fixo 4,50; total 40,32. Margem = (69,90 − 40,32) ÷ 69,90 = 42%.*
*Com o Plano B (OpenAI, US$ 2,04/h), todas as margens sobem de 10 a 25 pontos.*

### 5.5 Onde cada degrau fica contra os concorrentes

| Nosso degrau | Concorrentes mais perto | Como ficamos |
|---|---|---|
| Lite US$ 29,90 / R$ 149 | Hope Starter US$ 19,99 (5 h, 2 idiomas, **só 10 ouvintes de voz**); Kaleo US$ 24 [terceiros]; Voco Starter ≈ US$ 25; MyOpenDoor Try US$ 19,99 (2 h, 50 ouvintes); VoxLive US$ 29 (só legenda) | Um pouco acima dos mais baratos, mas com **ouvintes ilimitados + Worship Sense + PDF**. Serve para não perder a igreja pequena para a Hope ou a Breeze. No Brasil, R$ 149 ≈ o Church AI (R$ 147) que a igreja já paga |
| Starter US$ 69,90 / R$ 249 | Palabra Starter US$ 60 (3 h); MyOpenDoor Starter US$ 59 (4 h, 1 idioma); Hope Growth 20 h US$ 69,99; Breeze £ 11/semana (≈ US$ 60/mês, ilimitado); Sunflower US$ 90 (7,5 h) | No meio. A Breeze e a Hope são mais baratas por hora; ganhamos em voz contínua, Worship Sense e PDF. **No Brasil não há ninguém cobrando em R$** |
| Growth US$ 119 / R$ 499 | OneAccord US$ 150 (5 h); MyOpenDoor Church US$ 179 (6 h, 3 idiomas); LiveTranslator.pro Pro US$ 189; Palabra Pro US$ 150–200 (10 h); Sunflower Pro US$ 200 (30 h) | **Mais barato que todos os "sérios"** e com mais horas |
| Ministério US$ 249 / R$ 1.190 | MyOpenDoor Congregation US$ 469 (20 h × 5 idiomas); Hope Enterprise US$ 499,99 (50 h); Palabra Team US$ 500–1.000 (50 h); Maestra Organizations US$ 359–449 | Metade do preço dos equivalentes. Dá para subir depois |
| Evento US$ 299/dia / R$ 1.490/dia | Maestra Events US$ 799/dia (5 idiomas); intérprete humano no BR R$ 2.000–3.500 **por intérprete** por dia (dupla R$ 4.200–5.000, pesquisa de set); Interprefy ~US$ 500 por evento [terceiros] | Muito mais barato que intérprete (1 dia em 5 idiomas pelo preço de meio intérprete). Ideal para conferência com preletor estrangeiro |
| Pacote US$ 49 / R$ 279 por 10 h | Excedente: Hope US$ 3/h-idioma; Kaleo US$ 2–3/h; MyOpenDoor US$ 15–40/h; Sunflower US$ 40/h; OneAccord US$ 28/h | US$ 4,90/h-idioma: caro perto da Hope, barato perto dos outros. A US$ 39 / R$ 199 de hoje o pacote quase não dá lucro, **principalmente no Brasil (10%)** |

### 5.6 O raciocínio, em linguagem simples

1. **Cada hora-idioma custa ~US$ 3 de IA, cobrada em dólar.** Por isso o teto de horas não é "detalhe": é o que impede a igreja que usa muito de dar prejuízo. A maioria usa bem menos que o teto (a Redeem gasta ~2,5 h por culto), então a margem real fica entre 40% e 80%.
2. **No Brasil, o dólar a R$ 5,70 comeu a margem.** Para **não subir o preço da vitrine** (o Johnny já achou caro), a proposta é dar **menos horas em reais** (8 h no Starter, 20 h no Growth). Para a igreja brasileira típica, que usa **1 idioma** (espanhol para venezuelanos), 8 h ainda são cerca de 7 cultos por mês, então ela não sente.
3. **Um degrau barato (Lite) e um degrau alto com preço público (Ministério)** fecham a escada. O Lite pega a igreja pequena antes que ela vá para a Hope ou a Breeze. O Ministério tira o "fale conosco", que assusta, e cobre quem faz 2 cultos por domingo.
4. **O plano por evento** é dinheiro novo e fácil: conferência paga por dia, e no Brasil o intérprete humano custa R$ 4–5 mil por dia.
5. **O pacote extra precisa subir** (US$ 49 / R$ 279), senão vender pacote quase não dá lucro.
6. **Os recursos novos (telão, glossário, resumo, replay) entram nos planos do meio para cima.** É isso que faz a igreja subir de degrau sem precisarmos cobrar mais por hora.

---

## 6. Problemas que achei no nosso próprio site (corrigir antes de anunciar)

1. **Texto de preço contradiz o teto real.** `dictionary.ts` diz `pr.title` "Flat price. Unlimited Sundays.", `pr.sub` "Others bill by the hour… We don't.", `feat.3.a` "no hourly billing" e `pr.fair` "Fair use: up to 30 hours of translation per month". Na prática, o Starter tem **12 horas-idioma** e o sistema bloqueia idioma novo ao passar do teto + 20%. Sugestão de texto: "Starter: até ~6 cultos de 1 h em 2 idiomas por mês" e trocar "Unlimited Sundays" por "Ouvintes ilimitados". Existe risco de reclamação de propaganda enganosa (FTC nos EUA, CDC no Brasil).
2. **O FAQ promete glossário** (`faq.a2`: "your glossary of names and terms is applied…"), e ele **não existe** no código. Construir o item 2 ou tirar a frase.
3. **O Congregation diz "6+ languages / Let's talk"** sem preço. A proposta acima troca isso pelo Ministério com preço público.
4. **"Worship Sense: ninguém tem"** continua defensável como "o único que pausa sozinho". Evitar "ninguém trata a música" (Palabra, Glossa, Aurelo e Sunflower tratam, de outras formas).

---

## 7. Ressalvas

- **Preços de terceiros** (Sunflower, Kaleo, Glossa, Aurelo, Sermon Live, ChurchTranslator, VoxLive, LiveSunday, Pulpit AI, Pastors.ai, Interprefy) não foram confirmados no site oficial: alguns sites estavam fora do ar (Kaleo 522, Sunflower não encontrado, Aurelo / Glossa / spf.io com página de preço vazia ou 404). Os da Hope, Breeze, Voco, MyOpenDoor, LiveTranslator.pro, Palabra, Maestra, Wordly, Clevercast, Church Translation, LEXI e Stripe vieram **da página oficial** em 16/12/2026.
- A Palabra mostra dois preços por plano (mensal e anual). Usei os da página de igreja (US$ 60 / US$ 45). A Wordly diz "cerca de US$ 1.000 por 10 h" na página oficial; um blog de terceiros cita US$ 1.500.
- **Os custos fixos são estimativa** (faixa de US$ 67–117/mês). Rateados por 20 igrejas, porque não sei quantas igrejas pagantes temos hoje. Com menos igrejas, a margem dos planos baratos (Lite) cai bastante.
- **A margem é bruta**: sem imposto (pessoa física no Brasil), sem estorno e sem o seu tempo de suporte.
- **Gemini**: o preço usado (US$ 0,05/min) é o medido em preview, e o Google acabou de lançar o Gemini 4 Live Translate. Se o preço da API mudar, refazer a seção 5. O Plano B (OpenAI) dá uma folga de ~32%.
- **Câmbio**: R$ 5,70 (PTAX de 04/12/2026). Se o dólar voltar para ~R$ 5,20, os tetos em reais podem voltar para 10 h e 25 h.
- "Ouvintes ilimitados" e "multi-campus" de vários concorrentes não aparecem nas páginas, e por isso estão marcados como "?" na matriz.
- Nada foi instalado, assinado ou enviado. Só leitura de páginas públicas.
