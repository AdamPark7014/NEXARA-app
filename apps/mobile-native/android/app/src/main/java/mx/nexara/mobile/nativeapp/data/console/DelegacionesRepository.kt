package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CandidatoDelegacionDto
import mx.nexara.mobile.nativeapp.data.api.CrearDelegacionBody
import mx.nexara.mobile.nativeapp.data.api.DelegacionDto
import mx.nexara.mobile.nativeapp.data.api.DelegacionesApi
import mx.nexara.mobile.nativeapp.data.api.MisDelegacionesDto
import mx.nexara.mobile.nativeapp.ui.console.screens.DelegacionesRules

/**
 * «Cuando no esté» (API v2): ceder las aprobaciones del flujo a otra persona entre dos días.
 *
 * **Sin cola sin conexión y sin reglas propias.** Crear o cancelar una delegación cambia quién puede decidir dinero de la empresa: encolarlo
 * «para cuando vuelva la señal» haría creer que alguien ya cubre cuando no es así. Las reglas (traslapes, 90 días, quién puede aprobar) son del
 * servidor y sus mensajes viajan tal cual hasta la pantalla (`toUserMessage`).
 *
 * El selector de persona es `GET workflow/delegaciones/candidatos`: solo quien el servidor dejaría decidir aprobaciones, así que nadie elegido
 * da 422 por falta de permiso (el servidor sigue siendo quien decide).
 */
class DelegacionesRepository internal constructor(
    private val api: DelegacionesApi,
) {
    constructor(context: Context) : this(
        api = autenticada(context).create(DelegacionesApi::class.java),
    )

    /** `GET workflow/delegaciones/mias`; [historial] suma lo vencido y cancelado de los últimos 90 días. */
    suspend fun mias(historial: Boolean = false): MisDelegacionesDto =
        withContext(Dispatchers.IO) { api.mias(if (historial) 1 else null) }

    suspend fun crear(delegadoId: Long, desde: String, hasta: String, motivo: String): DelegacionDto =
        withContext(Dispatchers.IO) { api.crear(CrearDelegacionBody(delegadoId, desde, hasta, motivo.trim())) }

    suspend fun cancelar(id: Long): DelegacionDto = withContext(Dispatchers.IO) { api.cancelar(id) }

    /** A quién se le puede delegar (el servidor ya dejó fuera a quien pregunta y a quien no puede aprobar); [consulta] filtra por nombre, sin acentos ni mayúsculas. */
    suspend fun personas(consulta: String? = null): List<CandidatoDelegacionDto> =
        withContext(Dispatchers.IO) { DelegacionesRules.filtrar(api.candidatos(), consulta) }

    private companion object {
        fun autenticada(context: Context): retrofit2.Retrofit {
            val auth = AuthRepository(context)
            return ApiClient.authed(
                tokenProvider = { auth.token() },
                companyIdProvider = { auth.companyId() },
                withOffline = false,
            )
        }
    }
}
