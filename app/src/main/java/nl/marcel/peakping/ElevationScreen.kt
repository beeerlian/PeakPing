package nl.marcel.peakping

import android.Manifest
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.material.icons.filled.Landscape
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.GpsFixed
import androidx.compose.material.icons.filled.Height
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.SatelliteAlt
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.AddLocationAlt
import androidx.compose.material.icons.filled.Folder
import androidx.compose.ui.graphics.Color
import androidx.compose.runtime.produceState
import android.content.res.Configuration
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import android.app.Activity
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material.icons.filled.BrightnessAuto
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Settings
import androidx.compose.runtime.mutableStateOf
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import androidx.compose.ui.platform.LocalContext
import android.provider.Settings
import androidx.compose.runtime.rememberUpdatedState


// ── Sub-composables ───────────────────────────────────────────────────────────


@Composable
private fun TopBar(
    gpsState: GpsState,
    themeMode: ThemeMode,
    colors: AppColors,
    onThemeCycle: () -> Unit,
    onSettingsClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = "PeakPing",
                fontSize = 18.sp,
                fontFamily = FontFamily.SansSerif,
                fontWeight = FontWeight.Bold,
                color = colors.text
            )
            if (gpsState.locationName.isNotEmpty()) {
                Text(
                    text = gpsState.locationName,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.SansSerif,
                    color = colors.dimText
                )
            }
        }
        IconButton(onClick = onThemeCycle) {
            Icon(
                imageVector = when (themeMode) {
                    ThemeMode.SYSTEM -> Icons.Default.BrightnessAuto
                    ThemeMode.DARK   -> Icons.Default.DarkMode
                    ThemeMode.LIGHT  -> Icons.Default.LightMode
                },
                contentDescription = "Cycle theme",
                tint = colors.dimText,
                modifier = Modifier.size(20.dp)
            )
        }
        IconButton(onClick = onSettingsClick) {
            Icon(
                imageVector = Icons.Default.Settings,
                contentDescription = "Settings",
                tint = colors.dimText,
                modifier = Modifier.size(20.dp)
            )
        }
    }
}


/** One live value with its icon; rows share the panel height evenly. */
@Composable
private fun InfoRow(icon: ImageVector, label: String, value: String, colors: AppColors) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = colors.dimAccent, modifier = Modifier.size(22.dp))
        Text(
            text = label,
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
            color = colors.dimText,
            modifier = Modifier.weight(1f).padding(start = 12.dp)
        )
        Text(text = value, fontSize = 18.sp, fontFamily = FontFamily.Monospace, color = colors.text)
    }
}

/** The Travoy-method altitude (FUSED_PROVIDER, raw Location.altitude) and the fix behind it. */
@Composable
private fun AltitudePanel(
    gpsState: GpsState,
    unitSystem: UnitSystem,
    acquiringAlpha: Float,
    colors: AppColors,
    modifier: Modifier,
    compact: Boolean,  // landscape: value block and rows side by side
) {
    val raw = gpsState.fusedAltitude
    val msl = gpsState.fusedMslAltitude
    val hasFix = gpsState.fusedAccuracyM > 0f
    fun orDash(ok: Boolean, v: () -> String) = if (ok) v() else "---"

    val headline: @Composable () -> Unit = {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
            Text(
                "ALTITUDE RAW · WGS84 ELLIPSOID",
                fontSize = 12.sp, fontWeight = FontWeight.Bold, color = colors.dimAccent
            )
            Text(
                text = raw?.let { formatAltitude(it, unitSystem) } ?: "ACQUIRING…",
                fontSize = if (raw == null) 22.sp else if (compact) 48.sp else 64.sp,
                fontFamily = if (raw != null) FontFamily.SansSerif else FontFamily.Monospace,
                fontWeight = FontWeight.Light,
                color = if (raw != null) colors.text else AccentGreen,
                maxLines = 1,
                modifier = Modifier.alpha(if (raw != null) 1f else acquiringAlpha)
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Landscape, contentDescription = null, tint = AccentGreen, modifier = Modifier.size(22.dp))
                Text(
                    text = "  MSL (EGM96)  " + (msl?.let { formatAltitude(it, unitSystem) } ?: "---"),
                    fontSize = 20.sp, fontFamily = FontFamily.Monospace, color = AccentGreen
                )
            }
        }
    }
    val rows: @Composable () -> Unit = {
        InfoRow(Icons.Default.Place, "Latitude", orDash(hasFix) { formatLat(gpsState.fusedLat) }, colors)
        InfoRow(Icons.Default.Place, "Longitude", orDash(hasFix) { formatLon(gpsState.fusedLon) }, colors)
        InfoRow(Icons.Default.GpsFixed, "Akurasi horizontal", orDash(hasFix) { formatAccuracy(gpsState.fusedAccuracyM, unitSystem) }, colors)
        InfoRow(Icons.Default.Height, "Akurasi vertikal", orDash(gpsState.fusedVerticalAccuracyM > 0f) { formatAccuracy(gpsState.fusedVerticalAccuracyM, unitSystem) }, colors)
        InfoRow(Icons.Default.Speed, "Kecepatan", gpsState.fusedSpeedKmh?.let { "%.0f km/j".format(it) } ?: "---", colors)
        InfoRow(Icons.Default.SatelliteAlt, "Satelit (dipakai)", orDash(gpsState.satellites > 0) { gpsState.satellites.toString() }, colors)
    }

    Column(modifier = modifier.padding(vertical = 6.dp)) {
        Text(
            "Altitude GPS · metode Travoy",
            fontSize = 16.sp, fontWeight = FontWeight.Bold, color = colors.text,
            modifier = Modifier.padding(horizontal = 16.dp)
        )
        Text(
            "FUSED_PROVIDER · HIGH_ACCURACY · altitude mentah",
            fontSize = 11.sp, color = colors.dimText,
            modifier = Modifier.padding(horizontal = 16.dp)
        )
        if (compact) {
            Row(modifier = Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                Box(modifier = Modifier.weight(1f)) { headline() }
                Column(
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                    verticalArrangement = Arrangement.SpaceEvenly
                ) { rows() }
            }
        } else {
            Spacer(Modifier.height(8.dp))
            headline()
            HorizontalDivider(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp), color = AccentGreen.copy(alpha = 0.18f))
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.SpaceEvenly) { rows() }
        }
    }
}

