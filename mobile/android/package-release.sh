#!/usr/bin/env bash
set -euo pipefail
if (( $# < 8 || $# > 9 )); then
  printf '%s\n' 'Usage: package-release.sh BUILD_TOOLS VERIFIED_UNSIGNED_APK APK_SHA256 SIGNER_SHA256 KEYSTORE KEY_ALIAS SOURCE_REVISION NEW_OUTPUT_DIRECTORY [--disposable-proof]' >&2
  exit 2
fi
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
flags=()
if (( $# == 9 )); then
  [[ "$9" == --disposable-proof ]]
  flags+=(--disposable-proof)
fi
tools=$(realpath -- "$1")
apk=$(realpath -- "$2")
expected=${3,,}
signer=${4,,}
keystore=$(realpath -- "$5")
alias=$6
revision=$7
[[ "$expected" =~ ^[a-f0-9]{64}$ && "$signer" =~ ^[a-f0-9]{64}$ && "$revision" =~ ^[a-f0-9]{40}$ ]]
[[ "$alias" =~ ^[A-Za-z0-9._-]+$ && -f "$apk" && -f "$keystore" ]]
preflight=$(python3 "$root/verify-release.py" unsigned "$tools" "$apk" --digest "$expected" --signer "$signer" "${flags[@]}")
: "${INTA_ANDROID_STORE_PASS:?Set the owner keystore password in the environment}"
: "${INTA_ANDROID_KEY_PASS:?Set the owner key password in the environment}"
keystore_cert=$(keytool -exportcert -alias "$alias" -keystore "$keystore" -storepass:env INTA_ANDROID_STORE_PASS | sha256sum)
[[ "${keystore_cert%% *}" == "$signer" ]] || { echo 'Signing key differs from the required certificate fingerprint.' >&2; exit 1; }
"$tools/zipalign" -c -P 16 4 "$apk"
parent=$(realpath -- "$(dirname -- "$8")")
out="$parent/$(basename -- "$8")"
[[ ! -e "$out" && ! -L "$out" ]]
scratch=$(mktemp -d "$parent/.inta-android-release.XXXXXXXX")
bundle=
cleanup() {
  local dir
  for dir in "$bundle" "$scratch"; do
    [[ -n "$dir" ]] || continue
    rm -f -- "$dir/INTA-Mobile-Android.apk" "$dir/SHA256SUMS" "$dir/verification.txt"
    rmdir -- "$dir" 2>/dev/null || true
  done
}
trap cleanup EXIT
candidate="$scratch/INTA-Mobile-Android.apk"
"$tools/apksigner" sign --v1-signing-enabled false --v2-signing-enabled true \
  --v3-signing-enabled true --v4-signing-enabled false --ks "$keystore" --ks-key-alias "$alias" \
  --ks-pass env:INTA_ANDROID_STORE_PASS --key-pass env:INTA_ANDROID_KEY_PASS --out "$candidate" "$apk"
info=$("$tools/apksigner" verify --verbose --print-certs --min-sdk-version 26 "$candidate")
grep -Fxq 'Number of signers: 1' <<< "$info" || { echo 'Expected one Android signer.' >&2; exit 1; }
grep -Fxq 'Verified using v2 scheme (APK Signature Scheme v2): true' <<< "$info" || {
  echo 'The Android v2 signature did not verify.' >&2; exit 1;
}
grep -Fxq "Signer #1 certificate SHA-256 digest: $signer" <<< "$info" || {
  echo 'Android signer differs from the approved certificate fingerprint.' >&2; exit 1;
}
signed_sha=$(sha256sum < "$candidate")
qualified=$(python3 "$root/verify-release.py" signed "$tools" "$candidate" --digest "${signed_sha%% *}" --signer "$signer" "${flags[@]}")
"$tools/zipalign" -c -P 16 4 "$candidate"
{
  printf 'Source revision: %s\nVerified input SHA-256: %s\n' "$revision" "$expected"
  printf 'Release preflight: %s\nSigned APK qualification: %s\n' "$preflight" "$qualified"
  printf '%s\n' "$info"
} > "$scratch/verification.txt"
(cd "$scratch"; sha256sum INTA-Mobile-Android.apk verification.txt > SHA256SUMS)
# Stage only the verified files, with normal output permissions inside private scratch.
mkdir -- "$scratch/bundle"
bundle="$scratch/bundle"
mv -- "$scratch/INTA-Mobile-Android.apk" "$scratch/verification.txt" "$scratch/SHA256SUMS" "$bundle/"
# Same filesystem. Never replace a concurrent result or move into its directory.
mv -nT -- "$bundle" "$out"
# GNU mv -n can return success when it skips an existing destination.
if [[ -e "$bundle" || -L "$bundle" ]]; then
  echo 'Android release destination already exists; bundle not promoted.' >&2
  exit 1
fi
bundle=
