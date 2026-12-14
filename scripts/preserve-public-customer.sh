#!/usr/bin/env bash
# Keep the customer release independent of the Hub checkout. Run from the repo root.
set -euo pipefail
[[ "$INTA_PUBLIC_CUSTOMER_SHA" =~ ^[0-9a-f]{40}$ ]]
git fetch --no-tags --depth=1 origin "$INTA_PUBLIC_CUSTOMER_SHA"
[[ "$(git rev-parse FETCH_HEAD)" == "$INTA_PUBLIC_CUSTOMER_SHA" ]]

preserved="$(mktemp -d "$RUNNER_TEMP/inta-public-customer.XXXXXX")"
# The pinned builder reads HEAD for build-info.json. Give the existing selective
# archive its own detached identity, without checking out unrelated files.
git worktree add --quiet --detach --no-checkout "$preserved" "$INTA_PUBLIC_CUSTOMER_SHA"
git archive "$INTA_PUBLIC_CUSTOMER_SHA" package.json customer scripts/build-customer.mjs assets/inta-brand portal data .openai/hosting.json |
  tar -x -C "$preserved"
(
  cd "$preserved"
  node scripts/build-customer.mjs --pages
  node --input-type=module <<'NODE'
import {readFileSync} from 'node:fs';
const info = JSON.parse(readFileSync('site/customer/build-info.json', 'utf8'));
if (info.sourceRevision !== process.env.INTA_PUBLIC_CUSTOMER_SHA) {
  throw Error('Preserved customer revision does not match the public pin.');
}
NODE
)
test -s "$preserved/site/customer/index.html"
test -s "$preserved/site/customer/petz-release.json"
test ! -e "$preserved/site/customer/assets/wallpapers"
mv site/customer "$preserved/current-customer-for-review"
mv "$preserved/site/customer" site/customer
