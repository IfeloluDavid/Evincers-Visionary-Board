# Evincers Vision Board

A vision board the whole church can use. Every member has their own account, writes down the visions God has put on
their heart, breaks each one into actionable steps, and tracks progress over time. Members can optionally share a
vision with the church community feed.

> “Write the vision and make it plain on tablets, that he may run who reads it.” — Habakkuk 2:2

**Fully serverless, deployed into your own AWS account with Terraform.**

## Features

- **Accounts** — email + password sign-up, sign-in, forgot-password (Amazon Cognito). New accounts are confirmed straight away with no emailed code (see *Before you launch*)
- **Visions** — title, one of 13 areas of life (spiritual, family, relationships, health, mind, work, business, finances,
  ministry, learning, creativity, lifestyle, other), time horizon (immediate or long-term, like the printed card),
  "make it plain" description, anchor scripture, target date, status
- **Actionable steps** — checklist per vision with due dates, shown as a trail of stepping stones up to the summit
- **My Journey** — a game-like map: earn XP for writing visions, finishing steps, giving thanks and seeing visions
  fulfilled; climb six levels (Dreamer → Planner → Builder → Pathfinder → Overcomer → Visionary); keep a weekly
  streak; collect 10 badges
- **Gratitude journal** — the "What I'm grateful for" section of the postcard, kept all year
- **Weekly email reminders** — a Monday check-in with what is overdue, what is due this week, progress on each vision and
  a verse. Members choose weekly, monthly or off in Settings
- **Printable Postcard & Write-Up** — the Visionary Postcard and The Write-Up, pre-filled from a member's board or
  printed blank for handwriting (A5 landscape)
- **Verse of the day**, **Up next** list across all visions, level-up and badge celebrations
- **Community** — opt-in per vision. Others see title, description, scripture and progress. **Steps and email are never shared.**
- **Privacy by default** — every vision is private until you tick “Share with the church community”
- Responsive with a phone tab bar, light/dark mode, keyboard accessible

## Architecture

```
                     ┌────────────────────────── your AWS account ───────────────────────────┐
                     │                                                                       │
 Browser ──HTTPS──▶  CloudFront ──(OAC)──▶ S3 (private bucket: React SPA + config.json)       │
   │                 │                                                                       │
   │  sign up / in   │                                                                       │
   ├───(SRP)────────▶ Cognito User Pool  ── issues ID token (JWT) ─┐                         │
   │                                                               ▼                         │
   └──── Bearer JWT ─────────────────────▶ API Gateway (HTTP API, JWT authorizer)            │
                                                   │  verified claims (sub, name)            │
                                                   ▼                                         │
                                           Lambda (Node 22, arm64) ──▶ DynamoDB (on-demand)  │
                     │                                                                       │
                     │  EventBridge Scheduler ──(Mondays)──▶ Reminders Lambda ──▶ SES ──▶ email
                     │                                   reads Cognito users + DynamoDB      │
                     └───────────────────────────────────────────────────────────────────────┘
```

| Concern | Service | Notes |
| --- | --- | --- |
| Static site | S3 + CloudFront | Bucket is private (Origin Access Control); security headers + CSP; SPA fallback to `index.html` |
| Auth | Cognito User Pool | Self sign-up (toggle with `allow_self_signup`), SRP auth, no client secret |
| API | API Gateway HTTP API | JWT authorizer verifies the token **before** Lambda runs; throttled; access logs |
| Compute | One Lambda | Small router in `backend/src/handler.ts`; IAM scoped to this one table only |
| Data | DynamoDB single table | PAY_PER_REQUEST, point-in-time recovery, one sparse GSI for the community feed |
| Reminders | EventBridge Scheduler → Lambda → SES | Optional; off until `reminder_from_email` is set. Read-only access to data and the user list |
| Config | `config.json` in the bucket | Written by Terraform (API URL, Cognito IDs) so the same build works in any environment |

**Data model** (`PK` / `SK`)

