# Job sources

The collector (`supabase/functions/scrape-jobs`) reads the public job boards of the companies listed in
[`supabase/job-sources/companies.json`](../supabase/job-sources/companies.json). That file is the single list of where jobs come from.

## Schedule and retention

| What | Rule |
|---|---|
| When it runs | 9:00 AM IST (jobs `scrape-jobs`, `scrape-jobs-m1..m3`, from 03:30 UTC, look back 15 hours) and 6:00 PM IST (`scrape-jobs-evening`, `scrape-jobs-e1..e3`, from 12:30 UTC, look back 9 hours); each is 4 shards five minutes apart. A Claude scheduled task also runs at 5:45 PM IST. Adzuna has its own job, `scrape-adzuna`, at 12:00 noon IST on weekdays (currently paused) |
| What a run collects | Product-manager roles posted in the last 9 hours, in the US, India and remote-global markets |
| How long a role stays | 72 hours after it was posted, then the database deletes it |
| Closed roles | Dropped at the next run when they disappear from the company's board |

## Today's coverage

Seven job-board platforms with public JSON APIs, plus one optional licensed search API. A company is one row: platform (`ats`), board `token`, display `name`, `archetype`.

| Platform | `ats` | Token | How it is read |
|---|---|---|---|
| Greenhouse | `greenhouse` | last part of `boards.greenhouse.io/<token>` | list, then one request per kept role for the text |
| Lever | `lever` | last part of `jobs.lever.co/<token>` | one request, text included |
| Ashby | `ashby` | last part of `jobs.ashbyhq.com/<token>` | one request, text and pay included |
| Workable | `workable` | last part of `apply.workable.com/<token>` | one request, text included. Dates have no time of day |
| Recruitee | `recruitee` | the subdomain in `<token>.recruitee.com` | one request, text included |
| SmartRecruiters | `smartrecruiters` | company id in `jobs.smartrecruiters.com/<Id>` (case matters) | search for "product manager", then the text per kept role |
| Careers page | `careers` | the https address of the company's careers page or sitemap | follows links that look like product roles, reads each page's schema.org `JobPosting` data. Only where `robots.txt` allows |
| Workday | `workday` | `tenant/wdN/site` from `<tenant>.<wdN>.myworkdayjobs.com/<site>` | search for "product manager" (top 100), then the text per kept role. Dates are "Posted N days ago" |

`archetype` is one of `early_startup`, `scaleup`, `maang`, `enterprise` and feeds the company-type part of the match score.

### Company careers pages

For a company that is not on one of those platforms, we read its own careers page. Many sites publish each opening with schema.org
`JobPosting` data, the same markup Google for Jobs reads. The reader (`crawlCareers` in `sources.ts`) fetches the careers page or sitemap,
follows links that look like product roles on the same site, and reads that data from each page. It always checks `robots.txt` first (a
group for `ProductRezBot` replaces the general one), skips anything disallowed, identifies itself as `ProductRezBot`, and reads at most 40
pages per company per run. A page that renders its job list only with JavaScript has nothing to read, so it cannot be used.

```bash
node scripts/careers-discover.mjs candidates.json found.json   # finds careers pages that list jobs and carry JobPosting data
```

then add the ones you want to `companies.json` as `{ "id": "careers:<url>", "ats": "careers", "token": "<url>", ... }` and `sync`.

### Open job feeds (companies not on the list)

Besides company boards, each run reads feeds that list many companies, so roles from companies we have not added still show up.
Each feed is independent: if one fails, the others still run (the run result shows `feeds.<name>.stored` or an `error`).

| Feed | Key | What it gives | Rules we follow |
|---|---|---|---|
| Himalayas | none | remote roles worldwide with full descriptions, searched for "product manager" | kept only when open to India, the US or anywhere; labelled "via Himalayas" |
| Remote OK | none | remote tech roles tagged product | its terms ask for a link back: Apply goes to its page, labelled "via Remote OK" |
| Adzuna | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | India search, one call per weekday in its own job `scrape-adzuna` at noon IST (`{"adzunaOnly": true}`); the free trial allows 25 calls a month, so calls are logged in `feed_calls` and capped at 22 a month | **off until both secrets exist**; nothing else depends on it; short snippet only |

