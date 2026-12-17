package nl.marcel.peakping

import android.content.Context
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import kotlinx.coroutines.launch
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.File

private const val PREFS = "peakping_prefs"

// ── Manual record ─────────────────────────────────────────────────────────────

/** Ruas/KM/patok/arah form; the previous values are prefilled so a run of records is quick. */
@Composable
fun RecordDialog(gpsState: GpsState, unitSystem: UnitSystem, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(PREFS, Context.MODE_PRIVATE) }
    var ruas by remember { mutableStateOf(prefs.getString("rec_ruas", "") ?: "") }
    var km by remember { mutableStateOf(prefs.getString("rec_km", "") ?: "") }
    var patok by remember { mutableStateOf(prefs.getString("rec_patok", "") ?: "") }
    var arah by remember { mutableStateOf(prefs.getString("rec_arah", "") ?: "") }
    var catatan by remember { mutableStateOf("") }
    val hasFix = gpsState.fusedAccuracyM > 0f

    AlertDialog(
        onDismissRequest = onDismiss,
        // A stray tap beside the form must not throw away what the operator typed.
        properties = DialogProperties(dismissOnClickOutside = false),
        title = { Text("Catat titik", fontSize = 18.sp) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = if (!hasFix) "Belum ada fix GPS, tunggu sebentar"
                           else "Alt ${gpsState.fusedAltitude?.let { formatAltitude(it, unitSystem) } ?: "---"} · " +
                                "MSL ${gpsState.fusedMslAltitude?.let { formatAltitude(it, unitSystem) } ?: "---"} · " +
                                "±${formatAccuracy(gpsState.fusedAccuracyM, unitSystem)}",
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace,
                    color = if (hasFix) AccentGreen else Color(0xFFE57373)
                )
                FormField("Ruas", ruas, { ruas = it }, placeholder = "mis. MBZ / Japek")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FormField("KM", km, { km = it }, Modifier.weight(1f), KeyboardType.Number, "mis. 12")
                    FormField("Patok", patok, { patok = it }, Modifier.weight(1f), KeyboardType.Number, "mis. +100")
                }
                FormField("Arah", arah, { arah = it }, placeholder = "mis. Bandung")
                FormField("Catatan (opsional)", catatan, { catatan = it }, last = true)
            }
        },
        confirmButton = {
            Button(
                enabled = hasFix,
                onClick = {
                    val record = ManualRecord(ruas.trim(), km.trim(), FieldLog.normalizePatok(patok), arah.trim(), catatan.trim())
                    if (FieldLog.saveRecord(context, record)) {
                        prefs.edit()
                            .putString("rec_ruas", record.ruas)
                            .putString("rec_km", record.km)
                            .putString("rec_patok", record.patok)
                            .putString("rec_arah", record.arah)
                            .apply()
                        Toast.makeText(context, "Tersimpan: ${record.ruas} KM ${record.km} ${record.patok}", Toast.LENGTH_SHORT).show()
                        onDismiss()
                    } else {
                        Toast.makeText(context, "Belum ada fix GPS", Toast.LENGTH_SHORT).show()
                    }
                }
            ) { Text("Simpan") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Batal") } }
    )
}

@Composable
private fun FormField(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier.fillMaxWidth(),
    keyboard: KeyboardType = KeyboardType.Text,
    placeholder: String? = null,
    last: Boolean = false,  // "Selesai" closes the keyboard instead of moving on
) {
    val focusManager = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    // Prefilled from the previous record: select it all on focus so typing replaces it.
    var field by remember { mutableStateOf(TextFieldValue(value)) }
    OutlinedTextField(
        value = field,
        onValueChange = {
            field = it
            onChange(it.text)
        },
        label = { Text(label, fontSize = 13.sp) },
        placeholder = placeholder?.let { { Text(it, fontSize = 13.sp) } },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard, imeAction = if (last) ImeAction.Done else ImeAction.Next),
        keyboardActions = KeyboardActions(
            onNext = { focusManager.moveFocus(FocusDirection.Next) },
            // Only hide: clearFocus() inside a dialog hands focus back to the first field.
            onDone = { keyboardController?.hide() }
        ),
        modifier = modifier.onFocusChanged { state ->
            if (state.isFocused) field = field.copy(selection = TextRange(0, field.text.length))
        }
    )
}

// ── Data list ─────────────────────────────────────────────────────────────────

private data class DataFile(val file: File, val title: String, val rows: Int, val isRecords: Boolean)

