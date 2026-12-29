# Marginália para Android

O APK inclui a estante e o leitor. O WebView abre os arquivos locais na origem HTTPS do seu Worker. As chamadas a `/api/` usam a sessão dessa origem. O site e o APK mantêm cópias locais separadas.

## Compilar no Windows

Instale PowerShell 7.4 ou superior, Node.js 22.19 ou superior, JDK 21, Android SDK Platform 36 e Build Tools 36.0.0. Defina `JAVA_HOME` e `ANDROID_HOME` ou passe os caminhos em `-Jdk` e `-Sdk`.

Depois de [publicar seu Worker](../README.md#hospedar-a-biblioteca), execute na raiz do repositório. Substitua o endereço de exemplo pela origem HTTPS da sua instalação.

```powershell
$env:MARGINALIA_URL = "https://leitor.example.org"
pwsh -File android/build.ps1 -CreateKey
```

A primeira execução cria a chave local em `.signing/` e verifica a assinatura de `dist/Marginalia.apk`. Guarde uma cópia protegida da pasta de assinatura. A chave e a senha devem ficar fora do repositório e dos arquivos distribuídos.

Para uma atualização, aumente o `versionCode` no manifesto e execute `pwsh -File android/build.ps1` com a mesma chave, nome de pacote e origem. Mudar a origem altera o armazenamento acessível ao WebView.

## Usar

- Instale o APK em Android 8 ou superior com WebView atualizado. Faça o primeiro login com internet usando a senha do site.
- Abra um EPUB ou escolha **Baixar para ler offline** antes de ficar sem rede.
- Deslize a partir da borda para mostrar as barras do sistema. O relógio e a carga da bateria ficam no canto superior direito.
- Use o seletor do Android para importar livros ou salvar notas em Markdown.

## Verificar uma versão

Confira o login, a abertura de um livro local, a leitura sem rede e a sincronização ao voltar. Teste o botão Voltar com os painéis abertos, o teclado, a rotação de tela e a instalação sobre uma versão anterior.

O APK reaproveita a política de conteúdo de `public/_headers`. O canal entre o Android e a página principal transporta o indicador e os pedidos de exportação. As camadas do ícone estão em `res/drawable-nodpi/`.
