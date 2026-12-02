param(
    [Parameter(Mandatory = $true)][string]$Translation,
    [Parameter(Mandatory = $true)][string]$Pcrecomp,
    [Parameter(Mandatory = $true)][string]$Emscripten
)

$ErrorActionPreference = 'Stop'
$translationRoot = (Resolve-Path -LiteralPath $Translation).Path
$recomp = Join-Path (Resolve-Path -LiteralPath $Pcrecomp).Path 'runtime/win16'
$compiler = Join-Path (Resolve-Path -LiteralPath $Emscripten).Path 'emcc.py'
$wasm = Join-Path $translationRoot 'work/wasm'
if (!(Test-Path -LiteralPath $wasm -PathType Container)) { New-Item -ItemType Directory -Path $wasm | Out-Null }
$savedTmp = $env:TMP
$savedTemp = $env:TEMP
$env:TMP = $wasm
$env:TEMP = $wasm

function Compile([string]$Source, [string]$Object, [string[]]$Options = @()) {
    & python $compiler -O1 -mtail-call -Iwork/src -Iwork/runtime "-I$recomp" @Options -c $Source -o $Object
    if ($LASTEXITCODE) { throw "Catz WebAssembly compilation failed for $Source" }
}

Push-Location $translationRoot
try {
    $prepare = Join-Path $PSScriptRoot '../../scripts/prepare-catz-translation.mjs'
    & python (Join-Path $PSScriptRoot 'prepare-dispatch.py')
    if ($LASTEXITCODE) { throw 'Catz dispatch preparation failed' }

    $objects = @()
    foreach ($source in Get-ChildItem -LiteralPath 'work/src' -Filter 'seg*.c' | Sort-Object Name) {
        $name = $source.BaseName
        $inputFile = $source.FullName
        $options = @()
        if ($name -in @('seg034','seg063')) {
            $variant = if ($name -eq 'seg034') { 'panel' } else { 'registration' }
            $inputFile = Join-Path $wasm "browser-$name.c"
            & node $prepare $source.FullName $inputFile $variant
            if ($LASTEXITCODE) { throw "Catz browser translation preparation failed for $name" }
            $name = "browser-$name"
            $options = if ($variant -eq 'panel') { @('-DINTA_CATZ_BROWSER_PANEL') } else { @('-DINTA_CATZ_REGISTRATION_FREE') }
        }
        $object = Join-Path $wasm "$name.o"
        if (!(Test-Path -LiteralPath $object) -or (Get-Item -LiteralPath $object).LastWriteTimeUtc -lt (Get-Item -LiteralPath $inputFile).LastWriteTimeUtc) {
            Compile $inputFile $object $options
        }
        $objects += $object
    }
    $win16Stubs = Join-Path $wasm '_win16_stubs.o'
    $unresolved = Join-Path $wasm '_unresolved_stubs.o'
    Compile 'work/src/_win16_stubs.c' $win16Stubs @(
        '-DWIN87EM___FPMATH=inta_unused_win87_stub',
        '-DCTL3DV2_CTL3DUNREGISTER=inta_unused_ctl3d_unregister_stub',
        '-DCOMMDLG_GETSAVEFILENAME=inta_unused_commdlg_save_file_stub'
    )
    Compile 'work/src/_unresolved_stubs.c' $unresolved
    $objects = @($unresolved, $win16Stubs) + $objects
    $exports = @(
        '_inta_catz_image_size','_inta_catz_allocate_image','_inta_catz_load_dll','_inta_catz_start_game',
        '_inta_catz_set_key','_inta_catz_post_input','_inta_catz_dialog_command','_inta_catz_dialog_change',
        '_inta_catz_dialog_focus','_inta_catz_dialog_check','_inta_catz_dialog_scroll',
        '_inta_catz_set_shelf_position','_inta_catz_show_shelf','_inta_catz_set_shelf_layer',
        '_inta_catz_set_scene','_inta_catz_stop_game','_inta_catz_configure_display','_inta_catz_adopt','_inta_catz_can_adopt'
    ) -join ','
    $output = Join-Path $wasm 'browser-libmain-host.mjs'
    & python $compiler -O0 -mtail-call --no-entry -sMODULARIZE=1 -sJSPI=1 '-sJSPI_EXPORTS=inta_catz_start_game' -sEXPORT_ES6=1 `
        '-sENVIRONMENT=web,worker,node' -sWARN_ON_UNDEFINED_SYMBOLS=0 -sERROR_ON_UNDEFINED_SYMBOLS=0 -sINITIAL_MEMORY=67108864 `
        -sSTACK_SIZE=8388608 -sFORCE_FILESYSTEM=1 '-sEXPORTED_RUNTIME_METHODS=FS,HEAPU8' "-sEXPORTED_FUNCTIONS=$exports" `
        -include stddef.h -Iwork/runtime "-I$recomp" "-I$recomp/host" (Join-Path $PSScriptRoot 'browser-libmain.c') `
        (Join-Path $PSScriptRoot 'browser-heap.c') 'work/wasm/browser-dispatch.c' "$recomp/host/ne_resources.c" runtime/game.c @objects `
        '-Wl,--error-limit=4' -o $output
    if ($LASTEXITCODE) { throw 'Catz WebAssembly link failed' }
    Write-Output $output
} finally {
    Pop-Location
    $env:TMP = $savedTmp
    $env:TEMP = $savedTemp
}
