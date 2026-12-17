# Changelog

All notable changes to PeakPing are documented in this file.

## [Unreleased]

### Added
- Trajectory recording: Mulai/Stop records every fused GPS fix (lat/lon, raw and MSL altitude, accuracies, speed, bearing, satellites, pressure) to a CSV per session, also with the screen off
- Field CSVs also log satellites per constellation (GPS/GLONASS/Galileo/BeiDou/QZSS), dual-frequency L5 satellites, signal strength (C/N0), PDOP/HDOP/VDOP and GGA fix data from the chip's NMEA, the hardware-only GPS fix alongside the fused one, Android's MSL altitude accuracy, provider and device model (new columns appended at the end)
- `docs/field-data-glossary.md`: meaning, units and reading tips for every trajectory and record column
- Manual records (ruas, KM, patok, arah, catatan) with the current fix, stored separately from trajectories
- Data screen to view (every CSV column, scrolling sideways), share, export and delete trajectories and records; share and export as CSV, GPX, GeoJSON or Excel (.xlsx, so columns and decimals open correctly in Excel with an Indonesian locale)
- Manual record form: the keyboard's Next moves to the next field, Done on the last field closes the keyboard, and prefilled values are selected so typing replaces them
- `tools/field-analyzer/`: local web app (Vite + React) to analyse and compare trajectory/record CSVs from several devices (map, altitude, signal, heading, time-aligned device comparison, per-patok record comparison; map with trajectory/manual sub-tabs, location/altitude/bearing/combined display modes and comparison of several data sources; file groups from folder / file-name prefix / `traj_<rute>_<device>` name with per-group filter, folder loading, fused vs GPS-only position source, altitude-by-position tab that projects every track onto a reference route (with signed lateral offset profile, Δlateral vs the comparison series and share of ambiguous bins where neither lateral nor altitude separates two roads); group filter pills, collapsible file list, per-chart file checklist on the altitude-vs-time / distance / position charts, relative-time axis; map trajectory comparison also charts altitude and Δaltitude by position along the reference source's route)
- Travoy-method altitude: fused location provider at high accuracy, raw `Location.altitude` (WGS84 ellipsoid) with its coordinates and EGM96 MSL conversion

### Changed
- Satellite count (main screen and `sats_used`) counts satellites, not signals, so dual-frequency satellites are no longer counted twice
- Main screen shows only the Travoy-method altitude (larger text, icons, speed and satellites, fits the screen), with Mulai/Catat/Data actions; Method 1, saved locations, map and image sharing are no longer on the main screen
- Development: downgraded to AGP 8.13.0 / Gradle 8.14.3 / Gradle Play Publisher 3.13.0 so the project opens in the current Android Studio

---

## [1.8.2] — 2026-12-08

### Changed
- Development: release tags must now be exactly `v<versionName>` with a three-part version (e.g. `v1.9.0`), so F-Droid can find the matching GitHub APK for reproducible builds

### Fixed
- Map tiles not loading in environments that wrongly report no network connection (e.g. SailfishOS Android App Support); the map's tile cache now lives in app-private storage

---

## [1.8.1] — 2026-11-09

### Added
- Development: Google Play releases can be uploaded with `./gradlew publishReleaseBundle` (Gradle Play Publisher, internal testing track)
- Development: pushing a `v*` tag now builds, uploads to Google Play (internal track) and creates the GitHub release automatically via GitHub Actions
- Store listing (descriptions, icon, feature graphic, screenshots) is now part of the repository, in the layout Google Play and F-Droid both read
- Release APKs no longer contain Google's encrypted dependency-metadata block, and release builds work without signing credentials (as F-Droid requires)

### Fixed
- Store description: completed a truncated sentence about building from source, and updated the update-interval and privacy wording

---

## [1.8] — 2026-11-08

### Changed
- Settings: "GPS update frequency" renamed to "Update frequency", with a caption listing what it applies to on this device (GPS, Satellites, and Barometer when the phone has one)
- The floating elevation window now follows the selected update frequency instead of always updating every second; changing the slider applies to a running overlay immediately
- When the app and the floating window are both active, GPS and the barometer are now only used once instead of twice
- Place names (reverse geocoding) are now looked up at most once every 30 seconds instead of on every GPS fix, reducing network use
- Development: debug builds now install as a separate "PeakPing Dev" app (`nl.marcel.peakping.dev`) alongside the store version

### Fixed
- The update frequency slider had no visible effect: barometer and satellite readings kept refreshing the screen many times per second. On-screen updates now follow the selected interval (the barometer is still sampled continuously in the background to stay calibrated)
- Place name could occasionally be overwritten and disappear when a lookup finished at the same moment as a GPS update
- The floating elevation window showed a different altitude than the app and refreshed out of sync with it: it used raw GPS only, without the barometer. It now shows exactly the same barometer-smoothed elevation as the main screen, at the same moment

### Removed
- Google Play Services: the unused Play Services Location library has been removed. PeakPing now contains no Google Play Services code and relies only on standard Android location APIs (`LocationManager`). On phones without Google services the app works fully, though place names depend on the phone's geocoder and may not appear

---

## [1.7] — 2026-09-14

### Added
- Quick Settings tile to start/stop the floating elevation overlay directly from the notification shade, without opening the app
- App shortcut (long-press the launcher icon) to toggle the floating elevation overlay
- Both new entry points prompt for the "Draw over other apps" permission on first use if it hasn't been granted yet
- "Share feedback about PeakPing" link in Settings, above the version string, which opens an email to the developer

### Fixed
- Quick Settings tile tap did nothing (crash-looped `FloatingWindowService` in the background): starting a `foregroundServiceType="location"` service requires a foreground/Activity caller, which `TileService.onClick()` doesn't qualify as. The tile now hands off to the same trampoline activity the app shortcut uses when starting the overlay, and stops it directly (no restriction on that path)

---

## [1.6] — 2026-08-06

### Added
- Floating elevation window: a draggable overlay that shows the current altitude over other apps via a foreground service; toggle lives in Settings › Display › Floating elevation window
- Overlay permission flow: if the "Draw over other apps" permission has not been granted, the toggle automatically directs the user to the Android permission screen and enables the window on return
- Notification while the floating window is active with a one-tap "Close" action to stop the service without reopening the app
- Export saved locations: share a `peakping_locations.json` file from the Saved Locations screen via the system share sheet
- Import saved locations: pick a previously exported JSON file to restore pins; duplicates are skipped and a snackbar confirms how many were added

### Changed
- Save location FAB is now hidden while GPS is acquiring — it only appears once a fix is locked
- Navigating back from Saved Locations now immediately commits any pending deletion instead of silently cancelling it

### Fixed
- Deleting a saved location and navigating back before the undo timer expired would restore the item on the next visit — pending deletes are now committed on back navigation
- Removed 7 deprecated AGP properties from `gradle.properties` whose defaults have since changed; suppressed a spurious large-project performance warning

---

## [1.4] — 2026-05-13

### Added
- GPS update frequency setting: new slider in Settings › GPS Update Frequency lets users choose 1 s / 2 s / 5 s / 10 s update intervals; selection is persisted and takes effect immediately without restarting the app
- Landscape layout: two-column view with the elevation ring on the left and scrollable detail rows + action bar on the right; all details fit on-screen in compact mode
- Bookmark name length limit: 40-character cap enforced while typing, with a live `n / 40` character counter in the save dialog that turns red at the limit

### Changed
- Save (BookmarkAdd) FAB is now a floating button: bottom-right in portrait (above the action bar), bottom-left in landscape
- Settings screen is now scrollable — no content is cut off in landscape or on small screens
- Reduced top-bar top padding by 90 % for a tighter, less padded header
- Slider tick labels in the GPS frequency setting are pixel-aligned to their corresponding tick marks

### Fixed
- Migrated `kotlinOptions { jvmTarget }` to `kotlin { compilerOptions { } }` (deprecated AGP 9.0 DSL)
- Replaced `android { }` block with `configure<ApplicationExtension> { }` to silence AGP 10.0 removal warning
- Explicit `File` type annotation on `keystorePropsFile` to resolve platform-type nullability warning

---

## [1.3] — 2026-05-04

### Added
- Quick-save FAB (BookmarkAdd icon) above the bottom bar divider for one-tap location saving
- Inline GPS-acquiring hint row (spinner + label) between the divider and the action bar, so users know why Map, Share and Save are unavailable while a fix is being obtained

### Changed
- Unified bottom bar button tint: the Saved/Bookmark icon no longer turns green when pins exist, matching the Map and Share icon colour for consistency

---

## [1.2] — 2026-04-27

### Added
- Undo snackbar for saved location deletion: deleting a saved location shows a 4-second undo snackbar instead of deleting immediately; tapping Undo restores the item, and if the snackbar times out the deletion is committed to storage
- Bottom bar icon labels: each button (Saved, Map, Share) now shows a text label below its icon; labels can be toggled off in Settings › Display and the preference is persisted across sessions

### Changed
- Version code bumped to 3

---

## [1.1] — 2026-04-27

### Added
- Share location feature: tapping the Share button (GPS-locked only) generates a 1080×860 image — a 3×3 OSM tile grid centred on the user's location with elevation, location name, coordinates and accuracy overlaid in the app's dark/light colour scheme; the image and an OpenStreetMap deep link are shared via the Android native share sheet
- Version name and code displayed at the bottom of the Settings screen

### Fixed
- Locale bug in OSM URL formatting (now uses `Locale.US` so decimal points are always dots)
- Map-section padding bug (tile grid now always fills the card width)

### Changed
- Updated app icon and signing configuration
- Version code bumped to 2

---

## [1.0] — 2026-04-04

### Added
- OSMDroid map screen: full-screen OpenStreetMap tiles, current position (ocean marker) and saved pins (summit marker), custom zoom and back controls styled to match the app theme
- Map button in bottom bar, enabled only when GPS is locked
- Reworked elevation display: full-width text layout, circles removed when GPS is locked
- Saved locations screen: shows saved pins with elevation and timestamp, save button when GPS is locked, swipe-to-delete
- City/country tagline via reverse geocoding — appears under the PeakPing title as soon as a GPS fix arrives
- Live satellite count shown during acquisition (not only after lock)
- `SavedPin` data class with JSON serialisation to `SharedPreferences`
- Bookmark icon turns accent colour when pins exist; brief "Saved" confirmation shown on the main screen

### Changed
- Removed GPS FAB and pulse animation from bottom bar
- Removed "ELEVATION · GPS / GPS + BARO" subtitle from top bar
- Removed History icon from bottom bar; spacer added to keep FAB centred
- Added divider above bottom bar matching the Details section style

---

## [0.3] — 2026-04-03

### Added
- Unit tests for formatting logic and GPS state
- README with build scripts documentation

### Changed
- Polished UI with brand colours and GPS lifecycle fixes

---

## [0.2] — 2026-04-03

### Added
- Location accuracy display
- Theme switching (dark/light)
- Unit selection (metric/imperial)
- EGM96 geoid altitude correction

---

## [0.1] — 2026-04-03

### Added
- Initial release of PeakPing
- Real-time GPS elevation and accuracy display
- Jetpack Compose UI with Material3
- MVVM architecture (ViewModel + StateFlow)
- Google Play Services Fused Location Provider (1-second updates, high-accuracy priority)
- Runtime location permission handling
- Dark theme enabled by default