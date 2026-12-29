package dev.bota.examples.connect

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONObject

/** One app login. Keep the Bota API key on the server. */
internal class Backend(base: String, private val token: String) {
    private val origin = base.toHttpUrl()
    private val client = OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
        .callTimeout(15, TimeUnit.SECONDS).build()

    init {
        require(origin.isHttps && origin.username.isEmpty() && origin.password.isEmpty() &&
            origin.encodedPath == "/" && origin.query == null && origin.fragment == null)
        require(token.matches(Regex("""\S{32,256}""")) && !token.startsWith("sk_") && !token.startsWith("rk_")
            && !token.startsWith("dtok_") && !token.startsWith("up_"))
    }

    private fun request() = Request.Builder().header("Authorization", "Bearer $token")
        .header("Accept", "application/json").header("Cache-Control", "no-store")

    internal fun lookupRequest(serial: String): Request = request().url(origin.newBuilder()
        .encodedPath("/api/devices").addQueryParameter("serial_number", serial).build()).build()

    internal fun postRequest(path: String, json: String): Request {
        require(path.matches(Regex("/api/devices/dev_[A-Za-z0-9]+/(country-sync|wifi-config/grant)")))
        return request().url(origin.newBuilder().encodedPath(path).build())
            .post(json.toRequestBody("application/json".toMediaType())).build()
    }

    suspend fun lookup(serial: String): JSONObject {
        val result = JSONObject(send(lookupRequest(serial)))
        check(result.opt("state") == "yours")
        return result
    }

    suspend fun post(path: String, json: String): String = send(postRequest(path, json))
    fun cancel() = client.dispatcher.cancelAll()

    private suspend fun send(request: Request): String = suspendCancellableCoroutine { continuation ->
        val call = client.newCall(request)
        continuation.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                continuation.resumeWithException(IOException("App backend unavailable"))
            }

            override fun onResponse(call: Call, response: Response) {
                try {
                    val json = response.use {
                        when (it.code) {
                            401, 403 -> """{"error":{"code":"forbidden"}}"""
                            404 -> """{"error":{"code":"not_found"}}"""
                            else -> {
                                check(it.isSuccessful || it.code == 409)
                                val body = checkNotNull(it.body)
                                check(!body.source().request(65_537))
                                body.string()
                            }
                        }
                    }
                    continuation.resume(json)
                } catch (_: Exception) {
                    continuation.resumeWithException(IOException("App backend unavailable"))
                }
            }
        })
    }
}
