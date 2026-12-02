# Customer site: source recovery and hosting

## Status, December 2, 2026 (UTC)

Public INTA Site version 19 is running from source commit `033c5b581868dd84513e3880dbcb640d18c51e0b` in the Site's managed Git repository. GitHub main at `64cdc31c921a5dc8465ab47808cb1748ec9dc627` is **not** an exact backup: its customer tree has 71 tracked paths versus 241 in the live source. GitHub also contains separate newer technician/repair work; do not replace its branch or overwrite unrelated files.

The exact live-source commit rebuilt from a Git archive with Node 24, without Git state or external dependencies. The customer suite passed 125 tests. The build emitted 212 public files; the largest was 4,045,833 bytes. It also emitted a Worker and migrations. That proves source recovery from the current Site repository, not end-to-end GitHub recovery or independent hosting.

## Recovery rehearsal

1. Read the currently deployed version and exact source commit from the hosting provider. Check the hosted demo, guest path and a safe signed-in proof separately.
2. Compare Git inputs before offering a cutover:
   ```sh
   node scripts/verify-customer-recovery.mjs /path/to/sites-source <live-commit> /path/to/inta-github <candidate-commit>
   ```
   Exit 0 means matched tracked inputs for the listed build paths; 1 means drift; 2 means no valid comparison. The report shows missing, changed and extra paths. Other GitHub lanes are outside the comparison. A match is not a license or runtime check.
3. Export the approved GitHub ref into a disposable directory. Use Node 24 and run `npm run test:customer` and `npm run build`. Verify that the output includes `dist/client/index.html`, all referenced assets, and `dist/server/index.js`. Archive a build-file checksum manifest and record the tested ref separately from runtime credentials.
4. For a guest-only fallback, host only `dist/client` as static content. Test service/contact, Web Design, Lite, keyboard, narrow screens and guest email draft. A static host does not provide a request database, account migration, real booking, or staff notification.
5. For full parity, stand up the test destination without real customer data first. Configure its own verified identity adapter, private database and migrations. The current Worker assumes the Sites front door supplied trusted identity. **Do not expose that Worker unchanged on another origin.** Use trusted issuer/signature/session verification on the new host; prove the public edge cannot supply identity on its own. Preserve ownership and deletion behavior and rehearse private backup/restore. Keep exports, secrets, account IDs, keys and live cookie data out of GitHub.
6. Confirm redistribution rights for third-party character art, audio, originals and emulator assets before extending a public mirror. Keep permitted upstream artifacts pinned by version and hash with their licenses; store restricted assets only in an authorized backup. Prove a new checkout can fetch or restore every required file.
7. Verify the destination on a staging hostname and compare performance, costs, security headers and browser flows. Document rollback to the old host, DNS timing and customer data written during cutover. Get owner approval before any plan purchase, nameserver/DNS change or production switch.

## Host shortlist

- **Cloudflare Workers static assets and D1:** first full-runtime pilot. Free plan can be used to qualify limits; paid Workers starts at $5/month before other charges. Current public file count and largest file are below documented limits. Free dynamic CPU and database budgets, backup/restore and identity are still unverified. [Workers prices](https://developers.cloudflare.com/workers/platform/pricing/) · [Worker and static limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 prices](https://developers.cloudflare.com/d1/platform/pricing/)
- **Cloudflare Pages or Netlify:** evaluate for plain commercial brochure sites, not as replacements for INTA accounts. Netlify Free has 300 credits/month; production deploys cost 15 credits and bandwidth is 20 credits/GB, so a frequently published media-heavy site needs a realistic budget. Check commercial terms, overage behavior, region and domain costs before quoting. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Netlify credit rates](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)
- **GitHub is the source home, not the default client host.** GitHub Pages restricts use for running online businesses, transaction-focused sites and commercial SaaS. Vercel Hobby is personal/noncommercial. [GitHub Pages terms and limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [Vercel Hobby terms](https://vercel.com/docs/plans/hobby)

The December 2 [Webjuice lead](https://x.com/webjuice_ie/status/2127766164839473323) was not accessible in the cited public post/embed; vendor and promotion remain unverified. No host purchase, transfer or DNS change followed.
