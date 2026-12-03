# Deploying

The site is live at [skyline.devopsrockstars.com](https://skyline.devopsrockstars.com), served by
the `devopsrockstars-skyline-prod` Cloudflare Worker as static assets. There is no server-side
code: the Worker has no `main`, so Cloudflare answers every request from the uploaded files. This
matches how the rest of the `devopsrockstars.com` zone is served — each host is a Worker with a
custom domain, not a Pages project or an S3 bucket. Deploys are manual. The npm package is
released separately and automatically on every merge; see [Releases](package.md#releases).

## Publishing content

Deploying needs Bun and Node.js 22+, because Wrangler runs under Node: its deployment step stops
silently after the asset upload under Bun's runtime. Content deploys authenticate with Wrangler's
own stored credentials (`wrangler login`); no repository file is read.

```sh
bun install --ignore-scripts
bun run deploy
```

`bun run deploy` compiles the browser modules into `dist/` via `scripts/build/build-site.ts` and then
runs `wrangler deploy`. There is still no bundler and no transformation beyond tsc's per-file emit.

The staged set is an allowlist, not an ignore list: the repository holds the `.secrets` link, test
fixtures, and, in `src/` beside the pages, the 18MB `src/skyline.jpg` source photograph that the
site never requests, so only files named in `scripts/build/build-site.ts` reach Cloudflare. Each keeps
its path within `src/`, so `src/index.html` is served at `/index.html`. Every top-level
`src/models/*.ts` ships automatically as compiled `.js` and its `.svg` excerpt ships as-is; nested
directories and other file types do not. New top-level runtime files in `src/` must be added to the
list, and the script fails rather than publishing if a listed file has been renamed away.

The build also renders the site's favicons into the root of `dist/` from `assets/brand/logo.svg`,
through agent-tool's `favicons` target in `agent-tool.json`; they are generated on every build and
never committed. It also renders the [metrics page](metrics.md) into `dist/metrics/index.html` from
the committed `docs/metrics/history.json`. Verification treats both as published files like any
other.

## Search engines

The site is the package's viewer and study site, and it stays out of search by design: every page
carries `<meta name="robots" content="noindex">`, and the build writes `dist/_headers`, which gives
every response `X-Robots-Tag: noindex, nofollow`. The header reaches what no meta tag can, such as the
drawings, models, scripts, favicons, redirects and 404s. Wrangler reads `_headers` as configuration
and does not serve it, and the package's viewer assets leave it out, so a host serving a copy of the
pages keeps the meta tags but sets its own headers. The site publishes no canonical URLs and no
sitemap. Its `robots.txt` is the one Cloudflare manages for the zone, which allows search crawlers and
asks AI training crawlers to stay away; the site serves none of its own. Whether the site should
rank is a product decision that has not been made, and changing it starts with removing both the
meta tags and the header.

## Verification

`bun run deploy` then runs `scripts/deploy/verify-deploy.ts` against the live site, and
`bun run verify:deploy` runs it on its own (`--url` points it elsewhere; `SKYLINE_SKIP_VERIFY=1`,
and only `1`, skips it). A deploy skips verification when it published nothing (`--dry-run`) or
aimed somewhere else (`--env`, `-e`, `--name`), and says which, because checking production after
publishing to another Worker would report the previous deploy as though it were this one.
`--outdir` and `--outfile` still publish, so they are still verified.

It asserts three things:

- Every file the allowlist publishes is served **byte for byte** against a fresh local build. A
  deploy is a copy of a build, so anything else is a bad deploy, and comparing hashes catches a
  file served empty or stale, which a status code does not.
- Every published file is served with `X-Robots-Tag: noindex, nofollow`, so a deploy that lost
  `_headers` fails rather than letting the site's files into search.
- Nothing else in the repository is reachable at all. That set is derived from `git ls-files` and
  a walk of `.secrets`, minus what `scripts/build/build-site.ts` publishes, because a hand-kept list of
  forbidden paths is a sample and a sample cannot prove absence. The walk follows the `.secrets`
  link and any link inside it, so every file in its tier folders is probed.

Published requests follow redirects, because Cloudflare answers an `.html` request with a 307 to
the extensionless path, and they are retried, because the edge can 404 an asset for seconds after
wrangler has reported the upload a success. Requests for paths that must not exist do neither: a
redirect is not proof of absence, and a request that never resolves is a failure rather than a
quiet pass. Every request carries a timeout and the run carries a deadline, so a hung edge ends the
deploy in minutes instead of hours. `tests/verify-deploy.test.ts` covers those failure paths, since
a checker that cannot fail is worse than none.

One thing would make it fail on a good deploy: a Cloudflare feature that rewrites responses, such
as Rocket Loader or Email Obfuscation, changes the bytes the edge returns and every HTML file would
then differ from the fresh local build. Compression does not — undici decodes gzip and brotli
before the comparison.

## The custom domain

`terraform/` owns one resource, the `cloudflare_workers_custom_domain` binding
`skyline.devopsrockstars.com` to the Worker. Its state is `terraform.tfstate` in Skyline's own
Cloudflare R2 bucket, `skyline-terraform-state`, which Terraform reaches through its S3 backend;
`terraform/versions.tf` holds the complete backend, so `init` takes no backend configuration. The
state moved there from `skyline/website/terraform.tfstate` in the AWS S3 bucket
`tearleads-terraform-state`, which Skyline used to share, as a byte-for-byte copy made before the
backend changed; nothing reads the old object. Because the copy came first, `scripts/deploy/terraform.sh`
initializes with `-reconfigure`, which switches a working directory still set up for the old
bucket without migrating anything. A plan against an empty R2 key would propose creating the live
binding again, so treat that as missing state, not as drift. The stack rarely changes and is not
part of a content deploy:

```sh
scripts/deploy/terraform.sh plan
scripts/deploy/terraform.sh apply
```

`scripts/deploy/terraform.sh` needs `TF_VAR_cloudflare_api_token` and `TF_VAR_cloudflare_account_id`
(the token needs Workers Scripts:Edit and Zone:Read on the zone), plus the state bucket's R2 key,
`TF_STATE_ACCESS_KEY_ID` and `TF_STATE_SECRET_ACCESS_KEY` in `.secrets/prod/app.env`, which is the
S3 key of an account token limited to that bucket. It reads them from production's tier of
`.secrets`. `scripts/deploy/secrets.sh` loads `.secrets/prod/shared.env`, holding values shared across
projects, and then `.secrets/prod/app.env`, holding Skyline's own, each when present, so a value
in `app.env` wins. It fails loudly, pointing here, when neither file exists or a Cloudflare variable
is still unset, and re-exports the Cloudflare pair under the `CLOUDFLARE_*` names Terraform
expects. It then fails when either half of the state key is missing, and otherwise exports it, for
Terraform alone, as the `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` the S3 backend reads,
after unsetting `AWS_PROFILE` and `AWS_SESSION_TOKEN`. Only the tier supplies the state key: one
already in the caller's shell is discarded before loading, so another project's key cannot stand
in. No AWS account or credential is involved. `tests/secrets.test.ts` covers it.
[Local secrets](#local-secrets) explains the link.

Order matters on a first apply, and only there: wrangler must publish the Worker before Terraform
can point a hostname at it. Cloudflare serves `.html` requests with a 307 to the extensionless
path, so `building-study.html` lands on `/building-study` with identical content; `wrangler.jsonc`
explains why the alternative costs more than the redirect. `wrangler.jsonc` also turns off the
Worker's `workers.dev` route and preview URLs, so the custom domain is its only hostname.

## Local secrets

`.secrets` is a gitignored link to Skyline's folder in a `matrix-secrets` checkout beside this one,
which the [matrix repository](https://github.com/a2f0/matrix) manages and backs up, as its
`docs/secrets.md` describes; nothing in it is ever committed here. Create it once per clone:

```sh
ln -s ../matrix-secrets/skyline .secrets
```

Inside, `prod/` holds everything the production tier reads, and `staging/` exists but is empty,
since Skyline has no staging tier. `ci/` holds GitHub Actions values that the matrix repository
deploys; nothing in this repository reads it.
