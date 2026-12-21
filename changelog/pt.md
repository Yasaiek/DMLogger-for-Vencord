# DMLogger – pt

## 1.7.2

- Estilo de Natal: o Papai Noel não é mais cortado na borda da caixa de edição. Ele atravessa suavemente toda a largura, seja qual for, e some aos poucos antes da borda.
- Estilo de Natal: nova etiqueta para mensagens apagadas. A neve fica na borda sem cobrir o texto, um gorro de Papai Noel fica pendurado no canto e o balanço é mais suave.

## 1.7.1

- Discord Phoenix: pronto para o Sunbird 0.8.7 e as versões mais novas do Discord, que guardam os plugins do Sunbird numa pasta nova (Discord-PhoenixData\sunbird). O instalador encontra essa pasta, instala o DMLogger nela e traz seu registro e suas configurações, também das pastas que o Discord separou.
- Ao desinstalar, o DMLogger também sai das pastas separadas, então o Sunbird não o traz de volta.

## 1.7.0

- Novo estilo: 🎄 Natal. As caixas de edição ganham neve caindo, luzinhas, uma borda de bengala doce e montes de neve; a etiqueta de uma mensagem apagada ganha uma capa de neve e o Papai Noel. Com as animações «Doidas», as luzes correm, a etiqueta balança e o trenó atravessa a caixa. Escolha nas configurações do plugin, em Tema; sem animações tudo fica parado.
- O Discord Phoenix recebe as cores deste estilo.
- Se o sistema pedir menos movimento, nenhum estilo se mexe mais.

## 1.6.3

- Vencord: o texto das edições no painel do DMLogger voltou a ser legível – o Discord mais novo não define cor de texto nessa janela, e ele saía preto. O painel e a caixa de edição usam agora a cor de texto do Discord (também com o nome novo), com uma cor clara de reserva.

## 1.6.2

- Discord Phoenix: a caixa de edição ficou mais parecida com a do Vencord – uma barra à esquerda, o texto na cor normal e só as palavras alteradas se destacam, em negrito numa caixa com fundo. (O Phoenix pinta a linha inteira de uma cor, então uma palavra sozinha não ganha cor própria.)
- Site: a prévia do estilo fica ao lado das opções e continua visível ao rolar; um clique muda na hora.

## 1.6.1

- Discord Phoenix: o Phoenix não desenha blocos de código coloridos, então a caixa de edição agora são linhas nas cores do seu tema (ANTES na cor do removido, DEPOIS na do adicionado, palavras alteradas em caixa). O registro abre na lista dos seus chats com avatares; um chat mostra suas mensagens apagadas e editadas com o filtro Tudo / Apagadas / Editadas. Clique direito num servidor → DMLogger → Registrar este servidor, como no Vencord. Registro, opções e prévia em 12 idiomas. Nomes dos servidores em vez de IDs.

## 1.6.0

- Discord Phoenix: o DMLogger agora é um plugin wasm do Sunbird. O registro é uma página de verdade com avatares, selos coloridos APAGADA / EDITADA, as palavras removidas em vermelho e as adicionadas em verde, os chats com suas fotos, filtros e busca. Abaixo de uma mensagem editada, a caixa do Vencord: «Edição n · data», ANTES e DEPOIS com as mudanças marcadas, nas cores do seu tema. Novo ícone do botão, o do Vencord. Registro e configurações ficam; o Sunbird atualiza o plugin sozinho.

## 1.5.7

- Correção para o Sunbird 0.8.2: no Phoenix de uma instalação normal do Discord, ele guarda os plugins numa pasta nova (Discord\phoenix\sunbird) e deixa a antiga para trás. O instalador agora encontra a pasta que o Sunbird realmente usa, instala o DMLogger nela e traz o registro e as configurações do Phoenix da pasta antiga.

## 1.5.6

- Correção: o instalador agora também fecha o Discord Phoenix quando o Sunbird o executa como DiscordDevelopment.exe, assim a atualização chega ao Phoenix e o Discord volta com os plugins do Sunbird.

