package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ServicioAccesoBody
import mx.nexara.mobile.nativeapp.data.api.ServicioArchivadoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioAsignarBody
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteBody
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteFichaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioCreadoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioEstanciaBody
import mx.nexara.mobile.nativeapp.data.api.ServicioEstanciaCreadaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioMotivoBody
import mx.nexara.mobile.nativeapp.data.api.ServicioPersonaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioSucursalBody
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketNuevoBody
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticoBody
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticosDto
import mx.nexara.mobile.nativeapp.data.api.ServiciosGestionApi
import mx.nexara.mobile.nativeapp.data.api.ServiciosResumenDto

/** Servicios para quien gestiona: clientes, sucursales, accesos, dinero y los pasos del ticket que no son del técnico. */
class ServiciosGestionRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ServiciosGestionApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ServiciosGestionApi::class.java)

    private suspend fun <T> red(bloque: suspend () -> T): T = withContext(Dispatchers.IO) { bloque() }

    suspend fun resumen(): ServiciosResumenDto = red { api.resumen() }
    suspend fun terminados(): List<ServicioTicketFilaDto> = red { api.tickets("terminados") }
    suspend fun ticketsDe(clienteId: Long): List<ServicioTicketFilaDto> = red { api.tickets("todos", clienteId) }
    suspend fun personas(): List<ServicioPersonaDto> = red { api.personas() }
    suspend fun archivados(): List<ServicioArchivadoDto> = red { api.archivados() }

    suspend fun crearTicket(body: ServicioTicketNuevoBody): ServicioCreadoDto = red { api.crearTicket(body) }
    suspend fun asignar(id: Long, atiendeId: Long) = red { api.asignar(id, ServicioAsignarBody(atiendeId)) }
    suspend fun cerrar(id: Long) = red { api.accion(id, "cerrar", ServicioMotivoBody()) }
    suspend fun reabrir(id: Long, motivo: String) = red { api.accion(id, "reabrir", ServicioMotivoBody(motivo.trim())) }
    suspend fun cancelar(id: Long, motivo: String) = red { api.accion(id, "cancelar", ServicioMotivoBody(motivo.trim())) }

    suspend fun cliente(id: Long): ServicioClienteFichaDto = red { api.cliente(id) }
    suspend fun crearCliente(body: ServicioClienteBody): ServicioCreadoDto = red { api.crearCliente(body) }
    suspend fun editarCliente(id: Long, body: ServicioClienteBody) = red { api.editarCliente(id, body) }
    suspend fun borrarCliente(id: Long) = red { api.borrarCliente(id) }
    suspend fun archivar(id: Long) = red { api.archivar(id) }
    suspend fun reactivar(id: Long) = red { api.reactivar(id) }

    /** `sucursalId` nulo: el acceso de todo el cliente. */
    suspend fun acceso(clienteId: Long, sucursalId: Long?, body: ServicioAccesoBody) =
        red { if (sucursalId == null) api.accesoCliente(clienteId, body) else api.accesoSucursal(sucursalId, body) }

    /** `sucursalId` nulo: sucursal nueva. */
    suspend fun guardarSucursal(clienteId: Long, sucursalId: Long?, body: ServicioSucursalBody) {
        red { if (sucursalId == null) api.crearSucursal(clienteId, body) else api.editarSucursal(sucursalId, body) }
    }

    suspend fun viaticos(clienteId: Long): ServicioViaticosDto = red { api.viaticos(clienteId) }
    suspend fun crearViatico(body: ServicioViaticoBody): ServicioCreadoDto = red { api.crearViatico(body) }
    suspend fun crearEstancia(clienteId: Long, body: ServicioEstanciaBody): ServicioEstanciaCreadaDto = red { api.crearEstancia(clienteId, body) }
    suspend fun sala(clienteId: Long): Long = red { api.sala(clienteId) }.channelId
}
