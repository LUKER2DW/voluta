<p align="center"><img src="docs/logo.svg" width="112" alt="Voluta"></p>

# Voluta

Estúdio local para estudar violino com partitura renderizada, espelho do violino em 2D ou 3D e escuta pelo microfone. A interface está em português.

- Partitura de estudo recortada da renderização real (webmscore), com a nota atual, as indicações em vigor e o número dos compassos.
- Vista impressa no estilo do MuseScore, sincronizada com a reprodução.
- Mudanças de compasso, andamento e tonalidade ao longo da música.
- Partes com mixer de volumes: escolha a parte que você toca e as que quer ouvir.
- Escuta tolerante a passagens rápidas e notas repetidas, com avaliação de afinação e ritmo.
- Biblioteca com pastas, busca e prévia da partitura em cada capa; páginas de Progresso e Preferências; afinador e metrônomo.

## Requisitos

- [Node.js](https://nodejs.org) 24 LTS ou mais novo, com npm.
- Um navegador atual (Chrome, Edge ou Firefox). O microfone só é liberado em `localhost`, `127.0.0.1` ou HTTPS.
- Opcional: [MuseScore Studio 4](https://musescore.org) instalado, para converter versões de `.mscz` que o conversor do navegador não lê. Em outro caminho, defina a variável `ARCO_MUSESCORE` com o executável.

## Como rodar

```sh
git clone https://github.com/LUKER2DW/voluta.git
cd voluta
npm ci
npm run dev
```

Abra <http://localhost:5173>. Para outra máquina da rede, use `npm run dev -- --host` (o microfone exige HTTPS fora do localhost).

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento com recarga automática |
| `npm test` | Testes de lógica (importação, análise, prática) |
| `npm run build` | Verifica os tipos e gera a versão de produção em `dist/` |
| `npm run preview` | Serve a versão de produção em <http://localhost:4173> |

A estrutura do código está em [docs/arquitetura.md](docs/arquitetura.md).

## Prática

- Clique no título da música para abrir a biblioteca. Para ouvir uma nota, clique nela na pauta ou sobre o espelho. As teclas ← e → percorrem as notas. Espaço inicia ou interrompe a sessão.
- **Estudar** toca uma linha melódica com amostras de violino solo. A linha vertical acompanha o tempo. Quando uma pauta termina, ela é substituída pela próxima prévia enquanto a outra fica no lugar.
- **Acompanhar** espera reconhecer a nota esperada, na oitava indicada e dentro da tolerância escolhida em Preferências (50 cents por padrão). Toque uma nota por vez. Separe os ataques das notas repetidas. O metrônomo fornece uma referência de tempo e não obriga a partitura a avançar.
- **Avaliar** dá um compasso de entrada e compara as notas com a grade de tempo escolhida. A pontuação estima afinação (65%) e ritmo (35%) pelos ataques. Notas não reconhecidas na janela esperada não pontuam. O resultado inclui recomendações e um atalho para praticar o compasso mais difícil a 75% do andamento. A avaliação não mede postura, arco ou expressão.
- **Afinador** reconhece a nota mais próxima ou compara com uma corda solta. Ajuste o Lá de referência e use fones para evitar que o microfone reconheça o som reproduzido pelo próprio computador.
- **Metrônomo** abre acima da partitura pelo botão à direita da reprodução. M liga ou desliga. Escolha Visual, Som ou ambos. O volume do clique é independente. Seguir a música usa o compasso e o BPM da sessão, com um pulso por unidade do denominador. Seguir as notas dá um clique por ataque e mostra as durações na largura dos blocos. Pausas ficam em silêncio e prolongamentos não disparam novo clique. O modo Independente aceita outra fórmula de compasso e outro andamento. O BPM é dado em semínimas.
- **Tela cheia** abre pelo botão de expansão na pauta. Use os botões − e + para ajustar o zoom e Esc para voltar ao estúdio. No violino, os controles aparecem ao passar o ponteiro, navegar com o teclado ou usar uma tela de toque.
- Abra **Preferências** para escolher o tema, as guias, os nomes de notas e o comprimento vibrante da corda. O botão de sol ou lua também muda o tema.

## Espelho do violino

As cordas, da esquerda para a direita na vista frontal, são Sol3, Ré4, Lá4 e Mi5. As fitas transversais são fixas. A tabela mostra onde cada fita passa com a afinação padrão.

| Fita a partir da pestana | Sol | Ré | Lá | Mi |
| --- | --- | --- | --- | --- |
| 1 | Lá | Mi | Si | Fá♯ |
| 2 | Si | Fá♯ | Dó♯ | Sol♯ |
| 3 | Dó♯ | Sol♯ | Ré♯ | Lá♯ |
| 4 | Mi | Si | Fá♯ | Dó♯ |

A distância teórica da pestana em milímetros é `L × (1 − 2^(−n/12))`, com L igual ao comprimento vibrante e n ao número de semitons acima da corda solta. O desenho usa proporções de um violino de 328 mm. As distâncias são aproximações em temperamento igual.

Os círculos indicam os dedos. O zero significa corda solta. A posição preferida orienta uma sugestão por nota, entre a 1ª e a 7ª. A mesma altura pode ser tocada com outro dedo ou em outra corda. Se a nota estiver fora da posição escolhida, o campo Posição mostra a alternativa calculada. Confirme o dedilhado de passagens complexas com um professor.

## Importar música

- **MIDI** lê faixas e canais melódicos. A notação é reconstruída, pois o MIDI não conserva a edição gráfica completa.
- **MusicXML, XML e MXL** permitem escolher parte e voz. A pauta de estudo conserva grafia, acidentes, pausas, ligaduras de expressão e de prolongamento e articulações básicas. A opção de página completa usa o [webmscore](https://github.com/LibreScore/webmscore) para renderizar a edição importada sem transposição, com todas as vozes e indicações compatíveis.
- **MSCZ e MSCX** passam pelo mesmo conversor no navegador. Se a versão do arquivo não for compatível, exporte como MusicXML no MuseScore.
- **Link do MuseScore** importa o MIDI de um arranjo da comunidade. Para usar a sessão do navegador, mantenha o [LibreScore](https://github.com/LibreScore/dl-librescore) e o [auxiliar do Voluta](http://127.0.0.1:5173/arco-midi.user.js) ativos no Tampermonkey do mesmo perfil. Após a instalação, recarregue o Voluta, abra Importar e confira se aparece “Auxiliar conectado”. Cole o link e clique em Importar por link. O auxiliar abre uma aba temporária, aciona Download MIDI para o arranjo escolhido e envia o arquivo de volta ao estúdio. Não importe edições oficiais ou arquivos que você não tem permissão para baixar.

O auxiliar reconhece o Voluta em localhost e 127.0.0.1 nas portas 5173 e 4173. Em outros perfis ou sem o auxiliar, os servidores de desenvolvimento e prévia tentam o download com a ferramenta de linha de comando do LibreScore. A verificação de conexão do MuseScore pode impedir essa tentativa. Um MIDI local também pode ser aberto pelo formulário de importação.

Para inspecionar os efes, o cavalete, a queixeira e os afinadores finos, abra o menu da câmera e escolha **Corpo do violino**.

O estudo segue uma voz e escolhe a nota superior dos acordes simultâneos. Mantém a tonalidade, o compasso e o andamento iniciais. Não interpreta todas as repetições, ornamentos, mudanças de compasso ou variações de tempo. A extensão aceita vai de Sol3 a Si6. A importação permite transpor por oitavas. O limite por arquivo é 8 MB.

A biblioteca importada, o histórico e as preferências ficam no navegador, separados por endereço e porta. O áudio do microfone é analisado localmente, sem enviar ou armazenar gravações. Somente a importação por link consulta o serviço externo durante o uso.

## Recursos

- **Solo por corda** usa 78 gravações estéreo de Leonid Iogansen em um violino Nicolai Tambovsky de 1998, do [acervo de violino](https://theremin.music.uiowa.edu/MIS-Pitches-2012/MISViolin2012.html) do laboratório de Lawrence Fritts na [University of Iowa](https://theremin.music.uiowa.edu/MIS.html). Nos dois pontos sem gravação direta, Fá♯4 na Ré e Si♭5 na Lá, a amostra vem de uma nota vizinha na mesma corda. O áudio é nivelado e afinado por amostra.
- **Solo com vibrato** usa 30 gravações estéreo do [VS Chamber Orchestra Community Edition](https://github.com/sgossner/VSCO-2-CE), de Sam Gossner e Simon Dalzell, editadas por Elan Hickler / Soundemote e disponibilizadas sob CC0. Os trechos foram recortados, nivelados e recodificados. As correções médias de afinação são aplicadas na reprodução.
- Retrato de Ludwig van Beethoven por Joseph Karl Stieler, 1820, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Beethoven.jpg).
- Fontes locais Alegreya, Hanken Grotesk e Bravura, distribuídas pelo Fontsource. Modelo 3D construído no código do projeto com Three.js.
- As músicas e escalas incluídas são versões didáticas monofônicas. Referências de dedilhado em [Violin Online](https://www.violinonline.com/fingeringchart.html).
