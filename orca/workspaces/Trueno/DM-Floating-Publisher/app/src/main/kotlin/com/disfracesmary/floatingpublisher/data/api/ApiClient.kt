package com.disfracesmary.floatingpublisher.data.api

import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Cloudflare bloqueó la petición y devolvió HTML en vez de JSON. */
class CloudflareBlockedException : IOException("Acceso bloqueado por Cloudflare Access")

/**
 * Singleton de Retrofit para la API móvil de Publicador de Ventas.
 * El token Bearer se inyecta por petición desde el repositorio.
 */
object ApiClient {

    const val BASE_URL = "https://manager.disfracesmary.com/"

    private val loggingInterceptor = HttpLoggingInterceptor().apply {
        level = HttpLoggingInterceptor.Level.BODY
    }

    /**
     * Interceptor que detecta respuestas HTML de Cloudflare Access.
     * Cuando CF no tiene configurada una excepción para /api/mobile/[*],
     * devuelve una redirección 302 o una página HTML 403.
     * Retrofit intentaría parsear ese HTML como JSON y tiraría JsonSyntaxException;
     * aquí lanzamos una excepción específica para darle un mensaje útil al usuario.
     */
    private val cloudflareInterceptor = okhttp3.Interceptor { chain ->
        val response = chain.proceed(chain.request())
        val contentType = response.header("Content-Type") ?: ""
        if (contentType.startsWith("text/html")) {
            response.close()
            throw CloudflareBlockedException()
        }
        response
    }

    /** Construye un cliente HTTP con el token del dispositivo en cada petición. */
    fun buildService(token: String): MobileApiService {
        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val request = chain.request().newBuilder()
                    .addHeader("Authorization", "Bearer $token")
                    .addHeader("Accept", "application/json")
                    .build()
                chain.proceed(request)
            }
            .addInterceptor(cloudflareInterceptor)
            .addInterceptor(loggingInterceptor)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build()

        return Retrofit.Builder()
            .baseUrl(BASE_URL)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(MobileApiService::class.java)
    }

    /** Cliente sin token para el endpoint de emparejamiento (no requiere autenticación). */
    fun buildPairService(): MobileApiService {
        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val request = chain.request().newBuilder()
                    .addHeader("Accept", "application/json")
                    .addHeader("Content-Type", "application/json")
                    .build()
                chain.proceed(request)
            }
            .addInterceptor(cloudflareInterceptor)
            .addInterceptor(loggingInterceptor)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .build()

        return Retrofit.Builder()
            .baseUrl(BASE_URL)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(MobileApiService::class.java)
    }
}
