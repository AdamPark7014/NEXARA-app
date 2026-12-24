package mx.nexara.mobile.nativeapp.ui.console.ventas

import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.PuedesMandarDto
import mx.nexara.mobile.nativeapp.data.api.SeguimientoDto
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Ventas en el teléfono (puntos 9.1, 9.2 y 5.4 de la reestructura). Adam, 13-12-2026: «hay gente que está en campo
 * pero trae clientes… su perfil también sea de vendedor, lo cual le va a habilitar… leads, pipeline».
 *
 * Espejo de `apps/web/lib/ventas-api.ts` y `operativo-api.ts` solo en lo que se pinta: la regla (quién entra, qué
 * ve, a quién reconoce como cliente) vive en la API. Sin Android: `VentasRulesTest`.
 */
object VentasRules {
    enum class Seccion(val etiqueta: String) { PROSPECTOS("Prospectos"), EMBUDO("Embudo") }

    enum class Vista(val api: String, val etiqueta: String) {
        MIOS("mios", "Míos"),
        SIN_DUENO("sin_dueno", "Sin dueño"),
        EQUIPO("equipo", "Equipo"),
    }

    enum class Estado(val api: String, val etiqueta: String) {
        ABIERTOS("abiertos", "Abiertos"),
        PERDIDOS("perdidos", "Perdidos"),
        CONVERTIDOS("convertidos", "Convertidos"),
    }

    /** «Sin dueño» solo en prospectos (toda oportunidad nace con quien la lleva); «Equipo» solo a quien lo ve. */
    /** Dirección y externas (sin actividades propias) abren en el equipo; el resto, en lo suyo. */
    fun vistaInicial(soloSupervisa: Boolean): Vista = if (soloSupervisa) Vista.EQUIPO else Vista.MIOS

    fun vistas(seccion: Seccion, veEquipo: Boolean): List<Vista> = buildList {
        add(Vista.MIOS)
        if (seccion == Seccion.PROSPECTOS) add(Vista.SIN_DUENO)
        if (veEquipo) add(Vista.EQUIPO)
    }

    /** El embudo no tiene «Sin dueño»: se queda en «Míos». */
    fun vistaDelEmbudo(v: Vista): Vista = if (v == Vista.EQUIPO) Vista.EQUIPO else Vista.MIOS

    private val ESTADO = mapOf(
        "NEW" to "Nuevo",
        "NURTURING" to "En seguimiento",
        "QUALIFIED" to "Calificado",
        "LOST" to "Perdido",
        "CONVERTED" to "Convertido",
    )

    private val ABIERTOS = setOf("NEW", "NURTURING", "QUALIFIED")

    fun etiquetaEstado(estado: String?): String = estado?.let { ESTADO[it] } ?: estado.orEmpty()

    fun tonoEstado(estado: String?): NxTone = when (estado) {
        "NEW" -> NxTone.Info
        "QUALIFIED", "CONVERTED" -> NxTone.Success
        "LOST" -> NxTone.Danger
        else -> NxTone.Neutral
    }

    /** Los orígenes que elige el vendedor al dar de alta (los mismos que valida la API). */
    val ORIGENES: List<Pair<String, String>> = listOf(
        "recomendacion" to "Recomendación",
        "visita" to "Visita",
        "llamada" to "Llamada",
        "redes" to "Redes sociales",
        "evento" to "Evento",
        "cliente_actual" to "Cliente actual",
        "otro" to "Otro",
    )

    /** Lo que eligió el vendedor, o «Sitio web» para lo que entra por el formulario público. */
    fun etiquetaOrigen(origen: String?): String {
        val o = origen?.trim().orEmpty()
        if (o.isEmpty()) return "Sin origen"
        ORIGENES.firstOrNull { it.first == o }?.let { return it.second }
        if (Regex("contact|web|sitio|nexara\\.com", RegexOption.IGNORE_CASE).containsMatchIn(o)) return "Sitio web"
        return o
    }

    /** A dónde se mueve una oportunidad: las cinco etapas, ganarla o perderla. */
    val ETAPAS: List<Pair<String, String>> = listOf(
        "DISCOVERY" to "Primer contacto",
        "QUALIFICATION" to "Levantamiento",
        "PROPOSAL" to "Cotización enviada",
        "NEGOTIATION" to "Negociación",
        "CLOSING" to "Por cerrar",
        "WON" to "Ganada",
        "LOST" to "Perdida",
    )

    fun etiquetaEtapa(etapa: String?): String = ETAPAS.firstOrNull { it.first == etapa }?.second ?: etapa.orEmpty()

