package nl.marcel.peakping

import android.content.Context
import android.location.Location
import android.os.Build
import android.os.SystemClock
import java.io.File
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** One FUSED_PROVIDER fix as written to the field CSV files. Null = not reported by the fix. */
internal data class FixSample(
    val timeMs: Long,
    val lat: Double,
    val lon: Double,
    val altRawM: Double?,
    val altMslEgm96M: Double?,
    val altMslAndroidM: Double?,
    val hAccM: Float?,
    val vAccM: Float?,
    val speedKmh: Float?,
    val speedAccKmh: Float?,
    val bearingDeg: Float?,
    val bearingAccDeg: Float?,
    val satsUsed: Int,
    val pressureHpa: Float?,
    val mock: Boolean,
    val altMslAndroidAccM: Float? = null,
    val provider: String? = null,
    val gnss: GnssSnapshot? = null,
    val nmea: NmeaInfo? = null,
    val gps: GpsFix? = null,
    val device: String = "",
)

/** Satellites from the latest GnssStatus callback (unthrottled). */
internal data class GnssSnapshot(
    val visible: Int,
    val usedGps: Int,
    val usedGlonass: Int,
    val usedGalileo: Int,
    val usedBeidou: Int,
    val usedQzss: Int,
    val usedOther: Int,
    /** Used satellites tracked on the L5/E5a band (~1176 MHz): dual-frequency fix. */
    val usedL5: Int,
    val cn0MeanUsedDbHz: Float?,
    val cn0MaxDbHz: Float?,
)

/** From the chip's own NMEA: GSA dilution of precision and GGA fix data. */
internal data class NmeaInfo(
    val pdop: Double? = null,
    val hdop: Double? = null,
    val vdop: Double? = null,
    val fixQuality: Int? = null,
    val altMslM: Double? = null,
    val geoidSepM: Double? = null,
)

/** The latest GPS_PROVIDER (hardware-only) fix next to the fused one. */
internal data class GpsFix(
    val lat: Double,
    val lon: Double,
    val altRawM: Double?,
    val hAccM: Float?,
    val vAccM: Float?,
    val ageS: Double,
)

/** What the operator types in for a manual record. */
internal data class ManualRecord(
    val ruas: String,
    val km: String,
    val patok: String,
    val arah: String,
    val catatan: String,
)

internal fun Location.toFixSample(state: GpsState): FixSample {
    val alt = if (hasAltitude()) altitude else null
    return FixSample(
        timeMs = time,
        lat = latitude,
        lon = longitude,
        altRawM = alt,
        altMslEgm96M = alt?.let { it - GeoidModel.undulation(latitude, longitude) },
        altMslAndroidM = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && hasMslAltitude())
            mslAltitudeMeters else null,
        hAccM = if (hasAccuracy()) accuracy else null,
        vAccM = if (hasVerticalAccuracy()) verticalAccuracyMeters else null,
        speedKmh = if (hasSpeed()) speed * 3.6f else null,
        speedAccKmh = if (hasSpeedAccuracy()) speedAccuracyMetersPerSecond * 3.6f else null,
        bearingDeg = if (hasBearing()) bearing else null,
        bearingAccDeg = if (hasBearingAccuracy()) bearingAccuracyDegrees else null,
        satsUsed = state.satellites,
        pressureHpa = state.pressureHpa.takeIf { it > 0f },
        mock = isMock,
        altMslAndroidAccM = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && hasMslAltitudeAccuracy())
            mslAltitudeAccuracyMeters else null,
        provider = provider,
        gnss = LocationRepository.lastGnss,
        nmea = LocationRepository.lastNmea,
        gps = LocationRepository.lastGpsLocation?.let { g ->
            GpsFix(
                lat = g.latitude, lon = g.longitude,
                altRawM = if (g.hasAltitude()) g.altitude else null,
                hAccM = if (g.hasAccuracy()) g.accuracy else null,
                vAccM = if (g.hasVerticalAccuracy()) g.verticalAccuracyMeters else null,
                ageS = (elapsedRealtimeNanos - g.elapsedRealtimeNanos) / 1e9,
            )
        },
        device = "${Build.MANUFACTURER} ${Build.MODEL}",
    )
}

