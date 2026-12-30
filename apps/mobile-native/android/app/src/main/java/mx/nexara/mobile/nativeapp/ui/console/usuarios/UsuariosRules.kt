package mx.nexara.mobile.nativeapp.ui.console.usuarios

import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.UsuarioCuentaDto

/**
 * Usuarios en el teléfono: la misma lectura que `/erp/users` . Los focos son las
 * cuatro cifras de la web y filtran igual que su `visibleUsers`:
 *  - Nunca han entrado: activa y sin `lastLoginAt`.
 *  - Sin entrar en 30 días: activa, con acceso, y el último hace más de 30 días.
 *  - Bloqueadas: `lockedUntil` en el futuro.
 *  - Riesgo alto: `riskLevel == "high"` (lo calcula la API).
 * La búsqueda mira nombre, correo, puesto, número de empleado y área, sin acentos.
 */
object UsuariosRules {
    /** La cuenta que se abre al entrar, si se llegó por una persona («Capturar sueldo» en Nómina). Se usa una vez. */
    @Volatile
    var abrirAlEntrar: Long? = null

    private val MX: ZoneId = ZoneId.of("America/Mexico_City")
    private val FECHA = DateTimeFormatter.ofPattern("d MMM", Locale.forLanguageTag("es-MX"))
    private val FECHA_ANIO = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.forLanguageTag("es-MX"))

    enum class Foco(val etiqueta: String) {
        TODAS("Todas"),
        NUNCA("Nunca han entrado"),
        SIN_30("Sin entrar en 30 días"),
        BLOQUEADAS("Bloqueadas"),
        RIESGO_ALTO("Riesgo alto"),
    }

    enum class Estado(val etiqueta: String) { BLOQUEADA("Bloqueada"), ACTIVA("Activa"), INACTIVA("Inactiva") }

    private fun instante(iso: String?): Instant? = iso?.takeIf { it.isNotBlank() }?.let { runCatching { Instant.parse(it) }.getOrNull() }

    fun bloqueada(u: UsuarioCuentaDto, ahora: Instant): Boolean = instante(u.lockedUntil)?.isAfter(ahora) == true

    fun activa(u: UsuarioCuentaDto): Boolean = u.isActive != false

    fun estado(u: UsuarioCuentaDto, ahora: Instant): Estado = when {
        bloqueada(u, ahora) -> Estado.BLOQUEADA
        activa(u) -> Estado.ACTIVA
        else -> Estado.INACTIVA
    }

    fun cumple(u: UsuarioCuentaDto, foco: Foco, ahora: Instant): Boolean = when (foco) {
        Foco.TODAS -> true
        Foco.NUNCA -> activa(u) && instante(u.lastLoginAt) == null
        Foco.SIN_30 -> {
            val ultimo = instante(u.lastLoginAt)
            activa(u) && ultimo != null && ultimo.isBefore(ahora.minus(30, ChronoUnit.DAYS))
        }
        Foco.BLOQUEADAS -> bloqueada(u, ahora)
        Foco.RIESGO_ALTO -> u.riskLevel == "high"
    }

    /** La cuenta de cada foco; un foco en cero no se esconde (la web dice «Ninguna»), la pastilla queda sin número. */
    fun conteos(lista: List<UsuarioCuentaDto>, ahora: Instant): Map<Foco, Int> =
        Foco.entries.associateWith { f -> lista.count { cumple(it, f, ahora) } }

    /** Su puesto, el mismo que en «¿Quién va?» y el organigrama; sin puesto capturado, el nombre de su rol. */
    fun puesto(u: UsuarioCuentaDto): String? =
        listOf(u.puesto, u.role?.nombre).firstNotNullOfOrNull { t -> t?.trim()?.takeIf { it.isNotEmpty() } }

    fun area(u: UsuarioCuentaDto): String? = u.department?.nombre?.trim()?.takeIf { it.isNotEmpty() }

    /** «Puesto · Área», lo que cabe bajo el nombre. */
    fun subtitulo(u: UsuarioCuentaDto): String =
        listOfNotNull(puesto(u), area(u)).joinToString(" · ").ifEmpty { u.email.orEmpty() }

    private fun sinAcentos(s: String): String =
        Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase(Locale.ROOT)

    fun coincide(u: UsuarioCuentaDto, consulta: String): Boolean {
        val q = sinAcentos(consulta.trim())
        if (q.isEmpty()) return true
        return listOfNotNull(u.nombre, u.email, puesto(u), u.employeeNumber, area(u)).any { sinAcentos(it).contains(q) }
    }

    /** Lo que se pinta: foco, búsqueda y orden por nombre (la web ordena por id, que en el teléfono no dice nada). */
    fun aplicar(lista: List<UsuarioCuentaDto>, foco: Foco, consulta: String, ahora: Instant): List<UsuarioCuentaDto> =
        lista.filter { cumple(it, foco, ahora) && coincide(it, consulta) }
            .sortedBy { sinAcentos(it.nombre.orEmpty()) }

    /** «Nunca ha entrado» · «Entró hoy» · «Entró ayer» · «Entró hace 5 días» · «Entró el 3 nov». */
    fun ultimoAcceso(u: UsuarioCuentaDto, ahora: Instant): String {
        val ultimo = instante(u.lastLoginAt) ?: return "Nunca ha entrado"
        val dia = ultimo.atZone(MX).toLocalDate()
        val hoy = ahora.atZone(MX).toLocalDate()
        val dias = ChronoUnit.DAYS.between(dia, hoy)
        return when {
            dias <= 0L -> "Entró hoy"
            dias == 1L -> "Entró ayer"
            dias < 7L -> "Entró hace $dias días"
            else -> "Entró el ${fecha(dia, hoy)}"
        }
    }

    private fun fecha(dia: LocalDate, hoy: LocalDate): String =
        (if (dia.year == hoy.year) FECHA else FECHA_ANIO).format(dia).replace(".", "")

    fun riesgo(nivel: String?): String = when (nivel) {
        "high" -> "Alto"
        "medium" -> "Medio"
        else -> "Bajo"
    }

    /** Hasta cuándo sigue bloqueada, en hora de México: «Bloqueada hasta 14:30». */
    fun bloqueadaHasta(u: UsuarioCuentaDto, ahora: Instant): String? {
        val hasta = instante(u.lockedUntil)?.takeIf { it.isAfter(ahora) } ?: return null
        val z = hasta.atZone(MX)
        val hoy = ahora.atZone(MX).toLocalDate()
        val hora = "%02d:%02d".format(z.hour, z.minute)
        return if (z.toLocalDate() == hoy) "Bloqueada hasta las $hora" else "Bloqueada hasta el ${fecha(z.toLocalDate(), hoy)}, $hora"
    }
}
