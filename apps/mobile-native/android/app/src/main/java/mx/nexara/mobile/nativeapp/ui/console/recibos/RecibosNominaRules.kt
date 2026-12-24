package mx.nexara.mobile.nativeapp.ui.console.recibos

import java.time.LocalDate
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.ReciboCorreoDto
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.ui.console.pagos.PagoSemanalRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/**
 * Textos y reglas de los recibos de nómina (`docs/RECIBOS-NOMINA.md`). Sin Android: se prueba solo. La regla de negocio vive
 * en el API (quién firma, quién emite, qué estado sigue); aquí solo se lee lo que el API manda y se dice en español.
 */
object RecibosNominaRules {

    const val PENDIENTE_FIRMA = "PENDIENTE_FIRMA"
    const val FIRMADO = "FIRMADO"
    const val ANULADO = "ANULADO"

    /** El motivo de anular pide al menos 5 letras (`anular` del API). */
    const val MIN_MOTIVO = 5

    /** Lo que se le dice a quien emitió el pago cuando el API ya mandó el recibo a firma. */
    const val AVISO_RECIBO_ENVIADO = "Recibo enviado para firma"

    /** Tonos neutrales: la pantalla los traduce a los del sistema de diseño (`NxTone`). */
    enum class Tono { NEUTRO, AVISO, EXITO, PELIGRO, INFO }

    // ── Estado del recibo ────────────────────────────────────────────────────

    fun etiquetaEstado(estado: String?): String = when (estado) {
        PENDIENTE_FIRMA -> "Por firmar"
        FIRMADO -> "Firmado"
        ANULADO -> "Anulado"
        else -> "Sin estado"
    }

    fun tonoEstado(estado: String?): Tono = when (estado) {
        PENDIENTE_FIRMA -> Tono.AVISO
        FIRMADO -> Tono.EXITO
        ANULADO -> Tono.PELIGRO
        else -> Tono.NEUTRO
    }

    /** Cuántos recibos esperan la firma de la persona (el contador de Perfil). */
    fun porFirmar(items: List<ReciboNominaDto>?): Int = items.orEmpty().count { it.estado == PENDIENTE_FIRMA }

    /** Por firmar primero (lo que pide algo de ti), y luego del más reciente al más viejo. */
    fun ordenar(items: List<ReciboNominaDto>?): List<ReciboNominaDto> =
        items.orEmpty().sortedWith(
            compareByDescending<ReciboNominaDto> { it.estado == PENDIENTE_FIRMA }
                .thenByDescending { it.emitidoAt.orEmpty() }
                .thenByDescending { it.id ?: 0L },
        )

    /** «14 al 20 dic» a partir del lunes de la semana. */
    fun semanaCorta(semana: String?): String =
        runCatching { PagoSemanalRules.titulo(LocalDate.parse(semana.orEmpty().take(10))) }.getOrDefault(semana.orEmpty())

    /** De qué días es: «Semana del 14 al 20 de diciembre de 2026» o «Del 1 al 15 de diciembre de 2026». */
    fun tituloPeriodo(r: ReciboNominaDto): String =
        r.periodo?.trim()?.takeIf { it.isNotEmpty() } ?: "Semana del ${semanaCorta(r.semana)}"

    /** «14 al 20 de diciembre de 2026» (el periodo del texto de conformidad, igual que `periodoLargo` del API). */
    fun periodoLargo(inicio: String, fin: String): String {
        val meses = listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")
        val (a1, m1, d1) = inicio.take(10).split('-').map { it.toInt() }
        val (a2, m2, d2) = fin.take(10).split('-').map { it.toInt() }
        return when {
            inicio.take(10) == fin.take(10) -> "$d1 de ${meses[m1 - 1]} de $a1"
            a1 == a2 && m1 == m2 -> "$d1 al $d2 de ${meses[m2 - 1]} de $a2"
            a1 == a2 -> "$d1 de ${meses[m1 - 1]} al $d2 de ${meses[m2 - 1]} de $a2"
            else -> "$d1 de ${meses[m1 - 1]} de $a1 al $d2 de ${meses[m2 - 1]} de $a2"
        }
    }

