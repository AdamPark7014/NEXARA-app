package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.CostosProyectoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoActividadDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoPersonaDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/**
 * Las tarjetas de «Resumen» de la ficha de proyecto (maqueta aprobada, tanda 2), sin Android
 * (`ProyectoResumenRulesTest`). Espejo de la web: «Cronología por día» (`lib/proyecto-cronologia-dia.ts`),
 * «Para cerrar el proyecto» (`lib/proyecto-para-cerrar.ts`) y «Equipo y su papel» + «Dinero del proyecto»
 * (`EquipoYDinero.tsx`). Aquí solo se presenta: quien decide si se cierra o quién ve costos es la API.
 */
object ProyectoResumenRules {

    private val MEXICO: ZoneId = ZoneId.of("America/Mexico_City")
    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")

    /** Días que enseña la tarjeta antes de «Ver los N días». */
    const val DIAS_VISIBLES = 6

    // ── Cronología por día ────────────────────────────────────────────────

    enum class EstadoDia(val etiqueta: String) {
        HECHO("Hecho"),
        EN_CURSO("En curso"),
        PROGRAMADO("Programado"),
        ATRASADO("Atrasado"),

        /** Lo del día ya se entregó y falta que un superior lo apruebe: no va tarde quien lo hizo. */
        POR_APROBAR("Por aprobar"),
    }

    data class DiaDeObra(
        val fecha: LocalDate,
        val numero: Int,
        val cuando: String,
        val titulos: String,
        val hechas: Int,
        val total: Int,
        val personas: List<ProyectoPersonaDto>,
        val estado: EstadoDia,
        val actividades: List<Long>,
        val piezas: List<PiezaDeDia> = emptyList(),
        val porAprobar: Int = 0,
    )

    /** Una actividad dentro de su día: su nombre completo, si ya cerró y a dónde lleva al tocarla. */
    data class PiezaDeDia(val id: Long?, val titulo: String, val hecha: Boolean, val nota: String? = null)

    fun porAprobar(estatus: String?): Boolean = estatus != null && Regex("por.?validar", RegexOption.IGNORE_CASE).containsMatchIn(estatus)

    /** Cómo va lo que no ha cerrado; sin empezar no se dice nada: el círculo vacío ya lo cuenta. */
    fun notaDePieza(estatus: String?): String? = when {
        estatus == null -> null
        porAprobar(estatus) -> "Por aprobar"
        Regex("no.?cumplida", RegexOption.IGNORE_CASE).containsMatchIn(estatus) -> "No cumplida"
        estatus.contains("rechaz", ignoreCase = true) -> "Rechazada"
        Regex("en.?proceso", RegexOption.IGNORE_CASE).containsMatchIn(estatus) -> "En proceso"
        else -> null
    }

    /** Las que se ven sin abrir más: primero lo que falta, que es por lo que se entra a ver el día. */
    fun piezasVisibles(piezas: List<PiezaDeDia>, todas: Boolean, n: Int = PIEZAS_VISIBLES): List<PiezaDeDia> =
        piezas.sortedBy { it.hecha }.let { if (todas || it.size <= n + 1) it else it.take(n) }

    const val PIEZAS_VISIBLES = 3

    data class Cronologia(val dias: List<DiaDeObra>, val sinFecha: Int, val hechas: Int, val total: Int, val porAprobar: Int = 0) {
        val porcentaje: Int? get() = if (total > 0) (hechas * 100.0 / total).roundToInt() else null
    }

    /** Igual que `isActivityCompleted` de la web. */
    fun cerrada(estatus: String?): Boolean = estatus != null && Regex("finaliz|completada|approved|aprobada", RegexOption.IGNORE_CASE).containsMatchIn(estatus)

    private fun diaDeInstante(iso: String): LocalDate? =
        runCatching { Instant.parse(iso).atZone(MEXICO).toLocalDate() }.getOrNull()
            ?: runCatching { LocalDate.parse(iso.take(10)) }.getOrNull()

    fun diaDe(a: ProyectoActividadDto): LocalDate? = when {
        !a.fechaInicio.isNullOrBlank() -> diaDeInstante(a.fechaInicio)
        !a.periodoInicio.isNullOrBlank() -> runCatching { LocalDate.parse(a.periodoInicio.take(10)) }.getOrNull()
        !a.fechaEntregaEsperada.isNullOrBlank() -> diaDeInstante(a.fechaEntregaEsperada)
        else -> null
    }

    fun cuandoEs(fecha: LocalDate, hoy: LocalDate): String {
        val corto = "${DIAS[fecha.dayOfWeek.value - 1]} ${fecha.dayOfMonth}"
        return when (fecha) {
            hoy -> "Hoy · $corto"
            hoy.plusDays(1) -> "Mañana · $corto"
            else -> corto.replaceFirstChar { it.uppercase() }
        }
    }

