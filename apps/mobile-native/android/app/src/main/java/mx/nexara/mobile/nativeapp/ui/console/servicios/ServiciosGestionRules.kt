package mx.nexara.mobile.nativeapp.ui.console.servicios

import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.ServicioAccesoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteBody
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteDePanelDto
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteFichaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioSucursalBody
import mx.nexara.mobile.nativeapp.data.api.ServicioSucursalFichaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticosDto
import mx.nexara.mobile.nativeapp.data.api.ServiciosResumenDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Servicios para quien gestiona, con los mismos textos que la web (`lib/servicios-tickets.ts`, `servicios/_ficha`). Lo que se valida aquí
 * es solo para decirlo antes: la API lo vuelve a revisar. Gemela de `ServiciosGestionRules.swift`.
 */
object ServiciosGestionRules {
    private val MX: ZoneId = ZoneId.of("America/Mexico_City")
    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    val CATEGORIAS = listOf(
        "POS" to "Punto de venta", "CCTV" to "Cámaras", "RED" to "Red y cableado", "COMPUTO" to "Cómputo",
        "ACCESO" to "Control de acceso", "ELECTRICO" to "Eléctrico", "OTRO" to "Otro",
    )
    val PRIORIDADES = listOf("BAJA" to "Baja", "NORMAL" to "Normal", "ALTA" to "Alta", "URGENTE" to "Urgente")
    val CATEGORIAS_VIATICO = listOf(
        "COMBUSTIBLE" to "Gasolina", "CASETA" to "Casetas", "HOSPEDAJE" to "Hospedaje",
        "ALIMENTACION" to "Comidas", "TRANSPORTE" to "Transporte", "OTROS" to "Otro",
    )

    fun conceptoDeViatico(clave: String?): String = CATEGORIAS_VIATICO.firstOrNull { it.first == clave }?.second ?: "Otro"

    fun pesos(n: Double): String = "$" + String.format(Locale.US, "%,d", Math.round(n))

    fun instante(iso: String?): Instant? = runCatching { Instant.parse(iso.orEmpty()) }.getOrNull()

    // ── Plazo y orden de los tickets ─────────────────────────────────────────

    /** «09:05», en 24 h y hora de México, como toda la app. */
    fun hora(i: Instant): String {
        val t = i.atZone(MX)
        return "%02d:%02d".format(Locale.US, t.hour, t.minute)
    }

    /** «hoy 09:05», «ayer 17:40», «vie 18 dic 10:00». */
    fun cuando(iso: String?, ahora: Instant): String? {
        val i = instante(iso) ?: return null
        val dia = i.atZone(MX).toLocalDate()
        val hoy = ahora.atZone(MX).toLocalDate()
        val texto = when (dia) {
            hoy -> "hoy"
            hoy.minusDays(1) -> "ayer"
            else -> "${DIAS[dia.dayOfWeek.value - 1]} ${dia.dayOfMonth} ${MESES[dia.monthValue - 1]}"
        }
        return "$texto ${hora(i)}"
    }

    /** 1720 min: «1 d 4 h»; 95: «1 h 35 min». */
    fun tiempo(minutos: Long): String {
        val dias = minutos / 1440
        val horas = minutos % 1440 / 60
        val resto = minutos % 60
        return when {
            dias > 0 -> if (horas > 0) "$dias d $horas h" else "$dias d"
            horas > 0 -> if (resto > 0) "$horas h $resto min" else "$horas h"
            else -> "$minutos min"
        }
    }

