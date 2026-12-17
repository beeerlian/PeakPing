package nl.marcel.peakping

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FieldExportTest {

    private val trajHeader = FieldLog.TRAJECTORY_HEADER.split(",")
    private val trajRows = listOf(
        "2026-12-08T17:04:42.813+07:00,-6.2965064,106.9562122,55.60,36.83,,4.5,1.0,0.0,0.1,,,0,,0",
        "2026-12-08T17:04:43.813+07:00,-6.2965100,106.9562200,55.70,36.93,,4.4,1.0,1.2,0.1,90.0,,7,,0",
    ).map(FieldLog::parseLine)

    private val recHeader = FieldLog.RECORD_HEADER.split(",")
    private val recRows = listOf(
        "2026-12-08T17:05:36.789+07:00,,MBZ,12,+100,Bandung,\"atas, <jalur 2>\",2026-12-08T17:05:33.631+07:00,3.2," +
            "-6.2964830,106.9561971,55.60,36.83,,25.6,1.0,0.0,5.4,,,0,,0",
        "2026-12-08T17:06:00.000+07:00,,Japek,12,+200,Jakarta,,,,,,,,,,,,,,,,,", // saved without a fix
    ).map(FieldLog::parseLine)

    @Test fun `trajectory GPX is one track with MSL elevation per point`() {
        val gpx = FieldExport.toGpx("trajectory_x", trajHeader, trajRows, isRecords = false)
        assertEquals(2, Regex("<trkpt ").findAll(gpx).count())
        assertTrue(gpx.contains("""<trkpt lat="-6.2965064" lon="106.9562122"><ele>36.83</ele><time>2026-12-08T17:04:42.813+07:00</time></trkpt>"""))
        assertEquals(1, Regex("<trkseg>").findAll(gpx).count())
    }

    @Test fun `record GPX gives named waypoints, escapes text and skips records without a fix`() {
        val gpx = FieldExport.toGpx("records", recHeader, recRows, isRecords = true)
        assertEquals(1, Regex("<wpt ").findAll(gpx).count())
        assertTrue(gpx.contains("<name>MBZ KM 12+100</name>"))
        assertTrue(gpx.contains("<desc>Arah Bandung; atas, &lt;jalur 2&gt;</desc>"))
    }

    @Test fun `trajectory GeoJSON has a LineString in lon,lat,ele order plus one Point per fix`() {
        val json = FieldExport.toGeoJson("trajectory_x", trajHeader, trajRows, isRecords = false)
        assertTrue(json.contains(""""type":"LineString","coordinates":[[106.9562122,-6.2965064,36.83],[106.9562200,-6.2965100,36.93]]"""))
        assertEquals(2, Regex(""""type":"Point"""").findAll(json).count())
        assertTrue(json.contains(""""alt_raw_m":55.60"""))
        assertTrue(json.contains(""""bearing_deg":null"""))
    }

    @Test fun `record GeoJSON keeps typed values as text`() {
        val json = FieldExport.toGeoJson("records", recHeader, recRows, isRecords = true)
        assertTrue(json.contains(""""patok":"+100""""))
        assertTrue(json.contains(""""km":"12""""))
        assertFalse(json.contains("LineString"))
        assertEquals(1, Regex(""""type":"Point"""").findAll(json).count())
    }

    @Test fun `xlsx keeps numbers numeric and typed text as text`() {
        val bytes = FieldExport.toXlsx(
            listOf("record_time", "km", "patok", "lat", "catatan"),
            listOf(listOf("2025-12-09T08:55:30.123+07:00", "12", "+100", "-6.2965101", "a < b & \"c\"")),
        )
        val sheet = java.util.zip.ZipInputStream(bytes.inputStream()).use { zip ->
            generateSequence { zip.nextEntry }.first { it.name == "xl/worksheets/sheet1.xml" }
            zip.readBytes().decodeToString()
        }
        org.junit.Assert.assertTrue(sheet.contains("""<c r="D2"><v>-6.2965101</v></c>"""))
        org.junit.Assert.assertTrue(sheet.contains("""<c r="B2" t="inlineStr"><is><t>12</t></is></c>"""))
        org.junit.Assert.assertTrue(sheet.contains("""<c r="C2" t="inlineStr"><is><t>+100</t></is></c>"""))
        org.junit.Assert.assertTrue(sheet.contains("a &lt; b &amp; &quot;c&quot;"))
    }
}
