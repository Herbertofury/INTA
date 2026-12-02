param(
    [Parameter(Mandatory = $true)][string]$Pcrecomp,
    [Parameter(Mandatory = $true)][string]$Emscripten
)

$ErrorActionPreference = 'Stop'
$toolkit = (Resolve-Path -LiteralPath $Pcrecomp).Path
$work = Join-Path $toolkit 'build/oddballz-1996'
$runtime = Join-Path $toolkit 'runtime/win16'
$sdk = (Resolve-Path -LiteralPath $Emscripten).Path
$compiler = Join-Path $sdk 'emcc.py'
$clang = Join-Path (Split-Path $sdk) 'bin/clang.exe'
$sysroot = Join-Path $sdk 'cache/sysroot'
$wasm = Join-Path $work 'work/wasm'
$shared = Join-Path $PSScriptRoot '../petz-catz'
$savedTmp = $env:TMP
$savedTemp = $env:TEMP
if (!(Test-Path -LiteralPath (Join-Path $work 'work/mem_image.bin'))) {
    throw 'Run lift.py against the original Oddballz disc before building the browser adapter.'
}
if (!(Test-Path -LiteralPath $wasm)) { New-Item -ItemType Directory -Path $wasm | Out-Null }
$env:TMP = $wasm
$env:TEMP = $wasm

Push-Location $work
try {
    & python (Join-Path $shared 'prepare-dispatch.py')
    if ($LASTEXITCODE) { throw 'Oddballz dispatch generation failed.' }
    $win16Source = Get-Content -LiteralPath (Join-Path $runtime 'host/win16_impl.c') -Raw
    $formatterStart = $win16Source.IndexOf('static uint16_t format16(')
    $formatterEnd = $win16Source.IndexOf('/* ===== KERNEL: Win16 file API =====')
    if ($formatterStart -lt 0 -or $formatterEnd -le $formatterStart) {
        throw 'The pcrecomp Win16 formatter source could not be located.'
    }
    [IO.File]::WriteAllText((Join-Path $wasm 'win16-format.inc'),
        $win16Source.Substring($formatterStart, $formatterEnd - $formatterStart))
    $tableInput = Get-Item -LiteralPath 'work/src/seg023.c'
    $tablePreparation = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'prepare-tail-calls.py')
    $tableOutput = Join-Path $wasm 'seg023.c'
    $tableTime = Get-Item -LiteralPath $tableOutput -ErrorAction SilentlyContinue
    if (!$tableTime -or $tableTime.LastWriteTimeUtc -lt $tableInput.LastWriteTimeUtc -or
        $tableTime.LastWriteTimeUtc -lt $tablePreparation.LastWriteTimeUtc) {
        & python $tablePreparation.FullName $tableInput.FullName $tableOutput
        if ($LASTEXITCODE) { throw 'Oddballz table generator branch preparation failed.' }
    }
    $inputFiles = Get-ChildItem -LiteralPath 'work/src' -Filter 'seg*.c' | Sort-Object Name
    $inputFiles = @($inputFiles | Where-Object Name -ne $tableInput.Name) +
        @(Get-Item -LiteralPath $tableOutput, 'work/src/_unresolved_stubs.c')
    $objects = foreach ($source in $inputFiles) {
        Join-Path $wasm "$($source.BaseName).o"
    }
    $changed = @(foreach ($source in $inputFiles) {
        $object = Join-Path $wasm "$($source.BaseName).o"
        if (!(Test-Path -LiteralPath $object) -or (Get-Item -LiteralPath $object).LastWriteTimeUtc -lt $source.LastWriteTimeUtc) {
            $source.FullName
        }
    })
    if ($changed) {
        Push-Location $wasm
        try {
            & $clang --target=wasm32-unknown-emscripten "--sysroot=$sysroot" -O1 -mtail-call -c "-I$work/work/runtime" "-I$runtime" @changed
            if ($LASTEXITCODE) { throw 'Oddballz WebAssembly compilation failed.' }
        } finally {
            Pop-Location
        }
    }

    $stubs = Join-Path $wasm '_win16_stubs.o'
    & $clang --target=wasm32-unknown-emscripten "--sysroot=$sysroot" -O1 -mtail-call -c -Iwork/runtime "-I$runtime" `
        '-DWIN87EM___FPMATH=inta_unused_win87_stub' '-DCTL3DV2_CTL3DUNREGISTER=inta_unused_ctl3d_unregister_stub' `
        '-DCOMMDLG_GETSAVEFILENAME=inta_unused_commdlg_save_file_stub' 'work/src/_win16_stubs.c' -o $stubs
    if ($LASTEXITCODE) { throw 'Oddballz Win16 glue compilation failed.' }

    $exports = @(
        '_inta_catz_image_size', '_inta_catz_allocate_image', '_inta_oddballz_load_image',
        '_inta_catz_start_game', '_inta_catz_post_input', '_inta_catz_set_key',
        '_inta_oddballz_dialog_click', '_inta_catz_dialog_change', '_inta_catz_dialog_focus',
        '_inta_catz_stop_game', '_inta_catz_configure_display', '_inta_oddballz_trace'
    ) -join ','
    $output = Join-Path $wasm 'browser-oddballz-host.mjs'
    & python $compiler -O0 --profiling-funcs -mtail-call --no-entry -sMODULARIZE=1 -sJSPI=1 '-sJSPI_EXPORTS=inta_catz_start_game' -sEXPORT_ES6=1 `
        '-sENVIRONMENT=web,worker,node' -sERROR_ON_UNDEFINED_SYMBOLS=0 -sINITIAL_MEMORY=67108864 `
        -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=201326592 `
        -sSTACK_SIZE=8388608 -sFORCE_FILESYSTEM=1 '-sEXPORTED_RUNTIME_METHODS=FS,HEAPU8' "-sEXPORTED_FUNCTIONS=$exports" `
        -include stddef.h -Iwork/runtime "-I$runtime" "-I$runtime/host" "-I$wasm" `
        (Join-Path $PSScriptRoot 'browser-host.c') (Join-Path $shared 'browser-heap.c') `
        'work/wasm/browser-dispatch.c' "$runtime/host/ne_resources.c" @objects $stubs -o $output
    if ($LASTEXITCODE) { throw 'Oddballz WebAssembly link failed.' }
    Write-Output $output
} finally {
    Pop-Location
    $env:TMP = $savedTmp
    $env:TEMP = $savedTemp
}