    /** «Ana Ruiz · TaskUs», o lo que haya para nombrar a quien escribe. */
    fun quienEs(p: ProspectoDto): String {
        val nombres = listOfNotNull(p.nombre, p.empresa).map { it.trim() }.filter { it.isNotEmpty() }
        if (nombres.isNotEmpty()) return nombres.joinToString(" · ")
        return p.correo?.trim()?.ifEmpty { null } ?: p.telefono?.trim()?.ifEmpty { null } ?: "Sin nombre"
    }

    private const val TITULO_MAX = 80

    /** La primera frase de lo que escribió, como punto de partida para el título. Nunca corta una palabra. */
    fun tituloSugerido(mensaje: String?): String {
        val texto = mensaje.orEmpty().trim()
        val primera = texto.split('\n').first()
        val corte = Regex("(?<=[.!?…])\\s").find(primera)?.range?.first
        val frase = (if (corte != null) primera.substring(0, corte) else primera).trim().trimEnd('.', '!', '?', '…').trim()
        if (frase.length <= TITULO_MAX) return frase
        val espacio = frase.lastIndexOf(' ', TITULO_MAX)
        return frase.substring(0, if (espacio > 20) espacio else TITULO_MAX).trim()
    }

    /** Por qué creemos que ya es cliente, dicho con palabras. */
    fun razonEnPalabras(por: String?): String = when (por) {
        "correo" -> "mismo correo"
        "telefono" -> "mismo teléfono"
        "nombre" -> "mismo nombre"
        "dominio" -> "correo de la misma empresa"
        else -> "datos parecidos"
    }

    /** «Mandar a proyecto de IPADE». */
    fun textoMandar(c: ClienteReconocidoDto): String = "Mandar a ${c.vertiente.orEmpty()} de ${c.nombre.orEmpty()}"

    fun puede(puedes: PuedesMandarDto?, c: ClienteReconocidoDto): Boolean = when (c.vertiente) {
        "proyecto" -> puedes?.proyecto == true
        "servicio" -> puedes?.servicio == true
        else -> false
    }

    /** Lo que se puede hacer con un prospecto en Ventas, con la misma regla que la web (la API vuelve a revisar). */
    data class Acciones(
        val tomar: Boolean = false,
        val convertir: Boolean = false,
        val agendar: Boolean = false,
        val mandar: List<ClienteReconocidoDto> = emptyList(),
        val perder: Boolean = false,
        val reabrir: Boolean = false,
        /** «Lo lleva Iván», cuando es de otra persona. */
        val loLleva: String? = null,
    ) {
        val alguna: Boolean get() = tomar || convertir || agendar || mandar.isNotEmpty() || perder || reabrir
    }

    fun acciones(p: ProspectoDto, veEquipo: Boolean, puedes: PuedesMandarDto?): Acciones {
        val abierto = p.estado?.let { it in ABIERTOS } == true
        val sinDueno = p.tomadoPor == null
        val loLlevo = p.mio == true || veEquipo
        val lleva = p.tomadoPor?.nombre?.trim()?.ifEmpty { null }?.takeIf { p.mio != true }
        return when {
            sinDueno && abierto -> Acciones(tomar = true)
            abierto && loLlevo -> Acciones(
                convertir = true,
                agendar = true,
                mandar = p.yaEsCliente.orEmpty().filter { puede(puedes, it) },
                perder = true,
                loLleva = lleva,
            )
            p.estado == "LOST" && (loLlevo || sinDueno) -> Acciones(reabrir = true, loLleva = lleva)
            else -> Acciones(loLleva = lleva)
        }
    }

    /** Lo que falta para guardar un prospecto, con las mismas reglas y textos del servidor. null = se puede. */
    fun faltaEnProspecto(nombre: String, empresa: String, telefono: String, correo: String): String? {
        if (nombre.isBlank() && empresa.isBlank()) return "Escribe el nombre de la persona o de la empresa."
        val c = correo.trim()
        val t = telefono.trim()
        if (c.isEmpty() && t.isEmpty()) return "Deja un teléfono o un correo para poder buscarlo."
        if (c.isNotEmpty() && !Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$").matches(c)) return "El correo no se ve bien escrito."
        if (t.isNotEmpty() && t.count(Char::isDigit) < 7) return "El teléfono lleva al menos 7 dígitos."
        return null
    }

    /** El monto que escribió: vacío = 0; null si no se entiende o es negativo. */
    fun monto(texto: String): Double? {
        val t = texto.trim().replace(",", "").replace("$", "")
        if (t.isEmpty()) return 0.0
        return t.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0.0 }
    }

    /** El monto guardado, listo para corregirlo: «12500» o «1234.5». */
    fun montoEditable(n: Double?): String = when {
        n == null || n <= 0.0 -> ""
        n == Math.rint(n) -> n.toLong().toString()
        else -> n.toString()
    }

