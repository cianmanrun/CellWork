[CmdletBinding(DefaultParameterSetName='Check')]
param(
  [Parameter(Mandatory,ParameterSetName='Setup')][switch]$Setup,
  [Parameter(ParameterSetName='Check')][switch]$Check,
  [Parameter(Mandatory,ParameterSetName='Set')][ValidatePattern('^[1-9A-HJ-NP-Za-km-z]{32,44}$')][string]$CA,
  [Parameter(Mandatory,ParameterSetName='Clear')][switch]$Clear
)
$ErrorActionPreference='Stop'
$keyName='CellWork.PublicCA.v1'
$url='https://cellwork-colony.vercel.app/api/identity'
if(-not [Security.Cryptography.CngKey]::Exists($keyName)){
  if(-not $Setup){throw 'Missing publisher key. Use the enrolled Windows account.'}
  $options=[Security.Cryptography.CngKeyCreationParameters]::new()
  $options.ExportPolicy=[Security.Cryptography.CngExportPolicies]::None
  $options.KeyUsage=[Security.Cryptography.CngKeyUsages]::Signing
  $key=[Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::ECDsaP256,$keyName,$options)
}else{
  $key=[Security.Cryptography.CngKey]::Open($keyName)
}
try {
  if($Setup){
    $blob=$key.Export([Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
    if($blob.Length -ne 72){throw 'Wrong key format'}
    return [Convert]::ToBase64String($blob[8..71])
  }
  $mode=if($CA){'set'}elseif($Clear){'clear'}else{'check'}
  $before=Invoke-RestMethod -Uri ($url+'?read='+[Guid]::NewGuid()) -MaximumRedirection 0 -TimeoutSec 10
  if($null -eq $before.revision -or !$before.now){throw 'Missing revision'}
  $rev=[int]$before.revision
  $time=[long]$before.now
  $value=if($CA){$CA}else{'-'}
  $message="cellwork-colony.vercel.app/ca/v1|$mode|$rev|$time|$value"
  $signer=[Security.Cryptography.ECDsaCng]::new($key)
  try{
    $signer.HashAlgorithm=[Security.Cryptography.CngAlgorithm]::Sha256
    $sig=$signer.SignData([Text.Encoding]::ASCII.GetBytes($message))
  } finally {$signer.Dispose()}
  $body=@{op=$mode;revision=$rev;time=$time;value=$value;signature=[Convert]::ToBase64String($sig)} | ConvertTo-Json -Compress
  $result=Invoke-RestMethod -Uri $url -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 12 -MaximumRedirection 0
  $expected=if($mode -eq 'check'){$before.ca}elseif($mode -eq 'set'){$CA}else{$null}
  if($result.ca -cne $expected -or $result.revision -ne ($rev+[int]($mode -ne 'check'))){throw 'Unexpected publication response. Check the public record.'}
  $result | Select-Object revision,ca,x
} finally {$key.Dispose()}
