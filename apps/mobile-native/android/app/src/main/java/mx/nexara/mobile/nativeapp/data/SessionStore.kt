package mx.nexara.mobile.nativeapp.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import android.util.Log
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

data class SessionUser(
    val id: Long,
    val nombre: String,
    val email: String,
    val role: String,
    val department: String,
    val token: String,
    val permissions: List<String> = emptyList(),
    val isSuperAdmin: Boolean = false,
    val isClient: Boolean = false,
    val isBranchUser: Boolean = false,
    val clientId: Long? = null,
    val branchId: Long? = null,
    val avatarUrl: String? = null,
    val roleKey: String? = null,
    val orgRoleKey: String? = null,
    val companyId: Long? = null,
    val expiresAt: String? = null,
    /** Claves de módulo Android desde GET /me/navigation (null = reglas locales). */
    val navModuleKeys: List<String>? = null,
    /** Paneles hub desde /me/navigation (erp, ops, crm, integra, …). */
    val navPanels: List<String>? = null,
    /** Paths url-matrix para matching por webPath. */
    val navPaths: List<String>? = null,
    /** Lo que dirección o RH le quitó a esta persona: gana sobre lo que su puesto enseña. */
    val navQuitados: List<String>? = null,
    /** No supervisa a nadie: el módulo de Supervisión se llama «Mi plan». */
    val navSoloMiPlan: Boolean = false,
)

data class QuickProfile(
    val id: Long,
    val nombre: String,
    val email: String,
    val role: String,
)

/**
 * Contador que sube cada vez que la sesión guardada cambia.
 *
 * Existe porque la sesión se enriquece **después** del login: `auth/login`
 * devuelve identidad y token, y sólo entonces se piden `company/mine` y
 * `me/navigation` para saber qué módulos tiene la persona. Las pantallas que
 * leían la sesión con un `remember { }` sin clave se quedaban con la versión
 * de antes del enriquecimiento hasta que el proceso moría.
 *
 * Lo que se veía: quien entraba por primera vez tenía el menú de «Más»
 * recortado a los cuatro módulos que tiene todo el personal —sin Cotizaciones,
 * Proyectos, Almacén ni KPIs— y sólo aparecían al cerrar y reabrir la app.
 */
object SessionRevision {
    private val _valor = MutableStateFlow(0)
    val valor: StateFlow<Int> = _valor.asStateFlow()

    internal fun subir() {
        _valor.update { it + 1 }
    }
}

class SessionStore(context: Context) {
    private val prefs: SharedPreferences = openPrefs(context.applicationContext)

    fun load(): SessionUser? {
        val token = prefs.getString("token", null) ?: return null
        val id = prefs.getLong("id", 0L)
        val email = prefs.getString("email", null) ?: return null
        val nombre = prefs.getString("nombre", "") ?: ""
        val role = prefs.getString("role", "") ?: ""
        val department = prefs.getString("department", "") ?: ""
        val perms = prefs.getString("permissions_csv", "")?.split(",")?.map { it.trim() }?.filter { it.isNotBlank() } ?: emptyList()
        val isSuperAdmin = prefs.getBoolean("is_super_admin", false)
        val isClient = prefs.getBoolean("is_client", false)
        val isBranchUser = prefs.getBoolean("is_branch_user", false)
        val clientId = prefs.getLong("client_id", 0L).takeIf { it > 0L }
        val branchId = prefs.getLong("branch_id", 0L).takeIf { it > 0L }
        val companyId = prefs.getLong("company_id", 0L).takeIf { it > 0L }
        val navKeys = prefs.getString("nav_module_keys_csv", null)
            ?.split(",")
            ?.map { it.trim() }
            ?.filter { it.isNotBlank() }
        val navPanels = prefs.getString("nav_panels_csv", null)
            ?.split(",")
            ?.map { it.trim() }
            ?.filter { it.isNotBlank() }
        val navPaths = prefs.getString("nav_paths_csv", null)
            ?.split("\n")
            ?.map { it.trim() }
            ?.filter { it.isNotBlank() }
        val navQuitados = prefs.getString("nav_quitados_csv", null)
            ?.split(",")
            ?.map { it.trim() }
            ?.filter { it.isNotBlank() }
        return SessionUser(
            id = id,
            nombre = nombre,
            email = email,
            role = role,
            department = department,
            token = token,
            permissions = perms,
            isSuperAdmin = isSuperAdmin,
            isClient = isClient,
            isBranchUser = isBranchUser,
            clientId = clientId,
            branchId = branchId,
            avatarUrl = prefs.getString("avatar_url", null),
            roleKey = prefs.getString("role_key", null),
            orgRoleKey = prefs.getString("org_role_key", null),
            companyId = companyId,
            expiresAt = prefs.getString("expires_at", null),
            navModuleKeys = navKeys,
            navPanels = navPanels,
            navPaths = navPaths,
            navQuitados = navQuitados,
            navSoloMiPlan = prefs.getBoolean("nav_solo_mi_plan", false),
        )
    }

