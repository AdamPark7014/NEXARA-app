package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AnularReciboBody
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.PagosPeriodoApi
import mx.nexara.mobile.nativeapp.data.api.textoMultipart
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.console.pagos.PagoPeriodoRules
import mx.nexara.mobile.nativeapp.ui.console.pagos.Periodo

/** Nada se encola ni se enseña de la caché: una cuenta vieja haría pagar mal o dos veces. */
class PagosPeriodoRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: PagosPeriodoApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(PagosPeriodoApi::class.java)

    suspend fun equipo(p: Periodo) = withContext(Dispatchers.IO) { api.equipo(p.desde.toString(), p.hasta.toString()) }

    suspend fun persona(userId: Long, p: Periodo) =
        withContext(Dispatchers.IO) { api.persona(userId, p.desde.toString(), p.hasta.toString()) }

    suspend fun pagar(
        userId: Long,
        p: Periodo,
        forma: String,
        fecha: String,
        totalCentavos: Long,
        descontar: Set<String>,
        ajusteCentavos: Long,
        motivoAjuste: String,
        comprobante: ComprobanteAdjunto?,
    ) = withContext(Dispatchers.IO) {
        val conAjuste = ajusteCentavos != 0L
        api.pagar(
            userId = textoMultipart(userId.toString()),
            desde = textoMultipart(p.desde.toString()),
            hasta = textoMultipart(p.hasta.toString()),
            forma = textoMultipart(forma),
            fecha = textoMultipart(fecha),
            total = textoMultipart(PagoPeriodoRules.decimal(totalCentavos)),
            descontar = textoMultipart(descontar.sorted().joinToString(",")),
            ajusteMonto = if (conAjuste) textoMultipart(PagoPeriodoRules.decimal(ajusteCentavos)) else null,
            ajusteMotivo = if (conAjuste) textoMultipart(motivoAjuste.trim()) else null,
            comprobante = comprobante?.parte("comprobante"),
        )
    }

    suspend fun emitirRecibo(id: Long) = withContext(Dispatchers.IO) { api.emitirRecibo(id) }

    suspend fun anular(id: Long, motivo: String) = withContext(Dispatchers.IO) { api.anular(id, AnularReciboBody(motivo.trim())) }
}