/**
 * Field measurement storage in app-private files: one CSV per trajectory session and
 * one CSV of manual records, kept apart. Plain CSV so operators can share and open it
 * as-is; values are rounded to what GPS can resolve (~130 bytes a row, ≈0.5 MB per
 * hour at 1 Hz).
 */
internal object FieldLog {
    private const val DIR = "fieldlog"
    private const val TRAJECTORY_PREFIX = "trajectory_"
    const val RECORDS_FILE = "records.csv"

    private val FIX_COLUMNS = listOf(
        "lat", "lon", "alt_raw_m", "alt_msl_egm96_m", "alt_msl_android_m", "h_acc_m", "v_acc_m",
        "speed_kmh", "speed_acc_kmh", "bearing_deg", "bearing_acc_deg", "sats_used", "pressure_hpa", "mock",
        // appended later: keep new columns at the end so older files still line up by name
        "alt_msl_android_acc_m", "provider",
        "sats_visible", "sats_used_gps", "sats_used_glonass", "sats_used_galileo", "sats_used_beidou",
        "sats_used_qzss", "sats_used_other", "sats_used_l5", "cn0_mean_used_dbhz", "cn0_max_dbhz",
        "pdop", "hdop", "vdop", "nmea_fix_quality", "nmea_alt_msl_m", "nmea_geoid_sep_m",
        "gps_lat", "gps_lon", "gps_alt_raw_m", "gps_h_acc_m", "gps_v_acc_m", "gps_age_s",
        "device",
    )
    val TRAJECTORY_HEADER = (listOf("time") + FIX_COLUMNS).joinToString(",")
    val RECORD_HEADER = (listOf(
        "record_time", "trajectory", "ruas", "km", "patok", "arah", "catatan", "fix_time", "fix_age_s",
    ) + FIX_COLUMNS).joinToString(",")

    private val TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSXXX")
    private val FILE_TIME = DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss")

    fun dir(context: Context) = File(context.filesDir, DIR).apply { mkdirs() }
    fun recordsFile(context: Context) = File(dir(context), RECORDS_FILE)

    /** Newest first. */
    fun trajectories(context: Context): List<File> =
        dir(context).listFiles { f -> f.name.startsWith(TRAJECTORY_PREFIX) }
            ?.sortedByDescending { it.name } ?: emptyList()

    fun newTrajectoryFile(context: Context, startMs: Long, zone: ZoneId = ZoneId.systemDefault()) =
        File(dir(context), TRAJECTORY_PREFIX + FILE_TIME.format(Instant.ofEpochMilli(startMs).atZone(zone)) + ".csv")

    fun trajectoryRow(s: FixSample, zone: ZoneId = ZoneId.systemDefault()): String =
        (listOf(time(s.timeMs, zone)) + fixFields(s)).joinToString(",")

    fun recordRow(
        recordMs: Long,
        trajectory: String?,
        r: ManualRecord,
        fix: FixSample?,
        fixAgeS: Double?,
        zone: ZoneId = ZoneId.systemDefault(),
    ): String {
        val typed = listOf(trajectory.orEmpty(), r.ruas, r.km, r.patok, r.arah, r.catatan).map(::csv)
        val fixPart = if (fix == null) List(FIX_COLUMNS.size + 2) { "" }
                      else listOf(time(fix.timeMs, zone), num(fixAgeS, 1)) + fixFields(fix)
        return (listOf(time(recordMs, zone)) + typed + fixPart).joinToString(",")
    }

    /** Appends a manual record using the latest fused fix; returns false when there is no fix yet. */
    fun saveRecord(context: Context, record: ManualRecord): Boolean {
        val location = LocationRepository.lastFusedLocation ?: return false
        val ageS = (SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos) / 1e9
        val row = recordRow(
            recordMs = System.currentTimeMillis(),
            trajectory = TrajectoryRecorder.status.value?.fileName,
            r = record,
            fix = location.toFixSample(LocationRepository.gpsState.value),
            fixAgeS = ageS,
        )
        val file = recordsFile(context)
        if (!file.exists()) file.writeText(RECORD_HEADER + "\n")
        file.appendText(row + "\n")
        return true
    }

