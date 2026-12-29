<#
  Copia as chaves da API do Datacar (guardadas com DPAPI neste notebook) para os segredos
  das Edge Functions do Supabase. Nenhuma chave é exibida; o arquivo temporário é apagado.
#>
$ErrorActionPreference = 'Stop'
$CredDir = 'C:\Users\glaub\Desktop\cloude code\.credenciais'
$Lojas = '1162', '1409', '1161'
$tmp = Join-Path $env:TEMP ("sb-secrets-" + [guid]::NewGuid() + '.env')
try {
    $linhas = foreach ($cod in $Lojas) {
        $sec = (Get-Content -LiteralPath (Join-Path $CredDir "$cod.dpapi") -Raw).Trim() | ConvertTo-SecureString
        $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
        try { "DATACAR_TOKEN_$cod=" + [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
    }
    [IO.File]::WriteAllLines($tmp, $linhas)
    $saida = npx --yes supabase secrets set --yes --env-file $tmp 2>&1
    $saida | ForEach-Object { $l = "$_"; foreach ($x in $linhas) { $l = $l.Replace($x.Split('=', 2)[1], '***') }; $l }
} finally {
    if (Test-Path $tmp) { Remove-Item $tmp -Force }
    $linhas = $null
}

