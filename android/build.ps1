#requires -Version 7.0
param(
    [string]$WorkerUrl = $env:MARGINALIA_URL,
    [string]$Sdk = $env:ANDROID_HOME,
    [string]$Jdk = $env:JAVA_HOME,
    [string]$Signing = "$PSScriptRoot/../.signing",
    [switch]$CreateKey
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$Sdk -or !$Jdk) { throw 'Defina ANDROID_HOME e JAVA_HOME ou use -Sdk e -Jdk.' }
if (!$WorkerUrl) { throw 'Informe a URL HTTPS do Worker em -WorkerUrl ou MARGINALIA_URL.' }
$bt = "$Sdk/build-tools/36.0.0"
$android = "$Sdk/platforms/android-36/android.jar"
$java = "$Jdk/bin/java.exe"
$root = Split-Path $PSScriptRoot
$out = "$root/dist/android"

$store = "$Signing/marginalia.p12"
$pass = "$Signing/key.txt"
Push-Location $root
try {
    node android/assets.mjs $WorkerUrl
    New-Item -ItemType Directory -Force -Path "$out/classes","$out/dex","$out/gen" | Out-Null

    & "$bt/aapt2.exe" compile --dir android/res -o "$out/resources.zip"
    & "$bt/aapt2.exe" link -I $android --manifest android/AndroidManifest.xml --java "$out/gen" -o "$out/base.apk" "$out/resources.zip"
    $sources = (Get-ChildItem -Recurse -Path android/src,"$out/gen" -Filter *.java).FullName
    & "$Jdk/bin/javac.exe" -encoding UTF-8 --release 8 -cp $android -d "$out/classes" $sources
    & "$Jdk/bin/jar.exe" cf "$out/classes.jar" -C "$out/classes" .
    & $java -cp "$bt/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $android --output "$out/dex" "$out/classes.jar"
    # O AssetManager exige barras normais, inclusive nos módulos aninhados do Foliate.
    $zip = [IO.Compression.ZipFile]::Open("$out/base.apk", 'Update')
    try {
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, "$out/dex/classes.dex", 'classes.dex') | Out-Null
        foreach ($file in Get-ChildItem -File -Recurse -LiteralPath "$root/dist/assets") {
            $entry = [IO.Path]::GetRelativePath("$root/dist", $file.FullName).Replace('\', '/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $entry) | Out-Null
        }
    } finally { $zip.Dispose() }
    & "$bt/zipalign.exe" -f -p 4 "$out/base.apk" "$out/aligned.apk"
    if ($CreateKey -and !(Test-Path $Signing)) {
        New-Item -ItemType Directory -Path $Signing | Out-Null
        $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        & icacls.exe $Signing /inheritance:r /grant:r "*${sid}:(OI)(CI)F" | Out-Null
        [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) | Set-Content -LiteralPath $pass -Encoding ascii
        & "$Jdk/bin/keytool.exe" -genkeypair -keystore $store -storetype PKCS12 -storepass:file $pass -keypass:file $pass -alias marginalia -keyalg RSA -keysize 3072 -validity 15000 -dname 'CN=Marginalia'
    }
    if (!(Test-Path $store) -or !(Test-Path $pass)) { throw 'Restaure a pasta de assinatura original antes de gerar uma atualização.' }
    $apk = "$root/dist/Marginalia.apk"
    & $java -jar "$bt/lib/apksigner.jar" sign --ks $store --ks-key-alias marginalia --ks-pass "file:$pass" --out $apk "$out/aligned.apk"
    & "$bt/zipalign.exe" -c 4 $apk
    & $java -jar "$bt/lib/apksigner.jar" verify --verbose --print-certs $apk
    $signed = [IO.Compression.ZipFile]::OpenRead($apk)
    try {
        foreach ($name in 'assets/index.html','assets/headers.json','assets/vendor/foliate/view.js','assets/vendor/foliate/vendor/zip.js','classes.dex') {
            if (!$signed.GetEntry($name)) { throw "Arquivo ausente no APK: $name" }
        }
    } finally { $signed.Dispose() }
    Get-FileHash -LiteralPath $apk
} finally { Pop-Location }
