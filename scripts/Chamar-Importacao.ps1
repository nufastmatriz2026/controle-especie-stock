<#
  Chama a função importar-datacar do Supabase com a chave do agendador (guardada com DPAPI).
  -Acao importar | resumo     -Desde AAAA-MM-DD (opcional, reimporta desde essa data)
  Devolve o JSON da resposta (ok, inseridos, mensagem e, no resumo, texto).
#>
param([ValidateSet('importar','resumo')][string]$Acao = 'importar', [string]$Desde)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Url = 'https://fopvsmmhkhxelwywgeav.supabase.co/functions/v1/importar-datacar'
$sec = (Get-Content 'C:\Users\glaub\Desktop\cloude code\.credenciais\especie-cron.dpapi' -Raw).Trim() | ConvertTo-SecureString
$seg = [Net.NetworkCredential]::new('', $sec).Password
$corpo = @{ acao = $Acao }
if ($Desde) { $corpo.desde = $Desde }
try {
    $r = Invoke-WebRequest -Uri $Url -Method Post -Headers @{ 'x-cron-secret' = $seg } -ContentType 'application/json' `
        -Body ($corpo | ConvertTo-Json -Compress) -UseBasicParsing -TimeoutSec 240
    [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
} finally { $seg = $null }
