package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.HallazgoDanoDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaVehiculoDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Reglas de presentación de la bandeja «Revisión» de vehículos (gestora de vehículos y dirección). Espejo de
 * `apps/web/lib/vehiculos-revision.ts` y de las constantes de `apps/web/lib/vehiculos-captura.ts`. La regla de
 * negocio vive en la API (`danos-vehiculo.service.ts`): aquí solo se decide qué se enseña y con qué palabras.
 * Sin Android: se prueba en la JVM (`RevisionVehiculosRulesTest`).
 */
object RevisionVehiculosRules {

    // ── Quién ve la bandeja ─────────────────────────────────────────────────

    const val PERMISO_REVISAR = "vehicles.review"

    /** `vehicles.review` (o dirección, que lo trae todo). Es una pista; el 403 del servidor manda. */
    fun puedeRevisar(isSuperAdmin: Boolean, permisos: List<String>?): Boolean =
        isSuperAdmin || permisos.orEmpty().any { it.trim().equals(PERMISO_REVISAR, ignoreCase = true) }

    /** Cobrar el daño al responsable lo decide dirección: la API solo lo deja al superadmin. */
    fun puedeDecidirCobro(isSuperAdmin: Boolean): Boolean = isSuperAdmin

    // ── Daños que propone la IA ─────────────────────────────────────────────

    enum class Severidad(val etiqueta: String, val tono: NxTone) {
        LEVE("Leve (estético)", NxTone.Neutral),
        MEDIA("Media (requiere taller)", NxTone.Warning),
        GRAVE("Grave (seguridad o uso)", NxTone.Danger),
    }

    fun severidad(clave: String?): Severidad = when (clave?.trim()?.lowercase(Locale.ROOT)) {
        "grave" -> Severidad.GRAVE
        "media" -> Severidad.MEDIA
        else -> Severidad.LEVE
    }

    /** Por qué no es un daño nuevo (`PATCH vehicles/danos/:id` con `accion = descartar`). */
    val MOTIVOS_DESCARTE: List<Pair<String, String>> = listOf(
        "YA_ESTABA" to "Ya estaba al salir",
        "REFLEJO_O_SUCIEDAD" to "Reflejo, sombra o suciedad",
        "NO_ES_DANO" to "No es un daño",
        "OTRO" to "Otro",
    )

    /** Quién paga un daño confirmado. */
    val QUIEN_PAGA: List<Pair<String, String>> = listOf(
        "EMPRESA" to "Empresa",
        "RESPONSABLE" to "Responsable (lo aprueba dirección)",
        "SEGURO" to "Seguro",
    )

    /** «Responsable (lo aprueba dirección)» → «Responsable»: la explicación sobra en una fila. */
    fun etiquetaQuienPaga(valor: String?): String =
        QUIEN_PAGA.firstOrNull { it.first == valor }?.second?.substringBefore(" (") ?: valor.orEmpty().ifBlank { "—" }

    /** «1 daño por revisar», «3 daños por revisar» o «Nada por revisar». */
    fun encabezadoDanos(cantidad: Int): String = when (cantidad) {
        0 -> "Nada por revisar"
        1 -> "1 daño por revisar"
        else -> "$cantidad daños por revisar"
    }

    /** «Confianza 87 %» (la IA puede equivocarse: la persona decide). */
    fun confianzaTexto(confianza: Double?): String? =
        confianza?.takeIf { it.isFinite() && it in 0.0..1.0 }?.let { "Confianza ${Math.round(it * 100)} %" }

    /** La unidad del hallazgo: la ficha viva o, si ya no está, el nombre que quedó en el control. */
    fun unidadTexto(h: HallazgoDanoDto): String =
        h.control?.vehiculo?.nombre?.takeIf { it.isNotBlank() }
            ?: h.control?.nombreVehiculo?.takeIf { it.isNotBlank() }
            ?: "Unidad"

    /** «TXA-12-34 · Diego Ramírez · 4 dic 09:30». */
    fun contextoHallazgo(h: HallazgoDanoDto, zona: ZoneId = ZONA): String {
        val control = h.control
        return listOfNotNull(
            control?.vehiculo?.placas?.takeIf { it.isNotBlank() } ?: control?.placasVehiculo?.takeIf { it.isNotBlank() },
            control?.encargado?.nombre?.takeIf { it.isNotBlank() } ?: control?.solicitante?.nombre?.takeIf { it.isNotBlank() },
            fechaCorta(control?.fechaFin ?: h.createdAt, zona),
        ).joinToString(" · ")
    }

    /** Quien llevó la unidad: a él se le abre la incidencia al confirmar. */
    fun responsableTexto(h: HallazgoDanoDto): String =
        h.control?.encargado?.nombre?.takeIf { it.isNotBlank() }
            ?: h.control?.solicitante?.nombre?.takeIf { it.isNotBlank() }
            ?: "quien llevó la unidad"

    /** El responsable por defecto de un daño confirmado (el servidor usa el mismo si no se manda). */
    fun responsableId(h: HallazgoDanoDto): Long? = h.control?.encargado?.id ?: h.control?.solicitante?.id

