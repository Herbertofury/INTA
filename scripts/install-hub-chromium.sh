#!/usr/bin/env bash
# Keep an unrelated Microsoft feed outage from blocking Chromium's Ubuntu deps.
set -euo pipefail

install_chromium() {
    python3 -m playwright install --with-deps chromium
}

if [[ $# -ne 0 || ${RUNNER_ENVIRONMENT-} != github-hosted || ${RUNNER_OS-} != Linux || ${RUNNER_ARCH-} != X64 ]] ||
   ! grep -qxF 'ID=ubuntu' /etc/os-release || ! grep -qxF 'VERSION_CODENAME=noble' /etc/os-release; then
    printf 'Chromium bootstrap requires the GitHub-hosted Ubuntu 24.04 x64 Hub job and no arguments.\n' >&2
    exit 2
fi

source_file=/etc/apt/sources.list.d/microsoft-prod.list
if [[ ! -f $source_file || -L $source_file ]] ||
   [[ $(/usr/bin/stat -c '%u:%h:%a' -- "$source_file") != 0:1:644 ]]; then
    printf 'Chromium bootstrap leaves %s unchanged: standalone source file guard did not match.\n' "$source_file"
    install_chromium
    exit
fi

fingerprint() {
    local file=$1
    shift
    "$@" /usr/bin/sha256sum -- "$file" | cut -d' ' -f1 && "$@" /usr/bin/stat -c '%u:%g:%a:%d:%i' -- "$file"
}
before=$(fingerprint "$source_file")
mapfile -t source_lines < "$source_file"
source_pattern='^deb[[:blank:]]+\[arch=[a-z0-9]+(,[a-z0-9]+)*[[:blank:]]+signed-by=/usr/share/keyrings/microsoft-prod\.gpg\][[:blank:]]+https://packages\.microsoft\.com/ubuntu/24\.04/prod/?[[:blank:]]+noble[[:blank:]]+main[[:blank:]]*$'
if [[ ${#source_lines[@]} -ne 1 || ! ${source_lines[0]} =~ $source_pattern ]]; then
    printf 'Chromium bootstrap leaves %s unchanged: expected one signed Microsoft Noble entry.\n' "$source_file"
    install_chromium
    exit
fi

hold=$(/usr/bin/sudo -- /usr/bin/mktemp -d -- /etc/apt/sources.list.d/.inta-chromium-source.XXXXXXXX)
saved=$hold/microsoft-prod.list
restore() {
    local outcome=$?
    trap - EXIT
    if /usr/bin/sudo -- /usr/bin/test -f "$saved"; then
        # Never overwrite a source installed by a concurrent process.
        if ! /usr/bin/sudo -- /usr/bin/mv -nT -- "$saved" "$source_file" ||
           /usr/bin/sudo -- /usr/bin/test -f "$saved"; then
            printf 'Could not restore the Microsoft APT source without overwriting another file; backup: %s\n' "$saved" >&2
            if ((outcome == 0)); then outcome=1; fi
            exit "$outcome"
        fi
        if [[ -L $source_file ]] || [[ $(fingerprint "$source_file") != "$before" ]]; then
            printf 'Restored APT source did not match its original bytes and metadata.\n' >&2
            if ((outcome == 0)); then outcome=1; fi
        else
            printf 'Chromium bootstrap restored %s with identical bytes and metadata.\n' "$source_file"
        fi
    fi
    if ! /usr/bin/sudo -- /usr/bin/rmdir -- "$hold"; then
        printf 'Could not remove the Chromium APT source staging directory.\n' >&2
        if ((outcome == 0)); then outcome=1; fi
    fi
    exit "$outcome"
}
trap restore EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

/usr/bin/sudo -- /usr/bin/mv -nT -- "$source_file" "$saved"
if ! /usr/bin/sudo -- /usr/bin/test -f "$saved" || [[ -e $source_file || -L $source_file ]] ||
   [[ $(fingerprint "$saved" /usr/bin/sudo --) != "$before" ]]; then
    printf 'Could not isolate the Microsoft APT source for Chromium.\n' >&2
    exit 1
fi
printf 'Chromium bootstrap temporarily isolated %s; other APT source files are unchanged.\n' "$source_file"
install_chromium