private fun loadDataFiles(context: Context): List<DataFile> {
    val trajectories = FieldLog.trajectories(context).map {
        val n = it.name.removePrefix("trajectory_").removeSuffix(".csv") // yyyyMMdd_HHmmss
        val title = if (n.length == 15)
            "${n.substring(6, 8)}-${n.substring(4, 6)}-${n.substring(0, 4)} ${n.substring(9, 11)}:${n.substring(11, 13)}:${n.substring(13, 15)}"
            else it.name
        DataFile(it, title, countRows(it), isRecords = false)
    }
    val records = FieldLog.recordsFile(context).takeIf { it.exists() }
        ?.let { listOf(DataFile(it, "Record manual", countRows(it), isRecords = true)) } ?: emptyList()
    return records + trajectories
}

private fun countRows(file: File) = file.useLines { lines -> lines.count() - 1 }.coerceAtLeast(0)

private fun uriFor(context: Context, file: File): Uri =
    FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)

private fun shareFiles(context: Context, files: List<File>, mime: String = "text/csv") {
    if (files.isEmpty()) return
    val uris = ArrayList(files.map { uriFor(context, it) })
    val intent = if (uris.size == 1) {
        Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0])
    } else {
        Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
    }.apply {
        type = mime
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(Intent.createChooser(intent, null))
}

/** Lists trajectories and the manual records file with view / share / export / delete. */
@Composable
fun DataScreen(colors: AppColors, onBack: () -> Unit) {
    val context = LocalContext.current
    var viewing by remember { mutableStateOf<DataFile?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var pendingExport by remember { mutableStateOf<Pair<DataFile, FieldExport.Format>?>(null) }
    val scope = rememberCoroutineScope()
    var pendingDelete by remember { mutableStateOf<DataFile?>(null) }
    val recordingName = TrajectoryRecorder.status.collectAsState().value?.fileName

    val files by produceState(emptyList<DataFile>(), reload) {
        value = withContext(Dispatchers.IO) { loadDataFiles(context) }
    }
    // Keep row counts of a running recording fresh.
    LaunchedEffect(recordingName) {
        while (recordingName != null) { delay(3000); reload++ }
    }

    val exportLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri ->
        val (df, format) = pendingExport ?: return@rememberLauncherForActivityResult
        pendingExport = null
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val ok = withContext(Dispatchers.IO) {
                runCatching {
                    val bytes = FieldExport.convert(df.file, format, df.isRecords)
                    context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                        ?: error("no output stream")
                }.isSuccess
            }
            Toast.makeText(context, if (ok) "Export ${format.label} selesai" else "Export gagal", Toast.LENGTH_SHORT).show()
        }
    }
    val share: (DataFile, FieldExport.Format) -> Unit = { df, format ->
        if (format == FieldExport.Format.CSV) {
            shareFiles(context, listOf(df.file))
        } else scope.launch {
            val out = withContext(Dispatchers.IO) {
                File(File(context.cacheDir, "share").apply { mkdirs() }, "${df.file.nameWithoutExtension}.${format.ext}")
                    .apply { writeBytes(FieldExport.convert(df.file, format, df.isRecords)) }
            }
            shareFiles(context, listOf(out), format.mime)
        }
    }

    viewing?.let { df ->
        DataTableScreen(df, colors, onBack = { viewing = null })
        return
    }

    BackHandler(onBack = onBack)
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(end = 8.dp)) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Kembali", tint = colors.text)
            }
            Text("Data lapangan", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = colors.text, modifier = Modifier.weight(1f))
            TextButton(onClick = { shareFiles(context, files.map { it.file }) }, enabled = files.isNotEmpty()) {
                Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("Share semua", fontSize = 13.sp)
            }
        }
        HorizontalDivider(color = AccentGreen.copy(alpha = 0.18f))
        if (files.isEmpty()) {
            Text(
                "Belum ada data. Tekan Mulai untuk merekam trajectory, atau Catat untuk menyimpan titik.",
                fontSize = 15.sp, color = colors.dimText, modifier = Modifier.padding(16.dp)
            )
        }
        LazyColumn(modifier = Modifier.weight(1f)) {
            items(files, key = { it.file.name }) { df ->
                val active = df.file.name == recordingName
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp)
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = df.title + if (active) "  ● REC" else "",
                            fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1,
                            color = if (active) Color(0xFFE57373) else colors.text
                        )
                        Text(
                            text = (if (df.isRecords) "${df.rows} record" else "Trajectory · ${df.rows} titik") +
                                " · ${formatSize(df.file.length())}",
                            fontSize = 13.sp, color = colors.dimText
                        )
                    }
                    SmallAction(Icons.Default.Visibility, "Lihat", colors) { viewing = df }
                    FormatMenuAction(Icons.Default.Share, "Share", colors) { format -> share(df, format) }
                    FormatMenuAction(Icons.Default.Download, "Export", colors) { format ->
                        pendingExport = df to format
                        exportLauncher.launch("${df.file.nameWithoutExtension}.${format.ext}")
                    }
                    SmallAction(Icons.Default.Delete, "Hapus", colors, enabled = !active) { pendingDelete = df }
                }
                HorizontalDivider(color = AccentGreen.copy(alpha = 0.08f), modifier = Modifier.padding(horizontal = 12.dp))
            }
        }
    }

    pendingDelete?.let { df ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Hapus data?") },
            text = { Text("${df.title} (${df.rows} baris) akan dihapus permanen. Export dulu jika masih diperlukan.") },
            confirmButton = {
                Button(onClick = {
                    df.file.delete()
                    pendingDelete = null
                    reload++
                }) { Text("Hapus") }
            },
            dismissButton = { TextButton(onClick = { pendingDelete = null }) { Text("Batal") } }
        )
    }
}

