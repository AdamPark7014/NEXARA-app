package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AltaRapidaProyectoRequest
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ClienteParecidoDto
import mx.nexara.mobile.nativeapp.data.api.ClientsApi
import mx.nexara.mobile.nativeapp.data.api.CoreActivitiesApi
import mx.nexara.mobile.nativeapp.data.api.CoreExtrasApi
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionesApi
import mx.nexara.mobile.nativeapp.data.api.OperationalProjectDto
import mx.nexara.mobile.nativeapp.data.api.PasadoAComercialDto
import mx.nexara.mobile.nativeapp.data.api.SalesClientDto
import mx.nexara.mobile.nativeapp.ui.console.more.NuevoProyectoRules

/** Alta de proyecto (`POST proyectos`) y lo que necesita: el cliente, activarlo en operación y sus cotizaciones. Sin capa offline. */
class NuevoProyectoRepository(context: Context) {
    private val authRepo = AuthRepository(context.applicationContext)
    private val retrofit = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    )
    private val api = retrofit.create(CoreExtrasApi::class.java)
    private val actividades = retrofit.create(CoreActivitiesApi::class.java)
    private val cotizaciones = retrofit.create(CotizacionesApi::class.java)

    /** Quien crea. */
    val yo: Pair<Long, String>? get() = authRepo.loadSession()?.let { it.id to it.nombre }

    /** Solo el arquitecto sale propuesto como responsable: cuando captura dirección o finanzas, el proyecto lo lleva alguien más. */
    val responsablePropuesto: Long? get() = authRepo.loadSession()?.takeIf { it.roleKey == "arquitecto" }?.id

    suspend fun clientes(): List<NuevoProyectoRules.Cliente> = withContext(Dispatchers.IO) {
        actividades.salesClients("PROYECTO").map(::cliente).sortedBy { it.nombre.lowercase() }
    }

    /** ¿Puede crear un proyecto desde la actividad? Si no se pudo preguntar, se ofrece y decide el servidor. */
    suspend fun puedeCrear(): Boolean = withContext(Dispatchers.IO) {
        runCatching { retrofit.create(ClientsApi::class.java).permissions().puedeCrearProyecto }.getOrNull() != false
    }

    suspend fun cotizaciones(): List<CotizacionResumenDto> = withContext(Dispatchers.IO) { cotizaciones.lista() }

    suspend fun parecidos(nombre: String): List<ClienteParecidoDto> =
        withContext(Dispatchers.IO) { api.clientesParecidos(mapOf("nombre" to nombre)).parecidos.orEmpty() }

    /** Alta rápida con solo el nombre. [usar]: uno que ya existe; [esOtro]: se vieron los parecidos y es distinto. */
    suspend fun altaDeCliente(nombre: String, usar: Long? = null, esOtro: Boolean = false): NuevoProyectoRules.Cliente =
        withContext(Dispatchers.IO) {
            val cuerpo = buildMap<String, Any?> {
                put("name", nombre)
                put("status", "Activo")
                put("tipo", "PROYECTO")
                put("altaProyecto", true)
                usar?.let { put("reutilizarId", it) }
                if (esOtro) put("confirmarNuevo", true)
            }
            cliente(api.altaDeClienteDeProyecto(cuerpoConNulos(cuerpo)))
        }

    /** Activa al cliente en operación si hacía falta y crea el proyecto. Contesta su id. */
    suspend fun crear(b: NuevoProyectoRules.Borrador): Long = withContext(Dispatchers.IO) {
        val cliente = requireNotNull(b.cliente)
        val servicioId = cliente.servicioId
            ?: actividades.provisionServiceClient(cliente.id).serviceClient?.id?.takeIf { it > 0 }
            ?: error("No se pudo activar a ${cliente.nombre} en operación. Pídelo a administración o elige otro cliente.")
        api.crearProyecto(cuerpoConNulos(NuevoProyectoRules.cuerpo(b, servicioId))).id
            ?: error("El proyecto se creó, pero no se pudo abrir. Búscalo en la lista.")
    }

    /** Solo nombre y cliente, desde «Nueva actividad». Contesta el proyecto listo para elegirse. */
    suspend fun altaRapida(titulo: String, cliente: NuevoProyectoRules.Cliente): OperationalProjectDto =
        withContext(Dispatchers.IO) { api.altaRapidaDeProyecto(AltaRapidaProyectoRequest(titulo.trim(), cliente.id)) }

    /** Mueve sus actividades, cotizaciones, documentos y reuniones; el proyecto queda cancelado. */
    suspend fun pasarAComercial(id: Long): PasadoAComercialDto = withContext(Dispatchers.IO) { api.pasarAComercial(id) }

    private fun cliente(c: SalesClientDto) = NuevoProyectoRules.Cliente(
        id = c.id,
        nombre = c.name?.trim().orEmpty().ifEmpty { "Cliente ${c.id}" },
        servicioId = c.serviceClientId,
        razonSocial = c.legalName,
    )
}