/** Operator actions: start/stop the trajectory, record a point, open the data list. */
@Composable
private fun FieldActionBar(
    recording: RecordingStatus?,
    now: Long,
    hasFix: Boolean,
    colors: AppColors,
    onStartStop: () -> Unit,
    onRecord: () -> Unit,
    onData: () -> Unit,
) {
    HorizontalDivider(modifier = Modifier.padding(horizontal = 12.dp), color = AccentGreen.copy(alpha = 0.18f))
    if (recording != null) {
        val s = ((now - recording.startMs) / 1000).coerceAtLeast(0)
        Text(
            text = "● REC  %d:%02d:%02d  ·  %d titik".format(s / 3600, s / 60 % 60, s % 60, recording.points),
            fontSize = 15.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
            color = RecRed,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp)
        )
    } else if (!hasFix) {
        Text(
            text = "Menunggu fix GPS…",
            fontSize = 13.sp,
            color = colors.dimText,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp)
        )
    }
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Button(
            onClick = onStartStop,
            colors = ButtonDefaults.buttonColors(containerColor = if (recording != null) RecRed else AccentGreen, contentColor = Color.Black),
            modifier = Modifier.weight(1f).height(56.dp),
            contentPadding = PaddingValues(horizontal = 8.dp)
        ) {
            Icon(if (recording != null) Icons.Default.Stop else Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(6.dp))
            Text(if (recording != null) "Stop" else "Mulai", fontSize = 17.sp, maxLines = 1, softWrap = false)
        }
        OutlinedButton(onClick = onRecord, modifier = Modifier.weight(1f).height(56.dp),
            contentPadding = PaddingValues(horizontal = 8.dp)) {
            Icon(Icons.Default.AddLocationAlt, contentDescription = null, modifier = Modifier.size(22.dp), tint = colors.text)
            Spacer(Modifier.width(6.dp))
            Text("Catat", fontSize = 17.sp, color = colors.text, maxLines = 1, softWrap = false)
        }
        OutlinedButton(onClick = onData, modifier = Modifier.weight(1f).height(56.dp),
            contentPadding = PaddingValues(horizontal = 8.dp)) {
            Icon(Icons.Default.Folder, contentDescription = null, modifier = Modifier.size(22.dp), tint = colors.text)
            Spacer(Modifier.width(6.dp))
            Text("Data", fontSize = 17.sp, color = colors.text, maxLines = 1, softWrap = false)
        }
    }
}

private val RecRed = Color(0xFFE57373)

// ── Main screen ───────────────────────────────────────────────────────────────

