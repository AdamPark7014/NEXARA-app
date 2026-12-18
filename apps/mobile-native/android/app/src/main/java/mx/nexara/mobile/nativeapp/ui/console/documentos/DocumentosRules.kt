package mx.nexara.mobile.nativeapp.ui.console.documentos

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.DocumentoDatosBody
import mx.nexara.mobile.nativeapp.data.api.DocumentoFilaDto

/**
 * Documentos (`/erp/documentos`), sin Android: `DocumentosRulesTest`. Mismos nombres, textos y validación que
 * `apps/web/lib/documentos-api.ts`; la regla dura (quién edita, qué no se cambia emitido) vive en la API.
 */
object DocumentosRules {

    enum class Tipo(val clave: String, val nombre: String) {
        CARTA("CARTA", "Carta"),
        OFICIO("OFICIO", "Oficio"),
        INFORME("INFORME", "Informe técnico"),
        CONSTANCIA("CONSTANCIA", "Constancia"),
        CONTRATO("CONTRATO", "Contrato"),
        OTRO("OTRO", "Otro"),
        ;

        companion object {
            fun de(clave: String?): Tipo = entries.firstOrNull { it.clave == clave } ?: OTRO
        }
    }

    enum class Destino(val clave: String, val nombre: String, val pestana: String) {
        PROYECTO("PROYECTO", "Proyecto", "Proyectos"),
        SERVICIO("SERVICIO", "Servicio", "Servicios"),
        OPERATIVO("OPERATIVO", "Cliente final", "Clientes finales"),
        INTERNO("INTERNO", "Interno", "Internos"),
        ;

        companion object {
            fun de(clave: String?): Destino = entries.firstOrNull { it.clave == clave } ?: INTERNO
        }
    }

    /** Pestañas de la lista: «Todos» y luego cada destino. */
    val PESTANAS: List<Destino?> = listOf(null) + Destino.entries

    fun etiquetaPestana(d: Destino?): String = d?.pestana ?: "Todos"

    enum class Estado(val clave: String?, val etiqueta: String) {
        TODOS(null, "Todos"),
        BORRADOR("BORRADOR", "Borradores"),
        EMITIDO("EMITIDO", "Emitidos"),
    }

    /** Lo que se escribe en el editor. */
    data class Datos(
        val tipo: Tipo = Tipo.CARTA,
        val titulo: String = "",
        val destinatario: String = "",
        val atencion: String = "",
        val cuerpo: String = "",
        val destino: Destino = Destino.INTERNO,
        val proyecto: Pair<Long, String>? = null,
        val servicioCliente: Pair<Long, String>? = null,
        val clienteFinal: Pair<Long, String>? = null,
        val servicioTicketId: Long? = null,
    ) {
        /** Cambiar de destino suelta lo elegido antes, como la web. */
        fun conDestino(d: Destino): Datos =
            if (d == destino) this else copy(destino = d, proyecto = null, servicioCliente = null, clienteFinal = null, servicioTicketId = null)

        fun eleccion(): Pair<Long, String>? = when (destino) {
            Destino.PROYECTO -> proyecto
            Destino.SERVICIO -> servicioCliente
            Destino.OPERATIVO -> clienteFinal
            Destino.INTERNO -> null
        }

        fun conEleccion(e: Pair<Long, String>?): Datos = when (destino) {
            Destino.PROYECTO -> copy(proyecto = e)
            Destino.SERVICIO -> copy(servicioCliente = e, servicioTicketId = null)
            Destino.OPERATIVO -> copy(clienteFinal = e)
            Destino.INTERNO -> this
        }

        fun aBody(): DocumentoDatosBody = DocumentoDatosBody(
            tipo = tipo.clave,
            titulo = titulo.trim(),
            destinatario = destinatario.trim(),
            atencion = atencion.trim(),
            cuerpo = cuerpo,
            destino = destino.clave,
            proyectoId = proyecto?.first.takeIf { destino == Destino.PROYECTO },
            servicioClienteId = servicioCliente?.first.takeIf { destino == Destino.SERVICIO },
            servicioTicketId = servicioTicketId.takeIf { destino == Destino.SERVICIO },
            clienteFinalId = clienteFinal?.first.takeIf { destino == Destino.OPERATIVO },
        )
    }

