# Generates one WAV per shot from voiceover/script.json using the built-in Windows "Microsoft Mark" voice.
#   powershell -ExecutionPolicy Bypass -File voiceover/make-clips.ps1 [-Rate 1.0] [-Voice "Microsoft Mark"]
param([double]$Rate = 1.0, [string]$Voice = "Microsoft Mark")

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]

# PowerShell 5.1 helper to await WinRT async operations.
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [type]$resultType) {
  $t = $asTask.MakeGenericMethod($resultType).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result
}

$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path $dir "clips"
New-Item -ItemType Directory -Force $out | Out-Null

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$synth.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -eq $Voice } | Select-Object -First 1
$synth.Options.SpeakingRate = $Rate

$shots = Get-Content (Join-Path $dir "script.json") -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($s in $shots) {
  $stream = Await ($synth.SynthesizeTextToStreamAsync($s.text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  $size = [uint32]$stream.Size
  $null = Await ($reader.LoadAsync($size)) ([uint32])
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  $file = Join-Path $out ("shot{0:D2}.wav" -f [int]$s.shot)
  [System.IO.File]::WriteAllBytes($file, $bytes)
  "shot {0}: {1} bytes" -f $s.shot, $size
}
