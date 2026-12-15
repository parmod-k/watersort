# Water Sort Puzzle: Android release workflow

Dec 15, 2026 @Parmod.k

## Overview

A merge into `main` on GitHub builds the Android app and sends it to Google Play by itself. You only bump the version before, and promote the release in Play Console after.

1. You merge your code into `main` on GitHub (`parmod-k/watersort`).
2. Expo sees the push and starts the **Release Android** workflow (`.eas/workflows/release-android.yml`).
3. Job 1, **Build Android AAB**: EAS builds the production app bundle (about 20–25 min).
4. Job 2, **Submit to Google Play**: EAS uploads the bundle to the **Internal testing** track as a draft (about 2 min).
5. You open Play Console and roll out the draft to internal testers.
6. After testing, you promote the release to **Production** and send it for review.
7. Google reviews it (a few hours to 3 days). Then it goes live on the Play Store.

## One-time setup (already done)

These steps are done once. Repeat one only if something breaks or changes.

| # | Step | Where | What was done |
| --- | --- | --- | --- |
| 1 | Google Cloud project | console.cloud.google.com | Project `watersort-app-play-submit` created; **Google Play Android Developer API** enabled |
| 2 | Service account + JSON key | Google Cloud → IAM and admin → Service accounts | Account `com-watersortapp-eas-submit@...` created; JSON key downloaded |
| 3 | Play permission | Play Console → Users and permissions | Service account invited with release permissions for Water Sort Puzzle |
| 4 | Key uploaded to EAS | `eas credentials --platform android` → production → Google Service Account | Key stored on EAS and assigned to `com.watersortapp` |
| 5 | Signing key checked | Play Console → Protected with Play → App signing → Upload key | Upload key SHA-1 matches the EAS production keystore SHA-1 |
| 6 | GitHub linked | expo.dev → WaterSortApp → Project settings → GitHub | Repo `parmod-k/watersort` connected, base directory `/` |
| 7 | Workflow file | `.eas/workflows/release-android.yml` | Runs on every push to `main`: build, then submit |
| 8 | Internal testers | Play Console → Internal testing → Testers | Tester list created |

The workflow file looks like this (job names in your copy may differ slightly):

```yaml
name: Release Android

on:
  push:
    branches: ['main']

jobs:
  build_android:
    name: Build Android app
    type: build
    params:
      platform: android
      profile: production

  submit_android:
    name: Submit to Google Play
    needs: [build_android]
    type: submit
    params:
      build_id: ${{ needs.build_android.outputs.build_id }}
```

## Every new release

Follow these steps each time you ship an update. Only steps 1, 4 and 5 need your hands; steps 2 and 3 run on their own.

### 1. Prepare the code

1. Finish your changes on a branch (for example `apply-ads`).
2. In `app.json`, raise `"version"` (for example `1.0.3` → `1.0.4`). This is the version users see.
3. Leave `versionCode` alone. EAS raises it by 1 on every build (`autoIncrement`).
4. Check that no key file is staged, then commit and push:

```
git status
git add .
git commit -m "Release 1.0.4"
git push origin apply-ads
```

### 2. Merge into main (starts the automation)

1. On GitHub open **Pull requests → New pull request**.
2. Set base `main` ← compare `apply-ads`, then **Create pull request**.
3. Click **Merge pull request → Confirm merge**.

No code change but you still want a build? Push an empty commit: `git commit --allow-empty -m "Release 1.0.4"`.

### 3. Build and submit (automatic, 25–30 min)

Expo runs two jobs in order: **Build Android AAB**, then **Submit to Google Play**. Both must turn green. The new bundle lands in **Internal testing** as a draft.

### 4. Roll out to internal testers

1. Play Console → **Test and release → Testing → Internal testing**.
2. Open the draft (**Edit release** or **Preview and confirm the release**).
3. Optionally add release notes, then **Next → Save and publish**.
4. Testers get it within minutes. Share the opt-in link from the **Testers** tab and test on a phone.

### 5. Promote to Production

1. In **Internal testing → Releases**, click **Promote release → Production**.
2. Write release notes users will read, for example:

```
<en-US>
Bug fixes and improvements.
</en-US>
```

3. Pick a rollout percentage (start at 20% for safety, or 100%).
4. **Next → Save → Send for review**. Check **Publishing overview** for anything still waiting to be sent.
5. Google reviews it in a few hours to 3 days (sometimes up to 7). You get an email when it is approved.
6. Once live, users receive it through auto-update over 1–7 days, or at once if they tap **Update**.

## Checking progress and logs

expo.dev → **WaterSortApp → Workflows** shows every run; click a run to see its jobs and logs.

| Status | Meaning | What to do |
| --- | --- | --- |
| Queued / waiting | In line for a free build machine (5–15 min on the free plan) | Wait |
| Spinner / in progress | Running | Wait |
| Green tick | Finished | Go to the next step |
| Red cross | Failed | Open the job → **Logs** → the red step; the error is usually at the bottom |

From the terminal:

```
eas workflow:runs
eas build:list --platform android --limit 3
eas build:version:get --platform android
```

A release is done when both jobs are green and Play Console → **Internal testing** shows the new version (for example `7 (1.0.3)`).

## Rules to remember

- **versionCode must always go up.** Play rejects a number it has seen before. EAS raises it automatically; if you ever reset it, set it above the highest number in Play Console → App bundle explorer.
- **version (in `app.json`) is for users.** Raise it each release and never go backwards.
- **Never commit the JSON key.** It is stored on EAS; keep the local copy outside the project folder (not in `htdocs`, which a web server can serve). Keep `*-play-submit-*.json` in `.gitignore`, even for a private repo.
- **If the key ever leaks**, delete it in Google Cloud → Service accounts → Keys, create a new one, and upload it again with `eas credentials`.
- **Declare ads.** Play Console → App content → Ads must say the app contains ads, or the review can be rejected.
- **Do not use `--platform all`.** It also builds iOS, which needs an Apple developer account.

## Troubleshooting

| Problem | Likely cause | Fix |
| --- | --- | --- |
| No run appears after merging | Merge did not reach `main`, or the workflow file is missing on `main` | Check `git log main --oneline -3`; run it by hand with `eas workflow:run .eas/workflows/release-android.yml` |
| Workflows page shows a setup wizard | No run has ever happened | Same as above; do not follow the wizard |
| "Version code has already been used" | versionCode not higher than Play's | `eas build:version:set --platform android` with a higher number, then rerun |
| "Signed with the wrong key" | EAS keystore does not match Play's upload key | Compare the SHA-1 values again; if different, use **Request reset** on the Upload key in Play Console |
| Submit fails with a permission error | Service account lacks Play access, or access not active yet | Check Users and permissions; wait up to an hour after inviting |
| Build fails | Code or dependency error | Open the red step in the build logs and fix the error shown at the bottom |
| Release stuck in review | Normal for new features such as ads | Wait up to 7 days; check Policy status and email |
