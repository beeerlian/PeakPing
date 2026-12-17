# PeakPing — Claude Code Guide

## Project Overview

PeakPing is an Android app that displays real-time GPS elevation and accuracy data, with map, saved-locations, and floating-overlay features. Written entirely in Kotlin with Jetpack Compose, licensed under GPLv3.

## Tech Stack

- **Language**: Kotlin
- **UI**: Jetpack Compose + Material3
- **Architecture**: MVVM (ViewModel + StateFlow)
- **Location**: Android `LocationManager` (`GPS_PROVIDER`, GPS hardware only — no Play Services dependency)
- **Build**: Gradle with Kotlin DSL (Gradle 8.14.3, AGP 8.13.0)
- **Min SDK**: 33 | **Compile SDK**: 36 | **Target SDK**: 36
- **Current version**: 1.8.2 (versionCode 11)

## Key Files

| File | Purpose |
|------|---------|
| `app/src/main/java/nl/marcel/peakping/MainActivity.kt` | Entry point, permission handling, navigation between screens |
| `app/src/main/java/nl/marcel/peakping/ElevationScreen.kt` | Main Compose UI — live elevation/accuracy display |
| `app/src/main/java/nl/marcel/peakping/LocationRepository.kt` | Process-wide singleton owning GPS, GNSS satellites, barometer fusion, reverse geocoding and update-interval throttling; shared by the UI and the overlay |
| `app/src/main/java/nl/marcel/peakping/ElevationViewModel.kt` | UI state: settings, saved pins, pulse; exposes `LocationRepository` state to Compose |
| `app/src/main/java/nl/marcel/peakping/GpsState.kt` | Data class for GPS readings |
| `app/src/main/java/nl/marcel/peakping/GeoidModel.kt` | EGM96 geoid undulation lookup — converts WGS84 ellipsoidal altitude to mean-sea-level height |
| `app/src/main/java/nl/marcel/peakping/MapScreen.kt` | Map view of current position/track |
| `app/src/main/java/nl/marcel/peakping/SavedLocationsScreen.kt` | List/manage saved pins, JSON export/import via share sheet and file picker |
| `app/src/main/java/nl/marcel/peakping/SavedPin.kt` | Data class for a saved location pin |
| `app/src/main/java/nl/marcel/peakping/SettingsScreen.kt` | App settings, incl. floating-window toggle |
| `app/src/main/java/nl/marcel/peakping/FloatingWindowService.kt` | Foreground service: draggable system-overlay window showing live altitude over other apps |
| `app/src/main/java/nl/marcel/peakping/OverlayController.kt` | Shared start/stop/permission-request logic for the floating overlay, reused by Compose UI, the QS tile, and the shortcut |
| `app/src/main/java/nl/marcel/peakping/OverlayTileService.kt` | Quick Settings tile to toggle the floating overlay without opening the app |
| `app/src/main/java/nl/marcel/peakping/OverlayShortcutActivity.kt` | No-UI trampoline activity backing the "Overlay" app shortcut (long-press launcher icon) |
| `app/src/main/java/nl/marcel/peakping/FieldLog.kt` | Field-measurement storage: CSV row format for trajectories and manual records (Locale.US numbers), file locations under `filesDir/fieldlog/`, `saveRecord()` |
| `app/src/main/java/nl/marcel/peakping/FieldExport.kt` | Converts the field CSVs to GPX (track / waypoints, `ele` = MSL), GeoJSON (LineString + one Point per fix with every CSV column as properties) and a minimal hand-written XLSX (no dependency; numbers numeric, frozen header) for Excel in comma-decimal locales |
| `app/src/main/java/nl/marcel/peakping/TrajectoryService.kt` | `TrajectoryRecorder` (writes every fused fix to the session CSV, flushed per row) and the location foreground service that keeps it running with the screen off |
| `app/src/main/java/nl/marcel/peakping/FieldScreens.kt` | Manual record dialog (ruas/KM/patok/arah, last values prefilled), data list (view / share / export / delete), read-only table view |
| `app/src/main/java/nl/marcel/peakping/ShareUtils.kt` | Renders and shares elevation snapshots as images |
| `app/src/main/java/nl/marcel/peakping/Formatters.kt` | Number/coordinate formatting helpers |
| `app/src/main/java/nl/marcel/peakping/Theme.kt`, `ui/theme/*.kt` | Compose theming (Dark / Light / System modes) |
| `tools/field-analyzer/` | Local Vite + React web app (`npm install && npm run dev`) to chart and compare field CSVs from several devices: altitude, location, heading, per-patok records. `src/analysis.js` = parsing/analysis (no DOM, `npm test`), `src/MapTab.jsx` = map tab (trajectory/manual sub-tabs, display modes, multi-source comparison, Leaflet), `src/PosTab.jsx` = altitude by position along a reference route, `src/tabs.jsx` = other tabs (Plotly). Must follow CSV column changes in `FieldLog` |
| `app/build.gradle.kts` | Dependencies and SDK config |
| `app/src/main/AndroidManifest.xml` | Permissions, activity/service declarations |
| `app/src/main/play/release-notes/en-US/default.txt` | Play Store "What's new" text uploaded with each release (max 500 chars) |
| `app/src/main/play/listings/en-US/` | Store listing (title, short/full description, icon, feature graphic, screenshots) in Triple-T layout — read by F-Droid; only pushed to Play by `publishReleaseListing`, never by `publishReleaseBundle` |

