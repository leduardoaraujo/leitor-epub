# Marginália

Leitor de EPUB para navegador e Android. Abra um livro no computador, grife uma passagem e continue no celular a partir da última posição sincronizada.

![Estante e leitura em modo escuro com um EPUB de teste](docs/marginalia.png)

A biblioteca é pessoal. Todos os aparelhos que usam a mesma instalação e senha compartilham livros, notas e progresso. As opções de aparência ficam em cada aparelho.

## Rodar localmente

Use Node.js 22.19 ou superior e npm. O Wrangler executa o Worker, o D1 e o R2 localmente.

```sh
npm ci
npm run dev
```

Abra [localhost:8787](http://localhost:8787). Na primeira execução, o projeto cria `.dev.vars` com uma senha aleatória no campo `SENHA`. Use esse valor para entrar. Se já existir um arquivo de variáveis, o comando o preserva.

Para experimentar sem usar livros pessoais, gere um EPUB com Python 3 e importe pelo botão **Adicionar**.

```sh
python testes/criar-epub.py exemplo.epub
```

## Leitura e sincronização

- Selecione um trecho para grifar, copiar ou anotar. O menu do livro exporta as notas em Markdown.
- Escolha **Baixar para ler offline** antes de ficar sem conexão. Cada aparelho mantém seu próprio cache no IndexedDB.
- A sincronização envia as mudanças locais ao Worker. O D1 guarda metadados, posições e notas. O R2 guarda os EPUBs e as capas. O limite de envio por livro é 95 MiB.
- Uma nova importação do mesmo arquivo recupera as notas e a posição associadas ao seu SHA-256. Em conflitos, o servidor compara a data de atualização de cada registro.

## Hospedar a biblioteca

Para publicar na sua conta Cloudflare, use uma cópia de `wrangler.jsonc` chamada `wrangler.production.jsonc`. O Git ignora esse arquivo. A configuração original é para desenvolvimento local.

1. Autentique-se com `npx wrangler login`.
2. Crie um banco D1 e um bucket R2 na sua conta. Na cópia de produção, preencha `name`, `database_name`, `database_id` e `bucket_name`. Mantenha os vínculos `DB` e `ARQUIVOS`.
3. Rode os comandos abaixo. Informe uma senha de pelo menos 10 caracteres em `SENHA` e um valor aleatório independente em `SEGREDO_SESSAO`. A API exige os dois para aceitar acesso.

```sh
npm run banco:publicar
npm run publicar
npx wrangler secret put SENHA --config wrangler.production.jsonc
npx wrangler secret put SEGREDO_SESSAO --config wrangler.production.jsonc
```

Para atualizar, aplique as migrações pendentes antes de publicar. Trocar a senha invalida as sessões anteriores.

## Android

O [guia do APK](android/README.md) explica como compilar o app para o seu Worker. O leitor usa a interface web empacotada, com tela cheia, indicador de bateria e seletor de arquivos do sistema.

## Desenvolvimento

`npm test` executa os testes de integração da API na porta 8799 com armazenamento temporário. Leia o [guia de contribuição](CONTRIBUTING.md) para testar a leitura, a sincronização e o modo offline.

| Diretório | Conteúdo |
| --- | --- |
| `public/` | Estante 3D, leitor, IndexedDB e arquivos da aplicação web |
| `src/` | Worker com login, sincronização e transferência de arquivos |
| `migrations/` | Esquema do D1 |
| `android/` | Aplicativo Android, ícone e empacotamento |
| `testes/` | Testes da API e gerador de EPUB |

## Licença

O código do Marginália está sob a [licença MIT](LICENSE). As dependências distribuídas com o leitor mantêm suas licenças originais, descritas em [THIRD_PARTY.md](THIRD_PARTY.md).
