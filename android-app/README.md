# Unscripted Android app

This folder is the Android app for the Unscripted website. The app opens
https://unscripted-website.vercel.app full-screen, so it uses the same
Firebase database, accounts and data as the website. When you deploy a website
change, app users get it the next time they open the app. You don't need to
rebuild the app for website changes.

GitHub builds the app for you for free. You never need Android Studio.

---

## One-time setup (about 10 minutes)

### 1. Add the files to your GitHub repository

Your repository needs two things from this package:

```
android-app/                             <- this folder
.github/workflows/build-android-app.yml  <- tells GitHub how to build the app
```

**If you use git on your computer:** copy both into the root of your website
repository (next to `index.html`), then:

```
git add android-app .github
git commit -m "Add Android app"
git push
```

**If you'd rather use the GitHub website:**
1. Open your repository → **Add file → Upload files** → drag in the whole
   `android-app` folder → **Commit changes**.
2. Then **Add file → Create new file**. For the name, type
   `.github/workflows/build-android-app.yml` (the slashes create the
   folders). Paste in the contents of that file from this package, then
   click **Commit changes**.
   (This route avoids a common problem: Mac and Windows hide folders that
   start with a dot, so `.github` often gets left out of a drag-and-drop.)

This doesn't change the website. Vercel may redeploy, but the site stays the
same.

### 2. Add the signing key to GitHub

The app is signed with a private key. Every future version must be signed
with the same key, otherwise it won't install over the old one. The key was
sent to you separately: `unscripted-release.jks` and `SIGNING-KEY-SECRETS.txt`.

1. In your repository go to **Settings → Secrets and variables → Actions**.
2. Click **New repository secret** and add each of the 4 secrets listed in
   `SIGNING-KEY-SECRETS.txt`. Copy the names and values exactly.
3. Store both key files somewhere private and safe, such as a private Drive
   folder. **Never upload them into the repository's code.**

### 3. Build the app

1. Go to the **Actions** tab of your repository.
   (If GitHub asks you to enable workflows, click the button to allow them.)
2. Click **Build Android app** on the left → **Run workflow** → **Run workflow**.
3. Wait about 5 minutes for the green tick.

GitHub also rebuilds automatically whenever anything in `android-app/`
changes.

### 4. Download the APK

Go to the repository's main page → **Releases** (right-hand side) → newest
release → download **Unscripted.apk**.

If your repository is private, only people with access to it can open that
page. Download the APK yourself, then share the file on WhatsApp, Telegram or
Google Drive.

---

## Installing on a phone (what to tell members)

1. Download **Unscripted.apk** and tap it. If it's on WhatsApp, open it from
   the chat or from the Downloads folder.
2. Android asks you to allow installing apps from that source (for example
   "Allow from WhatsApp" or "Allow from Chrome"). Turn it on and go back.
3. Tap **Install**. If Play Protect warns that the app is unknown, tap
   **More details → Install anyway**. This shows for any app that isn't from
   the Play Store.
4. Open **Unscripted** from the home screen and log in as usual.

The app needs Android 7.0 or newer.

**iPhone users:** Apple doesn't allow installing apps from a file. Open
https://unscripted-website.vercel.app in **Safari**, tap **Share → Add to Home
Screen**. It then opens from its own icon, like an app.

---

## What works in the app

- Everything on the website: login (it stays logged in), dashboards, voting,
  feedback, live chat and admin tools
- Uploading photos and Excel/CSV files from the phone
- **Export CSV** in the admin dashboard saves to the phone's Downloads folder
- YouTube, Instagram, WhatsApp, LinkedIn and Google Drive links open in their
  own apps
- Full-screen YouTube videos
- The back button goes to the previous page and closes the app on the first
  page
- An offline screen with a "Try again" button when there's no internet

## Android-only features

These live only in the app (`assets/app/feat.js`, `tools.js`, `feat.css` and the
Java classes). The website is unchanged.

- **Notifications**: announcements, personal messages, chat @mentions (with a
  quick reply), roster changes, "voting is open", kudos and new feedback. No daily limit.
- **Reminders**: your role the evening before (or "don't break your streak"),
  and "Meet starting soon — silence your phone?" before the meet. Admins set
  meet times in More → Meet times (default 5:30 PM).
- **Home-screen widget**: next meet, your role, rank and streak.
- **Haptics and celebrations**: vibration on votes, reactions, submits and tabs;
  confetti, vibration and applause for badges, rank #1 and 5/10/15-meet streaks.
  Turn sounds and vibration off in More → App settings.
