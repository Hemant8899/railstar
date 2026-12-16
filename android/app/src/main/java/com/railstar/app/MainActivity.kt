package com.railstar.app

import android.Manifest
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Native Railstar Android app. No WebView and no website redirect.
 * Provider API credentials must stay on a trusted server, never inside this APK.
 */
class MainActivity : ComponentActivity(), LocationListener {
    private lateinit var locationManager: LocationManager
    private lateinit var speedValue: TextView
    private lateinit var gpsState: TextView
    private lateinit var trainNumber: EditText
    private lateinit var trainResult: TextView
    private val locationRequest = 4102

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
            setBackgroundColor(0xFFF4F7FB.toInt())
        }
        val scroll = ScrollView(this)
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        content.addView(label("RAILSTAR", 28, 0xFF102A43.toInt(), true))
        content.addView(label("Indian Railways • Live journey companion", 13, 0xFF627D98.toInt()))
        content.addView(space(20))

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
        tracker.addView(label("TRAIN RUNNING STATUS", 16, 0xFF102A43.toInt(), true))
        tracker.addView(space(8))
        trainNumber = EditText(this).apply {
            hint = "Enter 5-digit train number"
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
            textSize = 16f
            setSingleLine(true)
            setPadding(dp(12), dp(12), dp(12), dp(12))
            setBackgroundColor(0xFFF4F7FB.toInt())
        }
        tracker.addView(trainNumber, LinearLayout.LayoutParams(-1, dp(52)))
        tracker.addView(space(10))
        tracker.addView(Button(this).apply {
            text = "CHECK TRAIN"
            isAllCaps = false
            setOnClickListener { showTrainConnectionState() }
        }, LinearLayout.LayoutParams(-1, dp(48)))
        trainResult = label("Secure live train API connection is the next integration step. This app does not open a website.", 12, 0xFF627D98.toInt())
        tracker.addView(space(8))
        tracker.addView(trainResult)
        content.addView(tracker)
        content.addView(space(16))

        val features = card()
        features.addView(label("YOUR RAILSTAR", 16, 0xFF102A43.toInt(), true))
        listOf("Native Android dashboard", "GPS speedometer", "Train search screen", "Station timetable and saved trains — next integration step").forEach {
            features.addView(label("●  $it", 13, 0xFF486581.toInt()).apply { setPadding(0, dp(7), 0, dp(7)) })
        }
        content.addView(features)
        content.addView(space(18))
        content.addView(label("Railstar • Independent Android app", 11, 0xFF829AB1.toInt()))
        scroll.addView(content)
        page.addView(scroll)
        return page
    }

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        setBackgroundColor(0xFFFFFFFF.toInt())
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

    private fun showTrainConnectionState() {
        val number = trainNumber.text.toString().trim()
        if (!number.matches(Regex("\\d{5}"))) {
            trainNumber.error = "Enter a valid 5-digit train number"
            return
        }
        trainResult.text = "Train $number selected. Secure live RailEngine connection is not yet enabled in this native build."
        Toast.makeText(this, "Native train screen ready; live API integration is pending.", Toast.LENGTH_LONG).show()
    }

    private fun requestGps() {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (fine != PackageManager.PERMISSION_GRANTED && coarse != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), locationRequest)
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

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == locationRequest) {
            if (grantResults.any { it == PackageManager.PERMISSION_GRANTED }) startGps()
            else gpsState.text = "Location permission denied • Speedometer unavailable"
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
        if (::locationManager.isInitialized) locationManager.removeUpdates(this)
        super.onPause()
    }
}
