# Contribuir com o Marginália

Para reproduzir um problema, informe o navegador ou a versão do Android, a sequência de ações e o resultado esperado. Use um exemplo fictício ou um arquivo que possa ser distribuído. Remova senhas, cookies e conteúdo pessoal das capturas e dos logs.

## Antes de abrir um pull request

1. Instale as dependências com `npm ci` e rode `npm run preparar`.
2. Execute `npm test`. O teste usa um Worker local e um banco temporário.
3. Para alterações na interface, rode `npm run dev` e importe o arquivo gerado por `python testes/criar-epub.py exemplo.epub`.
4. Abra o mesmo endereço em dois perfis de navegador. Salve uma nota no primeiro e confira se o outro recebe a nota e a posição de leitura. Baixe o livro, desligue a rede e confirme que ele reabre.
5. Descreva a mudança e os testes realizados. Para mudanças visuais, inclua uma captura de tela.

O arquivo de teste contém um script que deve permanecer bloqueado. Ao mexer na renderização, mantenha a política de conteúdo de `public/_headers` e a compatibilidade das âncoras das notas.

Ao mudar o esquema do banco, acrescente uma migração em `migrations/`. Para atualizar uma biblioteca distribuída em `public/vendor/`, inclua a versão de origem e os avisos de licença correspondentes.
