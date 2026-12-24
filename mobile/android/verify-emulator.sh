#!/usr/bin/env bash
set -euo pipefail
if (( $# != 5 )); then
  printf '%s\n' 'Usage: bash verify-emulator.sh ANDROID_JAR BUILD_TOOLS ADB TEST_AVD NEW_OUTPUT_DIRECTORY' >&2
  exit 2
fi
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
jar=$(realpath -- "$1")
tools=$(realpath -- "$2")
adb=$(realpath -- "$3")
avd=$4
[[ "$avd" =~ ^inta-test-[a-zA-Z0-9_-]+$ ]]
mkdir -- "$5"
out=$(cd -- "$5" && pwd)
scratch=$(mktemp -d "$out/.verify.XXXXXX")
cleanup() {
  if [[ -n "${owned_pid:-}" ]]; then
    timeout 12 "$adb" -s emulator-5584 logcat -d -b crash > "$out/android-crash.log" 2>&1 || true
    kill "$owned_pid" 2>/dev/null || true
    wait "$owned_pid" 2>/dev/null || true
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
serial=emulator-5584
"$adb" start-server
# A populated test AVD is not valid evidence. Run only on a fresh CI-owned emulator.
if "$adb" devices | awk -v serial="$serial" '$1 == serial { matched=1 } END { exit !matched }'; then
  printf '%s\n' 'The test emulator serial is already in use.' >&2
  exit 2
fi
: "${ANDROID_HOME:?Android SDK required}"
mode=${INTA_ANDROID_EMULATOR_ACCEL:-on}
[[ "$mode" == on || "$mode" == off ]]
boot_seconds=180
if [[ "$mode" == off ]]; then
  # Official software emulation for test builders without access to /dev/kvm.
  export ANDROID_I_WANT_MY_TCG=yes
  boot_seconds=540
fi
"$ANDROID_HOME/emulator/emulator" -avd "$avd" -port 5584 -accel "$mode" -no-window -no-audio \
  -no-snapshot -no-boot-anim -camera-back none -camera-front none -gpu swiftshader_indirect \
  >"$out/emulator.log" 2>&1 &
owned_pid=$!
await_boot() {
  deadline=$((SECONDS + boot_seconds))
  while (( SECONDS < deadline )); do
    kill -0 "$owned_pid" || { tail -30 "$out/emulator.log"; exit 2; }
    booted=$(timeout 5 "$adb" -s "$serial" shell getprop sys.boot_completed 2>/dev/null || true)
    [[ "$booted" == 1 ]] && break
    sleep 2
  done
  if [[ "${booted:-}" != 1 ]]; then
    printf 'Android boot did not complete within %s seconds (acceleration %s).\n' "$boot_seconds" "$mode" >&2
    "$adb" devices -l
    tail -50 "$out/emulator.log"
    exit 2
  fi
}
require_fresh_package() {
  local installed
  installed=$("$adb" -s "$serial" shell pm list packages com.inta.mobile)
  [[ ! "$installed" =~ (^|[[:space:]])package:com[.]inta[.]mobile([[:space:]]|$) ]] || { echo 'Upgrade proof requires an unpopulated test emulator.' >&2; exit 2; }
}
run_stage() {
  local step=$1
  "$adb" -s "$serial" shell am force-stop com.inta.mobile
  if [[ "$step" == resume ]]; then sleep 2; fi
  if ! timeout "${2:-80}" "$adb" -s "$serial" shell am instrument -w -e stage "$step" "$test_id" | tee "$out/$step.log" ||
     ! grep -Fxq "INTA_ANDROID_ACCEPTANCE_OK $step" "$out/$step.log"; then
    printf 'Native acceptance failed in stage %s. Crash buffer from the dedicated synthetic test guest:\n' "$step" >&2
    timeout 12 "$adb" -s "$serial" logcat -d -b crash -t 120 >&2 || true
    return 1
  fi
}
if [[ -n "${INTA_OWNER_SIGNED_APK:-}" ]]; then
  [[ "$avd" == inta-test-owner ]]
  : "${INTA_PRIOR_SIGNED_APK:?Provide exact public preview.3 APK}"
  : "${INTA_OWNER_APK_SHA256:?Provide the exact expected candidate SHA-256}"
  public_signer=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["signerSha256"])' "$root/upgrade-baseline.json")
  proof="$out/owner-install.txt"
  python3 "$root/verify-release.py" baseline "$tools" "$INTA_PRIOR_SIGNED_APK" > "$proof"
  python3 "$root/verify-release.py" signed "$tools" "$INTA_OWNER_SIGNED_APK" \
    --signer "$public_signer" --digest "$INTA_OWNER_APK_SHA256" >> "$proof"
  "$tools/zipalign" -c -P 16 4 "$INTA_OWNER_SIGNED_APK"
  await_boot
  require_fresh_package
  "$adb" -s "$serial" install "$INTA_PRIOR_SIGNED_APK"
  python3 "$root/verify-owner-upgrade.py" "$adb" "$serial" record
  "$adb" -s "$serial" install -r "$INTA_OWNER_SIGNED_APK"
  python3 "$root/verify-owner-upgrade.py" "$adb" "$serial" check
  printf '%s\n' 'Exact owner-signed preview.3 upgraded in place and preserved its checklist on the dedicated test emulator.' >> "$proof"
  exit 0
fi
[[ "$avd" != inta-test-owner ]]
bash "$root/build-preview.sh" "$jar" "$tools" "$scratch/app" > "$out/build.log"
mkdir "$scratch"/{classes,dex}
javac --release 11 -Xlint:all -Werror -cp "$jar" -d "$scratch/classes" \
  "$root"/instrumentation/com/inta/mobile/test/{OfflineJobAcceptance,DraftPickerAcceptance,InvoiceTaskAcceptance,StalledDiagnosticProvider}.java
mapfile -d '' -t classes < <(find "$scratch/classes" -name '*.class' -print0 | sort -z)
"$tools/d8" --release --min-api 26 --lib "$jar" --output "$scratch/dex" "${classes[@]}"
"$tools/aapt2" link --manifest "$root/instrumentation/AndroidManifest.xml" -I "$jar" -o "$scratch/test-unsigned.apk"
(cd "$scratch/dex"; zip -q -X -j ../test-unsigned.apk classes.dex)
"$tools/zipalign" -f -p 4 "$scratch/test-unsigned.apk" "$scratch/test-aligned.apk"
keytool -genkeypair -noprompt -alias ci -keystore "$scratch/ci-only.p12" -storepass local-ci-key \
  -keypass local-ci-key -keyalg RSA -keysize 2048 -validity 1 -dname 'CN=Disposable INTA CI' > "$scratch/keygen.log" 2>&1
unsigned="$scratch/app/inta-mobile-unsigned.apk"
expected=$(sha256sum < "$unsigned")
keytool -exportcert -alias ci -keystore "$scratch/ci-only.p12" -storepass local-ci-key -file "$scratch/ci-cert.der"
signer=$(sha256sum < "$scratch/ci-cert.der")
revision=$(git -C "$root" rev-parse HEAD)
prior_revision=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["sourceRevision"])' "$root/upgrade-baseline.json")
[[ $(git -C "$root" rev-parse "$prior_revision^{commit}") == "$prior_revision" ]]
mkdir "$scratch/prior-source"
git -C "$(git -C "$root" rev-parse --show-toplevel)" archive "$prior_revision" | tar -x -C "$scratch/prior-source"
bash "$scratch/prior-source/mobile/android/build-preview.sh" "$jar" "$tools" "$scratch/prior-build" > "$out/prior-source-build.log"
prior="$scratch/prior-build/inta-mobile-unsigned.apk"
"$tools/apksigner" sign --v1-signing-enabled false --v2-signing-enabled true \
  --v3-signing-enabled true --v4-signing-enabled false --ks "$scratch/ci-only.p12" \
  --ks-pass pass:local-ci-key --out "$scratch/prior.apk" "$prior"
prior_digest=$(sha256sum < "$scratch/prior.apk")
python3 "$root/verify-release.py" baseline "$tools" "$scratch/prior.apk" --disposable-proof \
  --digest "${prior_digest%% *}" --signer "${signer%% *}" > "$out/disposable-prior-metadata.json"
prior_unsigned_digest=$(sha256sum < "$prior")
if INTA_ANDROID_STORE_PASS=local-ci-key INTA_ANDROID_KEY_PASS=local-ci-key \
  bash "$root/package-release.sh" "$tools" "$prior" "${prior_unsigned_digest%% *}" "${signer%% *}" \
    "$scratch/ci-only.p12" ci "$prior_revision" "$scratch/invalid-downgrade" --disposable-proof; then
  echo 'Android packager accepted the exact preview.3 downgrade.' >&2
  exit 2
fi
[[ ! -e "$scratch/invalid-downgrade" ]]
bad_digest=$(printf '%064d' 0)
for check in input signer; do
  apk_pin=${expected%% *}
  signer_pin=${signer%% *}
  if [[ "$check" == input ]]; then apk_pin=$bad_digest; else signer_pin=$bad_digest; fi
  if INTA_ANDROID_STORE_PASS=local-ci-key INTA_ANDROID_KEY_PASS=local-ci-key \
    bash "$root/package-release.sh" "$tools" "$unsigned" "$apk_pin" "$signer_pin" \
      "$scratch/ci-only.p12" ci "$revision" "$scratch/invalid-$check" --disposable-proof; then
    echo "Android packager accepted the wrong $check digest" >&2
    exit 2
  fi
  [[ ! -e "$scratch/invalid-$check" ]]
done
INTA_ANDROID_STORE_PASS=local-ci-key INTA_ANDROID_KEY_PASS=local-ci-key \
  bash "$root/package-release.sh" "$tools" "$unsigned" "${expected%% *}" "${signer%% *}" \
    "$scratch/ci-only.p12" ci "$revision" "$scratch/signed" --disposable-proof
"$tools/apksigner" sign --v4-signing-enabled false --ks "$scratch/ci-only.p12" --ks-pass pass:local-ci-key \
  --out "$scratch/test.apk" "$scratch/test-aligned.apk"
"$tools/apksigner" verify "$scratch/test.apk"
await_boot
require_fresh_package
"$adb" -s "$serial" install "$scratch/prior.apk"
"$adb" -s "$serial" install "$scratch/test.apk"
test_id=com.inta.mobile.test/.OfflineJobAcceptance
for stage in upgrade-create-a upgrade-seed-a upgrade-create-b upgrade-seed-b; do
  run_stage "$stage"
done
# No uninstall or data clear between the two exact-source builds.
"$adb" -s "$serial" install -r "$scratch/signed/INTA-Mobile-Android.apk"
for stage in upgrade-check-b upgrade-select-a upgrade-check-a upgrade-return; do
  run_stage "$stage"
done
printf '%s\n' "Disposable-signing in-place proof: exact preview.3 source $prior_revision -> $revision. Two named jobs, timers, checklists, invoice drafts and independent repair-draft ordering survived." > "$out/disposable-upgrade-proof.txt"
for stage in optics timeline-record timeline-reopen start resume verify-completed draft draft-verify invoice invoice-verify invoice-input handoff diagnostic-import jobs-create jobs-switch jobs-return interrupted-billing interrupted-billing-reopen interrupted-billing-normal; do
  run_stage "$stage"
done
"$adb" -s "$serial" shell am start -W -n com.inta.mobile/.JobActivity
sleep 1
"$adb" -s "$serial" exec-out screencap -p > "$out/inta-job-completed.png"
# The test APK owns this runner so it survives the background app's process death.
test_id=com.inta.mobile.test/.InvoiceTaskAcceptance run_stage jobs-invoice-restore 150
# Real DocumentsUI, not the existing interception test. Only on the disposable test identity.
test_id=com.inta.mobile.test/.DraftPickerAcceptance run_stage jobs-service-picker 150
test_id=com.inta.mobile.test/.DraftPickerAcceptance run_stage jobs-real-picker 180
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage jobs-timeline-save-failure 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage jobs-checklist-save-failure 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage jobs-name-boundary 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage jobs-name-existing 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage jobs-name-create-storage 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage jobs-name-switch-storage 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage draft-unicode-compatibility 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage draft-literal-labels 150
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage draft-save-correction 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage draft-save-add 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage draft-save-stale-correction 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage draft-save-stale-add 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage diagnostic-stalled-read 150
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage diagnostic-picker-denied 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage draft-picker-denied 120
test_id=com.inta.mobile.test/.OfflineJobAcceptance run_stage handoff-picker-denied 120
# Only this script's newly booted, disposable test guest changes font scale.
old_font=$("$adb" -s "$serial" shell settings get system font_scale | tr -d '\r')
"$adb" -s "$serial" shell settings put system font_scale 1.0
sleep 1
reflow_status=0
run_stage draft-action-reflow-normal 120 || reflow_status=$?
if (( reflow_status == 0 )); then
  run_stage elapsed-clock-scale-normal 120 || reflow_status=$?
fi
if (( reflow_status == 0 )); then
  "$adb" -s "$serial" shell settings put system font_scale 2.0
  sleep 1
  run_stage draft-action-reflow-large 120 || reflow_status=$?
  if (( reflow_status == 0 )); then
    run_stage elapsed-clock-scale-large 120 || reflow_status=$?
  fi
fi
if [[ "$old_font" == null || -z "$old_font" ]]; then
  "$adb" -s "$serial" shell settings delete system font_scale
else
  "$adb" -s "$serial" shell settings put system font_scale "$old_font"
fi
(( reflow_status == 0 ))
printf 'commit=%s tree=%s unsigned=%s disposable_signed=%s\n' "$revision" \
  "$(git -C "$root" rev-parse 'HEAD^{tree}')" "${expected%% *}" \
  "$(sha256sum < "$scratch/signed/INTA-Mobile-Android.apk" | cut -d' ' -f1)" >> "$out/jobs-real-picker.log"
cp "$scratch/app/inta-mobile-unsigned.apk" "$out/"
cp "$scratch/signed/verification.txt" "$out/disposable-signing-proof.txt"
(cd "$out"; sha256sum inta-mobile-unsigned.apk > SHA256SUMS)