    fun faltaEnOportunidad(titulo: String, valor: String): String? = when {
        titulo.isBlank() -> "Escribe de qué es la oportunidad."
        monto(valor) == null -> "Escribe el monto con números, por ejemplo 12500."
        else -> null
    }

    fun faltaEnMotivo(motivo: String): String? = if (motivo.isBlank()) "Di por qué se perdió: sirve para vender mejor." else null

    fun faltaEnMandar(destino: String?, titulo: String): String? =
        if (titulo.isNotBlank()) null else if (destino == "proyecto") "Escribe el nombre del proyecto." else "Escribe qué pide el cliente."

    /** El aviso al terminar de mandar un prospecto (los textos de la web). */
    fun avisoMandado(destino: String?, cliente: String?, folio: String?): String =
        if (destino == "proyecto") "Proyecto abierto para ${cliente.orEmpty()}."
        else "Ticket ${folio?.let { "$it " }.orEmpty()}levantado para ${cliente.orEmpty()}."

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    private fun diaMes(iso: String): String? {
        val p = iso.trim().take(10).split("-")
        if (p.size != 3) return null
        val m = p[1].toIntOrNull()?.takeIf { it in 1..12 } ?: return null
        val d = p[2].toIntOrNull() ?: return null
        return "$d ${MESES[m - 1]}"
    }

    /** «Cierra 20 ene», «Debió cerrar 10 dic» o «Sin fecha de cierre»; el Boolean dice si ya se pasó. */
    fun textoCierre(iso: String?, hoy: String): Pair<String, Boolean> {
        val dia = iso?.trim()?.take(10)?.takeIf { it.length == 10 } ?: return "Sin fecha de cierre" to false
        val texto = diaMes(dia) ?: return "Sin fecha de cierre" to false
        val vencida = dia < hoy
        return "${if (vencida) "Debió cerrar" else "Cierra"} $texto" to vencida
    }