## Build & Run

```bash
./gradlew assembleDebug          # Build debug APK
./gradlew installDebug           # Build and install on connected device
./gradlew test                   # Run unit tests
./gradlew lint                   # Run lint checks
./gradlew bundleRelease          # Build signed release AAB
./gradlew publishReleaseBundle   # Build + upload release AAB to Google Play (internal track)
```

Debug builds use `applicationIdSuffix = ".dev"` (package `nl.marcel.peakping.dev`, label "PeakPing Dev", version `x.y-dev`) so they install side-by-side with the Play Store version, which is signed with Google's Play App Signing key and can't be replaced by a locally signed APK. Debug-only overrides live in `app/src/debug/res/` (app name, tile/shortcut labels, and a copy of `xml/shortcuts.xml` whose `targetPackage` must stay in sync with the main one).

Google Play uploads use Gradle Play Publisher (`com.github.triplet.play`, 3.13.x — 4.x needs AGP 9), configured in the `play {}` block of `app/build.gradle.kts`. It uploads to the **internal** track; promote to production from Play Console. Credentials are a Play Console service-account JSON key, found via `playServiceAccountFile=` in the gitignored `keystore.properties` or the `ANDROID_PUBLISHER_CREDENTIALS` env var (for CI) — never commit the key. Before publishing: bump `versionCode`/`versionName` and update the release-notes file. Only the `*Release*` publish tasks apply; the debug variant (`.dev`) doesn't exist on Play. `playConfigs {}` isn't usable here (it needs the legacy `android {}` DSL type).

### F-Droid

The app is submitted to F-Droid (recipe `metadata/nl.marcel.peakping.yml` in the `fdroiddata` repo, MR https://gitlab.com/fdroid/fdroiddata/-/merge_requests/56520). Constraints to keep:
- No proprietary dependencies (no Play Services, Firebase, Crashlytics, etc.)
- `dependenciesInfo { includeInApk = false }` — F-Droid rejects the Google-encrypted dependency block in APKs
- The release `signingConfig` is only applied when `keystore.properties` exists, so F-Droid's server can build an unsigned APK to compare with ours
- F-Droid builds from version tags (`UpdateCheckMode: Tags`), so every release must be tagged `vX.Y.Z`
- **Reproducible builds** are enabled: the recipe has `Binaries: https://github.com/mbootsman/PeakPing/releases/download/v%v/PeakPing-%v.apk` and `AllowedAPKSigningKeys` (the upload key). F-Droid rebuilds each tag, checks the result is identical to the GitHub release APK and then ships that APK with our signature. So `versionName` must always be three-part `X.Y.Z` and the tag exactly `v<versionName>`, the GitHub release must contain `PeakPing-<versionName>.apk`, and the release APK must stay byte-for-byte reproducible (no build timestamps, machine-specific paths, or other non-deterministic output)
- The recipe's `prebuild` strips the foojay toolchain-resolver plugin from `settings.gradle.kts` and deletes `gradle/gradle-daemon-jvm.properties` (F-Droid's scanner rejects them), and `egm96_1deg.bin` is `scanignore`d

### Releasing (CI)

`.github/workflows/release.yml` runs on any pushed `v*` tag. It fails unless `versionName` is three-part `X.Y.Z`, the tag is exactly `v<versionName>`, and `CHANGELOG.md` has a `## [<versionName>]` section. It builds the signed APK + AAB, uploads the AAB to Play's internal track, and creates the GitHub release with `PeakPing-<versionName>.apk` and that CHANGELOG section as notes. Signing and Play credentials come from repository secrets `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON`.

Release steps: bump `versionCode`/`versionName` → rename `[Unreleased]` in `CHANGELOG.md` to `[X.Y.Z] — date` → update the Play release-notes file → commit + push → `git tag -a vX.Y.Z -m "PeakPing X.Y.Z" && git push origin vX.Y.Z` → promote from internal to production in Play Console.

## Architecture Notes

