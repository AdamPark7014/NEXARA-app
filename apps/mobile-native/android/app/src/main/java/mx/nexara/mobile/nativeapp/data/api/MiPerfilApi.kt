package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Perfil premium de las apps (20-12-2026): los siete endpoints de `apps/api/src/me/mi-perfil.controller.ts`.
 * Contratos exactos en `uiux-movil-2026-12-19/api-perfil.md`. Todos trabajan solo con la persona de la sesión.
 *
 * Esta API se crea SIN cola sin conexión (`ApiClient.authed(withOffline = false)`): una contraseña, una foto o el cierre de
 * un equipo nunca se encolan ni se contestan con un 202 falso; sin señal, falla y la pantalla ofrece reintentar.
 */
interface MiPerfilApi {
    /** `mes=AAAA-MM`; sin él, el mes de hoy. Mes futuro o mal escrito → 400. */
    @GET("me/resumen-mes")
    suspend fun resumenMes(@Query("mes") mes: String? = null): MiResumenMesDto

    @GET("me/avisos")
    suspend fun avisos(): AvisosPerfilDto

    /** Parcial: solo cambia lo que viene. Idempotente: repetir el mismo parche es seguro. */
    @PATCH("me/avisos")
    suspend fun cambiarAvisos(@Body body: AvisosParcheBody): AvisosPerfilDto

    @GET("me/dispositivos")
    suspend fun dispositivos(): DispositivosDto

    /** Cierra esa sesión. 404 = no es suya o ya no existe; 400 = es la sesión que se está usando. */
    @DELETE("me/dispositivos/{id}")
    suspend fun cerrarDispositivo(@Path("id") id: Long): CierreDispositivoDto

    /** Multipart, campo `foto`, JPG/PNG/WebP de hasta 8 MB (413 si pasa). */
    @Multipart
    @POST("me/foto")
    suspend fun cambiarFoto(@Part foto: MultipartBody.Part): FotoPerfilDto

    /** `{ actual, nueva }`. 400 `CONTRASENA_ACTUAL_INCORRECTA` NO es sesión vencida; 429 `CUENTA_BLOQUEADA`. */
    @POST("me/contrasena")
    suspend fun cambiarContrasena(@Body body: CambiarContrasenaBody): CambioContrasenaDto
}

// ── Mis números del mes ─────────────────────────────────────────────────────

data class MiResumenMesDto(
    val mes: String? = null,
    val desde: String? = null,
    val hasta: String? = null,
    /** El mes todavía corre: las cifras llegan hasta [hastaEfectivo]. */
    val enCurso: Boolean? = null,
    val hastaEfectivo: String? = null,
    /** `false` = la cuenta no se mide en Desempeño: la tarjeta NO se muestra (no son ceros). */
    val seMide: Boolean? = null,
    val horas: MiResumenHorasDto? = null,
    val puntualidad: MiResumenPuntualidadDto? = null,
    val actividades: MiResumenActividadesDto? = null,
    val generadoAt: String? = null,
)

data class MiResumenHorasDto(
    val trabajadas: Double? = null,
    /** Lo mismo en minutos exactos; un servidor anterior no lo manda. */
    val trabajadasMin: Int? = null,
    /** Lo que le tocaba en todo el mes. */
    val plan: Double? = null,
    val planAlDia: Double? = null,
    /** Trabajadas contra [plan] (la barra del mes); `null` sin jornada fija. */
    val pctDelMes: Int? = null,
    val pctAlDia: Int? = null,
)

data class MiResumenPuntualidadDto(
    /** `null` mientras no haya días que medir. */
    val pct: Int? = null,
    val puntuales: Int? = null,
    val esperados: Int? = null,
    val retardos: Int? = null,
)

data class MiResumenActividadesDto(
    val medidas: Int? = null,
    val terminadas: Int? = null,
    val aTiempo: Int? = null,
    val tarde: Int? = null,
    val sinEntregar: Int? = null,
    val pctATiempo: Int? = null,
)

// ── Avisos y No molestar ────────────────────────────────────────────────────

data class AvisosPerfilDto(
    val version: Int? = null,
    val categorias: List<AvisoCategoriaDto>? = null,
    val noMolestar: NoMolestarDto? = null,
    /** Lo que suena siempre, aunque haya silencio (llamadas, alertas de seguridad): la nota al pie. */
    val siempre: List<AvisoSiempreDto>? = null,
    val zonaHoraria: String? = null,
    val actualizadoEl: String? = null,
)

data class AvisoCategoriaDto(
    val clave: String,
    val grupo: String? = null,
    /** Solo viene en la primera categoría de cada grupo. */
    val grupoTitulo: String? = null,
    val titulo: String? = null,
    val descripcion: String? = null,
    val activo: Boolean? = null,
)

data class NoMolestarDto(
    val activo: Boolean? = null,
    val desde: String? = null,
    val hasta: String? = null,
    /** En este momento está en silencio. */
    val ahoraActivo: Boolean? = null,
)

data class AvisoSiempreDto(val clave: String? = null, val titulo: String? = null)

/** `PATCH me/avisos`: parcial. Los nulos no viajan (Moshi no serializa nulos). */
data class AvisosParcheBody(
    val categorias: Map<String, Boolean>? = null,
    val noMolestar: NoMolestarParcheBody? = null,
)

data class NoMolestarParcheBody(
    val activo: Boolean? = null,
    val desde: String? = null,
    val hasta: String? = null,
)

// ── Dispositivos con sesión ─────────────────────────────────────────────────

data class DispositivosDto(val dispositivos: List<DispositivoDto>? = null)

/** Una SESIÓN (no un aparato): si inicia sesión dos veces en el mismo teléfono salen dos filas. */
data class DispositivoDto(
    val id: Long,
    val nombre: String? = null,
    /** Móvil, Tablet o Escritorio. */
    val tipo: String? = null,
    val plataforma: String? = null,
    val esApp: Boolean? = null,
    /** La sesión con la que se está usando esto: no se puede cerrar desde aquí. */
    val actual: Boolean? = null,
    val inicio: String? = null,
    val ultimoUso: String? = null,
    /** Con el último tramo oculto (`189.203.14.*`). */
    val ip: String? = null,
)

data class CierreDispositivoDto(
    val ok: Boolean? = null,
    /** Doble toque: ya estaba cerrada. */
    val yaCerrada: Boolean? = null,
    /** Cuántos avisos (push) de ese equipo se quitaron; `null` = no se pudo, repetir el cierre lo reintenta. */
    val avisosQuitados: Int? = null,
)

// ── Foto y contraseña ───────────────────────────────────────────────────────

data class FotoPerfilDto(val avatarUrl: String? = null)

data class CambiarContrasenaBody(val actual: String, val nueva: String)

data class CambioContrasenaDto(
    val ok: Boolean? = null,
    /** `null` NO es 0: no se pudieron cerrar las otras sesiones (la contraseña sí cambió). */
    val sesionesCerradas: Int? = null,
    /** Si algo del cierre falló: qué pasó y qué hacer. Hay que mostrarlo. */
    val avisoSesiones: String? = null,
)
