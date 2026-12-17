package nl.marcel.peakping

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.io.BufferedWriter
import java.io.IOException

data class RecordingStatus(val fileName: String, val startMs: Long, val points: Int)

/** Writes every FUSED_PROVIDER fix to the session CSV while a trajectory is recorded. */
object TrajectoryRecorder {
    private val _status = MutableStateFlow<RecordingStatus?>(null)
    val status: StateFlow<RecordingStatus?> = _status.asStateFlow()

    private var writer: BufferedWriter? = null

    fun start(context: Context) {
        if (writer != null) return
        val now = System.currentTimeMillis()
        val file = FieldLog.newTrajectoryFile(context, now)
        writer = file.bufferedWriter().apply {
            write(FieldLog.TRAJECTORY_HEADER)
            newLine()
            flush()
        }
        _status.value = RecordingStatus(file.name, now, 0)
        LocationRepository.onFusedFix = ::write
    }

    private fun write(location: Location) {
        val w = writer ?: return
        try {
            w.write(FieldLog.trajectoryRow(location.toFixSample(LocationRepository.gpsState.value)))
            w.newLine()
            w.flush() // one row a second: flushing each keeps a killed process from losing data
        } catch (e: IOException) {
            Log.e("TrajectoryRecorder", "write failed, recording stopped", e)
            stop()
            return
        }
        _status.update { it?.copy(points = it.points + 1) }
    }

    fun stop() {
        LocationRepository.onFusedFix = null
        try { writer?.close() } catch (_: IOException) {}
        writer = null
        _status.value = null
    }
}

/**
 * Foreground service that keeps GPS running and the trajectory recording while the
 * screen is off or the app is in the background.
 */
class TrajectoryService : Service() {

    private var holdsLocation = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        LocationRepository.init(this)
        startForegroundNotification()
        holdsLocation = LocationRepository.acquire()
        if (!holdsLocation) {
            stopSelf() // no location permission
            return
        }
        TrajectoryRecorder.start(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onDestroy() {
        TrajectoryRecorder.stop()
        if (holdsLocation) {
            LocationRepository.release()
            holdsLocation = false
        }
        super.onDestroy()
    }

    private fun startForegroundNotification() {
        val channelId = "peakping_trajectory"
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(channelId) == null) {
            nm.createNotificationChannel(
                NotificationChannel(channelId, "Trajectory recording", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val openPi = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_IMMUTABLE
        )
        val stopPi = PendingIntent.getService(
            this, 2,
            Intent(this, TrajectoryService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(this, channelId)
            .setContentTitle("PeakPing")
            .setContentText("Merekam trajectory GPS")
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentIntent(openPi)
            .addAction(0, "Stop", stopPi)
            .setOngoing(true)
            .setSilent(true)
            .build()
        startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
    }

    companion object {
        private const val ACTION_STOP = "nl.marcel.peakping.STOP_TRAJECTORY"
        private const val NOTIF_ID = 1002

        fun start(context: Context) =
            context.startForegroundService(Intent(context, TrajectoryService::class.java))

        fun stop(context: Context) =
            context.stopService(Intent(context, TrajectoryService::class.java))
    }
}
