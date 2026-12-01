# Original INTA website: recovered assets and brand evidence

Source: [intacomputerservices.com](https://intacomputerservices.com/). Retrieved 2026-12-01. This record describes the published original website and the imported source files. It does not assert deployment of the replacement site.

## Coverage

All five published page structures were inspected: Home, Services, About, Testimonials, and Contact, plus the shared header/footer and theme structure. The old HostGator site renders from these public structures; direct path requests such as `/services` can return 404 even though the navigation and its published page data exist. The import uses the observed `SiteFilesMap`, not guessed image names.

Recovered **16 distinct content images, one original social preview, 15 published display variants, and the three display fonts**. All files are stored under `customer/assets/original/`. The 35 binary files total **25,451,099 bytes**; the 15 display images total **1,112,743 bytes**. Full originals are retained for the requested archive; use the smaller display files in the visible page and load full originals only when requested.

The import excludes tracking, builder runtime assets, generic platform icon machinery, and an unused image-template placeholder. No custom video or audio asset was present in the five page structures. No separate business logo bitmap or custom favicon was found: the original header uses the words INTA / Computer Services as styled text.

## Original palette and typography

| Element | Source-backed value | Evidence |
|---|---|---|
| Warm page base | `#eee4d8` / `rgb(238,228,216)` | Explicit background color in each page and master structure |
| Terracotta accent | `#d44d20` / `rgb(212,77,32)` | Active theme palette, fifth color |
| Ink | `#000000` | Text styles and active theme palette |
| White | `#ffffff` | Theme palette and panel text |
| Light translucent panel | `rgba(255,255,255,0.7)` | Repeated published panel/background properties |
| Very pale blue-white | `#fbfdff` | Active theme palette, fourth color |

The active terracotta variation set is `#f6d2c5`, `#e98c6d`, `#d44d20`, `#782b12`, `#1f0b05`. The site also contains an older unused preset palette and the green `#92C348` editor-grid guide; those are not evidence of the visible customer palette. See `palette.json` for the exact active palette and text style data.

| Display font | Exact local file | Weight | Original binary license |
|---|---|---|---|
| Open Sans | `fonts/ALyKWGaVsEemWmMSYxY8yg.woff` | 400 | Apache-2.0 |
| Open Sans Semi Bold | `fonts/1aJZYUlSkk6puu4aOD3swQ.woff` | 600 | Apache-2.0 |
| Neuton Bold | `fonts/qFokD41aVU27THVC-6RMuw.woff` | 700 | SIL-OFL-1.1 |

Paths in the font table are relative to `customer/assets/original/`. Open Sans regular and semibold are version 1.10; Neuton Bold is version 1.42. The original site uses Open Sans for body text, Open Sans Semi Bold for theme headings, and Neuton Bold for the INTA header. These are the exact WOFF files observed by the browser, not substitute releases. The broad 83-font editor catalog is not evidence that 83 fonts were used. `fonts/font-metadata.json` preserves the binary name-table notices and weights.

## Image inventory

The table preserves original business filenames. Unsplash extensionless image URLs receive `.jpg` locally. The older Unsplash filename containing spaces and parentheses is normalized only for the local path; `manifest.json.originalFilename` retains the exact source basename. All source bytes are unchanged.

| Original file | Source page and role | Recommended display file | Rights source |
|---|---|---|---|
| [DSCN0591.JPG](<https://storage.googleapis.com/wzukusers/user-34798504/images/5cb4ddfd49173VPPvrw2/DSCN0591.JPG>) | Home: Owner/family photo in the owner introduction | `display/DSCN0591_d400.JPG` | Original site account upload |
| [Smashed-computer.jpg](<https://storage.googleapis.com/wzukusers/user-34798504/images/5cb4cc2c5abbe5ledqeu/Smashed-computer.jpg>) | Home: Playful smashed-computer illustration | `display/Smashed-computer_d400.jpg` | Original site account upload |
| [photo-1453928582365-b6ad33cbcf64.jpg](<https://images.unsplash.com/photo-1453928582365-b6ad33cbcf64?ixlib=rb-1.2.1&q=85&fm=jpg&crop=entropy&cs=srgb>) | All pages: Wood tabletop and laptop page backdrop | `display/photo-1453928582365-b6ad33cbcf64_w1600.jpg` | Unsplash |
| [photo-1516865563749-6c3bc99e9cf7.jpg](<https://images.unsplash.com/photo-1516865563749-6c3bc99e9cf7?ixlib=rb-1.2.1&q=85&fm=jpg&crop=entropy&cs=srgb>) | Home: Hardware service card | `display/photo-1516865563749-6c3bc99e9cf7_w400.jpg` | Unsplash |
| [photo-1532289608746-8aaaa40620f8.jpg](<https://images.unsplash.com/photo-1532289608746-8aaaa40620f8?ixlib=rb-1.2.1&q=85&fm=jpg&crop=entropy&cs=srgb>) | Home: Software service card | `display/photo-1532289608746-8aaaa40620f8_w400.jpg` | Unsplash |
| [photo-1520869562399-e772f042f422.jpg](<https://images.unsplash.com/photo-1520869562399-e772f042f422?ixlib=rb-1.2.1&q=85&fm=jpg&crop=entropy&cs=srgb>) | Home: Network service card | `display/photo-1520869562399-e772f042f422_w400.jpg` | Unsplash |
| [photo-1508921340878-ba53e1f016ec.jpg](<https://images.unsplash.com/photo-1508921340878-ba53e1f016ec?ixlib=rb-1.2.1&q=85&fm=jpg&crop=entropy&cs=srgb>) | Home: Web service card | `display/photo-1508921340878-ba53e1f016ec_w400.jpg` | Unsplash |
| [photo-1519389950473-47ba0277781c.jpg](<https://images.unsplash.com/photo-1519389950473-47ba0277781c?ixlib=rb-1.2.1&q=85&fm=jpg&crop=entropy&cs=srgb>) | Services: Collaboration/workspace service image | `display/photo-1519389950473-47ba0277781c_w400.jpg` | Unsplash |
| [Apt-Business-fliers-5.jpg](<https://storage.googleapis.com/wzukusers/user-34798504/images/5cbbdd1f21cb4kQisSrn/Apt-Business-fliers-5.jpg>) | Contact: Archived illustrated coffee-cup flyer; historical $15/hour text | `Apt-Business-fliers-5.jpg` | Original site account upload |
| [lIZrwvbeRuuzqOoWJUEn_Photoaday_CSD-1-of-1-5.jpg](<https://images.unsplash.com/39/lIZrwvbeRuuzqOoWJUEn_Photoaday_CSD%20(1%20of%201)-5.jpg?ixlib=rb-1.2.1&q=85&fm=jpg&crop=entropy&cs=srgb>) | Testimonials: Monochrome office/window section backdrop | `display/lIZrwvbeRuuzqOoWJUEn_Photoaday_CSD-1-of-1-5_w400.jpg` | Unsplash |
| [IMG_0741.JPG](<https://storage.googleapis.com/wzukusers/user-34798504/images/5cc22ed631fd6fKpEy4F/IMG_0741.JPG>) | Testimonials: Mary Hartman / Kerr Panel Manufacturing photo | `display/IMG_0741_d400.JPG` | Original site account upload |
| [IMG_0725-2.jpg](<https://storage.googleapis.com/wzukusers/user-34798504/images/5cbf4ad805640UnvHiSC/IMG_0725-2.jpg>) | Testimonials: Dr. Daniels & Christy / Daniels Chiropractic photo | `display/IMG_0725-2_d400.jpg` | Original site account upload |
| [36512455_1840847805971594_5214367713576615936_o.jpg](<https://storage.googleapis.com/wzukusers/user-34798504/images/5cbbe1d41ad5a3vsq0SM/36512455_1840847805971594_5214367713576615936_o.jpg>) | Testimonials: Alice Adamek photo | `display/36512455_1840847805971594_5214367713576615936_o_d400.jpg` | Original site account upload |
| [fb22.PNG](<https://storage.googleapis.com/wzukusers/user-34798504/images/5cc9e8e1281abKBIvb7S/fb22.PNG>) | Testimonials: Dr. Kerry & Erin C.A. / Iselin Chiropractic photo | `display/fb22_d400.PNG` | Original site account upload |
| [IMG_3215.JPG](<https://storage.googleapis.com/wzukusers/user-34798504/images/5d2386ba2fd52mZiJSJL/IMG_3215.JPG>) | Testimonials: The Nelson Family photo | `display/IMG_3215_d400.JPG` | Original site account upload |
| [DSCN2515.JPG](<https://storage.googleapis.com/wzukusers/user-34798504/images/5cb4e9b4b780chSlxdhP/DSCN2515.JPG>) | About: Outdoor mountain scene with a person and a mountain goat | `display/DSCN2515_d400.JPG` | Original site account upload |
| [800x500.jpg](<https://storage.googleapis.com/wzsitethumbnails/site-49539295/800x500.jpg>) | Social metadata: Generated preview of the original website | `800x500.jpg` | Generated original site preview |

The `DSCN2515.JPG` About image is a mountain/outdoor scene with a person and a mountain goat. It should not be labeled as a studio portrait. The Testimonials section image is a monochrome office/window scene. `DSCN0591.JPG` is the original owner-introduction photo. These descriptions were checked visually.

### Original stock photo credits

The original source provides these photographer credits:

| File | Credit in original site | Original credit page |
|---|---|---|
| `photo-1516865563749-6c3bc99e9cf7.jpg` | Fancycrave | [Original credit](<https://unsplash.com/photos/DOAVYR7qPb4?utm_source=HostGator&utm_medium=referral&utm_campaign=api-credit>) |
| `photo-1532289608746-8aaaa40620f8.jpg` | Max Nelson | [Original credit](<https://unsplash.com/photos/VJeAZr-Bu9E?utm_source=HostGator&utm_medium=referral&utm_campaign=api-credit>) |
| `photo-1520869562399-e772f042f422.jpg` | Thomas Jensen | [Original credit](<https://unsplash.com/photos/ISG-rUel0Uw?utm_source=HostGator&utm_medium=referral&utm_campaign=api-credit>) |
| `photo-1508921340878-ba53e1f016ec.jpg` | Taras Shypka | [Original credit](<https://unsplash.com/photos/iFSvn82XfGo?utm_source=HostGator&utm_medium=referral&utm_campaign=api-credit>) |

The three remaining Unsplash background/workspace records do not include photographer names in the published structure; no names have been invented. Source image URLs are retained for each.

## Testimonial preservation

`testimonials.json` pairs the five exact published reviews with their original authors, organizations, images, and source element IDs. These are historical testimonials from the original website, with no supplied publication dates. They should be presented as existing customer stories, not as newly collected or independently verified reviews.

| Original attribution | Display image | Story described in the original text |
|---|---|---|
| Mary Hartman — Kerr Panel Manufacturing, LLC | `display/IMG_0741_d400.JPG` | CNC connectivity and file recovery |
| Dr. Daniels & Christy — Daniels Chiropractic | `display/IMG_0725-2_d400.jpg` | Dependable long-term support |
| Alice Adamek — Lyrics, Legends, and Lore of Christmas | `display/36512455_1840847805971594_5214367713576615936_o_d400.jpg` | Trusted computer maintenance |
| Dr. Kerry & Erin C.A. — Iselin Chiropractic | `display/fb22_d400.PNG` | Responsive service and clear explanations |
| The Nelson Family | `display/IMG_3215_d400.JPG` | Recovery, laptops and home networking |

The pairings come from the surrounding page elements, headings, and photo records, not face recognition. Exact review text is stored in `testimonials.json`; `original-copy.json` retains the other original text blocks with source paths. Original third-party website links are recorded as published and have not been assumed to remain current.

## Original copy and facts

| Topic | Published source evidence | Use in the replacement |
|---|---|---|
| Business and owner | INTA Computer Services; Herbert L. Sanchez Jr. | Preserve the real business and owner identity |
| Telephone | 720-621-9202 | Use for telephone/text contact where appropriate |
| Email | herb@intacomputerservices.com | Preserve the verified original contact address |
| Address | 11519 Irma Dr., Northglenn, CO 80233 | Original publicly listed business location |
| Service area | Colorado and other states through remote screen sharing | Describe local Colorado help and remote help |
| Service scope | Install, maintain, fix, assist and teach; hardware, software and networks; residential, administrative and industrial needs | Keep teaching and understandable help prominent |
| Service methods | On-site/in-home repair; pickup and delivery offered | Carry forward as contact options subject to arranging the service |
| Rates on Services page | $20/hour residential; $30/hour small business; $40/hour large business; parts extra | Keep source rates distinguishable from any newer owner instruction |
| Archived illustrated flyer | Baked-in $15/hour residential rate | Label the displayed image as an archival flyer; do not imply this is the current rate |
| Original hours | Monday–Friday 7am–10pm, weekends by appointment | Historical source only; the owner’s newer request to accept help requests anytime takes precedence |
| Mission | Affordable, understandable technology help for people of all ages and circumstances, at their own pace | Strong foundation for the friendly customer experience |
| Computing history | RadioShack, Atari 400, Tandy 1000, computer clubs, teaching and games | Supports the requested familiar educational-computing direction |

The original pages contain inconsistent or dated numerical claims: 14 years in one Services passage, 41 years/28 years/17 years on Home, age 49 and more than 500 clients on About. Preserve these in the source archive only. Do not convert them into current age, tenure, or customer-count claims without newer owner confirmation. The original contact text also mentions aiming to reply within 24 hours; this import does not create a response-time guarantee or booked availability.

## Rights and provenance boundaries

- **Nine uploaded content images:** recovered from the original INTA account’s public storage. Their provenance is the original business website and the owner’s migration request. They are not being labeled public domain or relicensed as project code. Existing photographer, subject, artwork, or trademark rights remain unchanged.
- **Seven Unsplash images:** keep the exact source URL and known original credit. The [Unsplash license](https://unsplash.com/license) permits use and download, including commercial use, with its restrictions on selling unchanged images and assembling a competing image service. This website migration is not an image marketplace.
- **Open Sans:** the exact old binaries identify Apache License 2.0. Preserve `licenses/Apache-2.0.txt` and their copyright notices in `licenses/FONT-NOTICES.txt`. Do not infer their license from a newer Open Sans release.
- **Neuton Bold:** the exact binary identifies SIL OFL 1.1 and the reserved name Neuton. Preserve `licenses/Neuton-OFL-1.1.txt`, the original Brian M Zick copyright notice, and the unchanged font binary.
- **Testimonials:** retain the published attribution and source pairing. The migration creates no new claim of endorsement beyond the original published material.
- **Social preview:** `800x500.jpg` is the original site’s generated preview and inherits its component content; it is retained as an archive/reference image.

License texts and retrieval provenance are under `licenses/`. No raw global site configuration, public API keys, analytics identifiers, or platform authentication code was copied into this import.

## Explicit exclusions

| Observed item | Reason not imported as a brand asset |
|---|---|
| `circle-ball.gif` | Shared builder loading spinner |
| `548eca9301a5aQJGn83T/180460730.jpg` | Unused service-card template placeholder replaced by the current card data; no business-specific rights evidence |
| HostGator viewer JS/CSS and tracking script | Builder runtime and analytics, not the business design source |
| Generated social/menu icon framework | Generic platform UI; the original social choices are recorded in `original-icons.json` |
| Unused editor font choices | Catalog entries, not published typography |

## Integration recommendations

Use the original cream, terracotta, wood-tabletop photograph, and friendly owner/customer photos as the default release. Keep a separate optional black appearance. Neuton headings can retain the original character while Open Sans keeps dense help and learning content readable. The illustrated flyer offers genuine cream/mint/rose cues for the requested educational-computing mood. New powder-blue or green panels should be presented as new design choices, not as extracted original theme colors.

Use `manifest.json.displayFile` for normal page images, explicit width/height values, responsive layout, and lazy loading for the archive/testimonial album. Keep full originals available for an intentional image viewer or download. Retain the small nostalgic touches in actual interactions: discoverable service navigation, teaching, companion activities, and the real games. A recognizably local, personal business should remain the center of the experience.

## Verification and source files

Every downloaded binary was checked against its recorded SHA-256; all 32 image files were decoded; all three WOFF files were opened and their weights and license metadata inspected. No two downloaded files have the same hash. Every relevant content-image record has an original file, and every published display variant selected for the interface resolves locally.

| File | Purpose |
|---|---|
| `manifest.json` | Integration-friendly image/font mapping, roles, rights, local paths, hashes and coverage |
| `downloads.json` | Exact download URLs, MIME, dimensions, byte sizes and SHA-256 for every binary |
| `source-inventory.json` | Observed source document URLs, image records, declared variants, theme evidence and catalog distinction |
| `palette.json` | Active original colors and text styles |
| `original-copy.json` | Original text blocks with page-source paths |
| `testimonials.json` | Verified attribution/photo/review pairings |
| `original-icons.json` | Original social/menu icon references; generic runtime not copied |
| `fonts/font-metadata.json` | Exact original WOFF metadata |
| `licenses/` | Font license texts, original notices and source records |

### Published structure sources

| Source | Exact observed URL |
|---|---|
| Home | [Published source](<https://storage.googleapis.com/wzukusers/user-34798504/sites/49539295/5cb4b994521b9hXnClGd/16f1600b356d4c90b88ed0faf565395b.js>) |
| Services | [Published source](<https://storage.googleapis.com/wzukusers/user-34798504/sites/49539295/5cb4b994521b9hXnClGd/88062472f00049bdb82a1fe0c7e0bdde.js>) |
| Contact | [Published source](<https://storage.googleapis.com/wzukusers/user-34798504/sites/49539295/5cb4b994521b9hXnClGd/31b2b5be638c4e1fad0258b80adf6b4d.js>) |
| Testimonials | [Published source](<https://storage.googleapis.com/wzukusers/user-34798504/sites/49539295/5cb4b994521b9hXnClGd/xf81deSviBEhZG1NpVxc.js>) |
| About | [Published source](<https://storage.googleapis.com/wzukusers/user-34798504/sites/49539295/5cb4b994521b9hXnClGd/436ef145884644159cde41b2fd96ca76.js>) |
| Header/footer | [Published source](<https://storage.googleapis.com/wzukusers/user-34798504/sites/49539295/5cb4b994521b9hXnClGd/30ed60ce32f349ffa0968721ed0a711b.js>) |
| Theme/site structure | [Published source](<https://storage.googleapis.com/wzukusers/user-34798504/sites/49539295/5cb4b994521b9hXnClGd/c2087cc6878547e78f9eb243b4b54db0.js>) |

Additional primary license references: [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0.txt), [SIL OFL official text](https://openfontlicense.org/open-font-license-official-text/), [Neuton license in Google Fonts](https://github.com/google/fonts/blob/main/ofl/neuton/OFL.txt), and [Unsplash license](https://unsplash.com/license).
