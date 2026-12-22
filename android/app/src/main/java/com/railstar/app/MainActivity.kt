package com.railstar.app

import android.Manifest
import android.app.AlertDialog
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
 * RailEngine credentials remain on the server; this app calls Railstar's secure proxy.
 */
class MainActivity : ComponentActivity(), LocationListener {
    private lateinit var locationManager: LocationManager
    private lateinit var speedValue: TextView
    private lateinit var gpsState: TextView
    private lateinit var trainNumber: EditText
    private lateinit var trainResult: TextView
    private lateinit var checkButton: Button
    private lateinit var shareButton: Button
    private lateinit var shareStatus: TextView
    private lateinit var trackingClient: CrowdTrackingClient
    private var sharingActive = false
    private var trackingAccessToken: String? = null
    private var trackingParticipantId: String? = null
    private var sharingTrainNumber: String? = null
    private var lastObservationAt = 0L
    private val locationRequest = 4102
    private val mainHandler = Handler(Looper.getMainLooper())
    private val locationPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
        if (grants.values.any { it }) startGps()
        else gpsState.text = "Location permission denied • Speedometer unavailable"
    }
    private val apiBase = "https://railstar.vercel.app/api/native/train/"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        locationManager = getSystemService(LOCATION_SERVICE) as LocationManager
        trackingClient = CrowdTrackingClient(this)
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
        tracker.addView(space(12))
        shareStatus = label("Community location sharing is off. Your GPS is not uploaded unless you choose to share.", 12, 0xFF627D98.toInt())
        tracker.addView(shareStatus)
        tracker.addView(space(8))
        shareButton = Button(this).apply {
            text = "SHARE TRAIN LOCATION"
            isAllCaps = false
            setOnClickListener { toggleLocationSharing() }
        }
        tracker.addView(shareButton, LinearLayout.LayoutParams(-1, dp(48)))
        content.addView(tracker)
        content.addView(space(16))

        val features = card()
        features.addView(label("YOUR RAILSTAR", 16, 0xFF102A43.toInt(), true))
        listOf("Independent native Android app", "GPS speedometer", "Live train running status", "Station-by-station route when supplied by RailEngine").forEach {
            features.addView(label("●  $it", 13, 0xFF486581.toInt()).apply { setPadding(0, dp(7), 0, dp(7)) })
        }
        content.addView(features)
        content.addView(space(18))
        content.addView(label("Live data by RailEngine • Railstar secure API", 11, 0xFF829AB1.toInt()))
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

    private fun fetchTrainStatus() {
        val number = trainNumber.text.toString().trim()
        if (!number.matches(Regex("\\d{5}"))) {
            trainNumber.error = "Enter a valid 5-digit train number"
            return
        }
        checkButton.isEnabled = false
        checkButton.text = "CHECKING…"
        trainResult.text = "Connecting securely to Railstar live train service…"
        val date = journeyDateIndia()
        Thread {
            var display = "Unable to load train status. Please try again."
            try {
                val encodedNumber = URLEncoder.encode(number, "UTF-8")
                val encodedDate = URLEncoder.encode(date, "UTF-8")
                val connection = (URL("$apiBase$encodedNumber?date=$encodedDate").openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 15000
                    readTimeout = 25000
                    setRequestProperty("Accept", "application/json")
                }
                val code = connection.responseCode
                val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                val body = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
                connection.disconnect()
                val root = JSONObject(body)
                val train = root.optJSONObject("train")
                if (code !in 200..299 || train == null) {
                    display = root.optString("error").ifBlank { "Live train status is unavailable (HTTP $code)." }
                } else {
                    val live = train.optJSONObject("live") ?: JSONObject()
                    val stations = train.optJSONArray("stations")
                    val currentIndex = train.optInt("current", -1)
                    val status = live.optString("statusText", "Status unavailable")
                    val freshness = live.optString("freshness", "UNKNOWN")
                    val updated = live.optString("updatedAt", "")
                    val lines = mutableListOf<String>()
                    lines.add("${train.optString("number", number)} • ${train.optString("name", "Train")}")
                    lines.add(status + if (freshness.isNotBlank()) " • $freshness" else "")
                    lines.add("${train.optString("from", "Origin")}  →  ${train.optString("to", "Destination")}")
                    val previous = live.optString("previousStation", "")
                    val current = live.optString("currentStation", "")
                    val next = live.optString("nextStation", "")
                    if (previous.isNotBlank()) lines.add("Departed: $previous")
                    if (current.isNotBlank()) lines.add("Current / crossing: $current")
                    if (next.isNotBlank()) lines.add("Next: $next")
                    lines.add("Delay: ${train.optInt("delay", 0)} min")
                    if (updated.isNotBlank()) lines.add("Updated: $updated")
                    if (stations != null && stations.length() > 0) {
                        lines.add("")
                        lines.add("ROUTE")
                        for (i in 0 until minOf(stations.length(), 18)) {
                            val stop = stations.optJSONObject(i) ?: continue
                            val marker = when {
                                i < currentIndex -> "✓"
                                i == currentIndex -> "●"
                                else -> "○"
                            }
                            val stationName = stop.optString("name", "Station")
                            val stationCode = stop.optString("code", "")
                            val arrival = stop.optString("arrival", "—")
                            val departure = stop.optString("departure", "—")
                            lines.add("$marker $stationName ${if (stationCode.isNotBlank()) "($stationCode)" else ""}")
                            lines.add("   Arr $arrival  •  Dep $departure")
                        }
                        if (stations.length() > 18) lines.add("…and ${stations.length() - 18} more stops")
                    }
                    display = lines.joinToString("\n")
                }
            } catch (error: Exception) {
                display = "Connection failed: ${error.message ?: "Please check your internet connection."}"
            }
            mainHandler.post {
                trainResult.text = display
                checkButton.isEnabled = true
                checkButton.text = "CHECK LIVE STATUS"
            }
        }.start()
    }

    private fun toggleLocationSharing() {
        if (sharingActive) {
            stopLocationSharing("Location sharing stopped.")
            return
        }
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (fine != PackageManager.PERMISSION_GRANTED && coarse != PackageManager.PERMISSION_GRANTED) {
            shareStatus.text = "Allow location permission, then tap Share Train Location again."
            requestGps()
            return
        }
        val number = trainNumber.text.toString().trim()
        if (!number.matches(Regex("\\d{5}"))) {
            trainNumber.error = "Enter a valid 5-digit train number first"
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Share train location?")
            .setMessage("Railstar will share this device's GPS location for train $number only while this app stays open. Your location is sent about every 16 seconds. It is used for a community position only when at least two independent participants agree. You can stop sharing anytime.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Share location") { _, _ -> startLocationSharing(number) }
            .show()
    }

    private fun startLocationSharing(number: String) {
        sharingActive = true
        trackingAccessToken = null
        trackingParticipantId = null
        sharingTrainNumber = number
        lastObservationAt = 0L
        shareButton.text = "STOP SHARING LOCATION"
        shareStatus.text = "Starting secure anonymous session…"
        Thread {
            try {
                val session = trackingClient.ensureSession()
                mainHandler.post {
                    if (sharingActive) {
                        trackingAccessToken = session.accessToken
                        trackingParticipantId = session.participantId
                        shareStatus.text = "Sharing is ON for train $number • waiting for an accurate GPS fix"
                    }
                }
            } catch (error: Exception) {
                mainHandler.post {
                    stopLocationSharing("Could not start sharing: ${error.message ?: "Please try again."}")
                }
            }
        }.start()
    }

    private fun stopLocationSharing(message: String = "Location sharing stopped.") {
        sharingActive = false
        trackingAccessToken = null
        trackingParticipantId = null
        sharingTrainNumber = null
        if (::shareButton.isInitialized) shareButton.text = "SHARE TRAIN LOCATION"
        if (::shareStatus.isInitialized) shareStatus.text = message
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

        val token = trackingAccessToken
        val participant = trackingParticipantId
        val number = sharingTrainNumber ?: ""
        val now = System.currentTimeMillis()
        if (sharingActive && token != null && participant != null &&
            number.matches(Regex("\\d{5}")) && location.accuracy > 0f && location.accuracy <= 100f &&
            now - lastObservationAt >= 16000L) {
            lastObservationAt = now
            Thread {
                try {
                    val status = trackingClient.sendObservation(token, number, participant, location)
                    mainHandler.post {
                        if (sharingActive) shareStatus.text = status
                    }
                } catch (error: Exception) {
                    mainHandler.post {
                        if (sharingActive) shareStatus.text = "Sharing issue: ${error.message ?: "Retrying on next GPS update."}"
                    }
                }
            }.start()
        }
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
        if (sharingActive) stopLocationSharing("Sharing stopped because Railstar left the foreground.")
        if (::locationManager.isInitialized) locationManager.removeUpdates(this)
        super.onPause()
    }
}
