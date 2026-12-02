param(
    [Parameter(Mandatory = $true)][string]$Translation,
    [Parameter(Mandatory = $true)][string]$Pcrecomp,
    [Parameter(Mandatory = $true)][string]$Emscripten
)

$ErrorActionPreference = 'Stop'
$translationRoot = (Resolve-Path -LiteralPath $Translation).Path
$pcrecompRoot = (Resolve-Path -LiteralPath $Pcrecomp).Path
$runtime = Join-Path $pcrecompRoot 'runtime/win16'
$compiler = Join-Path (Resolve-Path -LiteralPath $Emscripten).Path 'emcc.py'
$wasm = Join-Path $translationRoot 'work/wasm'
if (!(Test-Path -LiteralPath $wasm -PathType Container)) { New-Item -ItemType Directory -Path $wasm | Out-Null }
$savedTmp = $env:TMP
$savedTemp = $env:TEMP
$env:TMP = $wasm
$env:TEMP = $wasm

Push-Location $translationRoot
try {
    $shared = Join-Path $PSScriptRoot '../petz-catz'
    & python (Join-Path $shared 'prepare-dispatch.py')
    if ($LASTEXITCODE) { throw 'Dogz dispatch preparation failed' }
    & python -B (Join-Path $PSScriptRoot 'prepare-imports.py') $pcrecompRoot
    if ($LASTEXITCODE) { throw 'Dogz import fixup preparation failed' }
    $objects = foreach ($source in Get-ChildItem -LiteralPath 'work/src' -Filter 'seg*.c' | Sort-Object Name) {
        # THINK's KERNEL ordinal 131 is the parameterless GetDOSEnvironment.
        # The fallback map used by this translation named it GetProfileString.
        $usesDosEnvironment = Select-String -LiteralPath $source.FullName -Pattern '\bKERNEL_GETPROFILESTRING\b' -Quiet
        $objectName = $source.BaseName
        $compileSource = $source.FullName
        if ($objectName -in 'seg006', 'seg041') {
            # Preserve the original jumps in the puppy animation and Win16 message loops.
            $tailCalls = Join-Path $PSScriptRoot '../petz-oddballz/prepare-tail-calls.py'
            $compileSource = Join-Path $wasm "$objectName-tail-calls.c"
            if (!(Test-Path -LiteralPath $compileSource) -or
                (Get-Item -LiteralPath $compileSource).LastWriteTimeUtc -lt $source.LastWriteTimeUtc -or
                (Get-Item -LiteralPath $compileSource).LastWriteTimeUtc -lt (Get-Item -LiteralPath $tailCalls).LastWriteTimeUtc) {
                & python -B $tailCalls $source.FullName $compileSource
                if ($LASTEXITCODE) { throw 'Dogz tail call preparation failed' }
            }
        }
        if ($usesDosEnvironment) { $objectName += '-dos-environment' }
        $object = Join-Path $wasm "$objectName.o"
        if (!(Test-Path -LiteralPath $object) -or
            (Get-Item -LiteralPath $object).LastWriteTimeUtc -lt (Get-Item -LiteralPath $compileSource).LastWriteTimeUtc) {
            $defines = @()
            if ($usesDosEnvironment) { $defines += '-DKERNEL_GETPROFILESTRING=KERNEL_GETDOSENVIRONMENT' }
            & python $compiler -O1 -mtail-call -Iwork/src -Iwork/runtime "-I$runtime" @defines -c $compileSource -o $object
            if ($LASTEXITCODE) { throw "Dogz WebAssembly compilation failed for $source" }
        }
        $object
    }
    $stubs = Join-Path $wasm '_win16_stubs.o'
    & python $compiler -O1 -mtail-call -Iwork/runtime "-I$runtime" `
        '-DWIN87EM___FPMATH=inta_unused_win87_stub' '-DCTL3DV2_CTL3DUNREGISTER=inta_unused_ctl3d_unregister_stub' `
        '-DCOMMDLG_GETSAVEFILENAME=inta_unused_commdlg_save_file_stub' `
        'work/src/_win16_stubs.c' -c -o $stubs
    if ($LASTEXITCODE) { throw 'Dogz import preparation failed' }
    $exports = @(
        '_inta_catz_image_size','_inta_catz_allocate_image','_inta_catz_load_dll','_inta_catz_start_game',
        '_inta_catz_post_input','_inta_catz_dialog_command','_inta_catz_dialog_change',
        '_inta_catz_stop_game','_inta_catz_configure_display','_inta_dogz_describe_windows','_inta_dogz_input'
    ) -join ','
    $output = Join-Path $wasm 'browser-dogz-host.mjs'
    & python $compiler -O0 -g2 -mtail-call --no-entry -sMODULARIZE=1 -sJSPI=1 '-sJSPI_EXPORTS=inta_catz_start_game' -sEXPORT_ES6=1 `
        '-sENVIRONMENT=web,worker,node' -sERROR_ON_UNDEFINED_SYMBOLS=0 -sWARN_ON_UNDEFINED_SYMBOLS=0 -sINITIAL_MEMORY=67108864 `
        -sSTACK_SIZE=8388608 -sFORCE_FILESYSTEM=1 '-sEXPORTED_RUNTIME_METHODS=FS,HEAPU8' "-sEXPORTED_FUNCTIONS=$exports" `
        -include stddef.h -Iwork/runtime -Iwork/wasm "-I$runtime" "-I$runtime/host" `
        (Join-Path $PSScriptRoot 'browser-host.c') (Join-Path $shared 'browser-heap.c') `
        'work/wasm/browser-dispatch.c' "$runtime/host/ne_resources.c" @objects $stubs -o $output
    if ($LASTEXITCODE) { throw 'Dogz WebAssembly link failed' }
    Write-Output $output
} finally {
    Pop-Location
    $env:TMP = $savedTmp
    $env:TEMP = $savedTemp
}
