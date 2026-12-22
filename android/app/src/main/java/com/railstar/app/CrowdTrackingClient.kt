package com.railstar.app

import android.content.Context
import android.location.Location
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

/**
 * Opt-in foreground-only community location client.
 * The embedded Supabase publishable key is public by design; never place a service-role key here.
 */
class CrowdTrackingClient(context: Context) {
    data class Session(val accessToken: String, val participantId: String)

    private val prefs = context.getSharedPreferences("railstar_crowd_tracking", Context.MODE_PRIVATE)
    private val baseUrl = "https://aiboorbupwfuwesabotc.supabase.co"
    private val apiKey = BuildConfig.SUPABASE_PUBLISHABLE_KEY

    @Synchronized
    fun ensureSession(): Session {
        val participantId = prefs.getString("participant_id", null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString("participant_id", it).apply()
        }
        val savedAccess = prefs.getString("access_token", null)
        val savedRefresh = prefs.getString("refresh_token", null)
        val expiresAt = prefs.getLong("expires_at", 0L)

        if (!savedAccess.isNullOrBlank() && expiresAt > System.currentTimeMillis() + 60_000L) {
            return Session(savedAccess, participantId)
        }

        val sessionJson = if (!savedRefresh.isNullOrBlank()) {
            try {
                request("/auth/v1/token?grant_type=refresh_token", "POST",
                    JSONObject().put("refresh_token", savedRefresh), null)
            } catch (_: Exception) {
                request("/auth/v1/signup", "POST", JSONObject(), null)
            }
        } else {
            request("/auth/v1/signup", "POST", JSONObject(), null)
        }

        val access = sessionJson.optString("access_token")
        val refresh = sessionJson.optString("refresh_token")
        if (access.isBlank() || refresh.isBlank()) throw IOException("Anonymous sign-in did not return a session.")
        val expiresIn = sessionJson.optLong("expires_in", 3600L)
        prefs.edit()
            .putString("access_token", access)
            .putString("refresh_token", refresh)
            .putLong("expires_at", System.currentTimeMillis() + expiresIn * 1000L)
            .apply()
        return Session(access, participantId)
    }

    fun sendObservation(
        accessToken: String,
        trainNumber: String,
        participantId: String,
        location: Location
    ): String {
        val observedAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date(location.time))
        val body = JSONObject()
            .put("trainNumber", trainNumber)
            .put("participantId", participantId)
            .put("latitude", location.latitude)
            .put("longitude", location.longitude)
            .put("accuracyM", location.accuracy.toDouble())
            .put("observedAt", observedAt)
        if (location.hasSpeed()) body.put("speedMps", location.speed.toDouble())
        if (location.hasBearing()) body.put("headingDeg", location.bearing.toDouble())

        val response = request("/functions/v1/railstar-track", "POST", body, accessToken)
        return when {
            response.optBoolean("aggregateUpdated") -> "Location shared • community position updated"
            response.optBoolean("accepted") -> "Location shared • waiting for another participant"
            else -> "Location submission received"
        }
    }

    private fun request(path: String, method: String, body: JSONObject, bearer: String?): JSONObject {
        val connection = (URL(baseUrl + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 15000
            readTimeout = 20000
            setRequestProperty("apikey", apiKey)
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Accept", "application/json")
            if (!bearer.isNullOrBlank()) setRequestProperty("Authorization", "Bearer $bearer")
            doOutput = true
        }
        try {
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            if (code !in 200..299) throw IOException("Tracking service returned HTTP $code: $text")
            return JSONObject(text)
        } finally {
            connection.disconnect()
        }
    }
}