    /** Lo que dice la insignia: primero lo que urge. `null` con un servidor que no manda el límite. */
    fun plazo(estado: String?, limite: String?, vencido: Boolean?, ahora: Instant): Pair<String, NxTone>? {
        when (estado) {
            "RESUELTO" -> return "Espera visto bueno" to NxTone.Info
            "CERRADO" -> return "Cerrado" to NxTone.Success
            "CANCELADO" -> return "Cancelado" to NxTone.Neutral
        }
        val fin = instante(limite)
        if (vencido == true) {
            val tarde = fin?.let { ChronoUnit.MINUTES.between(it, ahora) } ?: 0L
            return (if (tarde >= 60) "Va tarde ${tiempo(tarde - tarde % 60)}" else "Va tarde") to NxTone.Danger
        }
        if (estado == "ABIERTO") return "Sin asignar" to NxTone.Warning
        if (fin == null) return null
        val minutos = (ahora.until(fin, ChronoUnit.SECONDS).coerceAtLeast(0) / 60.0)
        if (minutos < 60) return "Vence en ${minutos.roundToInt().coerceAtLeast(1)} min" to NxTone.Danger
        if (minutos <= 360) return "Vence en ${(minutos / 60).roundToInt()} h" to NxTone.Danger
        val dia = fin.atZone(MX).toLocalDate()
        val hoy = ahora.atZone(MX).toLocalDate()
        return when (dia) {
            hoy -> "Vence hoy ${hora(fin)}" to NxTone.Warning
            hoy.plusDays(1) -> "Vence mañana" to NxTone.Info
            else -> "Vence ${DIAS[dia.dayOfWeek.value - 1]} ${dia.dayOfMonth}" to NxTone.Neutral
        }
    }

    private val TERMINADOS = mapOf("RESUELTO" to 0, "CERRADO" to 1, "CANCELADO" to 2)

    /** La cifra que se tocó filtra los abiertos; «Esperan visto bueno» está en Terminados. */
    enum class Cifra(val etiqueta: String) {
        VENCIDOS("Van tarde"), VENCEN_HOY("Vencen hoy"), SIN_ASIGNAR("Sin asignar"), EN_SITIO("En sitio"), POR_CERRAR("Por cerrar"),
    }

    fun valor(c: Cifra, r: ServiciosResumenDto): Int = when (c) {
        Cifra.VENCIDOS -> r.vencidos
        Cifra.VENCEN_HOY -> r.vencenHoy
        Cifra.SIN_ASIGNAR -> r.sinAsignar
        Cifra.EN_SITIO -> r.enSitio
        Cifra.POR_CERRAR -> r.porCerrar
    }

    fun cumple(c: Cifra, t: ServicioTicketFilaDto, ahora: Instant): Boolean = when (c) {
        Cifra.VENCIDOS -> t.vencido == true
        Cifra.VENCEN_HOY -> t.vencido != true &&
            instante(t.limite)?.atZone(MX)?.toLocalDate() == ahora.atZone(MX).toLocalDate()
        Cifra.SIN_ASIGNAR -> t.estado == "ABIERTO"
        Cifra.EN_SITIO -> t.estado == "EN_SITIO"
        Cifra.POR_CERRAR -> t.estado == "RESUELTO"
    }

    /** Terminados: lo que espera visto bueno y luego lo más reciente. */
    fun ordenarTerminados(lista: List<ServicioTicketFilaDto>): List<ServicioTicketFilaDto> =
        lista.sortedWith(compareBy<ServicioTicketFilaDto> { TERMINADOS[it.estado] ?: -1 }.thenByDescending { it.creado.orEmpty() })