| Item | PK | SK |
| --- | --- | --- |
| Vision | `USER#<sub>` | `VISION#<id>` |
| Step | `USER#<sub>` | `STEP#<visionId>#<id>` |
| Gratitude entry | `USER#<sub>` | `GRATITUDE#<id>` |
| Settings | `USER#<sub>` | `PROFILE` |
| Community index | `GSI1PK = SHARED` (only on shared visions) | `GSI1SK = <updatedAt>#<id>` |

Every query is scoped by the caller's Cognito `sub` taken from the verified token, never from the request, so one member
cannot read or change another's data (covered by tests).

**API** (all routes require a valid token)

| Route | Purpose |
| --- | --- |
| `GET /visions` · `POST /visions` | list / create my visions |
| `GET /visions/{id}` · `PATCH /visions/{id}` · `DELETE /visions/{id}` | read (with steps) / edit / delete (cascades to steps) |
| `POST /visions/{id}/steps` · `PATCH …/steps/{stepId}` · `DELETE …/steps/{stepId}` | manage steps; progress counters recomputed |
| `GET /steps/upcoming` | my open steps, soonest first |
| `GET /community` | visions shared with the church |
| `GET /me` · `PATCH /me` | profile, verse of the day, reminder frequency |
| `GET /journey` | XP, level, streak and badges (computed from your data) |
| `GET /gratitude` · `POST /gratitude` · `DELETE /gratitude/{id}` | gratitude journal |

## Repository layout

```
backend/            Lambda API + reminder emailer (TypeScript), tests, local dev server
  src/handler.ts      routes & business rules
  src/dynamoStore.ts  DynamoDB access (single-table design)
  dev/                in-memory store + local API server (no AWS needed)
web/                React + Vite + TypeScript single-page app
infra/terraform/    All AWS infrastructure
scripts/            deploy.sh, dev-config.sh
.github/workflows/  CI (typecheck, tests, build, terraform validate)
```

## Deploy to your AWS account

