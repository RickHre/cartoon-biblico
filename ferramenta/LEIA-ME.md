# Ferramenta do cartoon

Transforma um roteiro aprovado em um Short vertical. Precisa de Node 22+, FFmpeg e, para o vídeo no GitHub, do `gh` com login.
Não há nada para instalar (sem `npm install`). As chaves ficam no `.env` da pasta do projeto: `GEMINI_API_KEY`, `GROQ_API_KEY`, `FAL_KEY`.

## Ordem (na pasta do projeto)
```
node ferramenta/cli.js status  <episodio>
node ferramenta/cli.js aprovar <episodio> texto          # depois do "aprovo" do usuário (exige "Status: OK" em revisao.md)
node ferramenta/cli.js voz     <episodio>                # gera as falas -> usuário ouve narracao.mp3
node ferramenta/cli.js aprovar <episodio> voz
node ferramenta/cli.js tempo   <episodio>
node ferramenta/cli.js teto    <episodio> 0.40           # teto em US$ que o usuário aprovou
node ferramenta/cli.js personagem <episodio> Jonas --pagar   # só personagem novo -> usuário vê -> aprovar <episodio> personagem:Jonas
node ferramenta/cli.js imagens <episodio>                # só mostra o custo; com --pagar, gera -> usuário vê
node ferramenta/cli.js aprovar <episodio> imagens
node ferramenta/cli.js montar  <episodio>                # monta e tira fotos para conferir
node ferramenta/cli.js video   <episodio>                # gera no GitHub e baixa (--pc gera neste computador)
node ferramenta/cli.js aprovar <episodio> video
```
**Quem usa a ferramenta nunca roda `aprovar` ou `teto` sem o usuário ter dito isso na conversa.** Se o conteúdo mudar, a aprovação cai sozinha.
Para refazer uma fala ou imagem: `--refazer id`. A versão antiga vai para a pasta `antigas`.

## episodios/<episodio>/episodio.json
```json
{
  "titulo": "Exemplo",
  "falas": [
    { "id": "1-menino", "quem": "menino", "texto": "Não quero dividir!", "pausaDepois": 0.4 },
    { "id": "2-mae", "quem": "mae", "texto": "Filho, deixa eu te contar... E então veio a chuva.", "estilo": "opcional, em inglês" }
  ],
  "cenas": [
    { "id": "quarto", "prompt": "em inglês", "movimento": "aproximar", "efeitos": ["luz-janela", "poeira"] },
    { "id": "chuva", "comeca": { "fala": "2-mae", "trecho": "e então veio" }, "entrada": "clarao", "movimento": "tempestade",
      "personagens": ["Jonas"], "efeitos": ["chuva"], "som": ["mar", "chuva"], "prompt": "em inglês",
      "camadas": [{ "imagem": "peixe", "entra": "surgir-da-agua", "em": { "fala": "2-mae", "trecho": "a chuva" } }] }
  ],
  "camadas": [{ "id": "peixe", "prompt": "figura sozinha; o fundo liso é acrescentado e recortado pela ferramenta" }]
}
```
- `quem` usa as vozes de `serie.json`; `personagens` e `estilo` usam os títulos de `PERSONAGENS.md`.
- `comeca` diz em que palavra a cena entra (a primeira começa em 0). `foco` é o ponto da câmera, ex. `[0.5, 0.6]`.
- **movimento:** aproximar, afastar, passear-direita, passear-esquerda, subir, descer, mergulhar, barco, tempestade
- **entrada:** suave, clarao, corte · **efeitos:** poeira, luz-janela, brilhos, luz-livro, chuva · **som:** mar, chuva
- **`agua`:** altura da linha d'água na imagem (0.75 = três quartos para baixo). Obrigatória quando uma figura surge da água numa cena
  calma; em `barco` e `tempestade` já vem pronta.
- **camada, `entra`:** surgir-da-agua, surgir, fica · ajustes: `largura`, `x`, `y` (de 0 a 1)
- **camada, `som`:** splash, splash-pequeno (toca uma vez, quando a figura entra). Ex.: `"som": "splash"` dentro da camada

## GitHub
O repositório é público e só guarda esta ferramenta (`.gitignore` bloqueia todo o resto). O pacote vai e o vídeo volta num release
**rascunho**, visível só para quem tem acesso de escrita. O vídeo é feito em pedaços ao mesmo tempo (até 16) e juntado lá; no fim, rascunho e execução são apagados. Se aparecer "ATENÇÃO", apague à mão.
A versão do HyperFrames fica em `lib/video.js` e em `.github/workflows/render.yml`; mude as duas juntas.

Testes: `node --test ferramenta/test/`
