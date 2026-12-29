<#
  Envia pelo WhatsApp (linha Business 31 97317-1998) o resumo do dinheiro em espécie das 3 lojas.
  1) chama a função do Supabase, que importa as vendas em dinheiro do Datacar e monta o texto;
  2) manda para os destinos de scripts\destinos-especie.json ("eu", "grupo:Nome do grupo" ou número com DDI+DDD).
  Agendado no Windows às 9h30, 12h, 16h e 20h (tarefa StockPneus_WhatsApp_DinheiroEspecie).
  -SemEnviar: só mostra o texto.
#>
param([switch]$SemEnviar)
$ErrorActionPreference = 'Stop'
$Raiz = Split-Path $PSScriptRoot -Parent
$LogDir = Join-Path $Raiz 'logs'
New-Item -ItemType Directory -Force $LogDir | Out-Null
$Log = Join-Path $LogDir 'envios-whatsapp.log'
function Write-Log($m) { Add-Content -Path $Log -Value ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $m) -Encoding UTF8 }

try {
    $bruto = & (Join-Path $PSScriptRoot 'Chamar-Importacao.ps1') -Acao resumo
    $resp = $bruto | ConvertFrom-Json
    if (-not $resp.texto) { throw "a função não devolveu o texto: $bruto" }
    $texto = $resp.texto
    # imagem do dashboard (se falhar, manda só o texto)
    $dir = Join-Path $LogDir 'dashboard'
    New-Item -ItemType Directory -Force $dir | Out-Null
    $json = Join-Path $dir 'resposta.json'; $png = Join-Path $dir 'dashboard.png'
    [IO.File]::WriteAllText($json, $bruto, (New-Object Text.UTF8Encoding $false))
    if (Test-Path $png) { Remove-Item $png -Force }
    try { node (Join-Path $PSScriptRoot 'dashboard-whatsapp.mjs') $json $png | Out-Null } catch { Write-Log "AVISO: dashboard não gerado: $($_.Exception.Message)" }
    $temImagem = Test-Path $png
    if ($SemEnviar) { $texto; if ($temImagem) { "Imagem: $png" }; return }

    $cfg = Join-Path $PSScriptRoot 'destinos-especie.json'
    $destinos = if (Test-Path $cfg) { @((Get-Content $cfg -Raw -Encoding UTF8 | ConvertFrom-Json).destinos) } else { @('eu') }
    $env:WA_SESSAO = 'C:\Users\glaub\Desktop\cloude code\.credenciais\wa-sessao-business'
    $erros = 0
    Push-Location 'C:\Users\glaub\Desktop\cloude code\scripts\whatsapp-web'
    try {
        foreach ($d in $destinos) {
            $alvo = if ($d -eq 'eu') { @() } elseif ($d -like 'grupo:*') { @('--grupo', $d.Substring(6)) } else { @('--para', $d) }
            $saida = if ($temImagem) { node wa.js enviar @alvo --arquivo $png --texto $texto } else { node wa.js enviar @alvo --texto $texto }
            if ($saida -notmatch '"ok":true') { $erros++ }
            Write-Log "[$d] importação ok=$($resp.ok) -> $saida"
            $saida
        }
    } finally { Pop-Location }
    if ($erros) { throw "$erros destino(s) falharam; veja o log" }
} catch {
    Write-Log "ERRO: $($_.Exception.Message)"
    throw
}