    /** «14–20 dic 2026» para la fila de una lista (mismo texto que iPhone, `periodoCorto`). */
    fun periodoCorto(inicio: String, fin: String): String {
        val meses = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
        val (a1, m1, d1) = inicio.take(10).split('-').map { it.toInt() }
        val (a2, m2, d2) = fin.take(10).split('-').map { it.toInt() }
        return when {
            inicio.take(10) == fin.take(10) -> "$d1 ${meses[m1 - 1]} $a1"
            a1 == a2 && m1 == m2 -> "$d1–$d2 ${meses[m2 - 1]} $a2"
            a1 == a2 -> "$d1 ${meses[m1 - 1]} – $d2 ${meses[m2 - 1]} $a2"
            else -> "$d1 ${meses[m1 - 1]} $a1 – $d2 ${meses[m2 - 1]} $a2"
        }
    }

    /** Una línea para la fila de la lista: «RN-2026-00012 · $1,234.00». */
    fun resumenDeFila(r: ReciboNominaDto): String =
        listOfNotNull(r.folio?.takeIf { it.isNotBlank() }, r.total?.let { NxFormat.money(it, r.moneda) }).joinToString(" · ")

    /** El texto de conformidad que se firma: el mismo del PDF (`textoConformidad` de `recibo-reglas.ts`). */
    fun textoConformidad(
        nombre: String,
        total: String,
        totalLetra: String,
        periodo: String,
        empresa: String = EMPRESA_POR_OMISION,
    ): String {
        // Igual que el API: solo se quitan los paréntesis si envuelven todo («(Mil pesos 00/100 M.N.)»).
        val t = totalLetra.trim()
        val letra = if (t.length >= 2 && t.startsWith("(") && t.endsWith(")")) t.substring(1, t.length - 1) else t
        return "Yo, $nombre, recibí de $empresa la cantidad de $total ($letra) por concepto de mi pago de nómina del periodo " +
            "$periodo, con el detalle de este recibo. Estoy de acuerdo con el importe y lo firmo de conformidad."
    }

    /** El recibo no manda el nombre de la empresa; el PDF dice «NEXARA» cuando la empresa no tiene nombre comercial. */
    const val EMPRESA_POR_OMISION = "NEXARA"

    /** El texto de conformidad de un recibo, con sus cifras. */
    fun conformidadDe(r: ReciboNominaDto): String = textoConformidad(
        nombre = r.nombre.orEmpty(),
        total = NxFormat.money(r.total, r.moneda),
        totalLetra = r.totalLetra.orEmpty(),
        periodo = if (!r.semana.isNullOrBlank() && !r.fin.isNullOrBlank()) periodoLargo(r.semana, r.fin) else semanaCorta(r.semana),
    )

    // ── Firma ────────────────────────────────────────────────────────────────

    const val TEXTO_ACEPTO = "Recibí el pago y estoy de acuerdo"

    /**
     * ¿Se puede mandar la firma? El API repite la validación; aquí se evita ir y volver con algo que ya se sabe que fallará.
     * `null` = sí. [trazoOk] sale de [FirmaReglas.trazoSuficiente].
     */
    fun faltaParaFirmar(acepto: Boolean, trazoOk: Boolean): String? = when {
        !acepto -> "Marca que recibiste el pago y estás de acuerdo"
        !trazoOk -> "Traza tu firma con el dedo"
        else -> null
    }

    // ── Correos ──────────────────────────────────────────────────────────────

    fun etiquetaCorreo(estado: String?): String = when (estado) {
        "ENVIADO" -> "Enviado"
        "ENTREGADO" -> "Entregado"
        "ABIERTO" -> "Abierto"
        "REBOTADO" -> "Rebotado"
        "ERROR" -> "Error"
        "NO_ENVIADO" -> "No enviado"
        else -> "Sin estado"
    }

    fun tonoCorreo(estado: String?): Tono = when (estado) {
        "ENVIADO" -> Tono.INFO
        "ENTREGADO", "ABIERTO" -> Tono.EXITO
        "REBOTADO", "ERROR" -> Tono.PELIGRO
        "NO_ENVIADO" -> Tono.AVISO
        else -> Tono.NEUTRO
    }

    fun tipoCorreo(tipo: String?): String = when (tipo) {
        "EMITIDO" -> "Recibo para firma"
        "FIRMADO" -> "Recibo firmado"
        else -> "Correo del recibo"
    }