/** Icon that opens a CSV / GPX / GeoJSON / Excel choice. */
@Composable
private fun FormatMenuAction(icon: ImageVector, label: String, colors: AppColors, onPick: (FieldExport.Format) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        SmallAction(icon, label, colors) { open = true }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            Text("$label sebagai", fontSize = 12.sp, color = colors.dimText, modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp))
            FieldExport.Format.entries.forEach { format ->
                DropdownMenuItem(
                    text = { Text(format.label, fontSize = 16.sp) },
                    onClick = {
                        open = false
                        onPick(format)
                    }
                )
            }
        }
    }
}

@Composable
private fun SmallAction(icon: ImageVector, label: String, colors: AppColors, enabled: Boolean = true, onClick: () -> Unit) {
    IconButton(onClick = onClick, enabled = enabled, modifier = Modifier.size(46.dp)) {
        Icon(icon, contentDescription = label, tint = if (enabled) colors.dimText else colors.dimText.copy(alpha = 0.25f), modifier = Modifier.size(24.dp))
    }
}

private fun formatSize(bytes: Long) =
    if (bytes < 1024 * 1024) "${(bytes + 1023) / 1024} KB" else "%.1f MB".format(bytes / 1048576.0)

// ── Table view ────────────────────────────────────────────────────────────────

/** Read-only table of every CSV column, scrolled sideways. */
@Composable
private fun DataTableScreen(df: DataFile, colors: AppColors, onBack: () -> Unit) {
    BackHandler(onBack = onBack)

    // header to rows, newest first: the last rows are what an operator wants to check
    val table by produceState<Pair<List<String>, List<List<String>>>?>(null, df) {
        value = withContext(Dispatchers.IO) {
            val lines = df.file.readLines().filter { it.isNotBlank() }
            val header = lines.firstOrNull()?.let(FieldLog::parseLine) ?: emptyList()
            header to lines.drop(1).asReversed().map { line ->
                val f = FieldLog.parseLine(line)
                header.indices.map { c ->
                    val v = f.getOrElse(c) { "" }
                    if (header[c].endsWith("time") && v.length >= 19) v.substring(11, 19) else v // → HH:mm:ss
                }
            }
        }
    }
    val columns = table?.first ?: emptyList()
    val rows = table?.second

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Kembali", tint = colors.text)
            }
            Column {
                Text(df.title, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = colors.text)
                Text("${rows?.size ?: "…"} baris · terbaru di atas", fontSize = 13.sp, color = colors.dimText)
            }
        }
        val hScroll = rememberScrollState()
        val cellWidth = 104.dp
        Column(modifier = Modifier.fillMaxSize().horizontalScroll(hScroll)) {
            Row(modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)) {
                columns.forEach { label ->
                    // spaces let long names like alt_msl_egm96_m wrap inside their cell
                    Text(label.replace('_', ' '), fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Bold, color = colors.dimAccent, modifier = Modifier.width(cellWidth))
                }
            }
            HorizontalDivider(color = AccentGreen.copy(alpha = 0.18f), modifier = Modifier.width(cellWidth * columns.size + 16.dp))
            LazyColumn(modifier = Modifier.width(cellWidth * columns.size + 16.dp)) {
                items(rows ?: emptyList()) { row ->
                    Row(modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)) {
                        row.forEach { v ->
                            Text(
                                v, fontSize = 13.sp, fontFamily = FontFamily.Monospace, color = colors.text,
                                maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.width(cellWidth)
                            )
                        }
                    }
                }
            }
        }
    }
}
