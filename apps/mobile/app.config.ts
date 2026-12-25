import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withInfoPlist, type ConfigPlugin } from 'expo/config-plugins';

/**
 * Native app configuration for Dress My Wound | غير لي (iOS + Android).
 *
 * Variants (select with APP_VARIANT — set per EAS build profile in eas.json):
 *   development → dev client, internal distribution, local/staging API
 *   preview     → staging build for internal testers (TestFlight / Play internal testing)
 *   production  → store build
 * Each variant has its own bundle identifier / application ID and URL scheme so all three can be
 * installed side by side without sharing data or deep links.
 *
 * Identifiers: APP_ID_BASE defaults to `com.aliagroup.dressmywound`. This is a PROPOSED reverse-DNS
 * ID. Before the first store upload confirm that (a) the company controls the matching domain and
 * (b) the ID is free in App Store Connect and Google Play Console — both are permanent once used.
 * Override without code changes: APP_ID_BASE=com.example.app.
 *
 * Secrets never live here. Only EXPO_PUBLIC_* values reach the JavaScript bundle and they are public
 * by definition (API base URL). Signing credentials are managed by EAS / the stores.
 */

type Variant = 'development' | 'preview' | 'production';

const VARIANT: Variant = (() => {
  const v = process.env.APP_VARIANT ?? 'development';
  if (v !== 'development' && v !== 'preview' && v !== 'production') throw new Error(`APP_VARIANT must be development | preview | production (got "${v}")`);
  return v;
})();

const APP_ID_BASE = process.env.APP_ID_BASE ?? 'com.aliagroup.dressmywound';
if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(APP_ID_BASE)) throw new Error(`APP_ID_BASE "${APP_ID_BASE}" is not a valid lower-case reverse-DNS identifier`);

const VARIANTS: Record<Variant, { idSuffix: string; nameEn: string; nameAr: string; scheme: string }> = {
  development: { idSuffix: '.dev', nameEn: 'Dress My Wound Dev', nameAr: 'غير لي تطوير', scheme: 'dressmywound-dev' },
  preview: { idSuffix: '.staging', nameEn: 'Dress My Wound Beta', nameAr: 'غير لي تجريبي', scheme: 'dressmywound-staging' },
  production: { idSuffix: '', nameEn: 'Dress My Wound', nameAr: 'غير لي', scheme: 'dressmywound' },
};
const v = VARIANTS[VARIANT];
const appId = `${APP_ID_BASE}${v.idSuffix}`;

/** Release builds must talk to an HTTPS API — refuse to build otherwise (env validation). */
const API_URL = process.env.EXPO_PUBLIC_API_URL;
if (VARIANT !== 'development') {
  if (!API_URL) throw new Error(`EXPO_PUBLIC_API_URL is required for ${VARIANT} builds`);
  const u = new URL(API_URL);
  if (u.protocol !== 'https:' || ['localhost', '127.0.0.1', '10.0.2.2'].includes(u.hostname)) throw new Error(`EXPO_PUBLIC_API_URL must be a public https:// URL for ${VARIANT} builds (got ${API_URL})`);
}

/** Verified-domain links (Universal Links / Android App Links). Only enabled when a domain is configured. */
const LINK_DOMAIN = process.env.APP_LINK_DOMAIN;

/**
 * Store builds (preview / production) must not declare development-only capabilities that the
 * dev launcher adds: local-network access, Bonjour discovery and the ATS local-networking
 * exception. Development builds keep them so the dev client can reach Metro.
 */
const withReleaseHardening: ConfigPlugin = (cfg) =>
  withInfoPlist(cfg, (c) => {
    if (VARIANT === 'development') return c;
    delete c.modResults.NSLocalNetworkUsageDescription;
    delete c.modResults.NSBonjourServices;
    c.modResults.NSAppTransportSecurity = { NSAllowsArbitraryLoads: false };
    return c;
  });

/** canvas / night: the app's own page colours (packages/tokens), so the splash hands over without a flash. */
const BRAND = { navy: '#0A1D3D', canvas: '#F7F4EC', night: '#101820' } as const;
/** Soft cream of the official Dress My Wound glass icon (adaptive-icon background fallback colour). */
const DMW_CREAM = '#FFF7EE';

/**
 * Realtime voice (ADR 0010) ships only in development and preview builds until it is approved for
 * launch (ai.voice regulatory evidence, audio privacy disclosures in both stores). Production builds
 * do not link the audio module (react-native.config.js), declare no microphone purpose string and
 * keep RECORD_AUDIO blocked — the server-side flag is the second, independent switch.
 */
const VOICE = VARIANT !== 'production';
const MIC_EN = 'Dress My Wound uses the microphone only while you have a voice conversation with the health assistant open. Your voice is not recorded or stored.';
const MIC_AR = 'يستخدم غير لي الميكروفون فقط أثناء فتح محادثة صوتية مع المساعد الصحي. لا يُسجَّل صوتك ولا يُحفَظ.';