    /**
     * «4,800» escrito sin punto es cuatro mil ochocientos (la coma agrupa de a tres), no 4.800: en el teclado de
     * quien cotiza una reparación es lo que se escribe. «1234,56» sigue siendo coma decimal.
     */
    private fun normalizarCosto(texto: String): String {
        val t = texto.trim()
        return if (Regex("^" + Regex.escape("$") + "?" + "[0-9]{1,3}(,[0-9]{3})+$").matches(t)) t.replace(",", "") else t
    }

    /** Costo escrito → pesos con dos decimales. «1,250.50», «$1250», «4,800» o vacío; negativos y basura → `null`. */
    fun costoOpcional(texto: String): Double? {
        val centavos = Dinero.parsearCentavos(normalizarCosto(texto)) ?: return null
        return centavos / 100.0
    }

    /** ¿Lo escrito en «Costo» es válido? Vacío vale (es opcional); basura no. */
    fun costoValido(texto: String): Boolean = texto.isBlank() || Dinero.parsearCentavos(normalizarCosto(texto)) != null

    // ── Incidencias ─────────────────────────────────────────────────────────

    val TIPOS_INCIDENCIA: List<Pair<String, String>> = listOf(
        "DANO" to "Daño",
        "MULTA" to "Multa",
        "FALLA" to "Falla mecánica",
        "KM_SIN_REGISTRO" to "Km sin registro",
        "RETRASO" to "Retraso en devolución",
        "OTRO" to "Otro",
    )

    fun etiquetaTipo(tipo: String?): String =
        TIPOS_INCIDENCIA.firstOrNull { it.first == tipo }?.second ?: tipo.orEmpty().ifBlank { "Incidencia" }

    fun etiquetaEstatus(estatus: String?): String = when (estatus) {
        "ABIERTA" -> "Abierta"
        "EN_REPARACION" -> "En reparación"
        "CERRADA" -> "Cerrada"
        else -> estatus.orEmpty().ifBlank { "—" }
    }

    fun tonoEstatus(estatus: String?): NxTone = when (estatus) {
        "CERRADA" -> NxTone.Neutral
        "EN_REPARACION" -> NxTone.Info
        else -> NxTone.Warning
    }

    /** Abierta → en reparación → cerrada. Cerrada no avanza. */
    fun siguienteEstatus(estatus: String?): String? = when (estatus) {
        "ABIERTA" -> "EN_REPARACION"
        "EN_REPARACION" -> "CERRADA"
        else -> null
    }

    /** El botón de la fila: lo que se hará al tocarlo. */
    fun accionSiguiente(estatus: String?): String? = when (estatus) {
        "ABIERTA" -> "A reparación"
        "EN_REPARACION" -> "Cerrar"
        else -> null
    }

    fun visibles(incidencias: List<IncidenciaVehiculoDto>, verCerradas: Boolean): List<IncidenciaVehiculoDto> =
        incidencias.filter { verCerradas || it.estatus != "CERRADA" }

    fun cobrosPendientes(incidencias: List<IncidenciaVehiculoDto>): Int = incidencias.count { it.cobroEstatus == "PENDIENTE" }

    /** «Cobro por aprobar», «Cobro aprobado» o `null` (no se le cobra a nadie / ya se rechazó). */
    fun cobroTexto(i: IncidenciaVehiculoDto): String? = when (i.cobroEstatus) {
        "PENDIENTE" -> "Cobro por aprobar"
        "APROBADO" -> "Cobro aprobado"
        else -> null
    }

    /** El costo que se enseña: el real si ya hay y, si no, el estimado. `null` = sin cifra (nunca «$0»). */
    fun costoTexto(i: IncidenciaVehiculoDto): String? {
        val monto = i.costoReal ?: i.costoEstimado ?: return null
        if (!monto.isFinite() || monto < 0.0) return null
        return Dinero.pesos(Math.round(monto * 100))
    }

    /** «Nissan Frontier · TXA-12-34». */
    fun unidadDeIncidencia(i: IncidenciaVehiculoDto): String =
        listOfNotNull(i.vehiculo?.nombre?.takeIf { it.isNotBlank() }, i.vehiculo?.placas?.takeIf { it.isNotBlank() })
            .joinToString(" · ").ifBlank { "Sin unidad" }

    /**
     * Lo que dice la segunda línea de una incidencia: qué pasó y de quién es. En la lista el responsable va aparte, con
     * su cara y su nombre en un renglón propio ([conResponsable] = false), para que el nombre no se corte.
     */
    fun detalleIncidencia(i: IncidenciaVehiculoDto, conResponsable: Boolean = true): String =
        listOfNotNull(
            i.descripcion?.trim()?.takeIf { it.isNotEmpty() },
            i.responsable?.nombre?.takeIf { conResponsable && it.isNotBlank() }?.let { "Responsable: $it" },
        ).joinToString(" · ")

    // ── Fechas ──────────────────────────────────────────────────────────────

    val ZONA: ZoneId = ZoneId.of("America/Mexico_City")

    private val FORMATO = DateTimeFormatter.ofPattern("d MMM HH:mm", Locale("es", "MX"))

    /** «4 dic 09:30» en hora de México; `null` si no hay fecha legible. */
    fun fechaCorta(iso: String?, zona: ZoneId = ZONA): String? {
        val texto = iso?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val instante = runCatching { Instant.parse(texto) }.getOrNull() ?: return null
        return FORMATO.format(instante.atZone(zona)).replace(".", "")
    }
}