- **Offline and instant start**: the dashboard opens from the last saved copy,
  then refreshes. **Data saver** pauses gallery photos on mobile data.
- **Admins**: speech timer (works offline, keeps the screen on), check-in QR
  and "Tap faces" in Attendance. The normal P / A / — checklist still works.
- **Members**: scan the QR to check in, share cards (role, rank, badges),
  month in review, feedback trends in Analysis, member profiles with kudos,
  chat polls, mentor check-in every two weeks, "What's new" after updates.

### Setting up notifications (one time)

Everything except notifications works without this.

1. [Firebase console](https://console.firebase.google.com) → project
   **unscripted-website** → Project settings → **Add app** → Android.
   Package name: `com.unscriptednitt.app`. Download **google-services.json**.
2. Put it in the repository at `android-app/app/google-services.json`.
3. Copy the backend files into the repository (replacing the old ones):
   `functions/index.js`, `functions/app-notifications.js`, `firestore.rules`.
4. From the repository folder on a computer with the Firebase CLI:
   `firebase deploy --only functions,firestore:rules`
   (the project is already on the Blaze plan, which functions need).
5. Push to GitHub, wait for the build, install the new APK, and tap
   **Turn on notifications** in the "What's new" screen.

## Unscripted Arena (speaking games, app only)

A game section on the app's home screen (the purple **Unscripted Arena** card,
and a banner on the member home). Anyone can play without signing in. Files:
`app/src/main/assets/app/arena/` plus `ArenaFace.java`, `ArenaSpeech.java` and `ArenaAsr.java`.

- **Seven games**, all driven by your voice and analysed on the phone (nothing
  is recorded or uploaded): Living Audience, Voice Flight, Pause Rhythm,
  Filler Minefield, Pace Racer, Hot Seat and Word Forge.
- **Journey** (3 chapters, 4 bosses), **Daily Workout**, **Daily Mic Drop**
  (same prompt for everyone, shareable result grid), **Speech Review** after
  each round, XP and levels, streaks with freezes, daily quests and badges.
- **Works offline.** Only signing up and the weekly leagues need the internet.
- **Light on battery:** graphics are capped at 30 fps, simpler on low-memory
  phones or in battery saver; the camera (optional, Living Audience only)
  runs at its lowest frame rate and stops when the round ends.
- **Sign-up** is email + a 6-digit code. It saves progress and joins the
  weekly leagues (Bronze → Diamond, top 7 move up every Monday). Club members
  (anyone with a website login) get a ⭐.
- **Content checks** (`judge.js`, `ArenaAsr.java`): with the optional speech
  pack (Vosk, about 36 MB, downloaded once in the app from alphacephei.com),
  the phone turns speech into words offline and the games check them. Random
  words earn no stars, off-topic talk earns less, the reading games only
  move on for the words on screen, and Word Forge checks the spoken sentence.
- **Prize weeks** (fair play for cash prizes): an admin turns them on in the
  admin dashboard → More → **Arena prize check**. League points then only come
  from rounds where the front camera sees the player's lips move with the
  voice (`A.Live` in `engine.js`, lip outlines from ML Kit) and the speech pack
  finds real sentences, up to a daily cap. The same page lists the week's top
  speakers with their numbers (rounds that didn't count and why, chatbot-style
  phrases, looking away while speaking, impossible timing) so admins can
  verify or disqualify. The server also checks timing for everyone: rounds
  can't overlap, at most 40 an hour, XP must fit the round's length. These
  checks stop recordings, AI voices and random words, but the app is open
  source, so a determined programmer could fake what it reports: watch the
  top speakers play one round live before giving prizes.

### Setting up Arena sign-up (one time)

The games work without this; only "Save progress · sign up" and leagues need it.

1. Use the club Gmail. Turn on **2-Step Verification**
   (myaccount.google.com → Security), then create an **App password**
   (myaccount.google.com/apppasswords). Copy the 16 letters.
2. Copy `functions/arena.js`, `functions/index.js` and
   `functions/package.json` into the repository's `functions` folder.
3. In the repository folder, save the two secrets (they go to Google Secret
   Manager, not into the code), then deploy:
   ```
   firebase functions:secrets:set ARENA_MAIL_USER     (paste the Gmail address)
   firebase functions:secrets:set ARENA_MAIL_PASS     (paste the app password)
   cd functions
   npm install
   cd ..
   firebase deploy --only functions
   ```
   To change the password later, set ARENA_MAIL_PASS again and deploy.