    fun save(user: SessionUser) {
        prefs.edit()
            .putLong("id", user.id)
            .putString("nombre", user.nombre)
            .putString("email", user.email)
            .putString("role", user.role)
            .putString("department", user.department)
            .putString("token", user.token)
            .putString("permissions_csv", user.permissions.joinToString(","))
            .putBoolean("is_super_admin", user.isSuperAdmin)
            .putBoolean("is_client", user.isClient)
            .putBoolean("is_branch_user", user.isBranchUser)
            .putLong("client_id", user.clientId ?: 0L)
            .putLong("branch_id", user.branchId ?: 0L)
            .putString("avatar_url", user.avatarUrl)
            .putString("role_key", user.roleKey)
            .putString("org_role_key", user.orgRoleKey)
            .putLong("company_id", user.companyId ?: 0L)
            .putString("expires_at", user.expiresAt)
            .putString("nav_module_keys_csv", user.navModuleKeys?.joinToString(","))
            .putString("nav_panels_csv", user.navPanels?.joinToString(","))
            .putString("nav_paths_csv", user.navPaths?.joinToString("\n"))
            .putString("nav_quitados_csv", user.navQuitados?.joinToString(","))
            .putBoolean("nav_solo_mi_plan", user.navSoloMiPlan)
            .apply()

        SessionRevision.subir()
        saveQuickProfile(user)
    }

    fun loadQuickProfiles(): List<QuickProfile> {
        val raw = prefs.getString("quick_profiles_csv", "")?.trim().orEmpty()
        if (raw.isBlank()) return emptyList()

        return raw
            .split("||")
            .mapNotNull { item ->
                val parts = item.split("|", limit = 4)
                if (parts.size < 4) return@mapNotNull null
                val id = parts[0].toLongOrNull() ?: return@mapNotNull null
                QuickProfile(
                    id = id,
                    nombre = parts[1],
                    email = parts[2],
                    role = parts[3],
                )
            }
    }

    private fun saveQuickProfile(user: SessionUser) {
        val current = loadQuickProfiles().toMutableList()
        current.removeAll { it.email.equals(user.email, ignoreCase = true) }
        current.add(
            0,
            QuickProfile(
                id = user.id,
                nombre = user.nombre,
                email = user.email,
                role = user.role,
            ),
        )

        val encoded = current
            .take(5)
            .joinToString("||") {
                listOf(it.id.toString(), it.nombre, it.email, it.role)
                    .joinToString("|") { part ->
                        part.replace("|", " ").replace("||", " ")
                    }
            }

        prefs.edit().putString("quick_profiles_csv", encoded).apply()
    }

    fun clear() {
        prefs.edit()
            .remove("id")
            .remove("nombre")
            .remove("email")
            .remove("role")
            .remove("department")
            .remove("token")
            .remove("permissions_csv")
            .remove("is_super_admin")
            .remove("is_client")
            .remove("is_branch_user")
            .remove("client_id")
            .remove("branch_id")
            .remove("avatar_url")
            .remove("role_key")
            .remove("org_role_key")
            .remove("company_id")
            .remove("expires_at")
            .remove("nav_module_keys_csv")
            .remove("nav_panels_csv")
            .remove("nav_paths_csv")
            .remove("nav_quitados_csv")
            .apply()

        SessionRevision.subir()
    }

    companion object {
        /**
         * Prefs cifradas ya abiertas en este proceso. Solo se cachea el éxito: si
         * una apertura cae al respaldo, la siguiente vuelve a intentar el Keystore.
         * Así un fallo puntual en una de las muchas `SessionStore(context)` no deja
         * a media app leyendo un fichero vacío (= «sesión cerrada» sin que nadie
         * la cerrara).
         */
        @Volatile
        private var encryptedPrefs: SharedPreferences? = null

        /**
         * Encrypted prefs when Keystore works; plain MODE_PRIVATE fallback so a
         * broken Keystore never crashes login (Play/device-specific Keystore bugs).
         *
         * El Keystore a veces falla de forma transitoria (arranque en frío, otro
         * hilo creando la MasterKey): se reintenta una vez antes de caer al
         * respaldo, que para una sesión ya guardada equivale a borrarla. El
         * formato y los nombres de fichero no cambian.
         */
        private fun openPrefs(context: Context): SharedPreferences {
            encryptedPrefs?.let { return it }
            synchronized(this) {
                encryptedPrefs?.let { return it }
                repeat(2) { attempt ->
                    try {
                        val masterKey = MasterKey.Builder(context)
                            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                            .build()
                        val prefs = EncryptedSharedPreferences.create(
                            context,
                            "nexara_session",
                            masterKey,
                            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
                        )
                        encryptedPrefs = prefs
                        return prefs
                    } catch (e: Exception) {
                        Log.w(
                            "SessionStore",
                            "EncryptedSharedPreferences intento ${attempt + 1} falló: ${e.javaClass.simpleName}",
                        )
                        if (attempt == 0) {
                            try {
                                Thread.sleep(60L)
                            } catch (_: InterruptedException) {
                                Thread.currentThread().interrupt()
                            }
                        }
                    }
                }
                return context.getSharedPreferences("nexara_session_fallback", Context.MODE_PRIVATE)
            }
        }
    }
}
