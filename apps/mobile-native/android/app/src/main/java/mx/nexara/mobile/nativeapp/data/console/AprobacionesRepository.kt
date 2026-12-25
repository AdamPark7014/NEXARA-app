package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.AprobacionesApi
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.DecisionRequestDto
import mx.nexara.mobile.nativeapp.data.api.DecisionRespuestaDto
import mx.nexara.mobile.nativeapp.data.api.DecisionesDto
import mx.nexara.mobile.nativeapp.data.api.NoCumplidasPorReprogramarDto
import mx.nexara.mobile.nativeapp.data.api.ReprogramarLoteRequest
import mx.nexara.mobile.nativeapp.data.api.ReprogramarLoteRespuestaDto
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.DecisionesRules
import retrofit2.HttpException

/**
 * Aprobaciones (workflow) de Core.
 *
 * Es el único módulo de «Más» que **escribe** desde el teléfono, y a propósito:
 * lo que se decide aquí no es capturar un dato, es desbloquear a alguien. Todo
 * lo demás del flujo —definir los pasos, elegir aprobadores— sigue en la
 * computadora.
 *
 * No hay cola offline: una decisión que sale tarde puede llegar cuando otro ya
 * decidió, y guardarla para «cuando vuelva la señal» haría creer que está
 * firmada cuando no lo está. Sin red, falla y se ve que falló.
 */
class AprobacionesRepository internal constructor(private val api: AprobacionesApi) {

    constructor(context: Context) : this(construir(context))

    /**
     * Lo que espera tu firma.
     *
     * Sin paginar ni filtrar contra el servidor: una bandeja de aprobaciones
     * que no cabe en memoria es una empresa con un problema mayor que el de
     * esta pantalla. El orden y las cifras los pone [AprobacionesRules].
     */
    suspend fun pendientes(): List<AprobacionPendienteDto> =
        withContext(Dispatchers.IO) { api.pendientes() }

    /**
     * Aprobar o rechazar.
     *
     * El motivo se manda solo si trae algo: el servidor lo normaliza a `null`
     * de todas formas, y una cadena vacía ensucia el historial del flujo y la
     * notificación que le llega al solicitante.
     */
    suspend fun decidir(
        aprobacionId: Long,
        aprobar: Boolean,
        motivo: String? = null,
    ): DecisionRespuestaDto = withContext(Dispatchers.IO) {
        // «Tus aprobaciones» (Perfil) ya no se anota aquí: el servidor cuenta lo decidido (`GET workflow/mi-firma`, también lo hecho en la web).
        api.decidir(
            aprobacionId,
            DecisionRequestDto(
                decision = if (aprobar) DECISION_APROBAR else DECISION_RECHAZAR,
                comments = motivo?.trim()?.takeIf { it.isNotEmpty() },
            ),
        )
    }

    /**
     * «Lo que me toca decidir» (`GET me/decisiones`). `null` = sin grupos y sin error: la API aún no trae la ruta (404) o esta
     * persona no decide nada (403). Cualquier otro fallo se lanza, para que la bandeja lo enseñe con su Reintentar.
     */
    suspend fun decisiones(): DecisionesDto? = withContext(Dispatchers.IO) {
        try {
            api.decisiones()
        } catch (e: HttpException) {
            if (DecisionesRules.sinDecisiones(e.code())) null else throw e
        }
    }

    /** «No cumplidas por reprogramar». `null` = la API aún no trae la ruta (404) o no aplica (403): sin sección y sin error. */
    suspend fun noCumplidas(): NoCumplidasPorReprogramarDto? = withContext(Dispatchers.IO) {
        try {
            api.noCumplidasPorReprogramar()
        } catch (e: HttpException) {
            if (e.code() == 404 || e.code() == 403) null else throw e
        }
    }

    /** Reprograma las elegidas con un motivo; la respuesta dice cuáles no se pudieron y por qué. */
    suspend fun reprogramarNoCumplidas(ids: List<Long>, motivo: String): ReprogramarLoteRespuestaDto =
        withContext(Dispatchers.IO) { api.reprogramarNoCumplidasEnLote(ReprogramarLoteRequest(ids, motivo.trim())) }

    /** Solo el número, para las cifras del módulo y del Inicio; `null` si no se pudo leer. Las firmas solo se piden a una API que no las junta. */
    suspend fun cuantasEsperan(): Int? {
        val dto = runCatching { decisiones() }.getOrNull()
        val firmas = if (DecisionesRules.cubreFirmas(dto)) null else runCatching { pendientes().size }.getOrNull()
        return DecisionesRules.cuenta(dto, firmas)
    }

    /**
     * Aprobar o rechazar un elemento de «Lo que me toca decidir» con la ruta de siempre de su módulo (`DecisionesRules.peticion`).
     * Sin cola offline, por la misma razón que [decidir]: sin red falla a la vista. Si el servidor dice que no (ya lo decidió otro,
     * el tope, un permiso), lanza `HttpException` con su mensaje.
     */
    suspend fun decidirElemento(
        elemento: DecisionesRules.Elemento,
        aprobar: Boolean,
        motivo: String? = null,
    ): String? {
        val peticion = DecisionesRules.peticion(elemento, aprobar, motivo)
            ?: throw IllegalArgumentException("Esto se decide abriéndolo.")
        return withContext(Dispatchers.IO) {
            val respuesta = if (peticion.metodo == "PATCH") {
                api.decidirConPatch(peticion.ruta, peticion.cuerpo)
            } else {
                api.decidirConPost(peticion.ruta, peticion.cuerpo)
            }
            DecisionesRules.avisoDelServidor(respuesta.use { it.string() })
        }
    }

    private companion object {
        fun construir(context: Context): AprobacionesApi {
            val authRepo = AuthRepository(context)
            return ApiClient.authed(
                tokenProvider = { authRepo.token() },
                companyIdProvider = { authRepo.companyId() },
            ).create(AprobacionesApi::class.java)
        }

        /** Los dos únicos valores que acepta el controlador. */
        const val DECISION_APROBAR = "APPROVED"
        const val DECISION_RECHAZAR = "REJECTED"
    }
}