    /** "100" → "+100"; keeps an explicit sign. */
    fun normalizePatok(text: String): String {
        val t = text.trim()
        return if (t.isEmpty() || t.startsWith("+") || t.startsWith("-")) t else "+$t"
    }

    /** Quotes a typed value when it holds CSV syntax; newlines become spaces (one row per line). */
    fun csv(text: String): String {
        val t = text.replace('\n', ' ').replace('\r', ' ')
        return if (t.any { it == ',' || it == '"' }) "\"" + t.replace("\"", "\"\"") + "\"" else t
    }

    fun parseLine(line: String): List<String> {
        val out = mutableListOf<String>()
        val sb = StringBuilder()
        var quoted = false
        var i = 0
        while (i < line.length) {
            val c = line[i]
            when {
                quoted && c == '"' && i + 1 < line.length && line[i + 1] == '"' -> { sb.append('"'); i++ }
                c == '"' -> quoted = !quoted
                c == ',' && !quoted -> { out += sb.toString(); sb.clear() }
                else -> sb.append(c)
            }
            i++
        }
        out += sb.toString()
        return out
    }

    private fun time(ms: Long, zone: ZoneId) = TIME.format(Instant.ofEpochMilli(ms).atZone(zone))

    // Locale.US: a comma decimal separator (e.g. Indonesian locale) would break the CSV.
    private fun num(v: Number?, digits: Int) = v?.let { String.format(Locale.US, "%.${digits}f", it.toDouble()) } ?: ""

    private fun fixFields(s: FixSample) = listOf(
        num(s.lat, 7), num(s.lon, 7),
        num(s.altRawM, 2), num(s.altMslEgm96M, 2), num(s.altMslAndroidM, 2),
        num(s.hAccM, 1), num(s.vAccM, 1),
        num(s.speedKmh, 1), num(s.speedAccKmh, 1),
        num(s.bearingDeg, 1), num(s.bearingAccDeg, 1),
        s.satsUsed.toString(), num(s.pressureHpa, 2), if (s.mock) "1" else "0",
        num(s.altMslAndroidAccM, 1), csv(s.provider.orEmpty()),
    ) + gnssFields(s.gnss) + nmeaFields(s.nmea) + gpsFields(s.gps) + csv(s.device)

    private fun gnssFields(g: GnssSnapshot?) = if (g == null) List(10) { "" } else listOf(
        g.visible, g.usedGps, g.usedGlonass, g.usedGalileo, g.usedBeidou, g.usedQzss, g.usedOther, g.usedL5,
    ).map(Int::toString) + listOf(num(g.cn0MeanUsedDbHz, 1), num(g.cn0MaxDbHz, 1))

    private fun nmeaFields(n: NmeaInfo?) = listOf(
        num(n?.pdop, 2), num(n?.hdop, 2), num(n?.vdop, 2),
        n?.fixQuality?.toString().orEmpty(), num(n?.altMslM, 2), num(n?.geoidSepM, 2),
    )

    private fun gpsFields(g: GpsFix?) = listOf(
        num(g?.lat, 7), num(g?.lon, 7), num(g?.altRawM, 2), num(g?.hAccM, 1), num(g?.vAccM, 1), num(g?.ageS, 1),
    )

    /**
     * Folds one NMEA sentence into [prev]: GSA gives PDOP/HDOP/VDOP, GGA gives fix
     * quality, MSL altitude and geoid separation. Other sentences return [prev].
     */
    fun parseNmea(sentence: String, prev: NmeaInfo): NmeaInfo {
        val f = sentence.trim().substringBefore('*').split(',')
        val type = f[0].takeLast(3)
        return when {
            type == "GSA" && f.size >= 18 -> prev.copy(
                pdop = f[15].toDoubleOrNull(), hdop = f[16].toDoubleOrNull(), vdop = f[17].toDoubleOrNull(),
            )
            type == "GGA" && f.size >= 12 -> prev.copy(
                fixQuality = f[6].toIntOrNull(), altMslM = f[9].toDoubleOrNull(), geoidSepM = f[11].toDoubleOrNull(),
            )
            else -> prev
        }
    }
}