- GPS updates are requested from `LocationManager.GPS_PROVIDER` at the user-selected **update interval** (Settings > Update frequency: 1/2/5/10 s, `UpdateInterval` enum, persisted as `update_interval`); the barometer is sampled continuously but barometer- and satellite-driven UI updates are throttled to the same interval. Because the overlay reads the same `LocationRepository` state, interval changes apply to a running overlay immediately
- `LocationRepository` is the single source of truth for live data: it holds `GpsState` as a `StateFlow`, collected by the Compose UI (via `ElevationViewModel`) and by `FloatingWindowService`, so both always show the same value. Sensors are reference-counted via `acquire()`/`release()` — they run while the main screen is resumed **or** the overlay is active, and stop when neither needs them
- Location permissions (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`) are handled at runtime using the Accompanist permissions library
- Raw GPS altitude is WGS84 ellipsoidal; on Android 14+ (`UPSIDE_DOWN_CAKE`) native `Location.mslAltitudeMeters` is used when available, otherwise `GeoidModel` (EGM96, `egm96_1deg.bin`) converts ellipsoidal altitude to mean-sea-level height
- **Method 2 (Travoy comparison):** `LocationRepository` also listens to `LocationManager.FUSED_PROVIDER` at `QUALITY_HIGH_ACCURACY` and the update interval, like Travoy (platform API, no Play Services dependency) and keeps its raw `Location.altitude` (WGS84 ellipsoid, "unknown" when missing or exactly 0, as Travoy does) plus an EGM96-converted MSL value in `GpsState.fused*`. The main screen shows it in a "Method 2 · Travoy" section under the "Method 1 · PeakPing" details. It does not feed the elevation ring, overlay or saved pins
- A barometer (`Sensor.TYPE_PRESSURE`) is calibrated against each GPS-derived MSL altitude fix and used to interpolate altitude between fixes
- `GnssStatus.Callback` tracks live satellite count (used-in-fix vs. total)
- The Android system `Geocoder` performs reverse geocoding to show locality/country names, throttled to at most one lookup per 30 s (`GEOCODE_INTERVAL_MS`); results are posted to the main thread. No fallback is used — on devices without a geocoder backend (e.g. de-Googled ROMs) the place name simply stays blank
- `FloatingWindowService` is a foreground service (`foregroundServiceType="location"`) that draws a draggable overlay via `SYSTEM_ALERT_WINDOW`; toggled from Settings > Display and requires the "draw over other apps" permission
- The overlay can also be toggled without opening the app via a Quick Settings tile (`OverlayTileService`) or a static app shortcut (`OverlayShortcutActivity`, declared in `res/xml/shortcuts.xml`); both route start/stop/permission-request logic through `OverlayController` so there's one source of truth
- `FloatingWindowService` is `foregroundServiceType="location"`, which Android only allows starting from a foreground/Activity caller — `OverlayTileService.onClick()` cannot start it directly and must launch `OverlayShortcutActivity` (via `startActivityAndCollapse`) to do so; stopping has no such restriction and is called directly from the tile
- Saved locations export/import uses a `FileProvider` (`app/src/main/res/xml/file_paths.xml`) to share/read `peakping_locations.json`
- **Main screen (operator use):** only the Method 2 (Travoy) panel is shown; Method 1 still runs (overlay). The bottom bar is Mulai/Stop (trajectory), Catat (manual record) and Data. The saved-pins list, map and share-image screens still exist in code but are no longer reachable from the main screen
- **Field data:** `TrajectoryService` (foreground, `location`) holds `LocationRepository` and sets `LocationRepository.onFusedFix`, so every fused fix is appended to `filesDir/fieldlog/trajectory_<yyyyMMdd_HHmmss>.csv`. Manual records go to `filesDir/fieldlog/records.csv` with the latest fused fix (`lastFusedLocation`) and the running trajectory's file name. Both are shared through the existing `FileProvider` (`files-path` `fieldlog/`) and exported with SAF `CreateDocument`, each as CSV, GPX, GeoJSON or XLSX (converted into `cacheDir/share/` for sharing). Besides the fused fix, each row carries `LocationRepository.lastGnss` (unthrottled `GnssStatus` breakdown, counted per satellite not per signal), `lastNmea` (GSA DOPs / GGA, parsed by `FieldLog.parseNmea` from `addNmeaListener`) and `lastGpsLocation` (GPS_PROVIDER). New CSV columns are only ever appended at the end of `FIX_COLUMNS`, and every column change must be reflected in `docs/field-data-glossary.md`
- Settings support Metric/Imperial units, Dark/Light/System theme, and a bottom-bar icon-label toggle, all persisted via `SharedPreferences`

## Changelog

After every `git commit`, update `CHANGELOG.md` at the project root to reflect the changes in that commit. Group entries under the appropriate version heading (or add a new `[Unreleased]` section if no version has been tagged yet). Use the same section structure already in the file: Added / Changed / Fixed / Removed.

## Keeping this file current

This file must stay accurate as the codebase evolves. Whenever a change adds/removes/renames a source file, changes SDK versions, adds a permission, or alters an architectural pattern described above, update the relevant section of this file in the same commit — don't let it drift out of sync with the code.

## Permissions

```xml
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
```