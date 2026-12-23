# Installable builds: exact commands

**State on 2026-12-23:** Android builds are made locally and debug-signed (table in [RELEASE_STATUS.md](RELEASE_STATUS.md)).
No iOS build exists: it needs a Mac or Expo's cloud, plus an Apple Developer account. No build has run on a phone.

Every build has its API address baked in. Build the beta only when `https://api.<staging-domain>/health` answers.

## 1. Android beta without any account
```sh
OUT=~/dmw-builds ANDROID_HOME=/opt/android-sdk EXPO_PUBLIC_API_URL=https://api.<staging-domain> \
  bash scripts/release/build-android-local.sh preview
adb install -r ~/dmw-builds/dress-my-wound-preview-*.apk
```
Debug-signed: fine for company phones, refused by Google Play, and later replaced by the EAS-signed app (uninstall first).
`production` instead of `preview` makes the store candidate (APK and AAB); `dev` makes the developer client.

## 2. Expo cloud, once per project
```sh
npm install -g eas-cli && eas login
cd apps/mobile && eas init                 # prints the project ID; app.config.ts reads it from the environment
export EAS_PROJECT_ID=<id> EXPO_OWNER=<expo-organisation>
for e in development preview production; do
  eas env:set --name EAS_PROJECT_ID --value "$EAS_PROJECT_ID" --environment $e --visibility plaintext
  eas env:set --name EXPO_OWNER --value "$EXPO_OWNER" --environment $e --visibility plaintext
done
eas env:set --name EXPO_PUBLIC_API_URL --value https://api.<staging-domain> --environment preview --visibility plaintext
# production: set only when the production server exists
```
Never put a secret in an `EXPO_PUBLIC_` variable: anyone can read it inside the app.

## 3. Builds
| Purpose | Command (in `apps/mobile`) | Needs |
|---|---|---|
| iOS simulator, developers | `eas build -p ios --profile development-simulator` then `eas build:run -p ios` | Expo account; a Mac to run it |
| iOS developer client on a phone | `eas device:create`, then `eas build -p ios --profile development` | + Apple Developer |
| iOS internal beta by link | `eas device:create`, then `eas build -p ios --profile preview` | + each iPhone registered (100 a year) |
| **iOS beta by TestFlight (recommended)** | `eas build -p ios --profile preview-store`, then the submit command below | + app record for `com.aliagroup.dressmywound.staging` |
| Android internal beta by link | `eas build -p android --profile preview` | Expo account |
| Android beta by Play internal testing | `eas build -p android --profile preview-store` | + Play Console |
| Store candidates, wound photos and voice left out | `eas build -p all --profile production` | + production server |

A new iPhone joins the link build only after a new build. A new Apple membership may take 24–72 hours to accept a phone.

```sh
APP_VARIANT=preview EXPO_PUBLIC_API_URL=https://api.<staging-domain> eas submit -p ios --profile preview-store --latest
```
The first run asks for the App Store Connect app. Add its number as `submit.preview-store.ios.ascAppId` in `eas.json` afterwards.

## 4. After each build
1. Android: `VARIANT=preview bash scripts/release/verify-android.sh <apk>` (no `VARIANT` for production) checks permissions, target version and 16 KB pages.
2. Install, then run section 2 of the [device test guide](DEVICE_TEST_GUIDE.md) and the [acceptance plan](BETA_ACCEPTANCE_PLAN.md).
3. Record build number, phone and result. A build that nobody installed is "built", never "tested".

Sources: [internal distribution](https://docs.expo.dev/build/internal-distribution/),
[environment variables](https://docs.expo.dev/eas/environment-variables/manage/).
