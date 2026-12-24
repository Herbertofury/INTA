#!/usr/bin/env bash
set -euo pipefail
fail() { printf 'Android API 26 smoke: %s\n' "$*" >&2; exit 1; }
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] ||
  fail 'requires a disposable GitHub-hosted runner'
case "${GITHUB_EVENT_NAME:-}" in
  pull_request)
    [[ "${GITHUB_REF:-}" =~ ^refs/pull/[0-9]+/merge$ ]] || fail 'wrong ordinary PR checkout'
    ;;
  push)
    [[ "${GITHUB_REF:-}" == refs/heads/main && "${GITHUB_REPOSITORY:-}" == Herbertofury/INTA ]] ||
      fail 'requires the canonical INTA main push'
    ;;
  *) fail 'requires an ordinary PR or canonical main push' ;;
esac
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
[[ "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ && "$(git -C "$root" rev-parse HEAD)" == "$GITHUB_SHA" ]] ||
  fail 'checkout does not match the exact GitHub event commit'
git -C "$root" log -1 --format='Checkout %H tree %T'
timeout --kill-after=5 20 python3 -B "$root/test_verify_optics_abi.py"
timeout --kill-after=5 20 python3 -B "$root/test_manifest_declarations.py"
timeout --kill-after=5 20 python3 -B "$root/test_package_readiness.py"
: "${ANDROID_HOME:?Official Android SDK required}" "${JAVA_HOME_21_X64:?Runner JDK 21 required}" "${RUNNER_TEMP:?}"
export JAVA_HOME="$JAVA_HOME_21_X64" PATH="$JAVA_HOME_21_X64/bin:$PATH"
scratch=$(mktemp -d "$RUNNER_TEMP/inta-api26.XXXXXX")
stop_child() {
  local pid=$1
  [[ -n "$pid" ]] || return 0
  kill "$pid" 2>/dev/null || true
  for _ in {1..10}; do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  kill -KILL "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
}
cleanup() {
  stop_child "${owned_pid:-}"
  stop_child "${adb_pid:-}"
  rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 1' INT TERM
# Host-only failure phases on fictional scratch; no Android tooling is involved.
host_sources="$root/../src/com/inta/mobile"
mkdir -- "$scratch/job-store-host-classes"
timeout --kill-after=5 20 javac --release 11 -Xlint:all -Werror -d "$scratch/job-store-host-classes" \
  "$host_sources/JobTimer.java" "$host_sources/JobStore.java" "$root/JobStorePublishTest.java"
timeout --kill-after=5 10 java -cp "$scratch/job-store-host-classes" com.inta.mobile.JobStorePublishTest \
  "$scratch/job-store-host-data"
export ANDROID_AVD_HOME="$scratch/avd" ANDROID_USER_HOME="$scratch/user"
mkdir -- "$ANDROID_AVD_HOME" "$ANDROID_USER_HOME" "$scratch/classes" "$scratch/dex" "$scratch/catalog-sdk"
sdk="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
if [[ ! -x "$sdk" ]]; then
  sdk=$(find "$ANDROID_HOME/cmdline-tools" -maxdepth 3 -type f -name sdkmanager | sort -V | tail -n 1)
fi
[[ -x "$sdk" && -x "$(dirname "$sdk")/avdmanager" ]] || fail 'official SDK command-line tools missing'
image='system-images;android-26;default;x86_64'
# Query the official stable listing with an empty alternate SDK root so an
# already-installed image cannot hide or impersonate the remote Available row.
timeout --kill-after=5 90 "$sdk" --sdk_root="$scratch/catalog-sdk" --list --channel=0 \
  >"$scratch/catalog" || fail 'stable SDK catalog unavailable'
published=$(awk -F '|' -v image="$image" '
  /^[[:space:]]*Installed packages:/ { section="installed"; next }
  /^[[:space:]]*Available Packages:|^[[:space:]]*Available packages:/ { section="available"; next }
  /^[[:space:]]*Available Updates:/ { section=""; next }
  NF >= 2 {
    sub(/^[[:space:]]+/, "", $1); sub(/[[:space:]]+$/, "", $1)
    sub(/^[[:space:]]+/, "", $2); sub(/[[:space:]]+$/, "", $2)
    if ($1 == image && section == "installed") local_copy++
    if ($1 == image && section == "available") { rows++; revision=$2 }
  }
  END {
    if (local_copy || rows != 1 || revision !~ /^[0-9]+([.][0-9]+)*$/) exit 1
    print revision
  }' "$scratch/catalog") || fail 'missing or ambiguous official Available API 26 image'
timeout --kill-after=5 300 "$sdk" --install "$image" 'platforms;android-26' 'platforms;android-36' \
  'build-tools;36.0.0' 'platform-tools' 'emulator' || fail 'official Android SDK setup failed'
metadata="$ANDROID_HOME/system-images/android-26/default/x86_64/source.properties"
[[ -f "$metadata" ]] || fail 'installed image metadata missing'
revision=$(awk -F= '
  $1 == "AndroidVersion.ApiLevel" { api++; api26=($2 == "26") }
  $1 == "SystemImage.Abi" { abi++; x64=($2 == "x86_64") }
  $1 == "SystemImage.TagId" { tag++; aosp=($2 == "default") }
  $1 == "Pkg.Revision" { n++; rev=$2 }
  END {
    if (api != 1 || abi != 1 || tag != 1 || n != 1 || !api26 || !x64 || !aosp ||
        rev !~ /^[0-9]+([.][0-9]+)*$/) exit 1
    print rev
  }' "$metadata") || fail 'installed image metadata mismatch'
[[ "$revision" == "$published" ]] || fail 'installed image revision disagrees with stable publisher listing'
printf 'Verified image: %s revision %s\n' "$image" "$revision"
java -version
rustc --version
timeout --kill-after=5 10 "$sdk" --version

tools="$ANDROID_HOME/build-tools/36.0.0"
jar26="$ANDROID_HOME/platforms/android-26/android.jar"
adb="$ANDROID_HOME/platform-tools/adb"
emulator="$ANDROID_HOME/emulator/emulator"
timeout --kill-after=5 90 rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
timeout --kill-after=5 180 bash "$root/../build-preview.sh" "$ANDROID_HOME/platforms/android-36/android.jar" "$tools" "$scratch/app"
sha256sum "$scratch/app/inta-mobile-unsigned.apk"
timeout --kill-after=5 20 python3 -B "$root/verify_optics_abi.py" "$scratch/app/inta-mobile-unsigned.apk"
javac --release 11 -Xlint:all -Werror -cp "$jar26" -d "$scratch/classes" "$root/StartupSmoke.java"
"$tools/d8" --release --min-api 26 --lib "$jar26" --output "$scratch/dex" \
  "$scratch/classes/com/inta/mobile/api26smoke/StartupSmoke.class"
"$tools/aapt2" link --manifest "$root/AndroidManifest.xml" -I "$jar26" -o "$scratch/test.apk"
(cd "$scratch/dex"; zip -q -X -j ../test.apk classes.dex)
"$tools/zipalign" -f 4 "$scratch/test.apk" "$scratch/test-aligned.apk"
# Ephemeral identity for this synthetic app/test pair only; never retained or uploaded.
keytool -genkeypair -noprompt -alias ci -keystore "$scratch/ci.p12" -storepass disposable-ci \
  -keyalg RSA -keysize 2048 -validity 1 -dname 'CN=Disposable INTA API 26 CI'
sign_ci() {
  "$tools/apksigner" sign --ks "$scratch/ci.p12" --ks-pass pass:disposable-ci \
    --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled false --v4-signing-enabled false \
    --out "$2" "$1"
}
sign_ci "$scratch/app/inta-mobile-unsigned.apk" "$scratch/app-ci.apk"
sign_ci "$scratch/test-aligned.apk" "$scratch/test-ci.apk"

avd=inta-test-api26
serial=emulator-5584
printf 'no\n' | timeout --kill-after=5 30 "$(dirname "$sdk")/avdmanager" create avd -n "$avd" -k "$image"
unset ANDROID_SERIAL ADB_SERVER_SOCKET ANDROID_ADB_SERVER_ADDRESS
export ANDROID_ADB_SERVER_PORT=15037
# ADB's listener allowlist spells IPv4 loopback "localhost".
endpoint="tcp:localhost:$ANDROID_ADB_SERVER_PORT"
timeout --kill-after=5 10 "$adb" version
timeout --kill-after=5 10 "$tools/aapt2" version
(ulimit -c 0; exec "$adb" -L "$endpoint" server nodaemon) >"$scratch/adb.log" 2>&1 &
adb_pid=$!
report_adb_start_failure() {
  local status=0 reason='unclassified child error'
  wait "$adb_pid" || status=$?
  adb_pid=
  if grep -Fq 'listening on specified hostname currently unsupported' "$scratch/adb.log"; then
    reason='listener hostname unsupported'
  elif grep -Fiq 'address already in use' "$scratch/adb.log"; then
    reason='listener address already in use'
  elif grep -Fiq 'permission denied' "$scratch/adb.log"; then
    reason='listener permission denied'
  fi
  # Print only a fixed category and numeric status, never the child log.
  fail "private ADB exited before readiness (status $status; $reason)"
}
# Do not query an existing listener. Require the socket to belong to this child.
deadline=$((SECONDS + 10))
while :; do
  kill -0 "$adb_pid" 2>/dev/null || report_adb_start_failure
  listener=$(ss -Hlnpt "sport = :$ANDROID_ADB_SERVER_PORT")
  [[ "$listener" == *"pid=$adb_pid,"* ]] && break
  (( SECONDS < deadline )) || fail 'private ADB listener did not become ready'
  sleep 1
done
client() {
  kill -0 "$adb_pid" 2>/dev/null || fail 'private ADB stopped'
  timeout --kill-after=5 "$1" "$adb" -L "$endpoint" "${@:2}"
}
devices=$(client 10 devices | tr -d '\r')
[[ "$devices" == 'List of devices attached' ]] || fail 'private ADB is not empty before disposable emulator boot'
mode=off boot_seconds=540
if [[ -c /dev/kvm && -r /dev/kvm && -w /dev/kvm ]] && timeout --kill-after=5 10 "$emulator" -accel-check; then
  mode=on boot_seconds=180
else
  export ANDROID_I_WANT_MY_TCG=yes
fi
# The bare version command selects the GUI backend, which this job never boots.
# Read the installed tool revision and validate the exact SDK headless ELF.
emulator_home=$(realpath -e -- "$ANDROID_HOME/emulator")
emu_revision=$(awk -F= '
  $1 == "Pkg.Revision" { n++; version=$2 }
  END { if (n != 1 || version !~ /^[0-9]+([.][0-9]+)*$/) exit 1; print version }
' "$emulator_home/source.properties") || fail 'installed SDK emulator revision unavailable'
printf 'Installed SDK emulator package revision: %s\n' "$emu_revision"
headless="$emulator_home/qemu/linux-x86_64/qemu-system-x86_64-headless"
loader=/lib64/ld-linux-x86-64.so.2
[[ -x "$headless" && "$(realpath -e -- "$headless")" == "$headless" && -x "$loader" ]] \
  || fail 'expected SDK x86_64 headless backend or host loader missing'
elf_header=$(LC_ALL=C readelf -hW "$headless") || fail 'cannot inspect SDK headless ELF'
[[ "$elf_header" =~ Class:[[:blank:]]+ELF64 && "$elf_header" =~ Machine:[[:blank:]]+Advanced[[:blank:]]Micro[[:blank:]]Devices[[:blank:]]X86-64 ]] \
  || fail 'SDK headless backend is not an x86_64 ELF'
elf_segments=$(LC_ALL=C readelf -lW "$headless") || fail 'cannot inspect SDK headless interpreter'
[[ "$elf_segments" == *"[Requesting program interpreter: $loader]"* ]] \
  || fail 'unexpected SDK headless ELF interpreter'
headless_digest=$(sha256sum <"$headless") || fail 'cannot hash SDK headless ELF'
headless_digest=${headless_digest%% *}
[[ "$headless_digest" =~ ^[0-9a-f]{64}$ ]] || fail 'invalid SDK headless ELF digest'
printf 'SDK x86_64 headless ELF SHA-256: %s\n' "$headless_digest"
printf 'API 26 emulator acceleration: %s; boot limit: %ss\n' "$mode" "$boot_seconds"
"$emulator" -avd "$avd" -port 5584 -accel "$mode" -no-window -no-audio -no-snapshot -no-boot-anim \
  -camera-back none -camera-front none -gpu swiftshader >"$scratch/emulator.log" 2>&1 &
owned_pid=$!
guest() { client "$1" -s "$serial" "${@:2}"; }
deadline=$((SECONDS + boot_seconds))
until [[ "$(guest 5 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" == 1 ]]; do
  kill -0 "$owned_pid" 2>/dev/null || { tail -20 "$scratch/emulator.log" >&2; fail 'emulator exited before boot'; }
  (( SECONDS < deadline )) || fail 'boot deadline elapsed; no API 26 evidence'
  sleep 2
done
require_backend() {
  [[ "$(readlink -e "/proc/$owned_pid/exe")" == "$headless" ]] || fail 'owned boot used an unexpected emulator backend'
}
budgeted_read() {
  local limit=$1 transport=$2 left=$((deadline - SECONDS - 5))
  shift 2
  # Reserve the private client's existing five-second TERM-to-KILL allowance.
  (( left > 0 )) || return 124
  if (( limit > left )); then limit=$left; fi
  "$transport" "$limit" "$@"
}
read_once() {
  local stage=$1 output status=0
  shift
  output=$(budgeted_read "$@" 2>&1) || status=$?
  (( status == 0 )) || fail "$stage failed (exit $status)"
  printf '%s' "${output//$'\r'/}"
}
require_backend
devices=$(read_once 'post-boot private ADB device list' 10 client devices)
[[ "$devices" == $'List of devices attached\nemulator-5584\tdevice' ]] || fail 'unexpected ADB devices or state'
avd_name=$(read_once 'owned AVD name read' 8 guest emu avd name)
[[ "$avd_name" == $'inta-test-api26\nOK' ]] || fail 'wrong AVD'
qemu_flag=$(read_once 'guest emulator flag read' 8 guest shell getprop ro.kernel.qemu)
guest_sdk=$(read_once 'guest SDK read' 8 guest shell getprop ro.build.version.sdk)
guest_abi=$(read_once 'guest ABI read' 8 guest shell getprop ro.product.cpu.abi)
[[ "$qemu_flag" == 1 && "$guest_sdk" == 26 && "$guest_abi" == x86_64 ]] || fail 'wrong guest type, SDK or ABI'

# boot_completed is not proof that package Binder replies. Poll read-only
# on the verified guest, without extending the original boot deadline.
# Even if the health probe succeeds, the next package-list read can time
# out while this old software-emulated guest finishes settling. Require
# both reads in the existing budget before permitting the first install.
pm_ready=no pm_last='not attempted'
while (( SECONDS + 5 < deadline )); do
  require_backend
  pm_status=0
  pm_health=$(budgeted_read 12 guest shell 'service check package && pm path android' 2>&1) || pm_status=$?
  if (( pm_status != 0 )); then
    pm_last="exit $pm_status"
  elif [[ "${pm_health//$'\r'/}" == $'Service package: found\npackage:/system/framework/framework-res.apk' ]]; then
    require_backend
    list_status=0
    installed=$(budgeted_read 12 guest shell pm list packages com.inta.mobile 2>&1) || list_status=$?
    if (( list_status == 124 )); then
      pm_last='fresh package list timed out (exit 124)'
    elif (( list_status != 0 )); then
      fail "fresh package list failed (exit $list_status)"
    else
      [[ -z "${installed//$'\r'/}" ]] || fail 'INTA package already present on guest'
      pm_ready=yes
      break
    fi
  else
    pm_last='unexpected reply'
  fi
  if (( SECONDS + 5 < deadline )); then sleep 1; fi
done
[[ "$pm_ready" == yes ]] || fail "PackageManager readiness exhausted boot budget ($pm_last)"
printf 'Verified disposable guest: SDK 26, ABI x86_64\n'
install_ci() {
  local output
  output=$(guest 60 install "$1" | tr -d '\r') || fail "$2 install failed"
  [[ "$(tail -n 1 <<<"$output")" == Success ]] || fail "$2 install lacked success"
}
install_ci "$scratch/app-ci.apk" app
install_ci "$scratch/test-ci.apk" probe
guest 65 shell am instrument -w -r com.inta.mobile.api26smoke/.StartupSmoke 2>&1 \
  | tr -d '\r' | tee "$scratch/result"
# Oreo's pretty reporter suppresses the terminal code when stream is present.
# This probe only emits a finish Bundle with one key, so reject all other
# nonblank raw output (including failures, status records and extra results).
awk '
  /^[[:space:]]*$/ { next }
  phase == 0 && $0 == "INSTRUMENTATION_RESULT: stream=" { phase=1; next }
  phase == 1 && $0 == "INTA_ANDROID_API26_LAUNCH_OK" { phase=2; next }
  phase == 2 && $0 == "INTA_ANDROID_API26_APPEARANCE_OK" { phase=3; next }
  phase == 3 && $0 == "INSTRUMENTATION_CODE: -1" { phase=4; next }
  { failed=1 }
  END { exit !(phase == 4 && !failed) }
' "$scratch/result" || fail 'missing, ambiguous, or failed raw native startup result'
