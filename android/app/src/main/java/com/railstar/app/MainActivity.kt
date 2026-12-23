package com.railstar.app

import android.Manifest
import android.content.pm.PackageManager
import android.content.Intent
import android.net.Uri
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Native Railstar Android app. GPS speedometer runs natively.
 * Loko train lookups open the supported browser for direct browser requests.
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
            text = "OPEN LIVE STATUS IN BROWSER  →"
            isAllCaps = false
            setOnClickListener { openTrainStatus() }
        }
        tracker.addView(checkButton, LinearLayout.LayoutParams(-1, dp(48)))
        trainResult = label("Enter a train number. Live train lookups open Railstar in your browser, where Loko supports direct browser requests.", 13, 0xFF486581.toInt())
        trainResult.setPadding(0, dp(10), 0, 0)
        tracker.addView(trainResult)
        content.addView(tracker)
        content.addView(space(16))

        val features = card()
        features.addView(label("YOUR RAILSTAR", 16, 0xFF102A43.toInt(), true))
        listOf("Independent native Android app", "GPS speedometer", "Browser-based Loko train lookup", "Station-by-station route when supplied by Loko").forEach {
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

    private fun openTrainStatus() {
        val number = trainNumber.text.toString().trim()
        if (!number.matches(Regex("\\d{5}"))) {
            trainNumber.error = "Enter a valid 5-digit train number"
            return
        }
        val browserIntent = Intent(Intent.ACTION_VIEW, Uri.parse("https://railstar.vercel.app/"))
        try {
            startActivity(browserIntent)
            trainResult.text = "Railstar opened in your browser. Enter train $number and check its status there."
        } catch (_: Exception) {
            trainResult.text = "No supported browser is available. Install or enable Chrome and try again."
        }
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
