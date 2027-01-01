package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/**
 * Proyectos en el teléfono: una tarjeta por proyecto, un dato por renglón.
 * La lista sigue poniendo arriba lo retrasado; la pantalla no explica ese orden.
 *
 * Sin Android: se prueba en la JVM (`ProyectosRulesTest`).
 */
object ProyectosRules {

    /** `SaludProyecto` del servidor (`apps/api/src/projects/proyecto-salud.ts`). */
    enum class Salud(val clave: String, val etiqueta: String) {
        EN_RIESGO("EN_RIESGO", "En riesgo"),
        RETRASADO("RETRASADO", "Retrasado"),
        EN_TIEMPO("EN_TIEMPO", "En tiempo"),
        PLANEADO("PLANEADO", "Planeado"),
        SIN_PLAN("SIN_PLAN", "Sin fecha de fin"),
        INCOMPLETO("INCOMPLETO", "Datos por llenar"),
        TERMINADO("TERMINADO", "Terminado"),
        CANCELADO("CANCELADO", "Cancelado"),
        DESCONOCIDA("", "Sin clasificar"),
    }

    fun salud(valor: String?): Salud {
        val clave = valor?.trim()?.uppercase().orEmpty()
        return Salud.entries.firstOrNull { it.clave == clave && it != Salud.DESCONOCIDA } ?: Salud.DESCONOCIDA
    }

    fun saludDe(proyecto: ProyectoResumenDto): Salud = salud(proyecto.resumen?.salud)

    /**
     * Lo que arde primero. En la web se ordena por fecha de inicio porque la
     * tabla deja barrer veinte filas de un vistazo; en una columna de tarjetas
     * eso esconde el proyecto retrasado en el puesto catorce.
     */
    private fun peso(s: Salud): Int = when (s) {
        Salud.RETRASADO -> 0
        Salud.EN_RIESGO -> 1
        Salud.SIN_PLAN -> 2
        Salud.INCOMPLETO -> 2
        Salud.EN_TIEMPO -> 3
        Salud.PLANEADO -> 4
        Salud.DESCONOCIDA -> 5
        Salud.TERMINADO -> 6
        Salud.CANCELADO -> 7
    }

    fun ordenar(proyectos: List<ProyectoResumenDto>): List<ProyectoResumenDto> =
        proyectos.sortedWith(
            compareBy(
                { peso(saludDe(it)) },
                { it.title?.lowercase().orEmpty() },
            ),
        )

    /**
     * Los focos de la web (`/erp/proyectos`, 13-12-2026): «Vigentes» esconde los cancelados, y las tarjetas
     * En riesgo, Atrasados y Datos por llenar filtran la lista. Terminados y Todos completan los estados.
     */
    enum class Filtro(val etiqueta: String) {
        VIGENTES("Vigentes"),
        EN_RIESGO("En riesgo"),
        ATRASADOS("Atrasados"),
        POR_LLENAR("Datos por llenar"),
        TERMINADOS("Terminados"),
        TODOS("Todos"),
    }

    /** Los estados en los que hay algo, y el elegido: «En riesgo 0 · Atrasados 0» solo ocupaba la fila. */
    fun filtrosConAlgo(conteos: Map<Filtro, Int>, elegido: Filtro): List<Filtro> =
        Filtro.entries.filter { it == Filtro.VIGENTES || it == Filtro.TODOS || it == elegido || (conteos[it] ?: 0) > 0 }

    private fun cancelado(p: ProyectoResumenDto): Boolean =
        p.status == "CANCELLED" || saludDe(p) == Salud.CANCELADO

    /** Como `esIncompleto` de la web: sin ficha completa, o en curso sin plan. */
    fun incompleto(p: ProyectoResumenDto): Boolean {
        val c = p.resumen?.completitud
        return saludDe(p) == Salud.INCOMPLETO || c?.fichaOk == false || (p.status == "ACTIVE" && c?.planOk == false)
    }

    fun cumple(proyecto: ProyectoResumenDto, filtro: Filtro): Boolean {
        val s = saludDe(proyecto)
        return when (filtro) {
            Filtro.TODOS -> true
            Filtro.VIGENTES -> !cancelado(proyecto)
            // La bandera del servidor ya cuenta a los atrasados; la salud cubre una API que no la mande.
            Filtro.EN_RIESGO -> !cancelado(proyecto) &&
                (proyecto.resumen?.enRiesgo == true || s == Salud.RETRASADO || s == Salud.EN_RIESGO)
            Filtro.ATRASADOS -> s == Salud.RETRASADO
            Filtro.POR_LLENAR -> !cancelado(proyecto) && incompleto(proyecto)
            Filtro.TERMINADOS -> s == Salud.TERMINADO || proyecto.status == "COMPLETED"
        }
    }

