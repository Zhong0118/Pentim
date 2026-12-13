$ErrorActionPreference = "Stop"
$version = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
$dir = Join-Path $env:RUNNER_TEMP 'pentim-windows'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$setups = @(Get-ChildItem 'src-tauri/target/release/bundle/nsis/*setup.exe')
if ($setups.Count -ne 1) { throw 'Expected one x64 NSIS installer' }
$name = "Pentim-$version-x64-setup.exe"
$exe = Join-Path $dir $name
Copy-Item $setups[0].FullName $exe
Copy-Item ($setups[0].FullName + '.sig') "$exe.sig"
$digest = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -Encoding ascii "$exe.sha256" "$digest  $name"

$env:PENTIM_UPDATE_DIR = $dir
cargo test --locked --manifest-path src-tauri/Cargo.toml --test updater -- --ignored
if ($LASTEXITCODE) { throw 'Signed Windows update check failed' }

$destination = Join-Path $env:RUNNER_TEMP 'pentim-installed'
$setup = Start-Process -FilePath $exe -ArgumentList '/S',"/D=$destination" -PassThru
if (!$setup.WaitForExit(120000) -or $setup.ExitCode -ne 0) { throw 'Silent installation failed' }
$binary = Join-Path $destination 'pentim.exe'
node tests/release/windows-smoke.mjs $binary
if ($LASTEXITCODE) { throw 'Installed executable check failed' }
powershell.exe -NoProfile -NonInteractive -File tests/release/windows-ui.ps1 -Binary $binary
if ($LASTEXITCODE) { throw 'Installed app smoke test failed' }
