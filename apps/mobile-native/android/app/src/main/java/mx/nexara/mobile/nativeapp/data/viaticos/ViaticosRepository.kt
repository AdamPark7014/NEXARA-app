package mx.nexara.mobile.nativeapp.data.viaticos

import mx.nexara.mobile.nativeapp.data.api.AsignacionLoteDto
import mx.nexara.mobile.nativeapp.data.api.AsignarViaticoLoteBody
import mx.nexara.mobile.nativeapp.data.api.PorFacturarDto
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo
import mx.nexara.mobile.nativeapp.data.console.ArchivoPorSubir
import mx.nexara.mobile.nativeapp.ui.console.viaticos.AsignacionDeViatico
import mx.nexara.mobile.nativeapp.ui.console.viaticos.FacturarTicketRules
import okhttp3.RequestBody.Companion.asRequestBody
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoElegido
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGastoRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.OpcionesDestino

import android.content.Context
import android.util.Base64
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.BandejaMesaDto
import mx.nexara.mobile.nativeapp.data.api.CancelarSolicitudBody
import mx.nexara.mobile.nativeapp.data.api.RevertirViaticoBody
import mx.nexara.mobile.nativeapp.data.api.EditarViaticoBody
import mx.nexara.mobile.nativeapp.data.api.RevisarTicketBody
import mx.nexara.mobile.nativeapp.data.api.ResolverViaticoBody
import mx.nexara.mobile.nativeapp.data.api.SetRepartoBody
import mx.nexara.mobile.nativeapp.data.api.SaldoViaticosDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoParteBody
import mx.nexara.mobile.nativeapp.data.api.ViaticosApi
import mx.nexara.mobile.nativeapp.data.api.parteJpeg
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.console.viaticos.ParteReparto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.ViaticoCambios
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody

/**
 * Viáticos de Core: lo mío, lo de mi gente, y el circuito completo del anticipo
 * (pedir con ticket → autorizar → repartir entre actividades → comprobar → pagar).
 *
 * Los importes entran y salen de la pantalla en **centavos enteros** y solo se
 * vuelven decimales aquí, al armar la petición. Así el cuadre del reparto que
 * la app enseña es exactamente el que el servidor comprueba.
 *
 * La foto del ticket llega de [GeoPhoto] —la misma cámara en vivo de las
 * evidencias— y viaja como parte `ticketEvidencia` del multipart.
 *
 * Cada mutación devuelve `true` cuando se quedó en la cola sin conexión, para
 * que la pantalla lo diga con esas palabras en vez de fingir que se envió.
 */
class ViaticosRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ViaticosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ViaticosApi::class.java)

    /**
     * Sin cola offline: cancelar o corregir lo propio solo vale mientras el servidor confirme que nadie lo ha revisado. Encolado, la app
     * diría «cancelado» de algo que otra persona pudo autorizar mientras tanto.
     */
    private val apiSinCola: ViaticosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(ViaticosApi::class.java)

    private val textMedia = "text/plain".toMediaType()
    private val jpegMedia = "image/jpeg".toMediaType()

    /** Quién soy: para separar «mis viáticos» de los que me toca autorizar. */
    fun miUsuarioId(): Long? = authRepo.loadSession()?.id

    /** La clave del rol (`ceo`, `coord_operaciones`…); null para super admin, que firma cualquier paso. */
    fun rolQueFirma(): String? = authRepo.loadSession()?.takeUnless { it.isSuperAdmin }?.roleKey

    /** `viatics.manage` / super admin: quien puede autorizar, pagar y ver a su gente. */
    fun administraViaticos(): Boolean {
        val user = authRepo.loadSession() ?: return false
        if (user.isSuperAdmin) return true
        return user.permissions.any { it == "viatics.manage" || it == "CONSOLE_ADMIN" }
    }

    /**
     * ¿Le enseñamos «Pagar»? Pagar genera la póliza y la API pide `CONTABILIDAD_MANAGE` en
     * `PATCH viatics/:id/pagado` (contabilidad, la gestora y dirección): administrar viáticos ya no basta
     * (los coordinadores autorizan pero no pagan). Es una pista; el 403 del servidor manda y se enseña tal cual.
     */
    fun administraContabilidad(): Boolean {
        val user = authRepo.loadSession() ?: return false
        if (user.isSuperAdmin) return true
        return user.permissions.any {
            it == "contabilidad.manage" || it == "CONTABILIDAD_MANAGE" || it == "console.admin" || it == "CONSOLE_ADMIN"
        }
    }

    /** Dirección no pide viáticos: los asigna o los autoriza. El servidor tampoco la deja pedir. */
    fun pideViaticos(): Boolean {
        val user = authRepo.loadSession() ?: return true
        return !user.isSuperAdmin && !PlatformAccounts.esDireccion(user.email, user.roleKey)
    }

    suspend fun lista(): List<ViaticoDto> = api.lista()

    /** El saldo del personal (7.3). `null` si la API aún no lo manda. */
    suspend fun miSaldo(): SaldoViaticosDto? = api.mio().saldo

    /**
     * ¿Le enseñamos la pestaña «Mesa»? La gestora (coord. administrativa), dirección y la contadora, como la web
     * (`gestion-viaticos` en `section-views.ts`). Es una pista: si el servidor contesta 403, la pestaña se esconde.
     */
    fun veMesa(): Boolean {
        val user = authRepo.loadSession() ?: return false
        if (user.isSuperAdmin) return true
        return user.roleKey in setOf("coord_admin", "ceo", "super_admin", "contabilidad", "administrativo")
    }

    /** Quién aprueba los tickets: la gestora y dirección. La contadora ve la mesa, pero no los aprueba. */
    fun revisaTickets(): Boolean {
        val user = authRepo.loadSession() ?: return false
        return user.isSuperAdmin || user.roleKey in setOf("coord_admin", "ceo", "super_admin")
    }

    suspend fun mesa(): BandejaMesaDto = api.bandeja()

    suspend fun revisarTicket(id: Long, aprobar: Boolean, motivo: String?, distinto: Boolean = false) {
        api.revisarTicket(
            id,
            RevisarTicketBody(
                accion = if (aprobar) "aprobar" else "rechazar",
                motivo = motivo?.trim()?.takeIf { it.isNotEmpty() },
                distinto = true.takeIf { distinto },
            ),
        ).close()
    }

    /** A una o varias personas. Solo con señal: encolado, alguien podría asignarlo otra vez creyendo que no quedó. */
    suspend fun asignar(a: AsignacionDeViatico): AsignacionLoteDto = apiSinCola.asignarLote(
        AsignarViaticoLoteBody(
            usuarioIds = a.personas,
            actividadIds = a.actividades.ifEmpty { null },
            vehicleId = a.vehiculoId,
            categoria = a.categoria,
            montoPorPersona = Dinero.aApi(a.centavos),
            motivo = a.motivo.trim().ifEmpty { null },
            desde = a.desde.ifEmpty { null },
            hasta = a.hasta.ifEmpty { null },
            destino = a.destino?.destino?.clave,
            proyectoId = a.destino?.proyectoId,
            servicioClienteId = a.destino?.servicioClienteId,
            foraneo = a.destino?.foraneo,
        ),
    )

    suspend fun vehiculos(): List<Pair<Long, String>> = api.vehiculos().map { v ->
        v.id to listOfNotNull(v.nombre?.ifBlank { null } ?: "Vehículo ${v.id}", v.placas?.ifBlank { null }).joinToString(" · ")
    }

    suspend fun actividades(): List<Pair<Long, String>> = api.actividades().mapNotNull { a ->
        a.id?.let { id -> id to listOfNotNull(a.anNumber?.ifBlank { null }, a.titulo?.ifBlank { null }).joinToString(" · ").ifEmpty { "Actividad $id" } }
    }

    suspend fun porFacturar(): PorFacturarDto = api.porFacturar()

    suspend fun noFacturable(id: Long) = apiSinCola.facturarTicket(id, texto("no_facturable"), emptyList()).close()

    /** El XML, el PDF o los dos; con uno basta. */
    suspend fun facturar(id: Long, archivos: List<ArchivoPorSubir>) {
        val partes = archivos.map { a ->
            val campo = if (FacturarTicketRules.extension(a.nombre) == FacturarTicketRules.XML) "facturaXml" else "facturaPdf"
            MultipartBody.Part.createFormData(campo, a.nombre, a.archivo.asRequestBody(FacturarTicketRules.mime(a.nombre).toMediaType()))
        }
        apiSinCola.facturarTicket(id, texto("facturado"), partes).close()
        archivos.mapNotNull { it.archivo.parentFile }.toSet().forEach { it.deleteRecursively() }
    }

    /** Proyectos activos y clientes de servicio para elegir a qué se carga. Lo que falle llega vacío y dicho en `noCargaron`. */
    suspend fun opcionesDestino(): OpcionesDestino = coroutineScope {
        val destinos = async { leerDeApoyo { listOf(api.destinos()) } }
        val clientes = async { leerDeApoyo { api.opcionesServicio().clientes.orEmpty() } }
        val d = destinos.await()?.firstOrNull()
        OpcionesDestino(
            proyectos = d?.proyectos.orEmpty().map { it.id to (it.title?.trim()?.ifEmpty { null } ?: "Proyecto ${it.id}") },
            clientes = clientes.await().orEmpty().map { it.id to (it.nombre?.trim()?.ifEmpty { null } ?: "Cliente ${it.id}") },
            personas = d?.personas.orEmpty().map { it.id to (it.nombre?.trim()?.ifEmpty { null } ?: "Persona ${it.id}") },
            noCargaron = listOfNotNull(
                OpcionesDestino.PROYECTOS.takeIf { destinos.await() == null },
                OpcionesDestino.CLIENTES.takeIf { clientes.await() == null },
            ),
        )
    }

    /** Los rubros que da la API; sin red, los de siempre con la misma regla de foráneo. */
    suspend fun rubros(foraneo: Boolean): List<Pair<String, String>> =
        runCatching {
            api.rubros(foraneo).rubros.orEmpty().map { it.clave to (it.etiqueta ?: it.clave) }
        }.getOrNull()?.takeIf { it.isNotEmpty() } ?: DestinoGastoRules.rubros(foraneo)

    suspend fun detalle(id: Long): ViaticoDto = api.detalle(id)

    /**
     * Pide un viático; si ya se gastó, con la foto del ticket.
     *
     * El reparto no viaja aquí (un multipart no lleva listas anidadas): se
     * guarda después, desde el detalle, con [guardarReparto]. Por eso el alta
     * funciona igual sin conexión: se encola entera, foto incluida.
     */
    suspend fun crear(
        centavos: Long,
        motivo: String,
        categoria: String?,
        destino: DestinoElegido,
        /** Opcional (24-12-2026): se pide antes de gastar; el ticket se sube al comprobar. */
        ticket: GeoPhoto?,
    ): AltaViatico = api.crear(
        montoSolicitado = texto(importe(centavos)),
        motivo = texto(motivo.trim()),
        categoria = categoria?.trim()?.takeIf { it.isNotEmpty() }?.let { texto(it) },
        actividadId = null,
        projectId = null,
        vehicleId = null,
        ticketEvidencia = ticket?.let { parteFoto(it, "ticket.jpg") },
        destino = texto(destino.destino.clave),
        proyectoId = destino.proyectoId?.let { texto(it.toString()) },
        servicioClienteId = destino.servicioClienteId?.let { texto(it.toString()) },
        foraneo = texto(destino.foraneo.toString()),
    ).alta()

    /**
     * Guarda el reparto completo. La suma tiene que dar el total exacto: el
     * servidor lo vuelve a comprobar en centavos y contesta 400 con el desglose
     * («faltan $12.30») si no cuadra.
     */
    suspend fun guardarReparto(id: Long, partes: List<ParteReparto>): Boolean =
        api.guardarReparto(
            id = id,
            body = SetRepartoBody(
                partes = partes.map { parte ->
                    ViaticoParteBody(
                        actividadId = parte.actividadId,
                        monto = Dinero.aApi(parte.centavos),
                        nota = parte.nota?.trim()?.takeIf { it.isNotEmpty() },
                    )
                },
            ),
        ).seEncolo()

    /**
     * Autoriza el viático. [centavosAprobados] recorta la cifra («te doy 800, no
     * 1,200»); nulo autoriza lo solicitado. El servidor no admite subirla.
     *
     * Autorizar, rechazar y marcar pagado nunca se encolan (ver
     * `OfflineHttpInterceptor.SOLO_EN_LINEA`): son decisiones que el API todavía
     * puede rechazar, y encoladas darían por hecho algo que no pasó.
     */
    suspend fun aprobar(id: Long, centavosAprobados: Long?, nota: String?) {
        api.resolver(
            id = id,
            body = ResolverViaticoBody(
                action = "approve",
                note = nota?.trim()?.takeIf { it.isNotEmpty() },
                montoAprobado = centavosAprobados?.takeIf { it > 0L }?.let { Dinero.aApi(it) },
            ),
        ).close()
    }

    suspend fun rechazar(id: Long, nota: String?) {
        api.resolver(
            id = id,
            body = ResolverViaticoBody(
                action = "reject",
                note = nota?.trim()?.takeIf { it.isNotEmpty() },
            ),
        ).close()
    }

    /**
     * Registra el depósito de [centavos] con la evidencia de la transferencia (`viatics/panel/:id/pagar`). Sin [comprobante] solo
     * cuando la nómina ya lo devolvió todo y no hay nada que depositar.
     */
    suspend fun pagarConComprobante(id: Long, comprobante: GeoPhoto?, centavos: Long) {
        api.pagarConComprobante(id, comprobante?.parteJpeg("comprobante", "comprobante-pago.jpg"), texto(importe(centavos))).close()
    }

    /** Retira mi solicitud pendiente (`POST viatics/:id/cancelar`). El motivo es opcional. */
    /** Regresa la decisión de un viático (`POST viatics/:id/revertir`). Sin cola: la API puede negarlo. */
    suspend fun revertir(id: Long, motivo: String) {
        apiSinCola.revertir(id, RevertirViaticoBody(motivo = motivo.trim())).close()
    }

    suspend fun cancelar(id: Long, motivo: String?) {
        apiSinCola.cancelar(id, CancelarSolicitudBody(motivo = motivo?.trim()?.takeIf { it.isNotEmpty() })).close()
    }

    /**
     * Corrige mi solicitud mientras nadie la haya revisado (`PATCH viatics/:id`). Solo viajan los campos que cambiaron; con [centavos]
     * en un viático ya repartido, [deshacerReparto] manda `partes: []` (el servidor exige un reparto que cuadre en el mismo guardado).
     */
    suspend fun editar(id: Long, cambios: ViaticoCambios) {
        apiSinCola.editar(
            id,
            EditarViaticoBody(
                categoria = cambios.categoria,
                motivo = cambios.motivo,
                montoSolicitado = cambios.centavos?.let { Dinero.aApi(it) },
                partes = if (cambios.centavos != null && cambios.deshacerReparto) emptyList() else null,
            ),
        ).close()
    }

    private fun texto(valor: String): RequestBody = valor.toRequestBody(textMedia)

    /**
     * Centavos → el texto del multipart, con dos decimales siempre.
     *
     * `class-transformer` lo convierte a número antes de validarlo, y así nunca
     * viaja una notación científica ni un `1.0E-4` que `@IsNumber` rechace.
     */
    private fun importe(centavos: Long): String = Dinero.formatear(centavos).replace(",", "")

    /** `data:image/jpeg;base64,…` → parte binaria del multipart. */
    private fun parteFoto(foto: GeoPhoto, nombre: String): MultipartBody.Part {
        val bytes = jpegBytes(foto.dataUrl) ?: ByteArray(0)
        return MultipartBody.Part.createFormData(
            "ticketEvidencia",
            nombre,
            bytes.toRequestBody(jpegMedia),
        )
    }

    /** Alta con su id (para «Deshacer»); sin red el id no existe todavía. */
    private fun ResponseBody.alta(): AltaViatico = use { body ->
        val texto = body.string()
        if (texto.contains("\"queued\":true")) return@use AltaViatico(encolado = true, id = null)
        val id = runCatching { org.json.JSONObject(texto.trim()).optLong("id", 0L) }.getOrNull()?.takeIf { it > 0L }
        AltaViatico(encolado = false, id = id)
    }

    /** El interceptor offline contesta `{"queued":true}` a las mutaciones sin red. */
    private fun ResponseBody.seEncolo(): Boolean = use { body ->
        body.string().contains("\"queued\":true")
    }

    private companion object {
        fun jpegBytes(dataUrl: String): ByteArray? {
            val coma = dataUrl.indexOf(',')
            if (coma < 0) return null
            return runCatching { Base64.decode(dataUrl.substring(coma + 1), Base64.NO_WRAP) }.getOrNull()
        }
    }
}

/** Lo que regresa pedir un viático: si quedó en la cola sin red, o su id para poder deshacerlo. */
data class AltaViatico(val encolado: Boolean, val id: Long?)