    private fun llano(t: String): String = Normalizer.normalize(t, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()

    private fun contiene(consulta: String, vararg textos: String?): Boolean {
        val todo = llano(textos.filterNotNull().joinToString(" "))
        return llano(consulta).split(Regex("\\s+")).filter { it.isNotEmpty() }.all { it in todo }
    }

    fun buscar(lista: List<ServicioTicketFilaDto>, consulta: String): List<ServicioTicketFilaDto> = lista.filter {
        contiene(consulta, it.folio, it.titulo, it.cliente?.nombre, it.sucursal?.nombre, it.sucursal?.clave, it.sucursal?.ciudad, it.atiende?.nombre)
    }

    fun buscarClientes(lista: List<ServicioClienteDePanelDto>, consulta: String): List<ServicioClienteDePanelDto> =
        lista.filter { contiene(consulta, it.nombre, it.prefijo) }

    /** Cuántas sucursales se pintan de una vez: una cadena puede tener cientos. */
    const val SUCURSALES_POR_TANDA = 40

    /** Con pocas, el buscador estorba. */
    fun conBuscador(cuantas: Int): Boolean = cuantas > 5

    /** «214 · Centro», igual que en la web. */
    fun nombre(s: ServicioSucursalFichaDto): String = listOfNotNull(s.clave?.ifBlank { null }, s.nombre).joinToString(" · ")

    /** Por número, nombre o ciudad. La que se llama justo así va primero: «229» antes que «1229». */
    fun buscarSucursales(lista: List<ServicioSucursalFichaDto>, consulta: String): List<ServicioSucursalFichaDto> {
        val q = llano(consulta).trim()
        if (q.isEmpty()) return lista
        return lista.filter { contiene(consulta, it.clave, it.nombre, it.ciudad) }
            .sortedBy { if (llano(it.clave.orEmpty()).trim() == q || llano(it.nombre.orEmpty()).trim() == q) 0 else 1 }
    }

    /** «3 sucursales · 2 abiertos». */
    fun resumen(c: ServicioClienteDePanelDto): String {
        val suc = c.sucursales ?: 0
        val abiertos = c.abiertos ?: 0
        return listOf(
            when (suc) { 0 -> "Sin sucursales"; 1 -> "1 sucursal"; else -> "$suc sucursales" },
            when (abiertos) { 0 -> "sin tickets abiertos"; 1 -> "1 abierto"; else -> "$abiertos abiertos" },
        ).joinToString(" · ")
    }

    // ── Pasos del ticket para quien gestiona ─────────────────────────────────

    enum class Paso { ASIGNAR, CERRAR, REABRIR, CANCELAR }

    fun pasos(t: ServicioTicketDto): Set<Paso> {
        if (t.puedeGestionar != true) return emptySet()
        return when (t.estado) {
            "ABIERTO", "ASIGNADO" -> setOf(Paso.ASIGNAR, Paso.CANCELAR)
            "RESUELTO" -> setOf(Paso.CERRAR, Paso.REABRIR)
            "CERRADO" -> setOf(Paso.REABRIR)
            else -> emptySet()
        }
    }

    fun notaDeCierre(t: ServicioTicketDto): String =
        if (t.puedeCerrar == false) "Tú lo atendiste: el visto bueno lo da otra persona o el cliente."
        else "También lo puede cerrar el cliente desde su portal, con su calificación."

    /** «vie 18 dic 5:40 p.m. · 1 h 20 min en sitio · el cliente lo calificó con 5 de 5». */
    fun comoQuedo(t: ServicioTicketDto, ahora: Instant): String = listOfNotNull(
        cuando(t.resueltoEn, ahora),
        ServiciosRules.duracion(t.minutosEnSitio)?.let { "$it en sitio" },
        t.calificacion?.let { "el cliente lo calificó con $it de 5" },
    ).joinToString(" · ")

    private val EVENTOS = mapOf(
        "LEVANTADO" to "Levantado", "ASIGNADO" to "Asignado", "REASIGNADO" to "Reasignado", "ENTRADA" to "Llegó al sitio",
        "SALIDA" to "Salió del sitio", "FOTO_ANTES" to "Foto de antes", "FOTO_DESPUES" to "Foto de después", "RESUELTO" to "Resuelto",
        "TIEMPO_VENCIDO" to "Pasó su tiempo límite", "CERRAR" to "Cerrado por Nexara", "CERRADO_CLIENTE" to "Visto bueno del cliente",
        "REABIERTO_CLIENTE" to "El cliente no quedó conforme", "CORRECCION" to "Corregido", "REABRIR" to "Reabierto", "CANCELAR" to "Cancelado",
    )

    /** «Asignado a Diego», «Salió del sitio». Un tipo nuevo del servidor se lee como venga. */
    fun evento(tipo: String?, detalle: String?): String {
        val texto = EVENTOS[tipo] ?: tipo.orEmpty().lowercase().replace('_', ' ').replaceFirstChar { it.uppercase() }
        return if (esAsignacion(tipo) && !detalle.isNullOrBlank()) "$texto a $detalle" else texto
    }

    fun esAsignacion(tipo: String?): Boolean = tipo == "ASIGNADO" || tipo == "REASIGNADO"

    // ── Alta y datos del cliente ─────────────────────────────────────────────

    private val SIN_PESO = setOf("DE", "DEL", "LA", "LAS", "LOS", "EL", "Y", "SA", "CV", "SC")

    /** «TASK US»: TUS. Es la sugerencia de la API (`prefijoSugerido`), para verla antes de dar de alta. */
    fun prefijoSugerido(nombre: String): String {
        val palabras = llano(nombre).uppercase()
            .replace(Regex("\\b([A-Z])\\.(?=[A-Z]\\.)"), "$1")
            .replace(Regex("[^A-Z0-9 ]"), " ")
            .split(Regex("\\s+")).filter { it.length > 1 && it !in SIN_PESO }
        return when (palabras.size) {
            0 -> ""
            1 -> palabras[0].take(3)
            2 -> palabras[0].take(1) + palabras[1].take(2)
            else -> palabras.take(4).joinToString("") { it.take(1) }
        }
    }

    fun limpiarPrefijo(texto: String): String = texto.uppercase().filter { it in 'A'..'Z' || it in '0'..'9' }.take(6)

    data class ClienteForm(
        val nombre: String = "",
        val prefijo: String = "",
        /** Mientras no lo toquen, el prefijo sigue al nombre. */
        val prefijoTocado: Boolean = false,
        val encargadoId: Long? = null,
        val razonSocial: String = "",
        val rfc: String = "",
        val contactoNombre: String = "",
        val contactoCorreo: String = "",
        val contactoTelefono: String = "",
    ) {
        val prefijoFinal: String get() = if (prefijoTocado) prefijo else prefijoSugerido(nombre)
    }

    fun formDe(c: ServicioClienteFichaDto) = ClienteForm(
        nombre = c.nombre.orEmpty(), prefijo = c.prefijo.orEmpty(), prefijoTocado = true, encargadoId = c.encargado?.id,
        razonSocial = c.razonSocial.orEmpty(), rfc = c.rfc.orEmpty(), contactoNombre = c.contactoNombre.orEmpty(),
        contactoCorreo = c.contactoCorreo.orEmpty(), contactoTelefono = c.contactoTelefono.orEmpty(),
    )

    fun falta(f: ClienteForm): String? = when {
        f.nombre.isBlank() -> "Escribe el nombre del cliente."
        f.prefijoFinal.length < 2 -> "El prefijo lleva al menos dos letras o números."
        f.contactoCorreo.isNotBlank() && !correoValido(f.contactoCorreo) -> "Revisa el correo del contacto."
        else -> null
    }

    fun cuerpo(f: ClienteForm) = ServicioClienteBody(
        nombre = f.nombre.trim(), prefijo = f.prefijoFinal, encargadoId = f.encargadoId?.toString().orEmpty(), razonSocial = f.razonSocial.trim(),
        rfc = f.rfc.trim(), contactoNombre = f.contactoNombre.trim(), contactoCorreo = f.contactoCorreo.trim(), contactoTelefono = f.contactoTelefono.trim(),
    )

    /** Un alta equivocada: sin tickets, viáticos ni estancias. Con historia la API pide archivarlo. */
    fun sePuedeBorrar(c: ServicioClienteFichaDto, v: ServicioViaticosDto?): Boolean =
        c.archivadoEn == null && c.tickets.orEmpty().values.sum() == 0 && v != null && v.viaticos.isNullOrEmpty() && v.estancias.isNullOrEmpty()

    fun sucursal(s: ServicioSucursalFichaDto) = ServicioSucursalBody(
        clave = s.clave.orEmpty(), nombre = s.nombre.orEmpty(), direccion = s.direccion.orEmpty(), ciudad = s.ciudad.orEmpty(), estado = s.estado.orEmpty(),
        contactoNombre = s.contactoNombre.orEmpty(), contactoTelefono = s.contactoTelefono.orEmpty(), activa = s.activa,
    )

    /** «Av. Reforma 1520, Puebla · Ana · 222 123 4567». La ciudad y el estado que se llaman igual van una sola vez. */
    /** La dirección para el mapa; sin calle, `null`: la pura ciudad no lleva a la tienda. */
    fun paraMapa(s: ServicioSucursalFichaDto): String? {
        val calle = s.direccion?.trim()?.ifEmpty { null } ?: return null
        return listOfNotNull(calle, s.ciudad?.trim()?.ifEmpty { null }, s.estado?.trim()?.ifEmpty { null }).joinToString(", ")
    }

    fun datos(s: ServicioSucursalFichaDto): String = listOf(
        listOf(s.direccion, s.ciudad, s.estado.takeIf { llano(it.orEmpty()).trim() != llano(s.ciudad.orEmpty()).trim() }).mapNotNull { it?.trim()?.ifEmpty { null } }.joinToString(", ").ifEmpty { "Sin dirección" },
        s.contactoNombre, s.contactoTelefono,
    ).mapNotNull { it?.trim()?.ifEmpty { null } }.joinToString(" · ")

    // ── Acceso al portal ─────────────────────────────────────────────────────

    fun correoValido(c: String): Boolean = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$").matches(c.trim())

    fun faltaAcceso(correo: String, contrasena: String): String? = when {
        !correoValido(correo) -> "Escribe un correo válido."
        contrasena.length < 10 -> "La contraseña lleva al menos 10 caracteres."
        contrasena.none { it in 'a'..'z' || it in 'A'..'Z' } || contrasena.none { it in '0'..'9' } -> "La contraseña lleva letras y números."
        else -> null
    }

    fun estadoDeAcceso(a: ServicioAccesoDto?, ahora: Instant): String {
        if (a == null || !a.activo) return "Sin acceso al portal"
        return "${a.correo.orEmpty()} · ${cuando(a.ultimoAcceso, ahora)?.let { "entró $it" } ?: "aún no entra"}"
    }

    // ── Viáticos y estancias ─────────────────────────────────────────────────

    /** «1,250.50»: 1250.5; `null` si no es un monto mayor que cero. */
    fun monto(texto: String): Double? = texto.replace(",", "").replace("$", "").trim().toDoubleOrNull()?.takeIf { it > 0 && it.isFinite() }

    /** Todo viático lleva la actividad a la que se carga (Adam, 28-12-2026). */
    fun faltaActividad(elegidas: Int): String? = if (elegidas == 0) "Elige la actividad a la que se carga." else null

    fun faltaViatico(monto: String): String? {
        val n = monto(monto) ?: return "Escribe el monto."
        return if (n > 100_000) "El monto es demasiado alto para un viático." else null
    }

    /** «10 dic al 14 dic»; las fechas llegan como día, sin zona que las mueva. */
    fun rango(desde: String?, hasta: String?): String? {
        val dias = listOf(desde, hasta).mapNotNull { t -> runCatching { LocalDate.parse(t.orEmpty().take(10)) }.getOrNull() }
        return dias.distinct().joinToString(" al ") { "${it.dayOfMonth} ${MESES[it.monthValue - 1]}" }.ifEmpty { null }
    }

    data class EstanciaForm(
        val nombre: String = "",
        val ciudad: String = "",
        val desde: String = "",
        val hasta: String = "",
        val semanal: Boolean = false,
        val monto: String = "",
        val personas: Set<Long> = emptySet(),
    )

    private fun dias(f: EstanciaForm): Long {
        val a = runCatching { LocalDate.parse(f.desde) }.getOrNull() ?: return 0
        val b = runCatching { LocalDate.parse(f.hasta) }.getOrNull() ?: return 0
        return (ChronoUnit.DAYS.between(a, b) + 1).coerceAtLeast(0)
    }

    fun porPersona(f: EstanciaForm): Double {
        val dias = dias(f)
        return (if (f.semanal) (dias + 6) / 7 else dias) * (monto(f.monto) ?: 0.0)
    }

    /** «5 días · $2,500 por persona · $5,000 en total». */
    fun cuenta(f: EstanciaForm): String? {
        val dias = dias(f)
        val uno = porPersona(f)
        if (dias == 0L || uno <= 0) return null
        val partes = listOf(if (dias == 1L) "1 día" else "$dias días", "${pesos(uno)} por persona")
        return (if (f.personas.isEmpty()) partes else partes + "${pesos(uno * f.personas.size)} en total").joinToString(" · ")
    }

    fun falta(f: EstanciaForm): String? = when {
        f.desde.isBlank() || f.hasta.isBlank() -> "Indica las fechas de la estancia."
        dias(f) == 0L -> "La fecha final va después de la inicial."
        monto(f.monto) == null -> "Escribe el monto por ${if (f.semanal) "semana" else "día"}."
        f.personas.isEmpty() -> "Elige quién va."
        porPersona(f) > 200_000 -> "El monto por persona es demasiado alto; revisa las fechas."
        else -> null
    }
}