**Prerequisites:** Node 20+ (22 recommended), [Terraform](https://developer.hashicorp.com/terraform/install) ≥ 1.6,
[AWS CLI](https://aws.amazon.com/cli/) configured for your account (`aws sts get-caller-identity` should show the right
account), and permissions to create IAM, Lambda, API Gateway, Cognito, DynamoDB, S3 and CloudFront resources.

```bash
cp infra/terraform/terraform.tfvars.example infra/terraform/terraform.tfvars   # optional: edit region, domain, etc.
./scripts/deploy.sh
```

`deploy.sh` runs the tests, bundles the Lambda, runs `terraform apply` (it shows you the plan and asks for
confirmation), builds the site, syncs it to S3 and invalidates CloudFront. It prints the site URL at the end.
Re-run it any time to ship changes.

Prefer to run the steps yourself?

```bash
(cd backend && npm ci && npm run build)
terraform -chdir=infra/terraform init
terraform -chdir=infra/terraform apply
(cd web && npm ci && npm run build)
aws s3 sync web/dist s3://$(terraform -chdir=infra/terraform output -raw web_bucket) --delete --exclude config.json
aws cloudfront create-invalidation --distribution-id $(terraform -chdir=infra/terraform output -raw cloudfront_distribution_id) --paths "/*"
```

### Deploy from GitHub (CI/CD)

Once set up, every push to `main` tests, builds and deploys to your AWS account. No AWS keys are stored in GitHub:
the workflow gets short-lived credentials through OpenID Connect, and the role can only be assumed by **this repo's
`main` branch**.

**One-time setup (you run this with your own AWS login):**

1. **Make `main` the default branch.** GitHub → repo → *Settings → Branches* → rename the default branch to `main`
   (or merge the working branch into `main`).
2. **Create the state bucket, lock table and deploy role:**
   ```bash
   terraform -chdir=infra/bootstrap init
   terraform -chdir=infra/bootstrap apply          # add -var create_oidc_provider=false if your account already has GitHub's OIDC provider
   terraform -chdir=infra/bootstrap output
   ```
3. **Add four repository variables** in GitHub → *Settings → Secrets and variables → Actions → Variables* (variables, not secrets):

   | Variable | Value (from the `output` above) |
   | --- | --- |
   | `AWS_DEPLOY_ROLE_ARN` | `deploy_role_arn` |
   | `AWS_REGION` | `region` |
   | `TF_STATE_BUCKET` | `tf_state_bucket` |
   | `TF_LOCK_TABLE` | `tf_lock_table` |

4. **Deploy:** push to `main`, or run it by hand from *Actions → Deploy → Run workflow*. The site URL appears in the
   run summary.

> If you already deployed from your laptop with local state, move that state first so CI doesn't try to create
> everything again: `scripts/use-remote-state.sh <bucket> <table> <region>` then
> `terraform -chdir=infra/terraform init -migrate-state`.

The deploy role has `AdministratorAccess` because Terraform creates IAM, Lambda, API Gateway, Cognito, DynamoDB, S3
and CloudFront resources. It is locked to this repo and branch; tighten it to a custom policy once things are stable.
Protect `main` (require pull requests) so only reviewed code can deploy.

### Custom domain (optional)

1. Request an ACM certificate for your domain **in `us-east-1`** (CloudFront requirement) and validate it.
2. Set `custom_domain` and `acm_certificate_arn` in `terraform.tfvars`, then apply.
3. Create a `CNAME`/alias record pointing your domain at the `cloudfront_domain` output.

### Remote state (recommended before more than one person deploys)

`infra/bootstrap` creates the state bucket and lock table for you (see *Deploy from GitHub*). Then run
`scripts/use-remote-state.sh <bucket> <table> <region>` and `terraform -chdir=infra/terraform init -migrate-state`.

## Local development (no AWS needed)

```bash
scripts/dev-config.sh local                 # web/public/config.json with devMode
(cd backend && npm ci && npm run dev:api)   # mock API on :8787 (in-memory data)
(cd web && npm ci && npm run dev)           # http://localhost:5173 — any email/password works
```

To develop the UI against your real deployed backend instead, run `scripts/dev-config.sh` (no argument) after a
`terraform apply`; `http://localhost:5173` is already allowed by the API's CORS settings.

Tests and checks: `cd backend && npm test && npm run typecheck`, `cd web && npm run build`.

## Dinner & Awards Night

The **Events** page (countdown, venue, dress code, tickets from the flyer) hosts the business grant and the awards
voting. These pages wear the flyer's black-and-gold look; the rest of the app keeps the Vision Board look. When members
finish voting or applying they are taken back to their Vision Board.

### Awards voting
Five awards, 13 nominees with photos (`web/public/nominees/<id>.jpg`; names and categories live in
`backend/src/awards.ts`). People pick one nominee per award (any may be skipped), review, and submit once.

**No account is needed.** `/vote` is a public page: a phone number on the **voters' list** is all it takes. The list is the
church group chat's phone numbers; an administrator pastes them (any format: `0901 234 5678`, `+234 901 234 5678`, with or
without names) under *Awards & voters*.
- the number must be on the list, and once its votes are submitted it can never vote again (an all-or-nothing database
  transaction, so one number cannot vote twice even at the same instant);
- the page tells voters, before they enter a number and again before they submit, that their votes are confidential, that only
  the totals are counted, and that the number is used only to check the list and allow one vote each;
- **ballots are anonymous.** A ballot stores only the choices, never the number, an account or a time. The number is only
  marked "voted". To let an administrator cancel a ballot, it is filed under an HMAC of the number (using `VOTE_SECRET`, a
  random secret Terraform generates and keeps in state), so the number can find its ballot but nobody can read a ballot back
  to a person. Administrators can see *who has voted*, never *what they chose*;
- numbers are compared after normalising, so `0901 358 3779`, `+234 901 358 3779`, `2349013583779` and `+234 (0) 901 358 3779`
  are all the same person: the list cannot hold one person twice, and a number that has voted is refused in every spelling;
- when the votes are in, anyone who is not signed in is invited to create a Vision Board account on the thank-you page (name,
  email, password; no emailed code), which signs them in and opens their board; signed-in members are taken there
  automatically. Voting itself never requires an account, so turnout is not held back by sign-up;