    // ── Actuales, programados y anteriores (2.3, 2.7; Adam 16-12-2026) ───────

    /** En este orden van los chips: Actuales · Programados · Anteriores, como la web. */
    enum class GrupoCliente(val etiqueta: String) { ACTUAL("Actuales"), PROGRAMADO("Programados"), ANTERIOR("Anteriores") }

    /**
     * Por qué un cliente es programado («Su proyecto arranca el 5 ene 2027») o anterior («Su proyecto ya terminó»,
     * «Archivado»); null si es actual.
     */
    data class Situacion(val grupo: GrupoCliente, val texto: String?)

    private val ACTUAL = Situacion(GrupoCliente.ACTUAL, null)

    /**
     * Lo que contestó `proyectos/clientes/situacion`, por el cliente de operación (el que llevan los proyectos). Lo que
     * no es una situación se ignora. Un «archivado» que ya no lo está lo corrige la siguiente lectura.
     */
    fun situaciones(filas: List<mx.nexara.mobile.nativeapp.data.api.SituacionClienteDto>): Map<Long, Situacion> =
        filas.mapNotNull { f ->
            val id = f.serviceClientId ?: return@mapNotNull null
            val grupo = when (f.grupo) {
                "ACTUAL" -> GrupoCliente.ACTUAL
                "PROGRAMADO" -> GrupoCliente.PROGRAMADO
                "ANTERIOR" -> GrupoCliente.ANTERIOR
                else -> return@mapNotNull null
            }
            id to Situacion(grupo, f.texto?.trim()?.ifEmpty { null })
        }.toMap()

    /** Sin dato de la API, el cliente queda en actuales: nunca se esconde a alguien por una lectura que no llegó. */
    fun situacionDe(mapa: Map<Long, Situacion>, clienteId: Long): Situacion = mapa[clienteId] ?: ACTUAL

    /**
     * Los chips que se ven: Actuales siempre que haya otro grupo con alguien, y cada grupo que tenga a alguien. Solo
     * actuales: sin chips (lista de siempre).
     */
    fun gruposVisibles(cuenta: Map<GrupoCliente, Int>): List<GrupoCliente> {
        val conAlguien = GrupoCliente.entries.filter { (cuenta[it] ?: 0) > 0 }
        if (conAlguien.all { it == GrupoCliente.ACTUAL }) return emptyList()
        return GrupoCliente.entries.filter { it == GrupoCliente.ACTUAL || it in conAlguien }
    }

    /**
     * El grupo que se muestra: el que eligió la persona si sigue teniendo chip; si no eligió, el primero con alguien
     * (sin actuales abre en programados o anteriores).
     */
    fun grupoMostrado(elegido: GrupoCliente?, cuenta: Map<GrupoCliente, Int>): GrupoCliente {
        val visibles = gruposVisibles(cuenta)
        if (elegido != null && elegido in visibles) return elegido
        return GrupoCliente.entries.firstOrNull { (cuenta[it] ?: 0) > 0 } ?: GrupoCliente.ACTUAL
    }

    /** Cuántos clientes hay en cada grupo. */
    fun porGrupo(clientes: List<ClienteDeProyecto>, mapa: Map<Long, Situacion>): Map<GrupoCliente, Int> =
        GrupoCliente.entries.associateWith { g -> clientes.count { situacionDe(mapa, it.id).grupo == g } }

    /** Un cliente de proyecto con lo que tiene abierto (la vista «Clientes de proyecto» de la web). */
    data class ClienteDeProyecto(val id: Long, val nombre: String, val abiertos: Int, val enRiesgo: Int, val total: Int)

    /** Los clientes que ya tienen proyecto: primero los que tienen algo en riesgo, luego los de más abiertos. */
    fun clientes(proyectos: List<ProyectoResumenDto>): List<ClienteDeProyecto> =
        proyectos
            .filter { it.client?.id != null && !cancelado(it) }
            .groupBy { it.client!!.id!! }
            .map { (id, lista) ->
                ClienteDeProyecto(
                    id = id,
                    nombre = lista.firstNotNullOfOrNull { it.client?.name?.trim()?.ifEmpty { null } } ?: "Cliente sin nombre",
                    abiertos = lista.count { saludDe(it) != Salud.TERMINADO && it.status != "COMPLETED" },
                    enRiesgo = lista.count { cumple(it, Filtro.EN_RIESGO) },
                    total = lista.size,
                )
            }
            .sortedWith(compareByDescending<ClienteDeProyecto> { it.enRiesgo }.thenByDescending { it.abiertos }.thenBy { it.nombre.lowercase() })