    /** La ficha del servidor, lista para el editor. */
    fun desde(f: DocumentoFilaDto): Datos = Datos(
        tipo = Tipo.de(f.tipo),
        titulo = f.titulo.orEmpty(),
        destinatario = f.destinatario.orEmpty(),
        atencion = f.atencion.orEmpty(),
        cuerpo = f.cuerpo.orEmpty(),
        destino = Destino.de(f.destino),
        proyecto = f.proyecto?.id?.let { it to (f.proyecto.title?.trim()?.ifEmpty { null } ?: "Proyecto $it") },
        servicioCliente = f.servicioClienteId?.let { it to (f.servicio?.trim()?.ifEmpty { null } ?: "Cliente de servicio") },
        clienteFinal = f.clienteFinal?.id?.let { it to (f.clienteFinal.nombre?.trim()?.ifEmpty { null } ?: "Cliente final") },
        servicioTicketId = f.servicioTicketId,
    )

    /** Lo que falta para guardar, en palabras (null = listo). Igual que `faltaParaGuardar` de la web. */
    fun falta(d: Datos): String? = when {
        d.titulo.trim().length < 4 -> "escribe el asunto"
        d.destino == Destino.PROYECTO && d.proyecto == null -> "elige el proyecto"
        d.destino == Destino.SERVICIO && d.servicioCliente == null -> "elige el cliente de servicio"
        d.destino == Destino.OPERATIVO && d.clienteFinal == null -> "elige el cliente final"
        d.cuerpo.trim().length < 10 -> "escribe el contenido"
        else -> null
    }

    /** A qué va ligado, corto, para la fila. */
    fun ligaDe(f: DocumentoFilaDto): String = when (Destino.de(f.destino)) {
        Destino.PROYECTO -> f.proyecto?.title?.trim()?.ifEmpty { null } ?: "Proyecto"
        Destino.OPERATIVO -> f.clienteFinal?.nombre?.trim()?.ifEmpty { null } ?: "Cliente final"
        Destino.SERVICIO -> f.servicio?.trim()?.ifEmpty { null } ?: "Cliente de servicio"
        Destino.INTERNO -> "Interno"
    }

    fun emitido(f: DocumentoFilaDto?): Boolean = f?.estado == "EMITIDO"

    fun estadoTexto(f: DocumentoFilaDto): String = if (emitido(f)) "Emitido" else "Borrador"

    /** «DOC-0012 · Carta · Para IPADE». */
    fun secundario(f: DocumentoFilaDto): String = buildList {
        f.folio?.trim()?.ifEmpty { null }?.let(::add)
        add(Tipo.de(f.tipo).nombre)
        f.destinatario?.trim()?.ifEmpty { null }?.let { add("Para $it") }
    }.joinToString(" · ")

    /** Solo su autor (o la plataforma) cambia un borrador; emitido ya no. La API lo vuelve a revisar. */
    fun puedeEditar(f: DocumentoFilaDto?, miId: Long?, superAdmin: Boolean): Boolean {
        if (f == null) return true
        if (emitido(f)) return false
        return superAdmin || f.createdById == null || f.createdById == miId
    }

    private val FECHA = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.forLanguageTag("es-MX"))
    private val MEXICO = ZoneId.of("America/Mexico_City")

    /** «17 dic 2026», en hora de México; vacío si no se entiende. */
    fun fecha(iso: String?): String = iso?.let {
        runCatching { FECHA.format(Instant.parse(it).atZone(MEXICO)).replace(".", "") }.getOrNull()
    }.orEmpty()

    fun fechaDe(f: DocumentoFilaDto): String = fecha(f.emitidoAt ?: f.updatedAt)

    fun vacioTitulo(hayFiltro: Boolean): String = if (hayFiltro) "Nada con estos filtros" else "Sin documentos"

    fun vacioDetalle(hayFiltro: Boolean): String =
        if (hayFiltro) "Prueba con otro filtro o búsqueda."
        else "Una carta, un oficio o un informe sale con la misma portada que las cotizaciones."
}