- repeated wrong guesses from one address are throttled (30 per 15 minutes, 429), so the list cannot be enumerated.

**Trade-off to know about:** with a phone number as the only check, anyone who knows another member's number (they are
visible in the group chat) could vote as them. That is accepted for convenience; the limits are one ballot per number, the
guess throttle, and administrators being able to *void* a ballot (the real owner can then vote) or remove a number.
Administrators see turnout, results with photos, and every number's status (not voted / voted), can export the people who
have not yet voted to chase on WhatsApp, and members never see results.

**Getting the numbers:** use WhatsApp's own export; the app never reads WhatsApp. In the group, open *Group info* and copy the
participant list (or export it with a contacts tool); saved contacts show names, so match them to a phone contacts export
(Google Contacts -> Export -> CSV). Paste the result into *Awards & voters*. Keep the list out of GitHub, tell the group the
numbers are used only to check voting eligibility, and delete them after the event.

### Business grant
Members apply in the app; administrators review and score.

**Applicants** see a short "how it works" timeline with the closing date and a contact number, required fields marked with
`*`, a running count of required answers, and example text in the long answers. On submitting they get a **reference number**
(e.g. `EVG-7K3QX`, derived from their account id, so nothing extra is stored; admins see it in the list, detail and CSV) and a
list of what happens next. Number questions accept numbers only (the scoring needs them), so there is an optional note box for
explaining them in words. **A submitted application stays editable until applications close** (or until an administrator moves it to
shortlisted/selected/declined, which locks it; optionally earlier, see `GRANT_EDITS_CLOSE`): answers, references, videos and records can be changed, added or removed;
the proposal can be replaced; and it must stay complete, so Save changes is disabled while a required answer is missing. They give their business details, years in business, customers, capacity, progress, expansion plans, what the
grant would be used for, two or more customer references, **a main video** (the owner speaking to camera about the
business) plus up to four optional extra videos (products, process, location...), a proposal and optional bookkeeping
records. There is no amount to request: the grant comes in three tiers (₦100,000, ₦70,000, ₦50,000) and the panel decides.

To make judging less subjective the form also asks **measurable questions**: average monthly sales, sales growth over the
last 12 months, share of repeat customers, how much of their capacity is in use, how they keep records, whether the
business is registered and banked, jobs they could create, and any money they would put in themselves. These feed a
transparent **quick score** (below). Applicants never see it.
Documents go straight to a **private** S3 bucket through a short-lived signed upload (PDF, Word, Excel, CSV or image, up
to 25 MB each); only administrators can open them. An application can be edited until the deadline, or until a reviewer
starts a decision.

**Administrators** see every submitted application, score it 0-10 on five criteria (capacity, progress, expansion,
customer base, customer feedback), add private notes, assign a tier, and shortlist / select / decline. Scores are
averaged across reviewers and the list exports to CSV. Next to the reviewers' judgement-based scores, each application
shows a **quick score out of 100** worked out from the measurable answers, with a breakdown (years in business 15,
sales growth 15, customers 10, repeat customers 10, capacity in use 10, record keeping 10, new jobs 10, team size 5,
registration 5, bank account 5, own contribution 5). It is a guide only; the weights live in `backend/src/quickscore.ts`
and the list can be sorted by reviews, by quick score, or by both combined. Whether a business has been trading long enough is a reviewer
judgement: applicants are never shown a rule, and reviewers just see a quiet "New" flag on anything under a year.
**Applicants never see decisions or tiers**: their view always says "submitted".

### QR tickets and door check-in

Every guest gets a private ticket page with a QR code; the door scans it and answers allow or refuse.

