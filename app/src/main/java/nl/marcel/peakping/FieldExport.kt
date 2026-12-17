package nl.marcel.peakping

import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * Converts the field CSV files to GPX and GeoJSON so the route opens directly in
 * Google Earth, QGIS or geojson.io. A trajectory becomes a track / LineString,
 * manual records become waypoints / Points.
 */
internal object FieldExport {

    enum class Format(val ext: String, val mime: String, val label: String) {
        CSV("csv", "text/csv", "CSV"),
        GPX("gpx", "application/gpx+xml", "GPX"),
        GEOJSON("geojson", "application/geo+json", "GeoJSON"),
        // Excel in an Indonesian locale expects ';' and decimal ',' in CSV; xlsx holds real numbers
        XLSX("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Excel"),
    }

    /** Typed or time values that must stay strings in GeoJSON ("+100" is not the number 100). */
    private val TEXT_COLUMNS = setOf("time", "record_time", "fix_time", "trajectory", "ruas", "km", "patok", "arah", "catatan")

    fun convert(src: File, format: Format, isRecords: Boolean): ByteArray {
        if (format == Format.CSV) return src.readBytes()
        val lines = src.readLines().filter { it.isNotBlank() }
        val header = lines.firstOrNull()?.let(FieldLog::parseLine) ?: emptyList()
        val rows = lines.drop(1).map(FieldLog::parseLine)
        val name = src.nameWithoutExtension
        return when (format) {
            Format.GPX -> toGpx(name, header, rows, isRecords).toByteArray()
            Format.GEOJSON -> toGeoJson(name, header, rows, isRecords).toByteArray()
            else -> toXlsx(header, rows)
        }
    }

    /** Minimal one-sheet workbook: header row frozen, numbers as numbers, the rest as text. */
    fun toXlsx(header: List<String>, rows: List<List<String>>): ByteArray {
        fun ref(c: Int, r: Int): String {
            var n = c + 1
            val sb = StringBuilder()
            while (n > 0) { sb.insert(0, 'A' + (n - 1) % 26); n = (n - 1) / 26 }
            return "$sb$r"
        }
        val sheet = StringBuilder()
        sheet.append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""")
        sheet.append("""<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">""")
        sheet.append("""<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>""")
        if (header.isNotEmpty()) sheet.append("""<cols><col min="1" max="${header.size}" width="16" customWidth="1"/></cols>""")
        sheet.append("<sheetData>")
        (listOf(header) + rows).forEachIndexed { ri, row ->
            sheet.append("""<row r="${ri + 1}">""")
            row.forEachIndexed { ci, v ->
                if (v.isEmpty()) return@forEachIndexed
                val number = ri > 0 && header.getOrNull(ci) !in TEXT_COLUMNS && v.toDoubleOrNull()?.isFinite() == true
                if (number) sheet.append("""<c r="${ref(ci, ri + 1)}"><v>$v</v></c>""")
                else sheet.append("""<c r="${ref(ci, ri + 1)}" t="inlineStr"><is><t>${xml(v)}</t></is></c>""")
            }
            sheet.append("</row>")
        }
        sheet.append("</sheetData></worksheet>")

