package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.CandidatoDelegacionDto
import mx.nexara.mobile.nativeapp.data.api.DelegacionDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/**
 * «Cuando no esté» (API v2): qué dice cada delegación, quién puede ofrecerla y cuándo se puede mandar el formulario.
 *
 * **Las reglas de negocio son del servidor** (de 1 a 90 días, sin traslapes, nadie se delega a sí mismo, quien recibe debe poder aprobar): aquí
 * solo se evita mandar un formulario obviamente vacío, y cada rechazo del servidor se enseña con su mensaje tal cual. Sin Android:
 * `DelegacionesRulesTest`.
 */
object DelegacionesRules {
    const val MOTIVO_MIN = 3
    const val MOTIVO_MAX = 300

    /** Cuántas personas se enseñan sin buscar: la hoja es un formulario corto (cabe sin llegar a la barra de estado), no un directorio. Lo demás se alcanza escribiendo un nombre. */
    const val PERSONAS_VISIBLES = 3

    private fun sinAcentos(t: String): String =
        java.text.Normalizer.normalize(t, java.text.Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase().trim()

    /** Los candidatos que contienen [consulta] en el nombre (sin acentos ni mayúsculas); sin consulta, todos. El servidor ya los dejó por nombre. */
    fun filtrar(candidatos: List<CandidatoDelegacionDto>, consulta: String?): List<CandidatoDelegacionDto> {
        val q = sinAcentos(consulta.orEmpty())
        val conNombre = candidatos.filter { !it.nombre.isNullOrBlank() }
        return if (q.isEmpty()) conNombre else conNombre.filter { sinAcentos(it.nombre.orEmpty()).contains(q) }
    }

    /** Los permisos con los que el servidor deja crear una delegación (`PERMISOS_DECIDIR_FLUJO`): quien puede decidir aprobaciones. */
    private val PERMISOS = listOf("workflow.view", "workflow.manage", "console.admin")

    /**
     * ¿Se le ofrece «Cuando no esté»? A quien puede decidir aprobaciones: dirección y plataforma, o un permiso del flujo. Es una pista para no
     * enseñarlo a un técnico; quien manda es el servidor (403 «Solo quien aprueba puede delegar…»).
     */
    fun puedeDelegar(user: SessionUser?): Boolean {
        if (user == null || user.isClient || user.isBranchUser) return false
        if (user.isSuperAdmin || PlatformAccounts.esDireccion(user.email, user.roleKey)) return true
        return user.permissions.any { p -> PERMISOS.any { it.equals(p.trim(), ignoreCase = true) } }
    }

    enum class Estado { PROGRAMADA, VIGENTE, VENCIDA, CANCELADA, OTRO }

    fun estadoDe(d: DelegacionDto): Estado = when (d.estado?.trim()?.lowercase()) {
        "programada" -> Estado.PROGRAMADA
        "vigente" -> Estado.VIGENTE
        "vencida" -> Estado.VENCIDA
        "cancelada" -> Estado.CANCELADA
        else -> Estado.OTRO
    }

    /** Lo que sigue en pie (empieza después de hoy o corre hoy): es lo que el perfil enseña y se puede cancelar. */
    fun activa(d: DelegacionDto): Boolean = estadoDe(d).let { it == Estado.PROGRAMADA || it == Estado.VIGENTE }

    fun textoEstado(e: Estado): String? = when (e) {
        Estado.PROGRAMADA -> "Programada"
        Estado.VIGENTE -> "Vigente"
        Estado.VENCIDA -> "Terminó"
        Estado.CANCELADA -> "Cancelada"
        Estado.OTRO -> null
    }

    private fun dia(texto: String?): LocalDate? = texto?.trim()?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    /**
     * El periodo en una línea, con ambos días incluidos: «4 – 10 dic» · «28 dic – 3 ene» · «4 dic» (un solo día). El año va solo cuando no es el
     * actual. Sin fechas legibles devuelve lo que llegó, nunca una fecha inventada.
     */
    fun periodo(desde: String?, hasta: String?, hoy: LocalDate = NxFormat.hoyMexico()): String {
        val d = dia(desde)
        val h = dia(hasta)
        if (d == null || h == null) return listOfNotNull(desde?.takeIf { it.isNotBlank() }, hasta?.takeIf { it.isNotBlank() }).joinToString(" – ")
        if (d == h) return NxFormat.fechaCorta(d, hoy)
        return if (d.year == h.year && d.month == h.month && d.year == hoy.year) {
            "${d.dayOfMonth} – ${NxFormat.fechaCorta(h, hoy)}"
        } else {
            "${NxFormat.fechaCorta(d, hoy)} – ${NxFormat.fechaCorta(h, hoy)}"
        }
    }

    /** Una fila de la tarjeta «Cuando no esté». */
    data class Linea(
        val id: Long,
        val titulo: String,
        /** «4 – 10 dic · Visita a obra en Monterrey». */
        val detalle: String,
        val estado: Estado,
        /** «Cancelar» (quien delegó) o «Devolver» (quien recibió); `null` si ya no se puede. */
        val accion: String?,
    )

    private fun nombre(p: mx.nexara.mobile.nativeapp.data.api.DelegacionPersonaDto?): String = p?.nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "otra persona"

    private fun detalle(d: DelegacionDto, hoy: LocalDate): String =
        listOfNotNull(periodo(d.desde, d.hasta, hoy).takeIf { it.isNotBlank() }, d.motivo?.trim()?.takeIf { it.isNotEmpty() }).joinToString(" · ")

    /** Lo que yo delegué: «Sofía cubre tus aprobaciones». */
    fun lineaDada(d: DelegacionDto, hoy: LocalDate = NxFormat.hoyMexico()): Linea = Linea(
        id = d.id,
        titulo = "${nombre(d.delegado)} cubre tus aprobaciones",
        detalle = detalle(d, hoy),
        estado = estadoDe(d),
        accion = if (activa(d)) "Cancelar" else null,
    )

    /** Lo que me delegaron: «Cubres a Luis». */
    fun lineaRecibida(d: DelegacionDto, hoy: LocalDate = NxFormat.hoyMexico()): Linea = Linea(
        id = d.id,
        titulo = "Cubres a ${nombre(d.delegador)}",
        detalle = detalle(d, hoy),
        estado = estadoDe(d),
        accion = if (activa(d)) "Devolver" else null,
    )

    /** Lo activo, lo vigente primero y después lo programado por fecha. */
    fun ordenadas(lista: List<DelegacionDto>?): List<DelegacionDto> =
        lista.orEmpty().filter(::activa).sortedWith(compareBy({ if (estadoDe(it) == Estado.VIGENTE) 0 else 1 }, { it.desde.orEmpty() }, { it.id }))

    // ── El formulario ────────────────────────────────────────────────────────

    /** Lo único que la app comprueba antes de mandar; lo demás lo decide el servidor. Null = se puede enviar. */
    fun faltante(delegadoId: Long?, desde: String, hasta: String, motivo: String): String? = when {
        delegadoId == null -> "Elige quién aprueba por ti"
        dia(desde) == null -> "Elige desde qué día"
        dia(hasta) == null -> "Elige hasta qué día"
        motivo.trim().length < MOTIVO_MIN -> "Escribe el motivo (mínimo $MOTIVO_MIN letras)"
        else -> null
    }

    fun puedeEnviar(delegadoId: Long?, desde: String, hasta: String, motivo: String): Boolean = faltante(delegadoId, desde, hasta, motivo) == null

    /** El campo de motivo no deja pasar de [MOTIVO_MAX] (el servidor lo rechaza); se recorta al teclear. */
    fun motivoAcotado(texto: String): String = texto.take(MOTIVO_MAX)

    /** Por omisión el formulario abre con «desde» = hoy (no puede empezar en el pasado). */
    fun desdePorOmision(hoy: LocalDate = NxFormat.hoyMexico()): String = hoy.toString()
}
