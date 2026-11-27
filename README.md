# 📒 Central Catálago (Windows)

Programa desktop para montar catálogos de produtos com **foto, descrição, código de sistema, código de barras, preço e múltiplo** (gerado de verdade), e exportar em **PDF**.

## Instalação

- **Usuário final:** execute o instalador `dist\Central Catálago Setup 1.1.0.exe` (permite escolher a pasta e cria atalhos na Área de Trabalho e Menu Iniciar).
- **Gerar o instalador a partir do código** (requer Node.js 18+):
  ```
  npm install
  npm run dist
  ```
- **Rodar sem instalar (desenvolvimento):** `npm install` e depois `npm start`.

## Como usar (fluxo recomendado)

0. **Meus catálogos (tela inicial):** crie quantos catálogos quiser (**Criar novo catálogo**), abra, **exporte** (`.catalogo`), duplique ou exclua. Tudo é salvo automaticamente; também dá para **importar** um arquivo `.catalogo`.
1. **Configurações → Banco de Produtos (Planilha CSV):** importe ou atualize sua planilha (`descrição ; código sistema ; código de barras ; preço`). Os produtos ficam salvos no banco do programa e disponíveis em **todos os catálogos**. Ao reimportar, produtos existentes são atualizados sem perder imagens nem categorias. Veja `exemplo_produtos.csv`.
2. **Categorias:** crie seções (ex.: Mercearia, Bebidas), renomeie, reordene (▲▼). Adicione produtos pela busca na própria aba, pelo botão "+ categoria" em cada linha da aba Produtos, ou em massa ("adicionar os filtrados a…"). Dentro da categoria, **clique e arraste** os produtos para reordenar, edite (incluindo o campo **Múltiplo**, desmarcado por padrão) ou remova com o ícone de lixeira (🗑️).
3. **Imagens** (aba Produtos → Editar):
   - **Anexar arquivo** do computador (qualquer formato que o Windows/Chromium abra: JPG, PNG, WEBP, GIF, BMP, SVG, AVIF…).
   - **Link da imagem:** clique com o botão direito na imagem no navegador → "Copiar endereço da imagem", cole no campo e clique em **Baixar**. Funciona com qualquer formato; também aceita links de páginas que tenham `og:image`. As imagens são convertidas para JPG otimizado e guardadas dentro do modelo.
4. **Aparência:**
   - **10 modelos personalizáveis:** Clássico, Moderno, Minimalista, Varejo/Ofertas, Elegante Escuro, Lista Compacta, Atacado / B2B, Vitrine / Lookbook, Encarte / Promo e Executivo.
   - **Produtos por linha** (1 a 6), linhas por página (0 = automático), retrato/paisagem, fonte do texto, arredondamento dos cartões e cor de destaque.
   - Escolha o que mostrar: descrição, código, código de barras, **preço** (campo por produto, formato R$ automático) e **múltiplo** (desmarcado por padrão).
   - **Cores:** destaque, fundo, cartões e texto. **Imagem de fundo** (arquivo ou link) com controle de **transparência**.
   - **Cabeçalho** (título, subtítulo, logo) em todas as páginas, **rodapé** com numeração e **capa** (título, subtítulo, data, logo e imagem de fundo).
5. **Pré-visualizar (Estúdio ao vivo):** ajuste na barra lateral esquerda o modelo, grade, tamanho da imagem, tamanho do código de barras, linhas/bordas das caixas, espaçamento, fonte, cores e capa, vendo o resultado da capa e dos produtos (inclusive em modo exemplo se ainda não houver itens) no centro da tela, e clique em **Gerar PDF** (A4).
6. O catálogo fica salvo automaticamente na tela **Meus catálogos**; use **Exportar arquivo** (`.catalogo`) para backup ou enviar a outro computador.

## Configurações, Banco de Produtos e Suporte
- **Banco de Produtos (CSV):** importe e atualize a planilha de produtos diretamente em Configurações; os produtos ficam salvos no programa e acessíveis em qualquer catálogo.
- **Importação de imagens em massa (por pasta):** selecione uma pasta onde cada subpasta tem o número/nome do **código do sistema** (ex.: `37045/foto.jpg`). Produtos que já possuem imagem **não são sobrescritos**.
- **Exportar imagens em `.zip`:** salva as imagens do catálogo em um arquivo `.zip`, organizadas em subpastas por código do sistema (`<codigo>/<codigo>.jpg`).
- **Suporte:** Alexandro F. Santos — `Alexandro1334@gmail.com`

## Backup das imagens por código
Toda imagem anexada ou baixada é copiada automaticamente para `Documentos\Central Catalogo\Imagens\<código>.jpg` (usa o código de sistema; se não houver, o de barras). Ao abrir um catálogo, importar uma planilha ou clicar em **🔄 Sincronizar imagens** (aba Produtos), o programa restaura as imagens que faltam e salva na pasta as que ainda não estavam lá (e migra automaticamente catálogos e imagens da versão anterior). Assim, mesmo que você exclua um catálogo ou reimporte a planilha, as fotos voltam sozinhas. O botão **📁 Pasta das imagens** abre a pasta (dá para copiar para outro PC ou colocar arquivos `codigo.jpg` manualmente).

## Atualizações
Catálogos ficam na pasta de dados do usuário do Windows, fora da pasta de instalação: instalar uma versão nova por cima ou desinstalar **não apaga** catálogos nem imagens.

## Painel
Mostra totais (produtos, com imagem, categorias, itens no catálogo, páginas estimadas), o modelo escolhido, uma **barra de progresso com checklist** do que já foi feito e o resumo por categoria.

## Código de barras
Gerado em vetor (nítido no PDF): EAN‑13 e EAN‑8 quando o número é válido; caso contrário usa CODE128, que aceita qualquer texto/número.

## Estrutura
```
src/main.js     processo principal (janelas, salvar/abrir, PDF, download)
src/render.js   motor de páginas, modelos e códigos de barras
src/app.js      interface (painel, produtos, categorias, aparência)
exemplo_produtos.csv   planilha de exemplo (~36 mil itens)
```

## Dicas
- Com planilhas muito grandes, não adicione tudo ao catálogo: filtre por busca e adicione por categoria.
- Use "só sem imagem" na aba Produtos para achar o que falta fotografar.
- Para PDFs leves, as imagens são reduzidas a no máx. 700 px.