    /** «IPADE — Instalación día 2» dentro del proyecto IPADE se lee «Instalación día 2». */
    fun sinPrefijo(titulo: String, proyecto: String?): String {
        val base = proyecto?.trim().orEmpty()
        if (base.isEmpty() || !titulo.startsWith(base)) return titulo
        val resto = titulo.substring(base.length).replace(Regex("^\\s*[—–:-]\\s*"), "")
        return resto.ifEmpty { titulo }
    }

    fun cronologia(actividades: List<ProyectoActividadDto>, hoy: LocalDate, proyecto: String? = null): Cronologia {
        val porDia = sortedMapOf<LocalDate, MutableList<ProyectoActividadDto>>()
        var sinFecha = 0
        for (a in actividades) {
            if (a.estatus?.contains("cancel", ignoreCase = true) == true) continue
            val dia = diaDe(a)
            if (dia == null) sinFecha++ else porDia.getOrPut(dia) { mutableListOf() }.add(a)
        }
        val dias = porDia.entries.mapIndexed { i, (fecha, lista) ->
            val hechas = lista.count { cerrada(it.estatus) }
            val porAprobar = lista.count { porAprobar(it.estatus) }
            val personas = lista.mapNotNull { it.responsable }.filter { it.id != null }.distinctBy { it.id }
            val estado = when {
                hechas == lista.size -> EstadoDia.HECHO
                hechas + porAprobar == lista.size -> EstadoDia.POR_APROBAR
                fecha < hoy -> EstadoDia.ATRASADO
                fecha == hoy -> EstadoDia.EN_CURSO
                else -> EstadoDia.PROGRAMADO
            }
            DiaDeObra(
                fecha = fecha,
                numero = i + 1,
                cuando = cuandoEs(fecha, hoy),
                titulos = lista.joinToString(" · ") { sinPrefijo(it.titulo?.trim()?.ifEmpty { null } ?: "Actividad sin título", proyecto) },
                hechas = hechas,
                total = lista.size,
                personas = personas,
                estado = estado,
                actividades = lista.mapNotNull { it.id },
                piezas = lista.map {
                    PiezaDeDia(it.id, sinPrefijo(it.titulo?.trim()?.ifEmpty { null } ?: "Actividad sin título", proyecto), cerrada(it.estatus), notaDePieza(it.estatus))
                },
                porAprobar = porAprobar,
            )
        }
        return Cronologia(dias, sinFecha, dias.sumOf { it.hechas }, dias.sumOf { it.total }, dias.sumOf { it.porAprobar })
    }

    /** Con muchos días: los atrasados y los que siguen desde hoy, hasta [n]; si todo quedó atrás, los últimos [n]. */
    fun ventana(dias: List<DiaDeObra>, hoy: LocalDate, n: Int = DIAS_VISIBLES): List<DiaDeObra> {
        if (dias.size <= n) return dias
        val elegidos = dias.filter { it.estado == EstadoDia.ATRASADO || it.estado == EstadoDia.POR_APROBAR || !it.fecha.isBefore(hoy) }.take(n)
        return elegidos.ifEmpty { dias.takeLast(n) }
    }

    fun pieCronologia(c: Cronologia): String = buildList {
        c.porcentaje?.let { add("${c.hechas} de ${c.total} actividades cerradas · $it %") }
        if (c.porAprobar > 0) add("${c.porAprobar} por aprobar")
        if (c.sinFecha > 0) add(if (c.sinFecha == 1) "1 sin fecha" else "${c.sinFecha} sin fecha")
    }.joinToString(" · ")

    // ── Para cerrar el proyecto ───────────────────────────────────────────

    /** A qué pestaña lleva cada renglón. */
    enum class Ir { REQUERIMIENTOS, ACTIVIDADES, DOCUMENTOS }

    data class ItemParaCerrar(val id: String, val titulo: String, val detalle: String, val hecho: Boolean, val ir: Ir)

    data class ParaCerrar(val items: List<ItemParaCerrar>, val listos: Int) {
        val total: Int get() = items.size
        val texto: String get() = if (listos == total) "Todo listo para cerrar" else "$listos de $total · no se puede cerrar con pendientes"
    }

    /** Mismo criterio que la API para reconocer el acta: por tipo o por el nombre del archivo. */
    private val ACTA = Regex("\\b(acta|entrega|cierre|acceptance)\\b", RegexOption.IGNORE_CASE)