## 1.5.5

- O instalador tem "Atualizar tudo": mostra onde o DMLogger está instalado (Discord com Vencord, Discord Phoenix com Sunbird) e em que versão, e o atualiza em todos os lugares de uma vez. Se o próprio instalador for mais antigo, ele se atualiza primeiro e o novo continua sozinho.

## 1.5.4

- Discord Phoenix: mensagens apagadas continuam no chat mesmo depois de reiniciar o Discord, como no Vencord – o DMLogger as coloca de volta no histórico que o Phoenix carrega. Mensagens apagadas enquanto você usava o Discord normal também voltam.
- O log ficou mais parecido com o painel do Vencord: filtros com contadores, seus chats como botões e entradas agrupadas por dia com APAGADA / EDITADA e ANTES / DEPOIS. Rode o instalador de novo (escolha Discord Phoenix): esta versão precisa de mais uma permissão do Sunbird, que uma atualização pelo Sunbird não adiciona sozinha.

## 1.5.3

- O Discord Phoenix fica como o plugin do Vencord: os mesmos 6 temas (como cores das linhas do DMLogger), mensagens apagadas como etiqueta colorida, texto colorido, riscadas ou esmaecidas, edições como caixa sob a mensagem, mudanças marcadas no texto, compacto ou só o texto anterior, e os rótulos em 12 idiomas. O log é uma página com filtros (tudo, apagadas, editadas) e /dmlog <texto> pesquisa nele. Grupos e servidores seguem as mesmas regras do Vencord. O instalador também traz suas configurações de aparência do Discord normal.

## 1.5.2

- Discord Phoenix: suas próprias mensagens agora também são registradas por padrão, como no Discord normal. O botão do log fica na caixa de mensagem, à esquerda do botão de emoji, em vez de ao lado de Silenciar. Um log vazio explica como trazer o do Discord normal.

## 1.5.1

- Instalar para o Discord Phoenix agora traz o seu log do Discord normal: mensagens apagadas e editadas registradas lá aparecem no log do Phoenix, e as editadas também mostram o texto anterior no Phoenix. Rodar o instalador de novo só adiciona o que é novo.

## 1.5.0

- 🔥 Discord Phoenix: o DMLogger também funciona no novo app do Discord, pelo Sunbird. Mensagens apagadas ficam no chat com uma linha vermelha "apagada", as editadas mostram o texto anterior embaixo, e o botão ao lado de Silenciar abre o log. DMs e grupos por padrão.
- O instalador pergunta qual Discord: o normal (Vencord), o Discord Phoenix (Sunbird) ou os dois. O Sunbird baixa as novas versões sozinho.
- Novo download: dmlogger-sunbird.zip – só o plugin do Phoenix, para adicionar à mão no Sunbird (Configurações → Sunbird → Plugins → + File).

## 1.4.0

- 🎨 6 temas: Discord, Cyber (neon, glitch), Anime UwU (pastel, brilhinhos), Terminal, Vaporwave e Minimal – o painel também muda.
- ✏ 4 jeitos de mostrar edições: caixa embaixo da mensagem, dentro da mensagem (mudanças marcadas), etiqueta compacta ou só o texto antigo.
- 🗑 4 estilos para apagadas: etiqueta vermelha, texto vermelho, riscado ou esmaecido.
- ✨ Animações: desligadas, suaves ou doidas (cada tema tem as suas). Tudo nas configurações do plugin, com prévia ao vivo.

## 1.3.3

- Correção: desde a 1.3.0 o Discord podia travar ao iniciar (a janela aparecia, mas nada era clicável). Se aconteceu com você, abra o instalador uma vez e clique em Reparar.

## 1.3.2

- A janela de atualização mostra as novidades no idioma do seu Discord.
- Atualizar dentro do Discord funciona sem git (a versão do Vencord é lida direto da pasta dele).
