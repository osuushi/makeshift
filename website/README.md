# Makeshift landing page

Static landing page for [makeshift.horse](https://makeshift.horse), hosted in the
separate [makeshift-site](https://github.com/osuushi/makeshift-site) GitHub Pages
repository. The apex domain uses GitHub Pages A records; `www` is a CNAME to
`osuushi.github.io` and redirects to the apex. Domain ownership is verified in
the `osuushi` GitHub account through a DNS TXT record. The web app is published
from its separate Pages repository at `web.makeshift.horse`; the landing page
links directly to that subdomain.

## Preview and regenerate demos

Activate the repository's `.nvmrc` version first (`nvm use`). With dependencies,
native binaries (`npm run build:native`), Playwright Chromium
(`npx playwright install chromium`), and `ffmpeg`/`ffprobe` installed:

```sh
npm run demos:check
npx vite website --host 127.0.0.1 --port 4175 --strictPort
```

Open http://127.0.0.1:4175. `demos:check` records all seven recipes, checks their
geometry and encoded media, then exercises the static gallery. Record only with
`npm run demos:record`. `DEMO_ONLY=extrude npm run demos:record` is useful during
recipe development; a partial manifest cannot be packaged for release.

The site uses ordinary HTML/CSS and a small carousel module. Serve the entire
website directory with a static HTTP server. Generated `assets/demos/` is ignored;
a fresh checkout must generate it or unpack a matching release website bundle.

## Recording contract

`scripts/demos/recipes.mjs` defines primitives, sketching, extrude, revolve,
fillet/chamfer, threads and knurling. Each clip starts with an isolated browser
context and an explicit document reset. Setup uses normal controls. Recorded
input uses the same pointer/keyboard controls and real geometry backend, with
read-only inspection assertions on the demonstrated results. The visible pointer
is a presentation overlay; app controls and geometry are unmodified.

Camera framing happens before recording, with angled ground views for solid tools.
Primitives shows a cube hover/click, cylinder and sphere sizing, then cone sizing
and a slower height adjustment. Sketching keeps the rectangle at two seconds,
uses a faster circle, and accelerates the one-second bow and corner fillet drags.
Extrude reuses that exact completed sketch, including its hole. Revolve records
the rectangle, changes to a 3D view, pauses on the axis, then varies the angle.
Fillet/chamfer rounds the front vertical corner of a cube and then bevels its
whole top face. Threads drills a cube and applies matching thread presets to
its hole and a separate cylinder. Knurling compares Fine/Coarse on a larger
cylinder. Short holds orient the viewer; repeated actions move more quickly.

The Playwright demo skill's fixed-step capture helper advances the browser clock
at 30 fps, captures numbered frames and encodes H.264/yuv420p MP4. Each export
checks frame count, duration, dimensions and frame rate using ffprobe. This
preserves application animation timing; it does **not** measure live performance.
Workers and native calculations remain asynchronous, with bounded completion
checks. Clips end with a JPEG poster of the actual accepted result.

Temporary frames and diagnostic model snapshots live in `.cache/feature-demo-frames/`;
completed frame directories are removed. A failed run exits nonzero and cannot
publish a complete new manifest. The manifest records source commit, backend,
viewport and encoding metadata. `DEMO_OUTPUT` can select a separate output directory.

## CI and releases

The required Check workflow includes `feature-demos`: Chromium executes and
encodes the same seven recipes, then tests reduced motion, keyboard navigation,
play/pause, decoding every video, and responsive widths. It uploads generated
media and gallery screenshots for inspection. This explicitly requested demo
contract is separate from the compact application smoke/regression lanes.

After a merge into `main` passes Check, [Release all](../docs/releases.md#release-everything-from-github)
starts the web and macOS releases. The web release regenerates the demos with the
just-built static WASM app (`npm run demos:record -- --web`). Demo failures block
web publication. `npm run demos:package -- DESTINATION` validates the complete
manifest against a clean HEAD and emits `Makeshift-website.tar.gz` plus
`website-demos.json`. The web release then deploys the verified videos, posters and manifest to
`makeshift-site:gh-pages`, preserving the landing repository's copy, download link,
styles and domain configuration. Configure `SITE_PAGES_REPOSITORY` and a dedicated
write-only-to-that-repository `SITE_PAGES_DEPLOY_KEY` in the application repository.
Both web and landing deployment credentials are checked before building. A failed
deployment fails the release workflow; published release assets remain available.
The macOS release proceeds independently and excludes the website bundle.

The gallery advances when a clip finishes, offers explicit selection and pause,
pauses outside the viewport/background tabs, and starts paused under reduced
motion. Labels remain outside the model. Videos are muted and play inline.

## Content

Major headlines use Inter Tight Bold, with the hero tagline at weight 600; body
text and controls use DM Sans. Both load from Google Fonts with `display=swap`, with
local sans-serif fallbacks while loading or when the font service is unavailable.

Product claims follow the README and current architecture/topic docs. The icon
comes from `assets/public/`. The old public-build screenshot has been removed.
The primary action currently links to the verified `20261011T150651Z` Apple
Silicon preview DMG; update that download link deliberately when publishing the
landing page. `releases/latest` does not select these prereleases. Keep the
application and desktop update feeds on their existing hosts.
