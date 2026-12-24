package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CambiarOportunidadBody
import mx.nexara.mobile.nativeapp.data.api.CambiarProspectoBody
import mx.nexara.mobile.nativeapp.data.api.ConvertirProspectoBody
import mx.nexara.mobile.nativeapp.data.api.EmbudoDto
import mx.nexara.mobile.nativeapp.data.api.MandarProspectoBody
import mx.nexara.mobile.nativeapp.data.api.NuevoProspectoBody
import mx.nexara.mobile.nativeapp.data.api.NuevoSeguimientoBody
import mx.nexara.mobile.nativeapp.data.api.ProspectoMandadoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectosDto
import mx.nexara.mobile.nativeapp.data.api.ResumenVentasDto
import mx.nexara.mobile.nativeapp.data.api.SeguimientoHechoBody
import mx.nexara.mobile.nativeapp.data.api.SeguimientoPendienteDto
import mx.nexara.mobile.nativeapp.data.api.VentasApi

/** Ventas: lo que la API ya filtra y valida (`apps/api/src/crm`); aquí solo se llama. Sin cola: cada cambio pide señal. */
class VentasRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: VentasApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(VentasApi::class.java)

    suspend fun resumen(): ResumenVentasDto = withContext(Dispatchers.IO) { api.resumen() }

    suspend fun prospectos(vista: String, estado: String, buscar: String): ProspectosDto =
        withContext(Dispatchers.IO) { api.prospectos(vista, estado, buscar.trim().ifEmpty { null }) }

    suspend fun crearProspecto(body: NuevoProspectoBody) = withContext(Dispatchers.IO) { api.crearProspecto(body) }

    suspend fun tomar(id: Long) = withContext(Dispatchers.IO) { api.tomar(id) }

    suspend fun cambiarProspecto(id: Long, accion: String, motivo: String? = null) =
        withContext(Dispatchers.IO) { api.cambiarProspecto(id, CambiarProspectoBody(accion, motivo)) }

    suspend fun convertir(id: Long, titulo: String, valor: Double, cierre: String) =
        withContext(Dispatchers.IO) { api.convertir(id, ConvertirProspectoBody(titulo.trim(), valor, cierre)) }

    suspend fun mandar(id: Long, destino: String, clienteId: Long, titulo: String): ProspectoMandadoDto =
        withContext(Dispatchers.IO) { api.mandar(id, MandarProspectoBody(destino, clienteId, titulo.trim())) }

    suspend fun embudo(vista: String): EmbudoDto = withContext(Dispatchers.IO) { api.embudo(vista) }

    suspend fun moverOportunidad(id: Long, etapa: String, motivo: String? = null) =
        withContext(Dispatchers.IO) { api.cambiarOportunidad(id, CambiarOportunidadBody(etapa, motivo)) }

    suspend fun corregirOportunidad(id: Long, titulo: String, valor: Double, cierre: String) =
        withContext(Dispatchers.IO) { api.cambiarOportunidad(id, CambiarOportunidadBody(titulo = titulo.trim(), valor = valor, cierre = cierre)) }

    suspend fun seguimientos(vista: String): List<SeguimientoPendienteDto> =
        withContext(Dispatchers.IO) { api.seguimientos(vista).filas.orEmpty() }

    suspend fun agendar(body: NuevoSeguimientoBody) = withContext(Dispatchers.IO) { api.agendar(body) }

    suspend fun seguimientoHecho(id: Long, resultado: String, siguiente: NuevoSeguimientoBody?) =
        withContext(Dispatchers.IO) { api.seguimientoHecho(id, SeguimientoHechoBody(resultado.trim(), siguiente)) }
}
