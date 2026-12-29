<#
  Ajusta só as opções de login do projeto pela Management API do Supabase, usando a chave
  que o Supabase CLI guardou no Gerenciador de Credenciais do Windows (nunca exibida).
  Sem -Aplicar: só mostra os valores atuais.
#>
param([switch]$Aplicar)
$ErrorActionPreference = 'Stop'
$Ref = 'fopvsmmhkhxelwywgeav'
Add-Type -Namespace W -Name Cred -MemberDefinition @'
[DllImport("advapi32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
public static extern bool CredRead(string target, int type, int flags, out IntPtr cred);
[DllImport("advapi32.dll")] public static extern void CredFree(IntPtr cred);
[StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
public struct CREDENTIAL { public int Flags; public int Type; public string TargetName; public string Comment;
  public long LastWritten; public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
  public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName; }
'@
$p = [IntPtr]::Zero
if (-not [W.Cred]::CredRead('Supabase CLI:supabase', 1, 0, [ref]$p)) { throw 'Login do Supabase CLI não encontrado' }
try {
    $c = [Runtime.InteropServices.Marshal]::PtrToStructure($p, [type][W.Cred+CREDENTIAL])
    $bytes = New-Object byte[] $c.CredentialBlobSize
    [Runtime.InteropServices.Marshal]::Copy($c.CredentialBlob, $bytes, 0, $bytes.Length)
} finally { [W.Cred]::CredFree($p) }
$tok = [Text.Encoding]::UTF8.GetString($bytes).Trim([char]0)
if ($tok -notmatch '^sbp_') { $tok = [Text.Encoding]::Unicode.GetString($bytes).Trim([char]0) }
if ($tok -match '^go-keyring-base64:(.+)$') { $tok = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Matches[1])) }
$h = @{ Authorization = "Bearer $tok" }
$u = "https://api.supabase.com/v1/projects/$Ref/config/auth"
try {
    if ($Aplicar) {
        $corpo = @{
            disable_signup = $true
            site_url = 'https://nufastmatriz2026.github.io/controle-especie-stock/'
            uri_allow_list = 'https://nufastmatriz2026.github.io/controle-especie-stock/**'
            password_min_length = 8
        } | ConvertTo-Json
        Invoke-RestMethod -Method Patch -Uri $u -Headers $h -ContentType 'application/json' -Body $corpo | Out-Null
    }
    $a = Invoke-RestMethod -Uri $u -Headers $h
    [pscustomobject]@{ cadastro_publico_desativado = $a.disable_signup; site_url = $a.site_url; redirecionamentos = $a.uri_allow_list; senha_minima = $a.password_min_length }
} finally { $tok = $null; $h = $null }