    /** «15 dic»: el día en que escribió, en hora de México. */
    fun diaCorto(iso: String?): String? {
        val t = iso?.trim()?.takeIf { it.length >= 19 } ?: return null
        return runCatching {
            val entrada = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.ROOT)
                .apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }
            val fecha = entrada.parse(t.take(19)) ?: return null
            val salida = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT)
                .apply { timeZone = java.util.TimeZone.getTimeZone("America/Mexico_City") }
            diaMes(salida.format(fecha))
        }.getOrNull()
    }

    /** «Ya es cliente · Recomendación · 15 dic». */
    fun detalle(p: ProspectoDto): String =
        listOfNotNull("Ya es cliente".takeIf { p.yaEsCliente.orEmpty().isNotEmpty() }, etiquetaOrigen(p.origen), diaCorto(p.creado))
            .joinToString(" · ")

    /** «$12,500»: pesos sin centavos, como el embudo de la web. */
    fun pesos(n: Double?): String = OperativoRules.pesos(Math.round(n ?: 0.0).toDouble())

    fun oportunidades(n: Int): String = if (n == 1) "1 oportunidad abierta" else "$n oportunidades abiertas"

    // ── Seguimientos ────────────────────────────────────────────────────────

    val TIPOS: List<Pair<String, String>> = listOf(
        "llamada" to "Llamada",
        "whatsapp" to "WhatsApp",
        "correo" to "Correo",
        "visita" to "Visita",
        "reunion" to "Reunión",
        "otro" to "Otro",
    )

    private val VERBOS = mapOf("llamada" to "Llamar", "whatsapp" to "WhatsApp", "correo" to "Correo", "visita" to "Visita", "reunion" to "Reunión")

    val ATAJOS: List<Pair<Int, String>> = listOf(0 to "Hoy", 1 to "Mañana", 3 to "En 3 días", 7 to "En una semana")

    val RESPUESTAS = listOf("No contestó", "Quiere que lo visitemos", "Pidió cotización", "Lo está pensando")

    private val DIAS_DE_SEMANA = listOf("jue", "vie", "sáb", "dom", "lun", "mar", "mié")

    fun diaEn(dias: Int, hoy: String): String = OperativoRules.deDia((OperativoRules.diaDe(hoy) ?: 0L) + dias)

    /** Del día y la hora elegidos (en México) al instante que guarda la API. México va en UTC-6 todo el año. */
    fun instante(dia: String, hora: String): String = "${dia}T${hora.ifBlank { "12:00" }}:00-06:00"

    /** El día y la hora de México de un instante de la API: `2026-12-24` y `12:00`. */
    private fun enMexico(iso: String?): java.time.ZonedDateTime? = runCatching {
        java.time.OffsetDateTime.parse(iso.orEmpty().trim()).atZoneSameInstant(java.time.ZoneId.of("America/Mexico_City"))
    }.getOrNull()

    /** «hoy», «mañana», «jue 17», «ayer», «hace 6 días», y a cuántos días está: contado en días de México. */
    fun cuandoToca(dia: String, hoy: String): Pair<String, Long>? {
        val d = OperativoRules.diaDe(dia) ?: return null
        val n = d - (OperativoRules.diaDe(hoy) ?: return null)
        val texto = when {
            n == 0L -> "hoy"
            n == 1L -> "mañana"
            n == -1L -> "ayer"
            n < 0 -> "hace ${-n} días"
            n < 7 -> "${DIAS_DE_SEMANA[(d % 7).toInt()]} ${dia.takeLast(2).toIntOrNull() ?: 0}"
            else -> diaMes(dia) ?: dia
        }
        return texto to n
    }

    /** La etiqueta de la fila: «Llamar hoy», «Visita jue 17», «Seguir mañana», «Venció ayer». */
    fun textoSeguimiento(s: SeguimientoDto?, hoy: String): Pair<String, NxTone>? {
        val dia = enMexico(s?.cuando)?.toLocalDate()?.toString() ?: return null
        val (texto, dias) = cuandoToca(dia, hoy) ?: return null
        if (dias < 0) return "Venció $texto" to NxTone.Danger
        val tono = when (dias) {
            0L -> NxTone.Danger
            1L -> NxTone.Warning
            else -> NxTone.Neutral
        }
        return "${VERBOS[s?.tipo] ?: "Seguir"} $texto" to tono
    }

    /** La etiqueta de «Hoy toca»: «Venció ayer», «Hoy 12:00». */
    fun textoVence(iso: String?, ahora: java.time.Instant): Pair<String, NxTone>? {
        val fecha = enMexico(iso) ?: return null
        val hoy = ahora.atZone(fecha.zone).toLocalDate().toString()
        val (texto, dias) = cuandoToca(fecha.toLocalDate().toString(), hoy) ?: return null
        if (dias < 0) return "Venció $texto" to NxTone.Danger
        val etiqueta = if (dias == 0L) "Hoy %02d:%02d".format(java.util.Locale.ROOT, fecha.hour, fecha.minute) else texto
        return etiqueta to (if (fecha.toInstant().isBefore(ahora)) NxTone.Warning else NxTone.Info)
    }

    fun faltaEnDia(dia: String, hoy: String): String? = when {
        dia.isBlank() -> "Pon el día del seguimiento."
        dia < hoy -> "Ese día ya pasó."
        else -> null
    }

    data class Vacio(val titulo: String, val texto: String)

    /** Los textos de vacío de la web, por estado y vista. */
    fun vacio(seccion: Seccion, estado: Estado, vista: Vista, buscando: Boolean): Vacio {
        if (seccion == Seccion.EMBUDO) {
            return Vacio("Sin oportunidades abiertas", "Cuando un prospecto vaya en serio, conviértelo en oportunidad y aparecerá aquí con su etapa.")
        }
        if (buscando) return Vacio("Nada con esa búsqueda", "Prueba con otro nombre, empresa, correo o teléfono.")
        return when (estado) {
            Estado.ABIERTOS -> when (vista) {
                Vista.MIOS -> Vacio("Sin prospectos", "Cuando conozcas a alguien que puede comprarnos, dalo de alta aquí: queda a tu nombre.")
                Vista.SIN_DUENO -> Vacio("Nada sin dueño", "Lo que llega por el sitio o por la empresa aparece aquí hasta que alguien lo toma.")
                Vista.EQUIPO -> Vacio("Sin prospectos", "Nadie del equipo tiene prospectos abiertos.")
            }
            Estado.PERDIDOS -> when (vista) {
                Vista.MIOS -> Vacio("Sin prospectos perdidos", "Los que marques como perdidos quedan aquí, con su motivo, y se pueden reabrir.")
                Vista.SIN_DUENO -> Vacio("Sin prospectos perdidos", "No hay perdidos sin dueño.")
                Vista.EQUIPO -> Vacio("Sin prospectos perdidos", "El equipo no ha marcado ninguno como perdido.")
            }
            Estado.CONVERTIDOS -> when (vista) {
                Vista.MIOS -> Vacio("Sin prospectos convertidos", "Los que pases al embudo, a un proyecto o a un servicio quedan aquí.")
                Vista.SIN_DUENO -> Vacio("Sin prospectos convertidos", "No hay convertidos sin dueño.")
                Vista.EQUIPO -> Vacio("Sin prospectos convertidos", "El equipo todavía no convierte ninguno.")
            }
        }
    }
}