    /** «2 abiertos · 1 en riesgo» · «Sin proyectos abiertos». */
    fun resumenCliente(c: ClienteDeProyecto): String {
        val abiertos = when (c.abiertos) {
            0 -> "Sin proyectos abiertos"
            1 -> "1 abierto"
            else -> "${c.abiertos} abiertos"
        }
        return if (c.enRiesgo > 0) "$abiertos · ${c.enRiesgo} en riesgo" else abiertos
    }

    /** Filtro + búsqueda por título, cliente o responsable, ya ordenado. */
    /**
     * El proyecto que abrió un aviso va primero, aunque el filtro lo esconda: el aviso habla de él.
     * Aquí no hay ficha de proyecto; verlo arriba y marcado es lo que evita buscarlo en la lista.
     */
    fun conResaltado(visibles: List<ProyectoResumenDto>, todos: List<ProyectoResumenDto>, id: Long?): List<ProyectoResumenDto> {
        val elegido = id?.let { i -> todos.firstOrNull { it.id == i } } ?: return visibles
        return listOf(elegido) + visibles.filter { it.id != id }
    }

    fun aplicar(
        proyectos: List<ProyectoResumenDto>,
        filtro: Filtro,
        consulta: String,
        clienteId: Long? = null,
    ): List<ProyectoResumenDto> {
        val q = consulta.trim().lowercase()
        return ordenar(
            proyectos.filter { p ->
                cumple(p, filtro) && (clienteId == null || p.client?.id == clienteId) && (
                    q.isEmpty() || listOfNotNull(p.title, p.client?.name, p.responsable?.nombre)
                        .any { it.lowercase().contains(q) }
                    )
            },
        )
    }

    /** Cuántos hay en cada filtro, para poner el número en la pastilla. */
    fun conteos(proyectos: List<ProyectoResumenDto>): Map<Filtro, Int> =
        Filtro.entries.associateWith { filtro -> proyectos.count { cumple(it, filtro) } }

    // ── Textos de la tarjeta ─────────────────────────────────────────────────

    /** Etiqueta del semáforo: la del servidor si viene, si no la nuestra. */
    fun etiquetaSalud(proyecto: ProyectoResumenDto): String =
        proyecto.resumen?.etiqueta?.trim()?.ifEmpty { null } ?: saludDe(proyecto).etiqueta

    /** 0–100, o `null` cuando el avance es desconocido (que no es cero). */
    fun avancePct(proyecto: ProyectoResumenDto): Int? =
        proyecto.resumen?.avance?.porcentaje?.coerceIn(0, 100)

    /** «8 de 12 actividades» · «Sin actividades ligadas». */
    fun avanceTexto(proyecto: ProyectoResumenDto): String {
        val avance = proyecto.resumen?.avance ?: return "Sin avance que calcular"
        val total = avance.total ?: 0
        if (total <= 0) {
            return if (avance.origen == "hitos") "Avance por cronograma" else "Sin actividades ligadas"
        }
        val cerradas = avance.cerradas ?: 0
        val porRevisar = avance.porRevisar?.takeIf { it > 0 }?.let { " · $it por revisar" }.orEmpty()
        return "$cerradas de $total ${if (total == 1) "actividad" else "actividades"}$porRevisar"
    }

    /**
     * «Retrasado 6 días» · «Quedan 3 días» · el motivo del servidor. Es la línea
     * que se puede enseñar al cliente sin traducir nada.
     */
    fun plazoTexto(proyecto: ProyectoResumenDto): String {
        val r = proyecto.resumen ?: return "Sin plan de fechas"
        val retraso = r.diasDeRetraso ?: 0
        if (retraso > 0) return "Retrasado $retraso ${if (retraso == 1) "día" else "días"}"
        val faltan = r.diasRestantes
        if (faltan != null) {
            return when {
                faltan <= 0 -> "Vence hoy"
                faltan == 1 -> "Queda 1 día"
                else -> "Quedan $faltan días"
            }
        }
        return r.motivo?.trim()?.ifEmpty { null } ?: "Sin fecha de fin"
    }