        val files = linkedMapOf(
            "[Content_Types].xml" to """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>""",
            "_rels/.rels" to """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>""",
            "xl/workbook.xml" to """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="data" sheetId="1" r:id="rId1"/></sheets></workbook>""",
            "xl/_rels/workbook.xml.rels" to """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>""",
            "xl/worksheets/sheet1.xml" to sheet.toString(),
        )
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zip ->
            files.forEach { (path, content) ->
                zip.putNextEntry(ZipEntry(path))
                zip.write(content.toByteArray())
                zip.closeEntry()
            }
        }
        return out.toByteArray()
    }

    fun toGpx(name: String, header: List<String>, rows: List<List<String>>, isRecords: Boolean): String {
        val col = header.withIndex().associate { (i, h) -> h to i }
        fun List<String>.v(key: String) = col[key]?.let { getOrNull(it) }.orEmpty()
        val sb = StringBuilder()
        sb.append("""<?xml version="1.0" encoding="UTF-8"?>""").append('\n')
        sb.append("""<gpx version="1.1" creator="PeakPing" xmlns="http://www.topografix.com/GPX/1/1">""").append('\n')
        sb.append("<metadata><name>").append(xml(name))
            .append("</name><desc>ele = MSL (EGM96); raw ellipsoidal altitude and accuracies are in the CSV/GeoJSON</desc></metadata>\n")
        if (!isRecords) sb.append("<trk><name>").append(xml(name)).append("</name><trkseg>\n")
        for (r in rows) {
            val lat = r.v("lat")
            val lon = r.v("lon")
            if (lat.isEmpty() || lon.isEmpty()) continue // a record saved without a fix
            val tag = if (isRecords) "wpt" else "trkpt"
            sb.append('<').append(tag).append(" lat=\"").append(lat).append("\" lon=\"").append(lon).append("\">")
            r.v("alt_msl_egm96_m").takeIf { it.isNotEmpty() }?.let { sb.append("<ele>").append(it).append("</ele>") }
            sb.append("<time>").append(xml(r.v(if (isRecords) "record_time" else "time"))).append("</time>")
            if (isRecords) {
                sb.append("<name>").append(xml("${r.v("ruas")} KM ${r.v("km")}${r.v("patok")}".trim())).append("</name>")
                val desc = listOf("Arah ${r.v("arah")}", r.v("catatan")).filter { it.isNotBlank() && it != "Arah " }
                if (desc.isNotEmpty()) sb.append("<desc>").append(xml(desc.joinToString("; "))).append("</desc>")
            }
            sb.append("</").append(tag).append(">\n")
        }
        if (!isRecords) sb.append("</trkseg></trk>\n")
        sb.append("</gpx>\n")
        return sb.toString()
    }

    fun toGeoJson(name: String, header: List<String>, rows: List<List<String>>, isRecords: Boolean): String {
        val col = header.withIndex().associate { (i, h) -> h to i }
        fun List<String>.v(key: String) = col[key]?.let { getOrNull(it) }.orEmpty()
        fun coords(r: List<String>): String? {
            val lat = r.v("lat").ifEmpty { return null }
            val lon = r.v("lon").ifEmpty { return null }
            val ele = r.v("alt_msl_egm96_m")
            return if (ele.isEmpty()) "[$lon,$lat]" else "[$lon,$lat,$ele]"
        }
        fun props(r: List<String>) = header.withIndex().joinToString(",", "{", "}") { (i, h) ->
            val v = r.getOrNull(i).orEmpty()
            val json = when {
                v.isEmpty() -> "null"
                h in TEXT_COLUMNS -> jsonString(v)
                v.toDoubleOrNull() != null -> v
                else -> jsonString(v)
            }
            "${jsonString(h)}:$json"
        }

        val features = mutableListOf<String>()
        val located = rows.mapNotNull { r -> coords(r)?.let { r to it } }
        if (!isRecords && located.size >= 2) {
            features += """{"type":"Feature","properties":{"name":${jsonString(name)},"points":${located.size}},""" +
                """"geometry":{"type":"LineString","coordinates":[${located.joinToString(",") { it.second }}]}}"""
        }
        located.forEach { (r, c) ->
            features += """{"type":"Feature","properties":${props(r)},"geometry":{"type":"Point","coordinates":$c}}"""
        }
        return """{"type":"FeatureCollection","name":${jsonString(name)},"features":[""" +
            features.joinToString(",\n") + "]}\n"
    }

    private fun xml(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

    private fun jsonString(s: String): String {
        val sb = StringBuilder("\"")
        for (c in s) when {
            c == '"' -> sb.append("\\\"")
            c == '\\' -> sb.append("\\\\")
            c < ' ' -> sb.append(String.format("\\u%04x", c.code))
            else -> sb.append(c)
        }
        return sb.append('"').toString()
    }
}