@OptIn(ExperimentalPermissionsApi::class)
@Composable
fun ElevationScreen(viewModel: ElevationViewModel) {
    val gpsState by viewModel.gpsState.collectAsState()
    val themeMode by viewModel.themeMode.collectAsState()
    val unitSystem by viewModel.unitSystem.collectAsState()
    val systemIsDark = isSystemInDarkTheme()
    val isDark = when (themeMode) {
        ThemeMode.SYSTEM -> systemIsDark
        ThemeMode.DARK   -> true
        ThemeMode.LIGHT  -> false
    }
    val colors = if (isDark) DarkColors else LightColors

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val controller = WindowInsetsControllerCompat(
                (view.context as Activity).window, view
            )
            controller.isAppearanceLightStatusBars = !isDark
            controller.isAppearanceLightNavigationBars = !isDark
        }
    }

    val showLabels by viewModel.showLabels.collectAsState()
    val updateInterval by viewModel.updateInterval.collectAsState()
    val recording by TrajectoryRecorder.status.collectAsState()
    var showSettings by remember { mutableStateOf(false) }
    var showData     by remember { mutableStateOf(false) }
    var showRecord   by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val isLandscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE

    // ── Floating window state (must be before early returns so the lifecycle
    //    observer fires even while the Settings sub-screen is visible) ─────────
    val floatingWindowEnabled by viewModel.floatingWindowEnabled.collectAsState()
    var pendingOverlayEnable by remember { mutableStateOf(false) }
    val lifecycleOwnerEarly = LocalLifecycleOwner.current
    val currentPending = rememberUpdatedState(pendingOverlayEnable)

    DisposableEffect(lifecycleOwnerEarly) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                viewModel.syncFloatingWindowState()
                if (currentPending.value) {
                    pendingOverlayEnable = false
                    if (Settings.canDrawOverlays(context)) {
                        FloatingWindowService.start(context)
                        viewModel.setFloatingWindowEnabled(true)
                    }
                }
            }
        }
        lifecycleOwnerEarly.lifecycle.addObserver(observer)
        onDispose { lifecycleOwnerEarly.lifecycle.removeObserver(observer) }
    }

    val onFloatingWindowToggle: (Boolean) -> Unit = { enabled ->
        if (enabled) {
            if (Settings.canDrawOverlays(context)) {
                FloatingWindowService.start(context)
                viewModel.setFloatingWindowEnabled(true)
            } else {
                pendingOverlayEnable = true
                context.startActivity(OverlayController.requestPermissionIntent(context))
            }
        } else {
            FloatingWindowService.stop(context)
            viewModel.setFloatingWindowEnabled(false)
        }
    }

    if (showSettings) {
        SettingsScreen(
            themeMode = themeMode,
            onThemeChange = { viewModel.setThemeMode(it) },
            unitSystem = unitSystem,
            onUnitSystemChange = { viewModel.setUnitSystem(it) },
            showLabels = showLabels,
            onShowLabelsChange = { viewModel.setShowLabels(it) },
            updateInterval = updateInterval,
            onUpdateIntervalChange = { viewModel.setUpdateInterval(it) },
            hasBarometer = viewModel.hasBarometer,
            floatingWindowEnabled = floatingWindowEnabled,
            onFloatingWindowToggle = onFloatingWindowToggle,
            colors = colors,
            onBack = { showSettings = false }
        )
        return
    }

    if (showData) {
        DataScreen(colors = colors, onBack = { showData = false })
        return
    }

    val fineLocation = rememberPermissionState(Manifest.permission.ACCESS_FINE_LOCATION)
    LaunchedEffect(Unit) {
        if (!fineLocation.status.isGranted) fineLocation.launchPermissionRequest()
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, fineLocation.status.isGranted) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> if (fineLocation.status.isGranted) viewModel.startUpdates()
                Lifecycle.Event.ON_PAUSE  -> viewModel.stopUpdates()
                else -> {}
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            viewModel.stopUpdates()
        }
    }

    val infiniteTransition = rememberInfiniteTransition(label = "acquiring")
    val acquiringAlpha by infiniteTransition.animateFloat(
        initialValue = 0.15f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(750, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "acquiringAlpha"
    )

    val onThemeCycle: () -> Unit = {
        viewModel.setThemeMode(when (themeMode) {
            ThemeMode.SYSTEM -> ThemeMode.DARK
            ThemeMode.DARK   -> ThemeMode.LIGHT
            ThemeMode.LIGHT  -> ThemeMode.SYSTEM
        })
    }
    // Without it the recording notification (and its Stop button) stays hidden.
    val notifications = rememberPermissionState(Manifest.permission.POST_NOTIFICATIONS)
    val onStartStop: () -> Unit = {
        if (recording != null) {
            TrajectoryService.stop(context)
        } else {
            if (!notifications.status.isGranted) notifications.launchPermissionRequest()
            TrajectoryService.start(context)
        }
    }
    // Ticks the REC timer.
    val now by produceState(System.currentTimeMillis(), recording != null) {
        while (recording != null) {
            value = System.currentTimeMillis()
            kotlinx.coroutines.delay(1000)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        TopBar(gpsState, themeMode, colors, onThemeCycle, { showSettings = true })

        // Method 1 (GPS_PROVIDER + barometer) is hidden: field checks use the Travoy method.
        AltitudePanel(gpsState, unitSystem, acquiringAlpha, colors, Modifier.weight(1f).fillMaxWidth(), compact = isLandscape)

        FieldActionBar(
            recording = recording,
            now = now,
            hasFix = gpsState.fusedAccuracyM > 0f,
            colors = colors,
            onStartStop = onStartStop,
            onRecord = { showRecord = true },
            onData = { showData = true }
        )
    }

    if (showRecord) {
        RecordDialog(gpsState = gpsState, unitSystem = unitSystem, onDismiss = { showRecord = false })
    }
}
