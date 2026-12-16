package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AltaOperativaDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.NuevaTareaOperativaBody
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

    suspend fun actividades(tipo: String): List<OperativoActividadDto> = withContext(Dispatchers.IO) { api.actividades(tipo) }

    suspend fun clientes(): List<ClienteFinalFilaDto> = withContext(Dispatchers.IO) { api.clientes() }

    suspend fun cliente(id: Long): ClienteFinalDto = withContext(Dispatchers.IO) { api.cliente(id) }

    suspend fun nuevaTarea(titulo: String, fecha: String?): AltaOperativaDto =
        withContext(Dispatchers.IO) { api.nuevaTarea(NuevaTareaOperativaBody(titulo = titulo.trim(), fecha = fecha)) }

    suspend fun prospectos(): ProspectosDto = withContext(Dispatchers.IO) { api.prospectos() }

    suspend fun mandarProspecto(id: Long, destino: String, clienteId: Long, titulo: String): ProspectoMandadoDto =
        withContext(Dispatchers.IO) { api.mandarProspecto(id, MandarProspectoBody(destino, clienteId, titulo.trim())) }
}
