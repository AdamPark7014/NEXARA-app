package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.GET

/**
 * Usuarios en el teléfono, solo de consulta (Adam, 13-12-2026: «haz lo que me recomiendas»). Espejo de lo que lee
 * `/erp/users`: `GET users` (`users.controller.ts` → `findAllVisibleIam`), que ya trae puesto, área, último acceso,
 * bloqueo y riesgo. Altas, cambios y bloqueos siguen en la computadora: aquí no hay escritura.
 *
 * Todo anulable: un campo que el servidor deje de mandar no tumba la pantalla.
 */
interface UsuariosApi {
    @GET("users")
    suspend fun usuarios(): List<UsuarioCuentaDto>
}

data class UsuarioRefDto(
    val id: Long? = null,
    val nombre: String? = null,
)

data class UsuarioCuentaDto(
    val id: Long,
    val nombre: String? = null,
    val email: String? = null,
    /** Para «Llamar» (tanda 2 de «funciones que faltan»); `null` si no tiene. */
    val telefono: String? = null,
    val isActive: Boolean? = null,
    val employeeNumber: String? = null,
    val role: UsuarioRefDto? = null,
    /** Cómo se le dice a su puesto («Encargado de proyectos»); el rol es el permiso. */
    val puesto: String? = null,
    val department: UsuarioRefDto? = null,
    val manager: UsuarioRefDto? = null,
    val lastLoginAt: String? = null,
    val lastLoginDevice: String? = null,
    val lockedUntil: String? = null,
    val mfaEnabled: Boolean? = null,
    /** `low` · `medium` · `high`, calculado por la API. */
    val riskLevel: String? = null,
    val activeSessions: Int? = null,
    val avatarUrl: String? = null,
)