    /** Lo que dice el chip: «En riesgo», «En tiempo»; un proyecto retrasado dice cuánto: «Retrasado 6 días». */
    fun etiquetaChip(proyecto: ProyectoResumenDto): String {
        val etiqueta = etiquetaSalud(proyecto)
        val dias = proyecto.resumen?.diasDeRetraso ?: 0
        // Cuenta lo mismo que la lista de su ficha («Al plan le faltan 8 cosas»): el motivo solo cuenta los datos de la ficha.
        val faltan = proyecto.resumen?.completitud?.faltantes.orEmpty().mapNotNull { it.etiqueta?.trim()?.ifEmpty { null } }.distinct()
        if (saludDe(proyecto) == Salud.INCOMPLETO && faltan.isNotEmpty()) {
            val primera = faltan.first().replaceFirstChar { it.lowercase() }
            return if (faltan.size == 1) "Falta $primera" else "Faltan ${faltan.size} datos"
        }
        if (saludDe(proyecto) == Salud.INCOMPLETO) return proyecto.resumen?.motivo?.trim()?.ifEmpty { null } ?: etiqueta
        if (saludDe(proyecto) != Salud.RETRASADO || dias <= 0) return etiqueta
        return "$etiqueta $dias ${if (dias == 1) "día" else "días"}"
    }

    /**
     * «Quedan 9 días · Próximo: Entrega de acabados · 5 dic». Un proyecto retrasado no repite el atraso (ya va en el chip) y uno
     * cerrado no cuenta plazo; `null` si no hay nada que decir.
     */
    fun lineaDeFechas(proyecto: ProyectoResumenDto): String? {
        val faltan = loQueFalta(proyecto)
        val salud = saludDe(proyecto)
        val conPlazo = (proyecto.resumen?.diasDeRetraso ?: 0) <= 0 && salud != Salud.TERMINADO && salud != Salud.CANCELADO
        return listOfNotNull(faltan, plazoTexto(proyecto).takeIf { conPlazo && it != etiquetaChip(proyecto) && !((salud == Salud.INCOMPLETO || salud == Salud.SIN_PLAN) && it == proyecto.resumen?.motivo?.trim()) }, proximoHitoTexto(proyecto)).joinToString(" · ").ifEmpty { null }
    }

    /** «alcance, cronograma y 6 más»: el chip dice cuántos datos faltan; aquí, cuáles. Con uno solo ya lo dice el chip. */
    private fun loQueFalta(proyecto: ProyectoResumenDto): String? {
        if (saludDe(proyecto) != Salud.INCOMPLETO) return null
        val faltan = proyecto.resumen?.completitud?.faltantes.orEmpty().mapNotNull { it.etiqueta?.trim()?.ifEmpty { null } }.distinct().map { it.replaceFirstChar(Char::lowercase) }
        return when {
            faltan.size < 2 -> null
            faltan.size == 2 -> faltan.joinToString(" y ")
            else -> "${faltan.take(2).joinToString(", ")} y ${faltan.size - 2} más"
        }
    }

    /** «Próximo: Entrega de equipos · 25 sep» · `null` si no hay cronograma. */
    fun proximoHitoTexto(proyecto: ProyectoResumenDto): String? {
        val hito = proyecto.proximoHito ?: return null
        val nombre = hito.name?.trim()?.ifEmpty { null } ?: return null
        val fecha = fechaCorta(hito.plannedDate)
        return if (fecha == null) "Próximo: $nombre" else "Próximo: $nombre · $fecha"
    }

    /** Cliente y responsable en una línea; «Sin cliente» no se dice si hay uno. */
    fun contextoTexto(proyecto: ProyectoResumenDto): String {
        val partes = listOfNotNull(
            proyecto.client?.name?.trim()?.ifEmpty { null },
            proyecto.responsable?.nombre?.trim()?.ifEmpty { null },
        )
        return if (partes.isEmpty()) "Sin cliente ni responsable" else partes.joinToString(" · ")
    }

    /**
     * «25 sep» de una fecha ISO del API (`2026-09-25` o con hora). Devuelve
     * `null` si no se puede leer: antes ninguna fecha que una inventada.
     */
    fun fechaCorta(iso: String?, hoy: LocalDate = NxFormat.hoyMexico()): String? {
        val texto = iso?.trim()?.takeIf { it.length >= 10 } ?: return null
        val fecha = runCatching {
            LocalDate.parse(texto.substring(0, 10), DateTimeFormatter.ISO_LOCAL_DATE)
        }.getOrNull() ?: return null
        // Con año solo si no es el actual (sistema de apps, 03-12-2026).
        return NxFormat.fechaCorta(fecha, hoy)
    }
}
