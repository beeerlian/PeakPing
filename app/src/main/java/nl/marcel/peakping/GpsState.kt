package nl.marcel.peakping

data class GpsState(
    val elevation: Double,
    val lat: Double,
    val lon: Double,
    val accuracyM: Float,
    val verticalAccuracyM: Float,
    val satellites: Int,
    val locked: Boolean,
    val pressureHpa: Float,    // 0f = barometer not available
    val baroFused: Boolean,    // true = elevation is GPS-calibrated baro
    val locationName: String,  // reverse-geocoded "City, Country" or ""
    // Method 2 ("Travoy"): FUSED_PROVIDER fix, Location.altitude as-is (WGS84 ellipsoid).
    val fusedLat: Double = 0.0,
    val fusedLon: Double = 0.0,
    val fusedAltitude: Double? = null,     // null = unknown (no altitude, or exactly 0 like Travoy)
    val fusedMslAltitude: Double? = null,  // fusedAltitude − EGM96 undulation
    val fusedAccuracyM: Float = 0f,
    val fusedVerticalAccuracyM: Float = 0f,
    val fusedSpeedKmh: Float? = null,
) {
    companion object {
        val Empty = GpsState(
            elevation = 0.0,
            lat = 0.0,
            lon = 0.0,
            accuracyM = 0f,
            verticalAccuracyM = 0f,
            satellites = 0,
            locked = false,
            pressureHpa = 0f,
            baroFused = false,
            locationName = "",
        )
    }
}