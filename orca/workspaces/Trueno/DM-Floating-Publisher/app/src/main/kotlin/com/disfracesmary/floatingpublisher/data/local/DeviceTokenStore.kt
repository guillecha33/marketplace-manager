package com.disfracesmary.floatingpublisher.data.local

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * Almacenamiento seguro del token de dispositivo usando EncryptedSharedPreferences
 * (respaldado por Android Keystore). El token nunca aparece en texto plano en disco.
 */
class DeviceTokenStore(context: Context) {

    private val prefs: SharedPreferences by lazy {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        EncryptedSharedPreferences.create(
            context,
            "dm_device_credentials",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    /** true si el dispositivo está vinculado (tiene token guardado). */
    val isPaired: Boolean get() = prefs.getString(KEY_TOKEN, null) != null

    /** Token Bearer para las peticiones a la API. null si no vinculado. */
    val token: String? get() = prefs.getString(KEY_TOKEN, null)

    /** ID del dispositivo registrado en el servidor. */
    val deviceId: String? get() = prefs.getString(KEY_DEVICE_ID, null)

    /** Nombre del dispositivo (ej. "Samsung S26 de Mary"). */
    val deviceName: String? get() = prefs.getString(KEY_DEVICE_NAME, null)

    /** Guarda las credenciales tras un emparejamiento exitoso. */
    fun saveCredentials(token: String, deviceId: String, deviceName: String) {
        prefs.edit()
            .putString(KEY_TOKEN, token)
            .putString(KEY_DEVICE_ID, deviceId)
            .putString(KEY_DEVICE_NAME, deviceName)
            .apply()
    }

    /** Elimina las credenciales (desvincula el dispositivo). */
    fun clearCredentials() {
        prefs.edit()
            .remove(KEY_TOKEN)
            .remove(KEY_DEVICE_ID)
            .remove(KEY_DEVICE_NAME)
            .apply()
    }

    companion object {
        private const val KEY_TOKEN = "device_token"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_DEVICE_NAME = "device_name"
    }
}
