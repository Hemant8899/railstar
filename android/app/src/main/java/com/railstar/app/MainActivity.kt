package com.railstar.app

import android.Manifest
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Native Railstar Android app. No WebView and no website redirect.
 * Loko is accessed directly by the client app; no provider secret is stored in this app.
 */
class MainActivity : ComponentActivity(), LocationListener {
    private lateinit var locationManager: LocationManager
    private lateinit var speedValue: TextView
    private lateinit var gpsState: TextView
    private lateinit var trainNumber: EditText
    private lateinit var trainResult: TextView
    private lateinit var checkButton: Button
    private val locationRequest = 4102
    private val mainHandler = Handler(Looper.getMainLooper())
    private val locationPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
        if (grants.values.any { it }) startGps()
        else gpsState.text = "Location permission denied • Speedometer unavailable"
    }
    private val lokoBase = "https://lokox.devh.in"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        locationManager = getSystemService(LOCATION_SERVICE) as LocationManager
        setContentView(buildHome())
        requestGps()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun buildHome(): View {
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(24), dp(20), dp(24))
            setBackgroundColor(0xFFF7F9F8.toInt())
        }
        val scroll = ScrollView(this)
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        content.addView(label("🚆  Railstar.", 26, 0xFF173B32.toInt(), true))
        content.addView(label("INDIAN RAILWAYS • LIVE JOURNEY", 10, 0xFF71827C.toInt(), true))
        content.addView(space(18))
        val hero = card()
        hero.setBackgroundColor(0xFFE8F2ED.toInt())
        hero.addView(label("●  A LITTLE CLARITY. EVERY JOURNEY.", 10, 0xFF16836D.toInt(), true))
        hero.addView(space(10))
        hero.addView(label("Live train status.", 28, 0xFF173B32.toInt(), true))
        hero.addView(space(7))
        hero.addView(label("Your train. Its journey. All in one place.\nStay a step ahead, from departure to arrival.", 13, 0xFF526B61.toInt()))
        hero.addView(space(10))
        hero.addView(label("✓  Made for Indian Railways journeys", 10, 0xFF16836D.toInt(), true))
        content.addView(hero)
        content.addView(space(18))

        val speedCard = card()
        speedCard.addView(label("GPS SPEEDOMETER", 12, 0xFF627D98.toInt(), true))
        speedValue = label("--", 54, 0xFF087E8B.toInt(), true)
        speedCard.addView(speedValue)
        speedCard.addView(label("km/h", 14, 0xFF627D98.toInt()))
        gpsState = label("Waiting for GPS permission…", 12, 0xFF627D98.toInt())
        speedCard.addView(space(8))
        speedCard.addView(gpsState)
        content.addView(speedCard)
        content.addView(space(16))

        val tracker = card()
        tracker.addView(label("FIND YOUR TRAIN", 16, 0xFF173B32.toInt(), true))
        tracker.addView(space(8))
        trainNumber = EditText(this).apply {
            hint = "Enter train number (e.g. 12951)"
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
            textSize = 16f
            setSingleLine(true)
            setPadding(dp(12), dp(12), dp(12), dp(12))
            setBackgroundColor(0xFFF4F7FB.toInt())
        }
        tracker.addView(trainNumber, LinearLayout.LayoutParams(-1, dp(52)))
        tracker.addView(space(10))
        checkButton = Button(this).apply {
            text = "CHECK LIVE STATUS  →"
            isAllCaps = false
            setOnClickListener { fetchTrainStatus() }
        }
        tracker.addView(checkButton, LinearLayout.LayoutParams(-1, dp(48)))
        trainResult = label("Enter a train number to see live running status, current station and route.", 13, 0xFF486581.toInt())
        trainResult.setPadding(0, dp(10), 0, 0)
        tracker.addView(trainResult)
        content.addView(tracker)
        content.addView(space(16))

        val features = card()
        features.addView(label("YOUR RAILSTAR", 16, 0xFF102A43.toInt(), true))
        listOf("Independent native Android app", "GPS speedometer", "Live train running status", "Station-by-station route when supplied by Loko").forEach {
            features.addView(label("●  $it", 13, 0xFF486581.toInt()).apply { setPadding(0, dp(7), 0, dp(7)) })
        }
        content.addView(features)
        content.addView(space(18))
        content.addView(label("Live data by Loko • Railstar", 11, 0xFF829AB1.toInt()))
        scroll.addView(content)
        page.addView(scroll)
        return page
    }

    private fun bgCard() = android.graphics.drawable.GradientDrawable().apply { setColor(0xFFFFFFFF.toInt()); cornerRadius = dp(12).toFloat(); setStroke(dp(1), 0xFFE5EBE8.toInt()) }

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        setBackground(bgCard())
        elevation = dp(2).toFloat()
    }

    private fun label(text: String, size: Int, color: Int, bold: Boolean = false) =
        TextView(this).apply {
            this.text = text
            textSize = size.toFloat()
            setTextColor(color)
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
            gravity = Gravity.START
        }

    private fun space(height: Int) = View(this).apply {
        layoutParams = LinearLayout.LayoutParams(1, dp(height))
    }

    private fun journeyDateIndia(): String {
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        format.timeZone = TimeZone.getTimeZone("Asia/Kolkata")
        return format.format(Date())
    }

    private fun lokoPost(path: String, payload: JSONObject): JSONObject {
        val connection = (URL("$lokoBase$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 25000
            doOutput = true
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Origin", "https://railstar.vercel.app")
        }
        connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
        val code = connection.responseCode
        val stream = if (code in 200..299) connection.inputStream else connection.errorStream
        val body = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
        connection.disconnect()
        if (body.trim() == "Have a nice day!") throw IllegalStateException("Loko blocked this request. Open the app again later.")
        if (code !in 200..299) throw IllegalStateException("Loko request failed (HTTP $code).")
        return JSONObject(body)
    }

    private fun parseObservationTime(value: String): Long? {
        if (value.isBlank()) return null
        value.toLongOrNull()?.let { raw -> return if (raw < 10_000_000_000L) raw * 1000L else raw }
        val patterns = listOf(
            "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
            "yyyy-MM-dd'T'HH:mm:ssXXX",
            "yyyy-MM-dd'T'HH:mm:ss.SSSXX",
            "yyyy-MM-dd'T'HH:mm:ssXX",
            "yyyy-MM-dd'T'HH:mm:ss.SSSX",
            "yyyy-MM-dd'T'HH:mm:ssX",
            "yyyy-MM-dd HH:mm:ss"
        )
        for (pattern in patterns) {
            try {
                val format = SimpleDateFormat(pattern, Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                    isLenient = false
                }
                format.parse(value)?.time?.let { return it }
            } catch (_: Exception) { }
        }
        return null
    }

    private fun fetchTrainStatus() {
        val number = trainNumber.text.toString().trim()
        if (!number.matches(Regex("\\d{5}"))) {
            trainNumber.error = "Enter a valid 5-digit train number"
            return
        }
        checkButton.isEnabled = false
        checkButton.text = "CHECKING…"
        trainResult.text = "Connecting to Loko live train service…"
        val date = journeyDateIndia()
        Thread {
            var display = "Unable to load train status. Please try again."
            try {
                val liveRoot = lokoPost("/api/v1/train/live/status", JSONObject().put("train_number", number).put("date", date))
                val live = liveRoot.optJSONObject("data") ?: liveRoot
                val scheduleRoot = try {
                    lokoPost("/api/v1/train/schedule", JSONObject().put("train", number))
                } catch (_: Exception) { JSONObject() }
                val schedulePayload = scheduleRoot.opt("data") ?: scheduleRoot.opt("result") ?: scheduleRoot
                val schedule = schedulePayload as? JSONObject ?: scheduleRoot
                val stations = (schedulePayload as? org.json.JSONArray)
                    ?: schedule.optJSONArray("stations")
                    ?: schedule.optJSONArray("route")
                    ?: schedule.optJSONArray("schedule")
                    ?: live.optJSONArray("stations")
                    ?: live.optJSONArray("route")
                val currentValue = live.opt("current_station") ?: live.opt("curStn")
                val currentObject = currentValue as? JSONObject
                val current = currentObject?.optString("name")
                    ?: currentObject?.optString("station_name")
                    ?: currentValue?.toString().orEmpty()
                val nextValue = live.opt("next_station") ?: live.opt("nextStn")
                val nextObject = nextValue as? JSONObject
                val next = nextObject?.optString("name")
                    ?: nextObject?.optString("station_name")
                    ?: nextValue?.toString().orEmpty()
                val previous = live.optString("previous_station", live.optString("previousStation", ""))
                val status = live.optString("running_status", live.optString("status", "Status unavailable"))
                val delayValue = sequenceOf("delay_min", "delay_mins", "delay", "delay_minutes")
                    .map { key -> live.opt(key) }
                    .firstOrNull { value -> value != null && value != JSONObject.NULL && value.toString().isNotBlank() }
                val delayNumber = delayValue?.toString()?.toDoubleOrNull()
                val updated = live.optString("updated_at", live.optString("last_seen_time", live.optString("timestamp", "")))
                val observationTime = parseObservationTime(updated)
                val isFresh = observationTime != null && System.currentTimeMillis() - observationTime in -60_000L..180_000L
                val normalizedStatus = status.lowercase(Locale.ROOT)
                val lines = mutableListOf<String>()
                lines.add("$number • ${schedule.optString("train_name", live.optString("train_name", "Train"))}")
                lines.add(if (normalizedStatus == "running" && isFresh) "Running • Live update" else "Status unverified • Check update time")
                lines.add("${schedule.optString("origin", schedule.optString("from", "Origin"))}  →  ${schedule.optString("destination", schedule.optString("to", "Destination"))}")
                if (previous.isNotBlank()) lines.add("Departed: $previous")
                if (current.isNotBlank()) lines.add("Current / crossing: $current")
                if (next.isNotBlank()) lines.add("Next: $next")
                if (delayNumber != null) lines.add("Delay: ${delayNumber.toInt()} min")
                else lines.add("Delay: Not available")
                if (updated.isNotBlank()) lines.add("Updated: $updated")
                if (!isFresh) lines.add("Position may be outdated; verify the update time.")
                if (stations != null && stations.length() > 0) {
                    lines.add("")
                    lines.add("ROUTE")
                    for (i in 0 until minOf(stations.length(), 18)) {
                        val stop = stations.optJSONObject(i) ?: continue
                        val stationName = stop.optString("station_name", stop.optString("name", "Station"))
                        val stationCode = stop.optString("station_code", stop.optString("code", ""))
                        val arrival = stop.optString("arrival", stop.optString("arrival_time", "—"))
                        val departure = stop.optString("departure", stop.optString("departure_time", "—"))
                        val currentCode = currentObject?.optString("code", currentObject.optString("station_code", ""))?.uppercase(Locale.ROOT).orEmpty()
                        val isCurrent = (currentCode.isNotBlank() && stationCode.equals(currentCode, ignoreCase = true)) ||
                            (current.isNotBlank() && stationName.equals(current, ignoreCase = true))
                        val isPrevious = previous.isNotBlank() && stationName.equals(previous, ignoreCase = true)
                        val isNext = next.isNotBlank() && stationName.equals(next, ignoreCase = true)
                        val marker = when {
                            isCurrent -> "● CURRENT"
                            isNext -> "○ NEXT"
                            isPrevious -> "✓ PASSED"
                            else -> "○"
                        }
                        lines.add("$marker  $stationName ${if (stationCode.isNotBlank()) "($stationCode)" else ""}")
                        lines.add("   Arr $arrival  •  Dep $departure")
                    }
                    if (stations.length() > 18) lines.add("…and ${stations.length() - 18} more stops")
                }
                display = lines.joinToString("\n")
            } catch (error: Exception) {
                display = "Loko connection failed: ${error.message ?: "Please check your internet connection."}"
            }
            mainHandler.post {
                trainResult.text = display
                checkButton.isEnabled = true
                checkButton.text = "CHECK LIVE STATUS"
            }
        }.start()
    }

    private fun requestGps() {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (fine != PackageManager.PERMISSION_GRANTED && coarse != PackageManager.PERMISSION_GRANTED) {
            locationPermissionLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
        } else startGps()
    }

    @Suppress("MissingPermission")
    private fun startGps() {
        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this)
                gpsState.text = "GPS active • Waiting for location fix"
            } else gpsState.text = "Turn on device GPS to show speed"
        } catch (_: Exception) {
            gpsState.text = "Unable to start GPS. Check location settings."
        }
    }

    override fun onLocationChanged(location: Location) {
        val kmh = if (location.hasSpeed()) location.speed * 3.6f else 0f
        speedValue.text = String.format(Locale.getDefault(), "%.0f", kmh)
        gpsState.text = "GPS updated • " + SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
    }

    override fun onResume() {
        super.onResume()
        if (::locationManager.isInitialized) {
            val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (fine || coarse) startGps()
        }
    }

    override fun onPause() {
        if (::locationManager.isInitialized) locationManager.removeUpdates(this)
        super.onPause()
    }
}
