package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.CotizacionCompaneroDto
import mx.nexara.mobile.nativeapp.data.api.AgregarPaqueteBody
import mx.nexara.mobile.nativeapp.data.api.EstadoCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.OrdenarPlanosBody
import mx.nexara.mobile.nativeapp.data.api.PaqueteCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.PlanoOrdenadoBody
import mx.nexara.mobile.nativeapp.data.api.QuitarPlanoBody
import mx.nexara.mobile.nativeapp.data.api.GanarCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.PasarCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.RechazarCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionCreadaDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionRedactadaDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionVersionDto
import mx.nexara.mobile.nativeapp.data.api.GuardarPlantillaBody
import mx.nexara.mobile.nativeapp.data.api.PlantillaCompletaDto
import mx.nexara.mobile.nativeapp.data.api.PlantillaCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.RedactarCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CrearCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.EditarCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.EnviarCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.InterpretarCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.PartidaFrecuenteDto
import mx.nexara.mobile.nativeapp.data.api.PedirRevisionBody
import mx.nexara.mobile.nativeapp.data.api.PropuestaCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.RevisorDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionesApi
import mx.nexara.mobile.nativeapp.data.api.MandarCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.MarcarEnviadaBody
import mx.nexara.mobile.nativeapp.data.api.ValoresPorOmisionDto
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaBody
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaDto
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacion
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacionElegido
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacionRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.OpcionesMandarA

/**
 * Cotizaciones de Core.
 *
 * La propuesta se arma en la computadora —objetivo, alcance, partidas y planos— y el teléfono es para
 * consultarla, enseñarla, mandar el PDF, decir que ya salió y, a dirección, aprobarla. Lo que la app
 * no hace lo dice la pantalla; no hay ningún botón que eche al navegador.
 */
