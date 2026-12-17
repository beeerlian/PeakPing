package nl.marcel.peakping

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.ZoneOffset
import java.util.Locale

class FieldLogTest {

    private val wib = ZoneOffset.ofHours(7)

    private val fix = FixSample(
        timeMs = 1_765_245_330_123L, // 2025-12-09T08:55:30.123+07:00
        lat = -6.2965101, lon = 106.9562172,
        altRawM = 55.6, altMslEgm96M = 36.8, altMslAndroidM = null,
        hAccM = 3.4f, vAccM = 1.0f, speedKmh = 72.25f, speedAccKmh = null,
        bearingDeg = 88.0f, bearingAccDeg = 2.5f, satsUsed = 17, pressureHpa = 1008.53f, mock = false,
        provider = "fused", device = "Samsung SM-A235F",
    )

    @Test fun `trajectory row has one value per header column, dot decimals in any locale`() {
        val saved = Locale.getDefault()
        Locale.setDefault(Locale.forLanguageTag("id-ID")) // comma decimals
        try {
            val row = FieldLog.trajectoryRow(fix, wib)
            assertEquals(
                "2025-12-09T08:55:30.123+07:00,-6.2965101,106.9562172,55.60,36.80,,3.4,1.0,72.3,,88.0,2.5,17,1008.53,0," +
                    ",fused," + ",,,,,,,,,," + ",,,,,," + ",,,,,," + "Samsung SM-A235F",
                row
            )
            assertEquals(FieldLog.TRAJECTORY_HEADER.split(",").size, row.split(",").size)
        } finally {
            Locale.setDefault(saved)
        }
    }

    @Test fun `record row keeps typed text intact and matches the header`() {
        val record = ManualRecord("MBZ, atas", "12", "+100", "Bandung", "kata \"sopir\"")
        val row = FieldLog.recordRow(1_765_245_331_000L, "trajectory_20251209_085500.csv", record, fix, 0.9, wib)
        val fields = FieldLog.parseLine(row)
        assertEquals(FieldLog.RECORD_HEADER.split(",").size, fields.size)
        assertEquals("MBZ, atas", fields[2])
        assertEquals("kata \"sopir\"", fields[6])
        assertEquals("0.9", fields[8])
        assertEquals("55.60", fields[11])
    }

    @Test fun `record without fix still has every column`() {
        val row = FieldLog.recordRow(0L, null, ManualRecord("Japek", "12", "+200", "Jakarta", ""), null, null, wib)
        assertEquals(FieldLog.RECORD_HEADER.split(",").size, FieldLog.parseLine(row).size)
    }

    @Test fun `GNSS, NMEA and GPS columns are filled and line up with the header`() {
        val full = fix.copy(
            gnss = GnssSnapshot(31, 9, 5, 6, 8, 1, 0, 4, 33.24f, 45.0f),
            nmea = NmeaInfo(1.5, 0.8, 1.27, 1, 37.1, 18.8),
            gps = GpsFix(-6.2965, 106.9562, 56.0, 4.0f, 3.0f, 0.4),
        )
        val header = FieldLog.TRAJECTORY_HEADER.split(",")
        val row = FieldLog.parseLine(FieldLog.trajectoryRow(full, wib))
        assertEquals(header.size, row.size)
        val v = header.zip(row).toMap()
        assertEquals("31", v["sats_visible"])
        assertEquals("4", v["sats_used_l5"])
        assertEquals("33.2", v["cn0_mean_used_dbhz"])
        assertEquals("1.27", v["vdop"])
        assertEquals("18.80", v["nmea_geoid_sep_m"])
        assertEquals("56.00", v["gps_alt_raw_m"])
        assertEquals("0.4", v["gps_age_s"])
        assertEquals("Samsung SM-A235F", v["device"])
    }

    @Test fun `NMEA GSA gives DOPs and GGA gives fix data, others are ignored`() {
        var n = NmeaInfo()
        n = FieldLog.parseNmea("\$GNGSA,A,3,05,07,13,,,,,,,,,,1.52,0.83,1.27,1*0B\r\n", n)
        n = FieldLog.parseNmea("\$GPGGA,015530.00,0617.79,S,10657.37,E,1,12,0.83,37.1,M,18.8,M,,*4A", n)
        n = FieldLog.parseNmea("\$GPRMC,015530.00,A,0617.79,S,10657.37,E,0.0,,091225,,,A*6C", n)
        n = FieldLog.parseNmea("garbage", n)
        assertEquals(NmeaInfo(1.52, 0.83, 1.27, 1, 37.1, 18.8), n)
    }

    @Test fun `newlines in typed text cannot split a row`() {
        assertEquals("a b", FieldLog.csv("a\nb"))
    }

    @Test fun `patok gets a plus sign unless one is typed`() {
        assertEquals("+100", FieldLog.normalizePatok("100"))
        assertEquals("+100", FieldLog.normalizePatok(" +100 "))
        assertEquals("-50", FieldLog.normalizePatok("-50"))
        assertEquals("", FieldLog.normalizePatok(""))
    }
}
