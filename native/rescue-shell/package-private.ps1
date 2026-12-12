# Host-side packaging for a disposable local copy of a licensed ADK x64 media tree.
[CmdletBinding()]
param(
 [Parameter(Mandatory)][string]$Lab,
 [Parameter(Mandatory)][string]$Author,
 [Parameter(Mandatory)][string]$InputWimSha256,
 [string]$Distro='INTA-Rescue-Builder'
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$labRoot=(Resolve-Path -LiteralPath $Lab).ProviderPath
$authorPath=(Resolve-Path -LiteralPath $Author).ProviderPath
if($labRoot -notmatch '^[a-zA-Z]:\\' -or $labRoot -match '[\r\n"]'){throw 'Local staging folder required'}
$signature=Get-AuthenticodeSignature -LiteralPath $authorPath
if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*'){throw 'Invalid ISO author signature'}
function Hash([string]$Path){(Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()}
function Run-Checked([string]$File,[string[]]$Arguments){
 & $File @Arguments
 if($LASTEXITCODE -ne 0){throw "$File failed with code $LASTEXITCODE"}
}
Push-Location -LiteralPath $labRoot
try{
 $media='media-udf'
 $wim="$media/sources/boot.wim"
 $iso='INTA-Rescue-11-x64-0.1.3.iso'
 if(Test-Path -LiteralPath $iso){throw 'An output with this version already exists.'}
 if((Hash $wim) -ne $InputWimSha256){throw 'Source image changed'}
 $kit='../rescue-tools'
 $shell='../rust-target/release/inta-rescue.exe'
 $edition='../INTA-News.txt'
 $source=Get-Item -LiteralPath $edition
 if($source.Length -gt 262144 -or (Get-Content -LiteralPath $edition -TotalCount 1) -ne 'INTA NEWS | OFFLINE EDITION'){throw 'Invalid offline edition'}
 $loader=Get-AuthenticodeSignature -LiteralPath "$media/EFI/Boot/bootx64.efi"
 if($loader.Status -ne 'Valid' -or $loader.SignerCertificate.Issuer -notlike 'CN=Windows UEFI CA 2023,*'){throw 'Unverified EFI loader'}
 $driver=(Resolve-Path "$kit/stage.exe").ProviderPath
 Run-Checked $driver @('check',(Resolve-Path $kit).ProviderPath)
 $hashes=[ordered]@{shell=Hash $shell;tools=Hash "$kit/SHA256SUMS";edition=Hash $edition;fallback=Hash "$PSScriptRoot/inta-rescue.cmd"}
 Copy-Item -LiteralPath "$PSScriptRoot/inta-rescue.cmd" -Destination 'inta-rescue.cmd'
 @('[LaunchApps]','%SYSTEMROOT%\System32\inta-rescue.exe','%SYSTEMROOT%\System32\cmd.exe, /d /k %SYSTEMROOT%\System32\inta-rescue.cmd') | Set-Content 'winpeshl.ini' -Encoding ascii
 $steps=@("add $shell /Windows/System32/inta-rescue.exe",'add winpeshl.ini /Windows/System32/winpeshl.ini','add inta-rescue.cmd /Windows/System32/inta-rescue.cmd',"add $edition /Windows/System32/inta-news.txt","add $kit/payload /INTA/Tools")
 $base=@('-d',$Distro,'--cd',$labRoot,'--exec','/usr/bin/wimlib-imagex')
 $steps | wsl.exe @base update $wim 1 --check
 if($LASTEXITCODE){throw 'WIM update failed'}
 Run-Checked 'wsl.exe' ($base+@('verify',$wim))
 Run-Checked $authorPath @('-bootdata:2#p0,e,betfsboot.com#pEF,e,befisys_noprompt_EX.bin','-u1','-udfver102','-lINTA_WINPE',$media,$iso)
 [ordered]@{version='0.1.3';architecture='amd64';channel='private-lab';iso=$iso;bytes=(Get-Item $iso).Length;sha256=Hash $iso;inputWim=$InputWimSha256;outputWim=Hash $wim;components=$hashes;bootVerification='separate runtime evidence'} |
 ConvertTo-Json -Depth 5 | Set-Content "$iso.json" -Encoding utf8
 Get-Content "$iso.json"
} finally {Pop-Location}