- **Guests & tickets** (`/admin/guests`, administrators): add guests one by one or paste a list (`Ada Okafor, 0901 234 5678, VIP, paid, table 4, seat 2`, any order; pasting twice never duplicates). Ticket type is Regular (₦10,000) or VIP (₦15,000). **Payment is recorded by an administrator** after seeing the receipt (receipts go to the enquiry numbers); there is no automatic payment integration. Table and seat are optional text.
- **The guest's ticket** (`/ticket/<code>`, no sign-in): shows name, tier, table, seat and the QR code once the ticket is marked paid; until then it says payment is not confirmed and shows no QR or seat. "Lost your ticket?" (`/ticket`) finds it again from the phone number it was booked with (rate-limited like voting). The code in the QR is 12 random characters (about 59 bits), not derived from the name or number, and viewing a ticket never checks anyone in. A **WhatsApp** button on each paid guest opens a ready message with their link.
- **Door check-in** (`/admin/checkin`, administrators): scans with the phone camera (jsQR; works on iPhone and Android, needs HTTPS and camera permission), or from a photo/screenshot, or by searching name/number/code. Result: green **Welcome in** (name, tier, table, seat), amber **Already checked in** (with the time), red **Not paid**, **Not a VIP ticket** or **Ticket not recognised**. *Main entrance* admits and marks the guest; *VIP area* only verifies (Regular tickets are refused) and marks nothing. A volunteer can take payment on the spot (**mark paid & admit**). The decision is made on the server, and admitting is one atomic conditional write, so two phones scanning the same ticket at once cannot both admit it. An administrator can undo a mistaken check-in.
- Door volunteers need an administrator account (an address in `ADMIN_EMAILS`, which signs in with an emailed code). The guest list holds phone numbers: **do not commit it to this public repository**; it lives only in DynamoDB.
- Not included: automatic payment (e.g. Paystack), printed badges, offline scanning (the scanner needs a data connection).

### After voting
The thank-you page thanks the voter and, while the grant is open, points them to it (the public awards response carries the grant window
for this). Signed-in members who have already applied are not shown it.

### Dates and times
Every date in the app is shown in West Africa Time (Nigeria, UTC+1) on the 24-hour clock, whatever time zone the viewer's phone
is in, in full form (e.g. *Monday 14th December 2026, 12:00 WAT*). The voting page has a live countdown and a three-step
timeline (opens, closes, winners announced) that move on by themselves when each moment passes; the Events page shows a one-line
countdown for voting and for the grant.

### Settings
The schedule is built into the deploy workflow (West Africa Time): **grant applications close Wednesday 16 December 2026,
23:59** (extended from Monday 14 December); applicants can edit a submitted application until then; **voting opens Monday 14 December, 12:00 (noon) and closes Wednesday 16 December, 12:00 (noon)** (48 hours). To change a date, set
the matching repository variable (Settings -> Secrets and variables -> Actions -> Variables) and deploy:

| Variable | Example | Meaning |
| --- | --- | --- |
| `ADMIN_EMAILS` | `first@example.org,second@example.org` | Who may review and see results. They must sign up in the app and confirm their email. |
| `GRANT_OPENS` / `GRANT_CLOSES` | `2026-12-15T23:59:00+01:00` | Grant application window. Default: open now, closes Wed 16 Dec 23:59. To extend further, set `GRANT_CLOSES` and redeploy. Reviewers can keep scoring after it closes. |
| `GRANT_EDITS_CLOSE` | `2026-12-13T23:59:00+01:00` | Optional earlier cut-off for editing an application that has already been submitted, so the panel can review a fixed version while new applications still arrive. Default: none, so editing stays open until `GRANT_CLOSES`. New applications can still be submitted until `GRANT_CLOSES`. Empty (the default) = editable until the close. |
| `VOTING_OPENS` / `VOTING_CLOSES` | `2026-12-14T12:00:00+01:00` | Voting window. Default: Mon 14 Dec 12:00 (noon) to Wed 16 Dec 12:00 (noon). |
| `AUTO_CONFIRM_SIGNUPS` | `false` | Default `true`: new accounts need no emailed code. Set `false` to require the code again. Administrator emails always need it. |

Local development: `npm run dev:api` serves a fake S3 and the app signs in as anyone; sign in as `admin@example.org` to try
the admin screens.

## Email reminders

