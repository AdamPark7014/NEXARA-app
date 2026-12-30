package mx.nexara.mobile.nativeapp.data.tools

import android.content.Context
import java.time.LocalDate
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AsignarHerramientasBody
import mx.nexara.mobile.nativeapp.data.api.HerramientaActividadDto
import mx.nexara.mobile.nativeapp.data.api.HerramientasApi
import mx.nexara.mobile.nativeapp.data.api.HerramientasAsignadasDto
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.MoverDevolucionBody
import mx.nexara.mobile.nativeapp.data.api.PedirPrestamoBody
import mx.nexara.mobile.nativeapp.data.api.PedirRenovacionBody
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import mx.nexara.mobile.nativeapp.data.api.RechazarPrestamoBody
import mx.nexara.mobile.nativeapp.data.api.RechazarRenovacionBody
import mx.nexara.mobile.nativeapp.data.api.RenovacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.ReportarDanioBody
import mx.nexara.mobile.nativeapp.data.api.ResumenHerramientasDto
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo
import mx.nexara.mobile.nativeapp.data.api.parteJpeg
import mx.nexara.mobile.nativeapp.data.api.AsignarKitBody
import mx.nexara.mobile.nativeapp.data.api.EditarHerramientaBody
import mx.nexara.mobile.nativeapp.data.api.PersonaParaKitDto
import mx.nexara.mobile.nativeapp.data.api.ProgramarRevisionBody
import mx.nexara.mobile.nativeapp.data.api.ResolverDanioBody
import mx.nexara.mobile.nativeapp.data.api.RevisionKitDto
import mx.nexara.mobile.nativeapp.data.api.textoMultipart
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoElegido
import mx.nexara.mobile.nativeapp.ui.console.viaticos.OpcionesDestino

/** Como la pinta el campo «Actividad» de los formularios. */
internal fun HerramientaActividadDto.paraElegir(): ActividadAsignableDto? =
    id?.let { ActividadAsignableDto(id = it, folio = anNumber, titulo = titulo, fecha = fechaMaxima, de = client?.name) }

/** La que se propone al abrir un formulario. Con dos a la vez, ninguna: la elige la persona. */
internal fun List<HerramientaActividadDto>.sugerida(): ActividadAsignableDto? =
    (firstOrNull { it.sugerida == true } ?: filter { it.enCurso == true }.singleOrNull())?.paraElegir()

/**
 * Herramientas de Core: lo que traigo asignado (el kit), lo que tengo prestado y, para dirección e
 * Iván, los préstamos y el inventario de toda la empresa.
 *
 * El API sirve las dos listas por separado y ninguna depende de la otra, así que
 * [cargar] pide las tres cosas y **guarda el fallo de cada una por su lado**. Es
 * deliberado: quien no tiene kit asignado pero sí préstamos —o al revés— no
 * puede quedarse sin pantalla porque la mitad que no le toca conteste 403. Solo
 * cuando fallan las dos listas hay de verdad un error que enseñar.
 */
class HerramientasRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: HerramientasApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(HerramientasApi::class.java)

    /**
     * Sin cola offline: pedir, aprobar y dar de alta dependen de cómo esté el inventario en ese
     * momento, y encolados contestarían `{"queued":true}` a una pantalla que espera la decisión.
     */
    private val apiSinCola: HerramientasApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(HerramientasApi::class.java)

    /**
     * Todo lo de la pantalla en una lectura.
     *
     * Una lista vacía no distingue entre «no tienes nada» y «no se pudo leer»,
     * y por eso cada mitad guarda su propio fallo: la pantalla los mira antes de
     * atreverse a decir que está vacío.
     */
    data class Datos(
        val kit: List<KitAsignacionDto> = emptyList(),
        val prestamos: List<PrestamoHerramientaDto> = emptyList(),
        val falloKit: Throwable? = null,
        val falloPrestamos: Throwable? = null,
    ) {
        /** Las dos mitades cayeron: no hay nada que enseñar y toca pantalla de error. */
        val todoFallo: Boolean get() = falloKit != null && falloPrestamos != null
    }

    suspend fun cargar(): Datos {
        val kit = runCatching { api.miKit() }
        val prestamos = runCatching { api.misPrestamos() }
        return Datos(
            kit = kit.getOrDefault(emptyList()),
            prestamos = prestamos.getOrDefault(emptyList()),
            falloKit = kit.exceptionOrNull(),
            falloPrestamos = prestamos.exceptionOrNull(),
        )
    }

    /**
     * Pide más plazo para un préstamo propio.
     *
     * Devuelve `true` cuando se quedó en la cola sin conexión, para que la
     * pantalla lo diga con esas palabras en vez de fingir que salió. Encolarla
     * es correcto: una prórroga es una petición del propio interesado que no
     * mueve nada por sí sola — el servidor la crea en `PENDING` y alguien la
     * decide después.
     */
    suspend fun pedirRenovacion(
        prestamoId: Long,
        nuevaFecha: LocalDate,
        motivo: String?,
    ): Boolean = api.pedirRenovacion(
        id = prestamoId,
        body = PedirRenovacionBody(
            newReturnDate = HerramientasRules.fechaParaApi(nuevaFecha),
            renewalReason = motivo?.trim()?.takeIf { it.isNotEmpty() },
        ),
    ).use { cuerpo -> cuerpo.string().contains("\"queued\":true") }

    // ── Personal ─────────────────────────────────────────────────────────────

    /** Sin señal se queda en la cola, igual que la prórroga: `true` para que la pantalla lo diga. */
    suspend fun reportarDanio(asignacionId: Long, descripcion: String): Boolean =
        api.reportarDanio(asignacionId, ReportarDanioBody(descripcion.trim()))
            .use { cuerpo -> cuerpo.string().contains("\"queued\":true") }

    suspend fun buscarInventario(consulta: String): List<KitPiezaDto> = apiSinCola.buscarInventario(consulta.trim())

    suspend fun misActividades(): List<HerramientaActividadDto> = api.misActividades()

    /** La que trae corriendo o la única de hoy, para que un formulario la proponga. Sin poder leerlas, ninguna. */
    suspend fun actividadSugerida(): ActividadAsignableDto? = leerDeApoyo { misActividades() }.orEmpty().sugerida()

    /** Proyectos y clientes para «¿Para qué es?», como (id, nombre). */
    suspend fun destinos(): OpcionesDestino {
        val r = api.destinos()
        return OpcionesDestino(
            proyectos = r.proyectos.orEmpty().mapNotNull { p -> p.id?.let { it to (p.title?.trim().orEmpty().ifEmpty { "Proyecto $it" }) } },
            clientes = r.servicios.orEmpty().mapNotNull { c -> c.id?.let { it to (c.nombre?.trim().orEmpty().ifEmpty { "Cliente $it" }) } },
        )
    }

    suspend fun pedirPrestamo(
        piezaId: Long,
        sale: LocalDate,
        regreso: LocalDate,
        motivo: String,
        actividadId: Long?,
        destino: DestinoElegido?,
    ): PrestamoHerramientaDto {
        val yo = authRepo.loadSession()?.id ?: error("Sesión expirada, inicia sesión de nuevo.")
        return apiSinCola.pedirPrestamo(
            PedirPrestamoBody(
                usuarioId = yo,
                inventoryItemId = piezaId,
                reason = motivo.trim().ifEmpty { null },
                startDate = HerramientasRules.fechaParaApi(sale),
                expectedReturnDate = HerramientasRules.fechaParaApi(regreso),
                activityId = actividadId,
                destino = destino?.destino?.clave,
                proyectoId = destino?.proyectoId,
                servicioClienteId = destino?.servicioClienteId,
            ),
        )
    }

    suspend fun asignar(
        usuarioId: Long,
        piezas: List<Long>,
        sale: LocalDate,
        regreso: LocalDate,
        nota: String,
        actividadId: Long?,
        destino: DestinoElegido?,
    ): HerramientasAsignadasDto = apiSinCola.asignar(
        AsignarHerramientasBody(
            usuarioId = usuarioId,
            inventoryItemIds = piezas,
            startDate = HerramientasRules.fechaParaApi(sale),
            expectedReturnDate = HerramientasRules.fechaParaApi(regreso),
            actividadId = actividadId,
            destino = destino?.destino?.clave,
            proyectoId = destino?.proyectoId,
            servicioClienteId = destino?.servicioClienteId,
            reason = nota.trim().ifEmpty { null },
        ),
    )

    suspend fun comprobarUso(prestamoId: Long, fotos: List<GeoPhoto>, nota: String) {
        apiSinCola.comprobarUso(
            prestamoId,
            nota.trim().ifEmpty { null }?.let(::textoMultipart),
            fotos.mapIndexed { i, foto -> foto.parteJpeg("fotos", "uso-${i + 1}.jpg") },
        ).close()
    }

    // ── Dirección e Iván ─────────────────────────────────────────────────────

    /**
     * Préstamos, renovaciones, inventario y kits de la empresa.
     *
     * Cada lista guarda su fallo, como [Datos]: a quien no le contesta una (un 403 de `tools.manage`)
     * se le dice cuál, y lo demás se ve. Los kits solo adornan el inventario con quién la trae.
     */
    data class DatosEmpresa(
        val prestamos: List<PrestamoHerramientaDto> = emptyList(),
        val renovaciones: List<RenovacionPendienteDto> = emptyList(),
        val inventario: List<KitPiezaDto> = emptyList(),
        val kits: List<KitAsignacionDto> = emptyList(),
        /** `null` si no llegó (un servidor viejo no lo tiene): la pantalla sigue, sin esos detalles. */
        val resumen: ResumenHerramientasDto? = null,
        val falloPrestamos: Throwable? = null,
        val falloRenovaciones: Throwable? = null,
        val falloInventario: Throwable? = null,
        val falloKits: Throwable? = null,
    ) {
        val todoFallo: Boolean get() = falloPrestamos != null && falloInventario != null
    }

    suspend fun cargarEmpresa(conRenovaciones: Boolean): DatosEmpresa = coroutineScope {
        val prestamos = async { runCatching { api.prestamosDeLaEmpresa() } }
        val renovaciones = async {
            if (conRenovaciones) runCatching { api.renovacionesPendientes() } else Result.success(emptyList())
        }
        val inventario = async { runCatching { api.inventario() } }
        val kits = async { runCatching { api.kitsDeLaEmpresa() } }
        val resumen = async { runCatching { api.resumen() } }
        val leidosPrestamos = prestamos.await()
        val leidasRenovaciones = renovaciones.await()
        val leidoInventario = inventario.await()
        val leidosKits = kits.await()
        DatosEmpresa(
            prestamos = leidosPrestamos.getOrDefault(emptyList()),
            renovaciones = leidasRenovaciones.getOrDefault(emptyList()),
            inventario = leidoInventario.getOrDefault(emptyList()),
            kits = leidosKits.getOrDefault(emptyList()),
            resumen = resumen.await().getOrNull(),
            falloPrestamos = leidosPrestamos.exceptionOrNull(),
            falloRenovaciones = leidasRenovaciones.exceptionOrNull(),
            falloInventario = leidoInventario.exceptionOrNull(),
            falloKits = leidosKits.exceptionOrNull(),
        )
    }

    suspend fun aprobarPrestamo(id: Long) {
        apiSinCola.aprobarPrestamo(id).close()
    }

    suspend fun cancelarPrestamo(id: Long) {
        apiSinCola.cancelarPrestamo(id).close()
    }

    suspend fun rechazarPrestamo(id: Long, motivo: String) {
        apiSinCola.rechazarPrestamo(id, RechazarPrestamoBody(motivo.trim())).close()
    }

    suspend fun moverDevolucion(id: Long, dia: LocalDate) {
        apiSinCola.moverDevolucion(id, MoverDevolucionBody(dia.toString())).close()
    }

    suspend fun recordarDevolucion(id: Long) {
        apiSinCola.recordarDevolucion(id).close()
    }

    suspend fun aprobarRenovacion(id: Long) {
        apiSinCola.aprobarRenovacion(id).close()
    }

    suspend fun rechazarRenovacion(id: Long, motivo: String) {
        apiSinCola.rechazarRenovacion(id, RechazarRenovacionBody(motivo.trim())).close()
    }

    suspend fun nuevaHerramienta(
        nombre: String,
        modelo: String,
        serie: String,
        panoramica: GeoPhoto,
        fotoSerie: GeoPhoto,
    ): KitPiezaDto = apiSinCola.nuevaHerramienta(
        toolName = textoMultipart(nombre.trim()),
        model = textoMultipart(modelo.trim()),
        serialNumber = textoMultipart(serie.trim()),
        panoramicPhoto = panoramica.parteJpeg("panoramicPhoto", "herramienta-panoramica.jpg"),
        serialPhoto = fotoSerie.parteJpeg("serialPhoto", "herramienta-serie.jpg"),
    )

    // ── Kits por persona ─────────────────────────────────────────────────────
    // Nada de esto espera en la cola: mueve piezas y dinero sobre un estado que puede cambiar.

    suspend fun personasParaKit(): List<PersonaParaKitDto> = api.personasParaKit()

    suspend fun asignarKit(piezaId: Long, personaId: Long, tipo: String, cadaDias: Int) {
        apiSinCola.asignarKit(AsignarKitBody(piezaId, personaId, tipo, cadaDias.takeIf { it > 0 })).close()
    }

    suspend fun regresarKit(asignacionId: Long) {
        apiSinCola.regresarKit(asignacionId).close()
    }

    suspend fun resolverDanio(eventoId: Long, causa: String, notas: String, multa: Double?) {
        apiSinCola.resolverDanio(eventoId, ResolverDanioBody(causa, notas.trim().ifEmpty { null }, multa)).close()
    }

    suspend fun programarRevision(asignacionId: Long, cadaDias: Int) {
        apiSinCola.programarRevision(asignacionId, ProgramarRevisionBody(cadaDias)).close()
    }

    suspend fun revisarKit(asignacionId: Long, estado: String, notas: String, fotos: List<GeoPhoto>) {
        apiSinCola.revisarKit(
            asignacionId,
            textoMultipart(estado),
            notas.trim().ifEmpty { null }?.let(::textoMultipart),
            fotos.mapIndexed { i, foto -> foto.parteJpeg("fotos", "revision-${i + 1}.jpg") },
        ).close()
    }

    suspend fun revisionesDeKit(asignacionId: Long): List<RevisionKitDto> = api.revisionesDeKit(asignacionId)

    suspend fun editarHerramienta(id: Long, nombre: String, modelo: String, serie: String, estado: String?) {
        apiSinCola.editarHerramienta(id, EditarHerramientaBody(nombre.trim(), modelo.trim(), serie.trim(), estado)).close()
    }

    suspend fun reemplazarHerramienta(
        id: Long,
        nombre: String,
        modelo: String,
        serie: String,
        motivo: String,
        panoramica: GeoPhoto,
        fotoSerie: GeoPhoto,
    ) {
        apiSinCola.reemplazarHerramienta(
            id = id,
            toolName = textoMultipart(nombre.trim()),
            model = textoMultipart(modelo.trim()),
            serialNumber = textoMultipart(serie.trim()),
            retiredReason = motivo.trim().ifEmpty { null }?.let(::textoMultipart),
            panoramicPhoto = panoramica.parteJpeg("panoramicPhoto", "herramienta-panoramica.jpg"),
            serialPhoto = fotoSerie.parteJpeg("serialPhoto", "herramienta-serie.jpg"),
        ).close()
    }

    /** Borrar para siempre: sin cola sin conexión, porque no se puede deshacer y el servidor debe decidir ya. */
    suspend fun borrarHerramienta(id: Long) {
        apiSinCola.borrarHerramienta(id).close()
    }
}
