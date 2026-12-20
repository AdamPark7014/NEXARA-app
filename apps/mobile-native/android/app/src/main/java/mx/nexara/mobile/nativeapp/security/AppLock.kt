package mx.nexara.mobile.nativeapp.security

import android.content.Context
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * Bloqueo de app con biometría / PIN del dispositivo.
 * Enterprise: protege sesión de campo en dispositivos compartidos.
 */
object AppLock {
    private const val PREFS = "nexara_security"
    private const val KEY_ENABLED = "app_lock_enabled"
    private const val KEY_TIMEOUT = "app_lock_timeout_ms"
    private const val KEY_LAST_BACKGROUND = "app_lock_last_background"
    private const val KEY_OFFERED = "app_lock_biometric_offered"

    enum class Timeout(val label: String, val millis: Long) {
        IMMEDIATE("Al salir", 0L),
        ONE_MIN("1 min", 60_000L),
        FIVE_MIN("5 min", 5 * 60_000L),
        FIFTEEN_MIN("15 min", 15 * 60_000L),
        THIRTY_MIN("30 min", 30 * 60_000L),
        ;

        companion object {
            fun fromMillis(value: Long): Timeout =
                entries.firstOrNull { it.millis == value } ?: FIVE_MIN
        }
    }

    fun isEnabled(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_ENABLED, true)
    }

    fun setEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ENABLED, enabled)
            .apply()
    }

    fun getTimeout(context: Context): Timeout {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val millis = prefs.getLong(KEY_TIMEOUT, Timeout.FIVE_MIN.millis)
        return Timeout.fromMillis(millis)
    }

    fun setTimeout(context: Context, timeout: Timeout) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_TIMEOUT, timeout.millis)
            .apply()
    }

    fun shouldLock(context: Context): Boolean =
        isEnabled(context) && canAuthenticate(context)

    fun canAuthenticate(context: Context): Boolean {
        val mgr = BiometricManager.from(context)
        val flags = BiometricManager.Authenticators.BIOMETRIC_WEAK or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        return mgr.canAuthenticate(flags) == BiometricManager.BIOMETRIC_SUCCESS
    }

    /** Huella o rostro dados de alta (un PIN solo no cuenta): es lo que decide si se enseña «Activa huella o rostro». */
    fun hasBiometrics(context: Context): Boolean =
        BiometricManager.from(context).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) ==
            BiometricManager.BIOMETRIC_SUCCESS

    /** El teléfono tiene PIN, patrón o contraseña: se puede ofrecer «Usar código del teléfono». */
    fun hasDeviceCredential(context: Context): Boolean =
        BiometricManager.from(context).canAuthenticate(BiometricManager.Authenticators.DEVICE_CREDENTIAL) ==
            BiometricManager.BIOMETRIC_SUCCESS

    /** La persona ya tocó el interruptor de «Bloqueo de app» (o eligió en «Activa huella o rostro»): hay una elección guardada. */
    fun hasExplicitChoice(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).contains(KEY_ENABLED)

    /** «Activa huella o rostro» ya se enseñó en este teléfono. */
    fun wasBiometricOffered(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_OFFERED, false)

    fun markBiometricOffered(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_OFFERED, true)
            .apply()
    }

    fun recordBackground(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_LAST_BACKGROUND, System.currentTimeMillis())
            .apply()
    }

    fun clearBackground(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_LAST_BACKGROUND)
            .apply()
    }

    fun shouldLockAfterBackground(context: Context): Boolean {
        if (!shouldLock(context)) return false
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val lastBg = prefs.getLong(KEY_LAST_BACKGROUND, 0L)
        if (lastBg == 0L) return false
        val elapsed = System.currentTimeMillis() - lastBg
        return elapsed >= getTimeout(context).millis
    }

    /**
     * Los métodos que acepta el aviso del sistema. [soloCodigo] («Usar código del teléfono») pide directo el PIN, patrón o
     * contraseña; Android solo lo permite sin biometría desde la versión 11 (API 30): antes, el aviso de siempre.
     */
    internal fun autenticadores(soloCodigo: Boolean, sdk: Int): Int =
        if (soloCodigo && sdk >= android.os.Build.VERSION_CODES.R) {
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        } else {
            BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        }

    suspend fun authenticate(
        activity: FragmentActivity,
        title: String = "Desbloquear NEXARA",
        subtitle: String = "Confirma tu identidad para continuar",
        soloCodigo: Boolean = false,
    ): Boolean = suspendCancellableCoroutine { cont ->
        val executor = ContextCompat.getMainExecutor(activity)
        val prompt = BiometricPrompt(
            activity,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    if (cont.isActive) cont.resume(true)
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (cont.isActive) cont.resume(false)
                }

                override fun onAuthenticationFailed() {
                    // Keep waiting for another attempt / cancel
                }
            },
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(autenticadores(soloCodigo, android.os.Build.VERSION.SDK_INT))
            .build()
        cont.invokeOnCancellation { prompt.cancelAuthentication() }
        prompt.authenticate(info)
    }
}