/**
 * Wound photos (ADR 0015) follow the same rule: the camera and the system photo picker ship only in
 * development and preview builds until the wound registry is approved for launch (wound.registry
 * regulatory evidence, camera / photo disclosures in both stores). Production builds do not link
 * expo-image-picker (react-native.config.js), declare no camera or photo-library purpose string and
 * keep CAMERA blocked. READ_MEDIA_* stays blocked everywhere: photos come from the system Photo
 * Picker, which needs no storage permission. The picker never asks for the microphone.
 */
const WOUND_PHOTOS = VARIANT !== 'production';
const CAMERA_EN = 'Dress My Wound uses the camera only when you choose to take a photo of a wound to track its healing. The photo is stored privately for your care.';
const CAMERA_AR = 'يستخدم غير لي الكاميرا فقط عندما تختار تصوير جرح لمتابعة التئامه. تُحفَظ الصورة بشكل خاص لرعايتك.';
const PHOTOS_EN = 'Dress My Wound opens your photos only to let you choose a wound photo you select. It does not read your other photos.';
const PHOTOS_AR = 'يفتح غير لي صورك فقط لتختار صورة جرح بنفسك، ولا يطّلع على صورك الأخرى.';

// withReleaseHardening wraps the whole config: its mod is registered before the `plugins` below,
// so it executes after them (Expo runs mods in reverse registration order) and has the last word.
export default ({ config }: ConfigContext): ExpoConfig => withReleaseHardening({
  ...config,
  name: v.nameEn,
  slug: 'dress-my-wound',
  ...(process.env.EXPO_OWNER ? { owner: process.env.EXPO_OWNER } : {}),
  /** Marketing version (CFBundleShortVersionString / versionName). Build numbers are managed remotely by EAS (eas.json appVersionSource=remote). */
  version: '1.0.0',
  orientation: 'portrait',
  scheme: v.scheme,
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  // Localised home-screen name: English "Dress My Wound", Arabic "غير لي".
  locales: {
    ar: {
      ios: { CFBundleDisplayName: v.nameAr, CFBundleName: v.nameAr, ...(VOICE ? { NSMicrophoneUsageDescription: MIC_AR } : {}), ...(WOUND_PHOTOS ? { NSCameraUsageDescription: CAMERA_AR, NSPhotoLibraryUsageDescription: PHOTOS_AR } : {}) },
      android: { app_name: v.nameAr },
    },
    en: {
      ios: { CFBundleDisplayName: v.nameEn, CFBundleName: v.nameEn, ...(VOICE ? { NSMicrophoneUsageDescription: MIC_EN } : {}), ...(WOUND_PHOTOS ? { NSCameraUsageDescription: CAMERA_EN, NSPhotoLibraryUsageDescription: PHOTOS_EN } : {}) },
      android: { app_name: v.nameEn },
    },
  },
  ios: {
    bundleIdentifier: appId,
    // Official glass icon (scripts/brand/generate-assets.ts): light, dark and tinted home-screen appearances.
    icon: { light: './assets/icon.png', dark: './assets/icon-ios-dark.png', tinted: './assets/icon-ios-tinted.png' },
    // iPhone only until iPad layouts are designed and tested.
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      CFBundleAllowMixedLocalizations: true,
      CFBundleLocalizations: ['ar', 'en'],
    },
    ...(LINK_DOMAIN ? { associatedDomains: [`applinks:${LINK_DOMAIN}`] } : {}),
    /**
     * App-level privacy manifest (PrivacyInfo.xcprivacy). Required-reason API declarations cover
     * React Native / Expo core usage; collected data types mirror docs/release/PRIVACY_AND_DATA_DISCLOSURES.md.
     * Third-party SDKs ship their own manifests, which Xcode aggregates.
     */
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] },
      ],
      NSPrivacyCollectedDataTypes: [
        ['NSPrivacyCollectedDataTypeName'],
        ['NSPrivacyCollectedDataTypeEmailAddress'],
        ['NSPrivacyCollectedDataTypePhoneNumber'],
        ['NSPrivacyCollectedDataTypeHealth'],
        // Wound-photo builds: photos the person takes or selects are stored for their care (ADR 0015).
        ...(WOUND_PHOTOS ? [['NSPrivacyCollectedDataTypePhotosorVideos']] : []),
        ['NSPrivacyCollectedDataTypeUserID'],
        ['NSPrivacyCollectedDataTypeOtherUserContent'],
        ['NSPrivacyCollectedDataTypeCrashData'],
        // Store subscription transactions (originalTransactionId, plan, status), linked to the account.
        ['NSPrivacyCollectedDataTypePurchaseHistory'],
        // Voice builds: audio is streamed to our server and the AI provider during a voice conversation.
        ...(VOICE ? [['NSPrivacyCollectedDataTypeAudioData']] : []),
      ].map(([type]) => ({
        NSPrivacyCollectedDataType: type!,
        NSPrivacyCollectedDataTypeLinked: type !== 'NSPrivacyCollectedDataTypeCrashData',
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
      })),
    },
  },
  android: {
    package: appId,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundImage: './assets/adaptive-icon-background.png',
      // Android 13+ themed icons.
      monochromeImage: './assets/adaptive-icon-monochrome.png',
      backgroundColor: DMW_CREAM,
    },
    // Medical data must not leave the device through Android cloud backup.
    allowBackup: false,
    // Only what the shipped features need. Camera / photos / location / notifications are added
    // together with the feature that uses them (see docs/release/PRIVACY_AND_DATA_DISCLOSURES.md).
    permissions: [],
    blockedPermissions: [
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
      // Wound-photo builds need the camera; production keeps it blocked until the registry launches.
      ...(WOUND_PHOTOS ? [] : ['android.permission.CAMERA']),
      // Voice builds need the microphone; production keeps it blocked until voice launches.
      ...(VOICE ? [] : ['android.permission.RECORD_AUDIO']),
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.MANAGE_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.SYSTEM_ALERT_WINDOW',
      // Pulled in by expo-secure-store for its optional biometric mode, which this app does not use.
      'android.permission.USE_BIOMETRIC',
      'android.permission.USE_FINGERPRINT',
      'android.permission.READ_CONTACTS',
      'android.permission.READ_PHONE_STATE',
      'com.google.android.gms.permission.AD_ID',
    ],
    // Off: with it on, React Native only listens for Back from Android 16, and on Android 13 to 15 the Back
    // button left the app instead of returning to the previous screen (seen on an Android 13 emulator).
    predictiveBackGestureEnabled: false,
    softwareKeyboardLayoutMode: 'resize',
    ...(LINK_DOMAIN
      ? {
          intentFilters: [
            {
              action: 'VIEW',
              autoVerify: true,
              // '/app/' (not '/app') so it matches the AASA scope '/app/*' and never '/apple…'.
              data: [{ scheme: 'https', host: LINK_DOMAIN, pathPrefix: '/app/' }],
              category: ['BROWSABLE', 'DEFAULT'],
            },
          ],
        }
      : {}),
  },
  web: {
    // Development, E2E and the link-only test website (ADR 0026) — the product ships as native iOS and Android apps.
    output: 'single',
    bundler: 'metro',
    favicon: './assets/favicon.png',
    name: 'Dress My Wound | غير لي',
  },
  plugins: [
    'expo-router',
    // No auto-generated exp+<slug> scheme: the variant scheme is the only deep-link entry point.
    ['expo-dev-client', { addGeneratedScheme: false }],
    // Digital subscriptions: StoreKit 2 / Google Play Billing (OpenIAP). Pinned to Google Play — no
    // alternative-billing or external-purchase programmes are used (none apply in Egypt).
    ['expo-iap', { android: { store: 'play' } }],
    ['expo-secure-store', { faceIDPermission: false }],
    // Voice: microphone + playback only while a conversation is open (no background audio, no
    // foreground service, no FFmpeg — the stream is raw PCM).
    ...(VOICE
      ? [
          [
            'react-native-audio-api',
            {
              iosMicrophonePermission: MIC_EN,
              iosBackgroundMode: false,
              androidPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS'],
              androidForegroundService: false,
              androidFSTypes: [],
              disableFFmpeg: true,
            },
          ] as [string, Record<string, unknown>],
        ]
      : []),
    // Wound photos: camera + system photo picker, never the microphone (voice builds already declare it).
    // Listed in every variant: Expo would otherwise apply this plugin by itself with generic camera,
    // photo-library AND microphone purpose strings. Production sets all three to false (keys removed,
    // CAMERA and RECORD_AUDIO blocked).
    [
      'expo-image-picker',
      WOUND_PHOTOS
        ? { cameraPermission: CAMERA_EN, photosPermission: PHOTOS_EN, microphonePermission: VOICE ? MIC_EN : false }
        : { cameraPermission: false, photosPermission: false, microphonePermission: false },
    ],
    'expo-font',
    'expo-localization',
    [
      'expo-splash-screen',
      {
        // Android 12+ shows the splash icon inside a circle: the emblem alone, sized to stay inside it.
        image: './assets/splash-icon.png',
        imageWidth: 168,
        resizeMode: 'contain',
        backgroundColor: BRAND.canvas,
        dark: { image: './assets/splash-icon.png', backgroundColor: BRAND.night },
        // iOS has no mask: the tagline-free wordmark, with light lettering in dark mode.
        ios: { image: './assets/splash-wordmark.png', imageWidth: 260, dark: { image: './assets/splash-wordmark-dark.png', backgroundColor: BRAND.night } },
      },
    ],
  ],
  extra: {
    supportsRTL: true,
    appVariant: VARIANT,
    /** The app shows voice only when this build links the audio module (and the server allows it). */
    voiceEnabled: VOICE,
    /** The app offers wound photos only when this build links the picker (and the server allows the registry). */
    woundPhotosEnabled: WOUND_PHOTOS,
    ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}),
  },
  experiments: { typedRoutes: false },
});
