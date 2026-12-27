# Сметка on Google Play

First release, then updates. Package `mk.smetka.app` (permanent once the
first bundle is uploaded). Android first; iOS is separate.

## What's in the repo

- `apps/mobile/eas.json`: profiles `development`, `preview` (an APK to
  install by hand) and `production` (the `.aab` for Play). The two release
  profiles call `https://smetka.mk/api`. EAS counts the version codes
  (`appVersionSource: remote`); `version` in `app.json` is what users see.
- `apps/mobile/app.config.js`: adds `google-services.json` from the EAS file
  variable `GOOGLE_SERVICES_JSON`.
- `apps/mobile/store/`: the 512 px icon, the 1024×500 feature graphic and
  the listing texts (`listing.md`).
- Receipts are on in `preview` and `production`
  (`EXPO_PUBLIC_RECEIPTS_ENABLED` in `eas.json`; the API answers 404 without
  `NEXT_PUBLIC_RECEIPTS_ENABLED=true` on the NAS). To ship without them,
  drop it from `production`, the receipt lines from the listing and the
  Purchase history and Photos rows from Data safety.

## First release

### 1. Before anything is uploaded

1. **Play account: CodeOn Apps** (organization, KODEON D.O.O.), the one that
   publishes Мој лек; its owner signs in or invites the release person
   (Users and permissions). Google's closed test of 12 testers for 14 days
   is written for new personal accounts only
   ([Google](https://support.google.com/googleplay/android-developer/answer/14151465));
   check that Production isn't locked in the Console. The privacy policy
   names the publisher and keeps `SITE_OPERATOR` as the data controller: if
   the company takes that over, change both.
2. **Deploy the site** with the privacy policy's app and account-deletion
   sections. Check `https://smetka.mk/en/privacy#delete-account`.
3. **Turn off Cloudflare Bot Fight Mode** (`deploy/README.md`): it can
   challenge the app's requests, and the free plan can't exempt a path.
4. **Sign-up must be open** (`AUTH_SIGNUP_ENABLED=true` on the NAS), or the
   app's "Create an account" is refused.
5. **Gemini for receipts: the first release uses the free key** (user,
   2026-12-27), so offer the app **only in North Macedonia**: Google's terms
   require a paid project for users in the EEA, Switzerland and the UK. The
   privacy page must keep saying that Google may use the photo and that its
   reviewers may read it. **Later, a paid project:** on the free tier Google may
   use the photos and have people read them, asks not to be sent personal
   data, and doesn't allow apps offered in the EU; on a paid project none of
   that applies ([terms](https://ai.google.dev/gemini-api/terms)). In
   [AI Studio](https://aistudio.google.com/projects): a new project, **Set up
   billing** with its own new billing account (not the one behind
   `GOOGLE_API_KEY`), buy the smallest credit (usually $5), leave auto-reload
   off, and set **Monthly spend cap** on the
   [Spend page](https://aistudio.google.com/spend). Save its key as the
   GitHub secret `RECEIPT_GEMINI_API_KEY`, then deploy. Spent credit or a
   reached cap only stops Gemini: receipts are then read on the phone.
   Credit expires after 12 months. The nightly matching keeps the free
   `GEMINI_API_KEY`.
6. **Scan real receipts** with the preview APK, from several chains, with
   the Gemini switch on and off.

### 2. Expo and Firebase

In `apps/mobile`:

```
npx -y eas-cli@latest login
npx -y eas-cli@latest init          # project "smetka"
```

`init` can't edit a dynamic config by itself: if it only prints the project
id, put it in `app.json` as `expo.extra.eas.projectId` (and `expo.owner`),
and commit it.

Push (optional for the first build; without it Profile > Notifications says this version can't
receive notifications):

1. Firebase console: new project, Android app `mk.smetka.app`, download
   `google-services.json`. Keep it out of the repo.
2. Upload it as a file variable, for each environment that builds:
   `npx -y eas-cli@latest env:set --name GOOGLE_SERVICES_JSON --type file
   --value <path> --environment preview --environment production --visibility secret`.
3. Firebase > Service accounts > new private key; upload it with
   `npx -y eas-cli@latest credentials -p android` (Push Notifications, FCM V1).
4. The server sends only with the variable `PUSH_ENABLED=true` (GitHub
   environment `nas`) and a deploy that restarts the worker
   (`deploy/README.md`, Web notification center).

### 3. Build and try it

```
npx -y eas-cli@latest build -p android --profile preview      # APK, on a real phone
npx -y eas-cli@latest build -p android --profile production   # .aab for Play
```

If an upload fails with an empty `reason:`, Node gave up on a slow
connection: put
`NODE_OPTIONS=--network-family-autoselection-attempt-timeout=5000` before
the command.

Let EAS make the upload keystore on the first build, then back it up
(`eas credentials`). On the phone, check: search, a product, a barcode scan,
Shopping with location allowed and refused, register, sign in, delete the
account, all three languages, dark theme, no connection.

### 4. Play Console

1. **Create app**: "Сметка", default language Macedonian (mk-MK), app, free.
2. **Store listing**: `apps/mobile/store/listing.md` in the three
   languages, the icon, the feature graphic and 2–8 phone screenshots (four
   or more, at least 1080 px wide, 9:16). Category Shopping, contact
   contact@smetka.mk, site https://smetka.mk.
3. **Privacy policy**: `https://smetka.mk/privacy`.
4. **App access**: most works without an account; give the reviewer a test
   account for lists, followed products and receipts, with a receipt saved in
   it (they won't have a Macedonian one to scan).
5. **Ads**: none. **Target audience**: 18 and over (alcohol and tobacco
   prices are shown). **Content rating**: answer that alcohol and tobacco
   appear, as products with prices, never sold in the app.
6. **Data safety**: below.
7. **Internal testing** > create release > upload the `.aab`, add testers by
   e-mail. The first upload must be by hand; later ones can use `eas submit`.
8. **Countries**: North Macedonia only (step 1.5).
9. Then production (closed testing first only if the Console asks for it).

**Tobacco and prescription medicines stay in the app** (user, 2026-12-23):
Сметка only compares published prices and sells nothing. Play restricts apps
that facilitate their sale, so if review objects, answer with that: no
checkout, no orders, no links to buy, prices from the lists chains must
publish by law.

### Data safety answers

Data is encrypted in transit: yes. Users can ask for deletion: yes, in the
app and at `https://smetka.mk/en/privacy#delete-account`. Photos are
shared with Google while Gemini runs on the free key (Google may use them for
its own products); nothing else is shared (Cloudflare, Expo and Firebase, and
Gemini on a paid project, only process it for us).

| Type | Collected | Required? | Purpose |
|---|---|---|---|
| Precise location | yes: rounded to ~100 m, which Google still counts as precise (under 3 km²); saved with the account | optional | App functionality |
| Email address | yes, with an account | optional | App functionality, Account management |
| User IDs | yes, with an account | optional | App functionality, Account management |
| Other user-generated content (lists, followed products) | yes, with an account | optional | App functionality |
| Purchase history (receipts) | yes, with an account: lines, store, time and total | optional | App functionality |
| Photos | yes, and shared (free key), only receipts and only with the Gemini switch on (off at first); never stored by us | optional | App functionality |
| In-app search history | yes: the searched words are in request addresses, which server logs may keep up to 30 days | required | App functionality |
| Device or other IDs (push token) | yes, with notifications on | optional | App functionality |

Photos: Google counts data as collected once it leaves the phone, and the
photo passes through our server's memory to Gemini. Without the Gemini
switch, barcodes and receipts are read on the phone. Photos count as
"not shared" only once Gemini runs on a paid project (step 1.5).

Not collected: contacts, payment data, advertising ID, analytics, crash
logs.

## An update

1. Branch from `master`, raise `version` in `apps/mobile/app.json`.
2. From the root: `pnpm install --frozen-lockfile && pnpm build`. In
   `apps/mobile`: `pnpm typecheck`, `pnpm lint`, `pnpm test`,
   `npx -y expo-doctor`. Merge the PR.
3. `npx -y eas-cli@latest build -p android --profile production`.
4. Download the `.aab` from expo.dev; Play Console > Test and release >
   Production > Create new release > upload it by hand. Check the version
   code and that no older bundle is carried over.
5. Release notes, at most 500 characters each:
   ```
   <mk-MK>
   • …
   </mk-MK>
   <en-GB>
   • …
   </en-GB>
   <sq>
   • …
   </sq>
   ```
6. Next > fix errors > Save, then Publishing overview > Send for review.
7. Afterwards watch Android vitals (crashes) and the reviews.

An API change must keep working for app versions already on phones: they
update late or never.