Roles from feeds are stored with `source` set to the feed and no company board (`company_id` is null), so they age out after 72 hours like any other.
Remotive, Arbeitnow and Working Nomads were checked and add almost nothing for product roles, so they are not used.
To add another feed: write a `normalizeX` in `sources.ts`, add the name to `Feed`/`FEEDS`, call it in `scrape-jobs/index.ts` with `runFeed`, and add its name and link to `FEED_NAMES` in `src/components/jobs/parts.tsx`.

## The company lists

| File | What it is |
|---|---|
| `supabase/job-sources/companies.json` | the sources read every run: **922** (856 job boards on 7 platforms and 66 company careers pages). Each has an `origin` |
| `supabase/job-sources/product-companies.json` | the **master list**: 5,000+ product companies we screened, each with a `tier` (A well-known / unicorn / large / top YC, B established or remote-first, C small early-stage) and a `board` when its job board is wired (`wired`) or `needs board` |
| `supabase/job-sources/excluded-companies.json` | IT services, consulting, outsourcing and agency firms, left out on purpose: not product companies |
| `supabase/job-sources/target-companies.json` | the 202 companies on the original Target Companies list |

Where the candidates came from: Y Combinator's public company list, Wikipedia's unicorn list, the "hiring without whiteboards" and "awesome remote job"
lists, public tech companies, and careers pages that link to a job board. A board is added only when it belongs to the right company (checked
against the board's own text or name) and has a product role now or 8+ open roles.

**How runs are split.** The Supabase function reads the boards in 4 shards (`{"shards": 4, "shard": 0..3}`), five minutes apart, because one call cannot
hold 850 boards in memory. Open feeds run once, on shard 0. Careers pages are too slow for the function, so only the daily Claude run
(`scripts/scrape-local.mjs`, about 10 minutes) reads them.

## The target list

[`supabase/job-sources/target-companies.json`](../supabase/job-sources/target-companies.json) holds every company we want openings from (the Target Companies list: 202 companies,
with segment, tier, stage and work mode). Each one is either `tracked` (it has a board in `companies.json` and is collected) or `needs board`
(it is on the wish list but its careers site is not wired up yet, often because it uses Workday or its own site). To wire one up:

```bash
node scripts/job-sources.mjs suggest "Postman"                      # looks for a Greenhouse / Lever / Ashby board under the usual names
node scripts/job-sources.mjs add ashby postman "Postman" scaleup    # adds it to companies.json
```

then set its `board` in `target-companies.json`, and `sync`.

## Add a company

```bash
node scripts/job-sources.mjs add greenhouse stripe "Stripe" scaleup   # checks the board answers, then adds it to the file
node scripts/job-sources.mjs sync                                     # upserts the list into the database
```

Or edit `companies.json` by hand, then run `check` (validates the file) and `sync`. Without a token on your machine, run
`node scripts/job-sources.mjs sql` and paste the output into the Supabase SQL editor. The next scheduled run picks the company up.

To stop reading a company, set `"active": false` and sync. Its stored roles age out within 72 hours.

Find boards for many companies at once (a JSON list of `{ name, website?, slug?, archetype? }`):

```bash
node scripts/job-sources.mjs discover candidates.json          # shows the boards it finds (right company, at least one PM role)
node scripts/job-sources.mjs discover candidates.json --add    # writes them to companies.json; then run sync
```

A manual run can look further back than the usual 9 hours, up to the 72-hour limit, for example to refill the list:
call the `scrape-jobs` function with `{"windowHours": 72}`.

Useful checks: `node scripts/job-sources.mjs check` (no network) and `node scripts/job-sources.mjs probe` (asks every board for its roles).

## Add a new kind of site

For a platform that is not in the table (Workable, SmartRecruiters, a company's own careers API…), add an adapter in
`supabase/functions/_shared/jobs/sources.ts`:

1. Add the platform name to `Ats` and `PLATFORMS` in `sources.ts`, to `ATS` in `scripts/job-sources.mjs`, and to the `ats` check on `tracked_companies` (a migration).
2. `boardUrl()` returns the API address for a token.
3. `normalizeX(json, keep)` turns the response into `RawJob[]` (title, location, url, posted date, description, department, pay text).
4. `boardIds(ats, json, token)` returns the id of every role currently open on the board, so closed roles can be detected.
5. Add the platform to `normalize()` and a fixture test in `tests/`. Then add companies on it as above.

Only use public APIs that the companies publish for this purpose. Do not scrape sites that forbid it.