class CotizacionesRepository internal constructor(
    private val api: CotizacionesApi,
    /** Sin cola: el servidor decide según el estado de ese momento, y encolado daría por hecho algo que puede rechazar. */
    private val apiSinCola: CotizacionesApi,
    /** «Cotizar con IA» puede tardar (busca en el catálogo y, si hace falta, pregunta a la IA): espera hasta un minuto. */
    private val apiIa: CotizacionesApi = apiSinCola,
) {
    constructor(context: Context) : this(construir(context, conCola = true), construir(context, conCola = false), construirIa(context))

    private companion object {
        const val ESPERA_IA_SEGUNDOS = 60L

        fun construirIa(context: Context): CotizacionesApi {
            val authRepo = AuthRepository(context)
            val base = ApiClient.authed(
                tokenProvider = { authRepo.token() },
                companyIdProvider = { authRepo.companyId() },
                withOffline = false,
            )
            val cliente = (base.callFactory() as OkHttpClient).newBuilder()
                .readTimeout(ESPERA_IA_SEGUNDOS, TimeUnit.SECONDS)
                .writeTimeout(ESPERA_IA_SEGUNDOS, TimeUnit.SECONDS)
                .build()
            return base.newBuilder().client(cliente).build().create(CotizacionesApi::class.java)
        }

        fun construir(context: Context, conCola: Boolean): CotizacionesApi {
            val authRepo = AuthRepository(context)
            return ApiClient.authed(
                tokenProvider = { authRepo.token() },
                companyIdProvider = { authRepo.companyId() },
                withOffline = conCola,
            ).create(CotizacionesApi::class.java)
        }
    }

    /**
     * La lista completa, sin `search`.
     *
     * El filtro y la búsqueda se hacen en el teléfono (`CotizacionesRules`): la
     * lista de Core cabe de sobra en memoria y filtrar sin red es instantáneo,
     * mientras que teclear contra el servidor obliga a esperar a cada letra —
     * y en campo, con media raya, eso es una pantalla parpadeando.
     */
    suspend fun lista(): List<CotizacionResumenDto> =
        withContext(Dispatchers.IO) { api.lista() }

    /** Todas las vivas, con su sección. La usan el módulo y las salas. */
    suspend fun todas(): List<CotizacionResumenDto> = withContext(Dispatchers.IO) { api.todas() }

    suspend fun cambiarArea(id: Long, area: CotizacionesRules.Area) = withContext(Dispatchers.IO) {
        apiSinCola.cambiarArea(id, mx.nexara.mobile.nativeapp.data.api.AreaCotizacionBody(area.name)).close()
    }

    suspend fun archivo(): List<CotizacionResumenDto> = withContext(Dispatchers.IO) { apiSinCola.archivo() }

    /** Solo en línea: el servidor decide la vigencia nueva. */
    suspend fun reactivar(id: Long) = withContext(Dispatchers.IO) { apiSinCola.reactivar(id).close() }

    suspend fun detalle(id: Long): CotizacionDetalleDto =
        withContext(Dispatchers.IO) { api.detalle(id) }

    /**
     * El PDF de la propuesta, en bytes.
     *
     * Se lee entero aquí (y no se devuelve el cuerpo abierto) para cerrar la
     * conexión en el hilo de IO: quien lo llama solo tiene que escribirlo y
     * abrirlo.
     */
    suspend fun pdf(id: Long): ByteArray =
        withContext(Dispatchers.IO) { api.pdf(id).use { it.bytes() } }

    suspend fun pdfInterno(id: Long): ByteArray =
        withContext(Dispatchers.IO) { api.pdfInterno(id).use { it.bytes() } }

    suspend fun marcarEnviada(id: Long, medio: String) = withContext(Dispatchers.IO) {
        apiSinCola.marcarEnviada(id, MarcarEnviadaBody(medio)).close()
    }

    /** «Mandar a…»: sin cola, el servidor valida que el proyecto o el cliente existan. */
    suspend fun mandarA(id: Long, d: DestinoCotizacionElegido) = withContext(Dispatchers.IO) {
        apiSinCola.mandarA(
            id,
            MandarCotizacionBody(
                destino = d.destino.clave,
                proyectoId = d.id.takeIf { d.destino == DestinoCotizacion.PROYECTO },
                servicioClienteId = d.id.takeIf { d.destino == DestinoCotizacion.SERVICIO },
                clienteFinalId = d.id.takeIf { d.destino == DestinoCotizacion.OPERATIVO && !d.esSuCliente },
                suCliente = true.takeIf { d.esSuCliente },
            ),
        ).close()
    }

    /**
     * Lo que se ofrece en «¿Para qué es?». Los clientes de servicio son de otro módulo: si no contesta,
     * esa lista queda nula y la opción se apaga (igual que la web); proyectos y clientes finales sí deben llegar.
     */
    suspend fun opcionesDestino(): OpcionesMandarA = withContext(Dispatchers.IO) {
        val doc = api.opcionesDocumento()
        val servicio = runCatching { api.opcionesServicio() }.getOrNull()
        DestinoCotizacionRules.opcionesMandarA(doc, servicio)
    }

    suspend fun aprobar(id: Long) = withContext(Dispatchers.IO) {
        apiSinCola.aprobar(id).close()
    }

    // ── Seguimiento, como en la web. Todo sin cola: son decisiones que el servidor tiene que aceptar en el momento ──

    /** Devuelve por qué no se pudo crear el proyecto, o null si quedó creado. */
    suspend fun ganar(id: Long, via: String? = null): String? = withContext(Dispatchers.IO) {
        apiSinCola.ganar(id, GanarCotizacionBody(via)).errorProyecto?.trim()?.ifEmpty { null }
    }

    suspend fun rechazar(id: Long, motivo: String) = withContext(Dispatchers.IO) {
        apiSinCola.rechazar(id, RechazarCotizacionBody(motivo.trim())).close()
    }

    suspend fun revisar(id: Long) = withContext(Dispatchers.IO) { apiSinCola.revisar(id).close() }

    suspend fun companeros(): List<CotizacionCompaneroDto> = withContext(Dispatchers.IO) { apiSinCola.companeros() }

    suspend fun pasar(id: Long, destinatarioId: Long, nota: String) = withContext(Dispatchers.IO) {
        apiSinCola.asignar(id, PasarCotizacionBody(destinatarioId, nota.trim().ifEmpty { null })).close()
    }

    suspend fun pedirAprobacion(id: Long) = withContext(Dispatchers.IO) { apiSinCola.pedirAprobacion(id) }

    suspend fun asignables() = withContext(Dispatchers.IO) { apiSinCola.asignables() }

    suspend fun pedirApoyo(id: Long, userId: Long, nota: String) = withContext(Dispatchers.IO) {
        apiSinCola.pedirApoyo(id, mx.nexara.mobile.nativeapp.data.api.PedirApoyoBody(userId, nota.trim().ifEmpty { null })).close()
    }

    suspend fun retomar(id: Long) = withContext(Dispatchers.IO) {
        apiSinCola.cambiarEstado(id, EstadoCotizacionBody("BORRADOR")).close()
    }

    /**
     * La búsqueda de las cotizaciones por el servidor (`cotizaciones/todas?search=`, folio, cliente y quien intervino): la usa la lanzadera
     * de Módulos, donde la lista completa no está cargada. Sin cola: un resultado viejo presentado como actual es peor que ninguno.
     */
    suspend fun buscar(texto: String): List<CotizacionResumenDto> =
        withContext(Dispatchers.IO) { apiSinCola.todas(texto.trim().takeIf { it.isNotEmpty() }) }

    // ── «Nueva cotización» (todo sin cola: el folio sale del servidor y sin él no hay qué enseñar) ──

    suspend fun clientes(): List<CotizacionClienteDto> = withContext(Dispatchers.IO) { apiSinCola.clientes("COMERCIAL") }

    suspend fun partidasFrecuentes(q: String, moneda: String): List<PartidaFrecuenteDto> =
        withContext(Dispatchers.IO) { apiSinCola.partidasFrecuentes(q, moneda) }

    suspend fun revisores(): List<RevisorDto> = withContext(Dispatchers.IO) { apiSinCola.revisores() }

    suspend fun crear(cuerpo: CrearCotizacionBody): CotizacionCreadaDto = withContext(Dispatchers.IO) { apiSinCola.crear(cuerpo) }

    /** Guardar cambios en una que ya existe. Sin cola: el servidor compara la versión y puede avisar que alguien más la cambió. */
    suspend fun editar(id: Long, cuerpo: EditarCotizacionBody): CotizacionCreadaDto =
        withContext(Dispatchers.IO) { apiSinCola.editar(id, cuerpo) }

    /** Arma el PDF y manda el correo antes de contestar: por eso espera hasta un minuto. */
    suspend fun enviarPorCorreo(id: Long, cuerpo: EnviarCotizacionBody) =
        withContext(Dispatchers.IO) { apiIa.enviarPorCorreo(id, cuerpo).close() }

    suspend fun paraCotizar(): List<mx.nexara.mobile.nativeapp.data.api.ActividadParaCotizarDto> =
        withContext(Dispatchers.IO) { apiSinCola.paraCotizar() }

    /** Con qué abre una cotización nueva (`GET cotizaciones/valores-por-omision`); quien llama cae en sus valores de respaldo si no contesta. */
    suspend fun valoresPorOmision(): ValoresPorOmisionDto = withContext(Dispatchers.IO) { apiSinCola.valoresPorOmision() }

    /** Subtotal, IVA, margen, total y anticipo calculados por el servidor SIN guardar (`POST cotizaciones/vista-previa`). */
    suspend fun vistaPrevia(cuerpo: VistaPreviaBody): VistaPreviaDto = withContext(Dispatchers.IO) { apiSinCola.vistaPrevia(cuerpo) }

    /** «Cotizar con IA»: propuesta para revisar, sin guardar (`POST cotizaciones/interpretar`). Sin cola: sin red no hay qué proponer. */
    suspend fun interpretar(texto: String, moneda: String? = null): PropuestaCotizacionDto =
        withContext(Dispatchers.IO) { apiIa.interpretar(InterpretarCotizacionBody(texto.trim(), moneda)) }

    /** «Redactar con IA» tarda unos segundos: espera lo mismo que «Cotizar con IA». */
    suspend fun redactar(cuerpo: RedactarCotizacionBody): CotizacionRedactadaDto = withContext(Dispatchers.IO) { apiIa.redactar(cuerpo) }

    suspend fun plantillas(): List<PlantillaCotizacionDto> = withContext(Dispatchers.IO) { apiSinCola.plantillas() }

    suspend fun plantilla(id: Long): PlantillaCompletaDto = withContext(Dispatchers.IO) { apiSinCola.plantilla(id) }

    suspend fun guardarPlantilla(nombre: String, cotizacionId: Long, conPartidas: Boolean) =
        withContext(Dispatchers.IO) { apiSinCola.guardarPlantilla(GuardarPlantillaBody(nombre, cotizacionId, conPartidas)).close() }

    suspend fun archivarPlantilla(id: Long) = withContext(Dispatchers.IO) { apiSinCola.archivarPlantilla(id).close() }

    suspend fun versiones(id: Long): List<CotizacionVersionDto> = withContext(Dispatchers.IO) { apiSinCola.versiones(id) }

    /** Usa la espera larga: un plano de varios megas con mala señal no cabe en la normal. */
    suspend fun subirPlano(id: Long, archivo: ComprobanteAdjunto, nombre: String) = withContext(Dispatchers.IO) {
        apiIa.subirPlano(id, archivo.parte("file"), nombre.toRequestBody("text/plain; charset=utf-8".toMediaType())).close()
    }

    suspend fun quitarPlano(id: Long, url: String) = withContext(Dispatchers.IO) { apiSinCola.quitarPlano(id, QuitarPlanoBody(url)).close() }

    suspend fun ordenarPlanos(id: Long, planos: List<PlanoOrdenadoBody>) =
        withContext(Dispatchers.IO) { apiSinCola.ordenarPlanos(id, OrdenarPlanosBody(planos)).close() }

    suspend fun paquetes(): List<PaqueteCotizacionDto> = withContext(Dispatchers.IO) { apiSinCola.paquetes() }

    suspend fun agregarPaquete(id: Long, clave: String, cantidad: Int) =
        withContext(Dispatchers.IO) { apiSinCola.agregarPaquete(id, AgregarPaqueteBody(clave, cantidad)).close() }

    suspend fun costosDeHoy(id: Long): List<Double> =
        withContext(Dispatchers.IO) { apiSinCola.costosDeHoy(id).values.mapNotNull { it.diferencia } }

    suspend fun refoliar(id: Long) = withContext(Dispatchers.IO) { apiSinCola.refoliar(id).close() }

    suspend fun pedirRevision(id: Long, userId: Long, nota: String? = null) = withContext(Dispatchers.IO) {
        apiSinCola.pedirRevision(id, PedirRevisionBody(userId, nota?.trim()?.takeIf { it.isNotEmpty() })).close()
    }
}
