package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AjusteSemanaRequest
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CierreSemanaDto
import mx.nexara.mobile.nativeapp.data.api.ControlSemanaDto
import mx.nexara.mobile.nativeapp.data.api.ControlSemanalApi
import mx.nexara.mobile.nativeapp.data.api.DescuentoSemanaRequest
import mx.nexara.mobile.nativeapp.data.api.NotaSemanaRequest
import mx.nexara.mobile.nativeapp.data.api.PersonaSemanaRequest
import mx.nexara.mobile.nativeapp.data.api.ReabrirSemanaRequest
import mx.nexara.mobile.nativeapp.data.api.ReaperturaSemanaDto
import mx.nexara.mobile.nativeapp.data.api.SemanaRequest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/** Días, descuentos, ajustes y cierre de la semana de nómina. Mueve dinero: nada se encola ni sale de la caché. */
class ControlSemanaRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ControlSemanalApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(ControlSemanalApi::class.java)

    suspend fun semana(lunes: String): ControlSemanaDto = withContext(Dispatchers.IO) { api.semana(lunes) }

    /** [lugar] nulo = automático. */
    suspend fun cambiarDia(lunes: String, userId: Long, fecha: String, lugar: String?) = withContext(Dispatchers.IO) {
        val cuerpo = JSONObject()
            .put("semana", lunes)
            .put("userId", userId)
            .put("fecha", fecha)
            .put("lugar", lugar ?: JSONObject.NULL)
        api.dia(cuerpo.toString().toRequestBody("application/json".toMediaType())).close()
    }

    suspend fun guardarNota(lunes: String, userId: Long, nota: String) =
        withContext(Dispatchers.IO) { api.nota(NotaSemanaRequest(lunes, userId, nota)).close() }

    suspend fun agregarDescuento(lunes: String, userId: Long, concepto: String, centavos: Long) =
        withContext(Dispatchers.IO) { api.descuento(DescuentoSemanaRequest(lunes, userId, concepto, centavos / 100.0)).close() }

    suspend fun quitarDescuento(id: String) = withContext(Dispatchers.IO) { api.quitarDescuento(id).close() }

    suspend fun aceptarSugeridos(lunes: String, userId: Long) =
        withContext(Dispatchers.IO) { api.aceptarSugeridos(PersonaSemanaRequest(lunes, userId)).close() }

    /** [centavos] negativo = le resta. */
    suspend fun ajustarPago(lunes: String, userId: Long, centavos: Long, motivo: String) =
        withContext(Dispatchers.IO) { api.ajustar(AjusteSemanaRequest(lunes, userId, centavos / 100.0, motivo)).close() }

    suspend fun cerrar(lunes: String): CierreSemanaDto = withContext(Dispatchers.IO) { api.cerrar(SemanaRequest(lunes)) }

    suspend fun reabrir(lunes: String, motivo: String): ReaperturaSemanaDto =
        withContext(Dispatchers.IO) { api.reabrir(ReabrirSemanaRequest(lunes, motivo)) }
}
