<p align="center"><img src="docs/logo.svg" width="96" alt="Voluta"></p>

# Voluta

[English](README.md) · **[Abrir o Voluta](https://luker2dw.github.io/voluta/)** · [Importar partituras](#importar-partituras) · [Rodar no computador](#rodar-no-computador)

Criei o Voluta para facilitar o estudo de violino. Quando encontro um compasso difícil, quero ouvir a nota, ver onde colocar o dedo e experimentar outra posição sem perder o lugar na partitura. Depois de acertar o movimento, posso repetir o trecho com o metrônomo e conferir se a dificuldade está na afinação ou no ritmo.

![Partitura da Ode à Alegria com Sol4 destacado na corda Ré e o ritmo do compasso no metrônomo](docs/studio.png)

## Idioma e nomes das notas

Use **PT** ou **EN** na barra superior, ou abra **Preferências → Idioma**. Português do Brasil seleciona Dó, Ré, Mi, Fá, Sol, Lá, Si. Inglês seleciona C, D, E, F, G, A, B.

Em **Preferências → Nomes das notas**, você pode escolher o outro sistema sem trocar o idioma. A escolha fica salva neste navegador. Ao mudar o idioma novamente, o Voluta aplica o padrão dele.

## Começar a estudar

1. Abra **Biblioteca → Escala de Ré maior**. Em **Estudar**, aperte a barra de espaço para ouvir a escala. Use as setas ← e → para avançar ou voltar uma nota.
2. Observe a corda destacada e o dedo sugerido. O número 0 indica corda solta. Os números de 1 a 4 indicam o indicador, o médio, o anelar e o mínimo. Clique no nome do dedo para consultar a distância aproximada da pestana e ouvir a nota.
3. Alterne entre **Estudo** e **Impressa**. O painel **Indicações** mostra as marcações disponíveis na partitura, como dinâmica, crescendo e andamento.
4. Abra **Repetir trecho** para escolher os compassos. Em **Acompanhar**, toque uma nota de cada vez e separe os ataques das notas repetidas. Em **Avaliar**, entre após um compasso de contagem e mantenha o pulso.
5. Consulte **Progresso**. A estimativa considera afinação (65%) e ritmo (35%). O atalho para o compasso mais difícil reduz o andamento para 75%, respeitando o mínimo de 30 BPM.

### Ouvir sua gravação

Em **Acompanhar** ou **Avaliar**, deixe **Gravar** marcado e permita o uso do microfone. O ponto vermelho indica que o áudio está sendo gravado. Em **Avaliar**, a gravação começa logo antes da primeira entrada. Use fones para evitar que o microfone capte o metrônomo e o acompanhamento.

Ao terminar o trecho ou clicar em **Parar**, aperte ▶ para se ouvir. Na avaliação completa, o áudio aparece junto da pontuação. Se fechar a janela, clique em **Ouvir gravação** para abri-la de novo. Em repetição contínua, use **Parar** para terminar.

Só a última gravação fica na aba. Use **Baixar áudio** antes de gravar de novo, recarregar ou fechar a página. **Apagar** remove o áudio e mantém a pontuação. O formato do arquivo depende do navegador. Se a gravação estiver indisponível ou se você desmarcar **Gravar**, a análise das notas continua funcionando.

### Marcações e mudança de posição

Na vista frontal, as cordas são Sol3, Ré4, Lá4 e Mi5. As fitas marcam 2, 4, 6 e 9 semitons acima da corda solta. Elas ficam fixas. Os dedos de referência mudam conforme a nota e a posição. No menu da câmera, alterne entre 2D e 3D ou esconda as marcações para testar a memória.

Em **Mudanças de posição**, pare na terceira nota, Lá5. No menu **Posição**, compare a 1ª e a 3ª. O ponto de contato na corda Mi permanece igual. Tente manter a mesma afinação ao trocar de dedo.

| 1ª posição · dedo 3 | 3ª posição · dedo 1 |
| --- | --- |
| <img src="docs/first-position.png" width="250" alt="Lá com o anelar na primeira posição"> | <img src="docs/third-position.png" width="250" alt="Lá com o indicador na terceira posição"> |

É possível escolher de 1ª a 7ª ou usar **Auto**. Se a nota estiver fora do alcance, o Voluta sugere uma posição próxima. A preferência vale para a parte inteira.

### Metrônomo e afinador

| Modo | Como usar |
| --- | --- |
| **Seguir a música** | Mantenha o pulso durante as pausas e acompanhe as mudanças de compasso e andamento. |
| **Seguir as notas** | Ouça um clique por ataque. A largura dos blocos mostra a duração. Pausas ficam em silêncio e ligaduras de prolongamento dispensam outro clique. |
| **Independente** | Escolha outro compasso e andamento para estudar escalas ou exercícios de arco. |

Pressione **M** para ligar ou desligar o metrônomo. Escolha **Visual**, **Som** ou ambos. O volume do clique é independente. O andamento vai de 30 a 220 BPM em semínimas.

Em **Afinador**, ative o microfone e selecione **Auto** ou uma corda solta. Ajuste o Lá de referência, inicialmente em 440 Hz. Valores negativos em cents indicam uma nota grave demais e positivos indicam uma nota aguda demais. Use fones para evitar que a reprodução interfira na leitura.

## Importar partituras

Prefira **MusicXML** para preservar a escrita musical. No [MuseScore.com](https://musescore.com/), escolha um arranjo que você tenha permissão para baixar e confira os formatos em **Download**. A disponibilidade depende da edição e da conta.

1. Se você recebeu um projeto do MuseScore, abra-o no [MuseScore Studio](https://musescore.org/) e escolha **Arquivo → Exportar → MusicXML**. Selecione a parte de violino ou a partitura completa para tocar com acompanhamento.
2. Em **Importar**, escolha ou arraste o arquivo. Para experimentar sem cadastro, clique em **Baixar exemplo MusicXML** e importe o exercício de dois compassos.
3. Confira **Pauta para estudar** e **Transposição**. Se necessário, ajuste uma ou duas oitavas. Clique em **Adicionar à biblioteca**.
4. Em partituras com várias partes, escolha a sua em **Você toca** e ative o acompanhamento em **Ouço**. O dedilhado segue a nota mais aguda dos ataques simultâneos.

| Arquivo | Compatibilidade |
| --- | --- |
| `.musicxml`, `.xml`, `.mxl` | MusicXML organizado por partes, com ou sem compactação. Importe o MXL diretamente. |
| `.mid`, `.midi` | Faixas e canais melódicos. A notação é reconstruída e pode perder articulações e ligaduras. |
| `.mscz`, `.mscx` | O navegador lê versões compatíveis. Para arquivos recentes do MuseScore 4, exporte em MusicXML. |

O limite é de 8 MB por arquivo e 12 mil notas na linha escolhida, de Sol3 a Si6. PDF, imagens e áudio não são partituras editáveis no Voluta.

### LibreScore

O [LibreScore](https://github.com/LibreScore/dl-librescore#userscript) é opcional. Instale o [Tampermonkey](https://www.tampermonkey.net/) e confira as permissões do [script oficial do projeto](https://github.com/LibreScore/dl-librescore/releases/latest/download/dl-librescore.user.js) antes de instalá-lo. Recarregue o arranjo autorizado no MuseScore.com. Se **Download MIDI** estiver disponível e o download for permitido, salve o arquivo e importe-o no Voluta.

Para colar um link, use a versão local. Em **Importar**, o servidor local tenta buscar o MIDI pelo LibreScore. Para usar a sessão do navegador, selecione **Instale o auxiliar do Voluta** no mesmo perfil em que instalou o LibreScore. Recarregue o Voluta, confira **Auxiliar conectado**, cole o link HTTPS do arranjo da comunidade e clique em **Importar por link**. Deixe a aba temporária aberta até o fim. O auxiliar funciona em localhost e 127.0.0.1 nas portas 5173 e 4173. Edições oficiais ficam de fora.

## Rodar no computador

Para usar o [site gratuito](https://luker2dw.github.io/voluta/), basta um navegador atual. Para rodar localmente, instale [Node.js 24 LTS](https://nodejs.org/) e execute os comandos abaixo.

```sh
git clone https://github.com/LUKER2DW/voluta.git
cd voluta
npm ci
npm run dev
```

Abra <http://localhost:5173>. Para converter projetos do MuseScore 4 localmente, instale o MuseScore Studio 4 e [configure o executável](docs/architecture.md#local-import-services). A biblioteca, as preferências e o histórico ficam no navegador, separados por endereço. Guarde seus arquivos originais. O Voluta processa o áudio neste dispositivo e não o envia a servidores. O histórico salva os resultados sem o áudio.

[Arquitetura, publicação e créditos em inglês](docs/architecture.md)