    /** «Modo prueba» (llega al buzón de pruebas, no a la persona) o «Correo apagado»; `null` en modo real. */
    fun etiquetaModo(modo: String?): String? = when (modo) {
        "prueba" -> "Modo prueba"
        "apagado" -> "Correo apagado"
        else -> null
    }

    /** ¿Un correo se puede abrir embebido? Solo los que salieron: el HTML se guarda al mandarlo. */
    fun sePuedeVerCorreo(c: ReciboCorreoDto): Boolean = (c.id ?: 0L) > 0L && c.estado != "NO_ENVIADO"

    /** Lo último que se sabe del correo: abierto, entregado o enviado, con su hora de México; o por qué falló. */
    fun detalleDeCorreo(c: ReciboCorreoDto): String {
        val cuando = when (c.estado) {
            "ABIERTO" -> c.abiertoAt?.let { "Abierto ${NxFormat.dateTime(it)}" }
            "ENTREGADO" -> c.entregadoAt?.let { "Entregado ${NxFormat.dateTime(it)}" }
            else -> null
        } ?: c.enviadoAt?.let { "Enviado ${NxFormat.dateTime(it)}" }
        val falla = c.error?.takeIf { it.isNotBlank() && (c.estado == "REBOTADO" || c.estado == "ERROR" || c.estado == "NO_ENVIADO") }
        return listOfNotNull(
            c.para?.takeIf { it.isNotBlank() },
            cuando,
            etiquetaModo(c.modo),
            falla,
        ).joinToString(" · ")
    }

    // ── Dirección: Pago semanal ──────────────────────────────────────────────

    /**
     * El recibo que cuenta de una persona en la semana: el vigente (por firmar o firmado); si solo hay anulados, el último.
     * El API ordena por estado y luego por id descendente, pero aquí no se depende de eso.
     */
    fun vigenteDe(recibos: List<ReciboNominaDto>): ReciboNominaDto? =
        recibos.filter { it.estado != ANULADO }.maxByOrNull { it.id ?: 0L } ?: recibos.maxByOrNull { it.id ?: 0L }

    fun porPersona(items: List<ReciboNominaDto>?): Map<Long, ReciboNominaDto> =
        items.orEmpty()
            .filter { it.userId != null }
            .groupBy { it.userId!! }
            .mapNotNull { (userId, lista) -> vigenteDe(lista)?.let { userId to it } }
            .toMap()

    /** ¿Hay un recibo vigente (no anulado) de esa persona? Con uno vigente no se emite otro (el API contesta 409). */
    fun tieneVigente(recibo: ReciboNominaDto?): Boolean = recibo != null && recibo.estado != ANULADO

    /**
     * «Emitir recibo» solo si el CEO puede emitir, la semana de la persona quedó pagada completa y no hay un recibo vigente.
     * Con recibo anulado sí se puede volver a emitir (el API lo permite).
     */
    fun puedeEmitir(puedeEmitirElUsuario: Boolean, estadoFila: String?, recibo: ReciboNominaDto?): Boolean =
        puedeEmitirElUsuario && estadoFila == "pagado" && !tieneVigente(recibo)

    /** Lo que se agrega a la fila de la persona en Pago semanal; `null` mientras no hay nada que decir del recibo. */
    fun etiquetaEnSemana(estadoFila: String?, recibo: ReciboNominaDto?): String? = when {
        recibo != null && recibo.estado == ANULADO -> "Recibo anulado"
        recibo != null -> "Recibo ${etiquetaEstado(recibo.estado).lowercase(Locale.ROOT)}"
        estadoFila == "pagado" -> "Sin recibo"
        else -> null
    }

    fun tonoEnSemana(estadoFila: String?, recibo: ReciboNominaDto?): Tono = when {
        recibo != null -> tonoEstado(recibo.estado)
        estadoFila == "pagado" -> Tono.AVISO
        else -> Tono.NEUTRO
    }

    // ── Dirección: anular ────────────────────────────────────────────────────

    fun motivoValido(motivo: String): Boolean = motivo.trim().length >= MIN_MOTIVO

    fun faltaMotivo(motivo: String): String? =
        if (motivoValido(motivo)) null else "Escribe por qué se anula (al menos $MIN_MOTIVO letras)"
}