    fun paraCerrar(p: ProyectoDetalleDto, hoy: LocalDate): ParaCerrar {
        val items = mutableListOf<ItemParaCerrar>()
        for (r in p.requirements.orEmpty()) {
            if (r.status == "NO_APLICA") continue
            val hecho = r.status == "CUMPLIDO"
            val detalle = if (hecho) {
                listOfNotNull(r.responsable?.nombre, ProyectosRules.fechaCorta(r.completedAt, hoy)).joinToString(" · ").ifEmpty { "Listo" }
            } else {
                ProyectosRules.fechaCorta(r.dueDate, hoy)?.let { "Para el $it" } ?: r.responsable?.nombre ?: "Pendiente"
            }
            items += ItemParaCerrar("req-${r.id}", r.titulo?.trim().orEmpty().ifEmpty { "Requerimiento" }, detalle, hecho, Ir.REQUERIMIENTOS)
        }
        val avance = p.resumen?.avance
        val total = avance?.total ?: 0
        val cerradas = avance?.cerradas ?: 0
        val trabajoCerrado = total > 0 && cerradas >= total
        items += ItemParaCerrar(
            "trabajo",
            "Todas las actividades cerradas",
            when {
                total == 0 -> "Todavía no hay actividades"
                trabajoCerrado -> "Las $total cerradas"
                else -> "Van $cerradas de $total" + (avance?.porRevisar?.takeIf { it > 0 }?.let { ", $it por revisar" }.orEmpty())
            },
            trabajoCerrado,
            Ir.ACTIVIDADES,
        )
        val acta = p.documents.orEmpty().firstOrNull { d ->
            d.kind?.uppercase() == "ACTA" || ACTA.containsMatchIn(listOfNotNull(d.kind, d.nombre).joinToString(" "))
        }
        items += ItemParaCerrar(
            "acta",
            "Acta de entrega firmada",
            acta?.let { a -> ProyectosRules.fechaCorta(a.createdAt, hoy)?.let { "Subida el $it" } ?: "Subida" } ?: "Súbela en Documentos",
            acta != null,
            Ir.DOCUMENTOS,
        )
        return ParaCerrar(items, items.count { it.hecho })
    }

    // ── Equipo y su papel ─────────────────────────────────────────────────

    data class FilaEquipo(val clave: String, val persona: ProyectoPersonaDto, val hace: String, val papel: String, val responsable: Boolean)

    fun equipo(p: ProyectoDetalleDto): List<FilaEquipo> {
        val resp = p.responsable
        val miembros = p.members.orEmpty().filter { it.user != null }
        fun esResp(m: mx.nexara.mobile.nativeapp.data.api.ProyectoMiembroDto) =
            m.role == "RESPONSABLE" || (resp?.id != null && (m.userId ?: m.user?.id) == resp.id)
        val filas = mutableListOf<FilaEquipo>()
        if (resp?.id != null && miembros.none { (it.userId ?: it.user?.id) == resp.id }) {
            filas += FilaEquipo("resp", resp, "Lleva el proyecto", "Responsable", true)
        }
        miembros.sortedByDescending { esResp(it) }.forEach { m ->
            val r = esResp(m)
            filas += FilaEquipo(
                clave = "m-${m.id}",
                persona = m.user!!,
                hace = m.notas?.trim()?.ifEmpty { null } ?: m.user.puesto?.trim()?.ifEmpty { null } ?: "Falta decir qué hará",
                papel = if (r) "Responsable" else ProyectoDetalleRules.etiquetaRol(m.rolEtiqueta, m.role),
                responsable = r,
            )
        }
        return filas
    }

    // ── Dinero del proyecto ───────────────────────────────────────────────

    data class LecturaDinero(
        val real: String,
        /** «de $120,000.00» o null sin cotización ligada. */
        val deCotizado: String?,
        /** 0–1 para la barra; null sin cotización. */
        val barra: Float?,
        /** Gasto más de 10 puntos arriba del avance: ámbar. */
        val pasado: Boolean,
        val nota: String,
    )

    fun dinero(c: CostosProyectoDto): LecturaDinero {
        val real = c.directo?.real ?: 0.0
        val cotizado = c.directo?.cotizado?.takeIf { it > 0 }
        val consumido = cotizado?.let { (real / it * 100).roundToInt() }
        val avance = c.avance?.roundToInt()
        return LecturaDinero(
            real = pesos(real),
            deCotizado = cotizado?.let { "de ${pesos(it)}" },
            barra = consumido?.let { (it.coerceIn(0, 100)) / 100f },
            pasado = consumido != null && avance != null && consumido > avance + 10,
            nota = when {
                consumido == null -> "Sin cotización ligada: no hay contra qué comparar."
                avance != null -> "Vas en $consumido % de lo cotizado con $avance % de avance."
                else -> "Vas en $consumido % de lo cotizado."
            },
        )
    }

    private fun pesos(v: Double): String = Dinero.pesos((v * 100).roundToInt().toLong())
}