4. `firebase.json` must say `"runtime": "nodejs22"`.

No database rule changes are needed: the Arena's collections (`arena…`) can
only be read and written by these functions. Prize check uses two more
functions in `functions/arena.js` (`arenaPrizeReport`, `arenaPrizeMark`); they
only answer admins (role `admin` or `core` in `users/{uid}`, as in the rules).

## The app's own screens

Before login, the app shows its own phone-designed screens instead of the
website's public pages: Home, Events, Speeches, Team, Gallery and Sign in.
They live in `app/src/main/assets/app/` (`index.html`, `app.css`, `app.js`,
`auth.js`). They read the same live Firebase data as the website, so new
events, speeches, members and photos appear without rebuilding the app.

- **Login once:** after the first sign-in, opening the app goes straight to
  the dashboard (My Progress). If you signed in with the **Admin** tab, the
  app opens the admin portal instead. Logging out brings back the app's
  sign-in screen.
- **Dashboards:** the member, admin and guest dashboards still come from the
  live website and do all the work. Inside the app they get a phone layout on
  top: an app header, a bottom tab bar, a **More** menu with every section,
  a progress home card, a ranked leaderboard, sheet-style dialogs, collapsible
  tips, pull-to-refresh, and back-button support. This lives in `dash.css`
  and `dash.js` in the same folder. The tabs and More menu are built from
  each dashboard's own sidebar, so sections added to the website appear in
  the app automatically. To change which sections get a tab, edit `CONFIG`
  at the top of `dash.js`.
- **Editing the screens:** change the files in `assets/app/` and push. GitHub
  builds a new APK. Text like the About section and the stats (50+ members
  and so on) is in `index.html`.

## Updating (it's automatic)

You don't need to send people a new APK for normal changes.

| What changed | What reaches phones | What you do |
|---|---|---|
| Website or dashboards | Next time the app opens | Deploy the website as usual |
| Events, speeches, members, photos | Straight away (live from Firebase) | Nothing |
| The app's own screens (`app/src/main/assets/app/`) | Downloaded in the background, used the next time the app opens | Edit the files and push to `main`. No APK build is triggered |
| The app itself (icon, name, other files in `android-app/`) | People see **"Update available"** and tap **Update** | Push. GitHub builds a new release |

How the automatic updates work:

- **Screens:** the app checks the screen files in this repository
  (`raw.githubusercontent.com`) and downloads only the ones that changed. If
  a downloaded version fails to start, the app goes back to the copy built
  into the APK and skips that version. Changes can take up to about 5
  minutes to reach GitHub's servers.
- **App updates:** at most every 6 hours the app looks at the newest GitHub
  release. If it's newer, it offers to update. **Later** asks again the next
  day. The first time, Android asks to "Allow from this source" for
  Unscripted. After that, each update is one tap on Android's **Update**
  button. Android always shows that confirmation for apps from outside the
  Play Store.
- **Requirements:** both rely on this repository staying **public**. If it's
  made private, the app keeps working with what it has, but stops updating.
- **New screen files:** the screens update only the files listed in
  `ShellUpdater.java` (`index.html`, `app.css`, `app.js`, `auth.js` and the
  three images). A brand-new image or script needs an app update, or you can
  link to it by its full web address.

## Common changes

| To change | Edit |
|---|---|
| App name under the icon | `app/src/main/res/values/strings.xml` |
| Website address the app opens | `HOME_URL`, `SITE_ORIGIN` and `APP_HOSTS` at the top of `app/src/main/java/com/unscriptednitt/app/MainActivity.java` |
| Icon | the `ic_launcher*.png` images in `app/src/main/res/mipmap-*` |
| Colours | `app/src/main/res/values/colors.xml` |

## If something goes wrong

- **Build fails at "Build APK":** open the failed run in the Actions tab; the
  red step shows the error. A wrong secret name or a value with a missing
  piece is the most common cause. Re-add the secret and run again.
- **"App not installed" when updating:** the new APK was signed with a
  different key. Check that the 4 secrets are set. A build without them shows
  a yellow warning on the run. Uninstalling the old app first also fixes it.
- **Google's 2027 change:** Google plans to require developers who share apps
  outside the Play Store to register with a free "limited distribution"
  account. That account allows up to 20 phones; registering for more costs a
  one-time $25. This doesn't affect India yet. When it does, register in the
  Android Developer Console with this app's package name
  `com.unscriptednitt.app` and the signing key above.
