package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AltaOperativaDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalBody
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalParecidoDto
import mx.nexara.mobile.nativeapp.data.api.NuevaOperativaBody
import mx.nexara.mobile.nativeapp.data.api.OperativoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.OperativoRefDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.data.api.OperativoApi
import mx.nexara.mobile.nativeapp.data.api.OperativoResumenDto
import mx.nexara.mobile.nativeapp.data.api.MandarProspectoBody
import mx.nexara.mobile.nativeapp.data.api.ProspectoMandadoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectosDto

/** Operativo: lo que la API ya filtra y valida; aquí solo se llama. */
class OperativoRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: OperativoApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(OperativoApi::class.java)

    suspend fun resumen(): OperativoResumenDto = withContext(Dispatchers.IO) { api.resumen() }

    suspend fun actividades(tipo: String, terminadas: Boolean): List<OperativoActividadDto> =
        withContext(Dispatchers.IO) { api.actividades(tipo, if (terminadas) "terminadas" else "abiertas") }

    suspend fun clientes(archivados: Boolean): List<ClienteFinalFilaDto> =
        withContext(Dispatchers.IO) { api.clientes("1".takeIf { archivados }) }

    suspend fun cliente(id: Long): ClienteFinalDto = withContext(Dispatchers.IO) { api.cliente(id) }

    suspend fun parecidos(nombre: String, rfc: String): List<ClienteFinalParecidoDto> =
        withContext(Dispatchers.IO) { api.parecidos(nombre.trim(), rfc.trim().ifEmpty { null }) }

    suspend fun crearCliente(datos: ClienteFinalBody): OperativoRefDto = withContext(Dispatchers.IO) { api.crearCliente(datos) }

    suspend fun editarCliente(id: Long, datos: ClienteFinalBody): OperativoRefDto = withContext(Dispatchers.IO) { api.editarCliente(id, datos) }

    suspend fun archivarCliente(id: Long, archivar: Boolean): OperativoRefDto =
        withContext(Dispatchers.IO) { api.archivarCliente(id, if (archivar) "archivar" else "reactivar") }

    suspend fun asignables(): List<OperativoPersonaDto> = withContext(Dispatchers.IO) { api.asignables() }

    suspend fun crearActividad(body: NuevaOperativaBody): AltaOperativaDto = withContext(Dispatchers.IO) { api.crearActividad(body) }

    suspend fun prospectos(): ProspectosDto = withContext(Dispatchers.IO) { api.prospectos() }

    suspend fun mandarProspecto(id: Long, destino: String, clienteId: Long, titulo: String): ProspectoMandadoDto =
        withContext(Dispatchers.IO) { api.mandarProspecto(id, MandarProspectoBody(destino, clienteId, titulo.trim())) }
}