Reminders are optional and switched on by one Terraform variable. Amazon SES (AWS's email service) requires a few
one-time steps before it will email your members:

1. **Pick a sender address** you can receive mail at, e.g. `visionboard@yourchurch.org`, and set it in
   `infra/terraform/terraform.tfvars`:
   ```hcl
   reminder_from_email = "visionboard@yourchurch.org"
   reminder_timezone   = "Africa/Lagos"   # your timezone; default schedule is Mondays 07:00 in it
   ```
2. Run `./scripts/deploy.sh`. AWS emails a **verification link** to that address; click it.
3. **Ask AWS to move SES out of the sandbox** (SES console → *Account dashboard* → *Request production access*). Until
   that is approved (usually within a day), SES only delivers to addresses you have individually verified, so
   members will not receive reminders. Describe it as: “weekly check-in emails to registered members of our church
   app; members can opt out in the app.”
4. Optional but recommended: verify your whole domain in SES (adds DKIM so mail is less likely to land in spam), then
   set `create_ses_identity = false`.

Test it without waiting for Monday: Lambda console → `evincers-visionboard-prod-reminders` → *Test* (any JSON event).
Members who sign up are on the weekly list by default; each can switch to monthly or off in **Settings**.

## What it costs

Everything is pay-per-use, so a church-sized app costs very little. Rough monthly estimates from AWS list prices in
us-east-1 (check the [AWS Pricing Calculator](https://calculator.aws/) for your region; prices change):

| Members | Typical monthly cost | Notes |
| --- | --- | --- |
| ~100 | **$0–1** | Mostly inside the always-free tiers (Lambda, CloudFront, DynamoDB storage, Cognito) |
| ~500 | **$1–3** | ~2,200 reminder emails/month ≈ $0.22; a little API Gateway, DynamoDB and log storage |
| ~2,000 | **$3–8** | ~8,700 emails ≈ $0.87; API requests and DynamoDB still only cents |

The only line items that are not free-tier-dependent are small: API Gateway (about $1 per million requests), DynamoDB
on-demand reads/writes and point-in-time-recovery backups (cents), SES email ($0.10 per 1,000), CloudWatch logs
(30-day retention) and S3/CloudFront data transfer. Set `budget_email` in `terraform.tfvars` and AWS will email you if
the account's monthly spend is forecast to pass `monthly_budget_usd` (default $10). A custom domain adds $0.50/month if
you host its DNS in Route 53; the certificate is free.

## Before you launch to the whole church

These are deliberate defaults for getting started; tighten them for a real rollout.

- **Sign-up needs no emailed code** (`AUTO_CONFIRM_SIGNUPS`, a Cognito pre sign-up Lambda), which avoids the ~50 emails/day
  Cognito cap. The cost: those email addresses are unverified, so those members get no reminder emails and cannot reset a
  forgotten password by email. Administrator addresses are never auto-confirmed (they must enter the emailed code), because
  admin rights depend on a verified address. To bring codes back, set `AUTO_CONFIRM_SIGNUPS=false`, verify a domain in Amazon SES
  and switch `email_configuration` in `cognito.tf` to `DEVELOPER`.
- **Who can sign up:** `allow_self_signup = true` means anyone with the URL can register. Options: set it to `false` and
  invite people from the Cognito console, or add a Cognito *pre sign-up* Lambda that requires a church invite code.
- **Protect the data:** set `table_deletion_protection = true` (and `deletion_protection = "ACTIVE"` on the user pool)
  once real members' data exists. Point-in-time recovery is already on.
- **Remote Terraform state** (above) and a **budget alert** in AWS Billing.
- **Moderation:** shared visions are free text visible to all signed-in members. Consider a Cognito `admin` group plus
  a “hide/remove” action before opening sharing widely.

Cost: everything is pay-per-use. At the scale of a single church this should sit comfortably inside AWS free tiers /
a few dollars a month at most — check current pricing for your region.

## Roadmap ideas

“Praying for you” reactions on shared visions · vision cover images (S3 presigned uploads) · recurring habits ·
SMS/WhatsApp or push reminders · small-group boards and shared accountability partners · admin dashboard and moderation ·
year-end Write-Up generated from the whole year's data.
