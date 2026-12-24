package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.BorradoresCreadosDto
import mx.nexara.mobile.nativeapp.data.api.CrearBorradoresRequest
import mx.nexara.mobile.nativeapp.data.api.PrenominaFilaDto
import mx.nexara.mobile.nativeapp.data.api.PagoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.PagoSemanaDto
import mx.nexara.mobile.nativeapp.data.api.PagoSemanalApi
import mx.nexara.mobile.nativeapp.data.api.textoMultipart
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/** Nada se encola ni se enseña de la caché: un saldo viejo haría pagar dos veces. */
class PagoSemanalRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: PagoSemanalApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(PagoSemanalApi::class.java)

    suspend fun semana(lunes: String): PagoSemanaDto = withContext(Dispatchers.IO) { api.semana(lunes) }

    suspend fun detalle(lunes: String, userId: Long): PagoDetalleDto =
        withContext(Dispatchers.IO) { api.detalle(lunes, userId) }

    /** El comprobante es foto, imagen o PDF del banco (≤ 10 MB); viaja con su mime real en el campo `comprobante`. */
    suspend fun registrar(lunes: String, userId: Long, centavos: Long, forma: String, fecha: String, comprobante: ComprobanteAdjunto?) =
        withContext(Dispatchers.IO) {
            api.registrar(
                semana = textoMultipart(lunes),
                userId = textoMultipart(userId.toString()),
                monto = textoMultipart(Dinero.formatear(centavos).replace(",", "")),
                forma = textoMultipart(forma),
                fecha = textoMultipart(fecha),
                comprobante = comprobante?.parte("comprobante"),
            )
        }

    suspend fun prenomina(desde: String, hasta: String): List<PrenominaFilaDto> =
        withContext(Dispatchers.IO) { api.prenomina(desde, hasta).rows.orEmpty() }

    suspend fun crearBorradores(desde: String, hasta: String, personas: List<Long>): BorradoresCreadosDto =
        withContext(Dispatchers.IO) { api.crearBorradores(CrearBorradoresRequest(desde, hasta, personas)) }
}
