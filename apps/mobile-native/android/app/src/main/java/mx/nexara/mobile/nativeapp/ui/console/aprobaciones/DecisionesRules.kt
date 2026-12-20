package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import mx.nexara.mobile.nativeapp.data.api.DecisionesDto
import mx.nexara.mobile.nativeapp.data.api.ElementoDecisionDto
import mx.nexara.mobile.nativeapp.data.api.GrupoDecisionDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/**
 * «Lo que me toca decidir» en el teléfono (Adam, 20-12-2026: que los mandos altos decidan todo sin vueltas, en web y teléfono).
 *
 * `GET me/decisiones` trae gastos, préstamos de vehículo, herramientas y cotizaciones por revisar que esperan a quien abre la
 * bandeja; la API ya filtró por permiso y quitó lo propio. Aquí se decide qué se enseña de cada uno, qué botón sale y a qué ruta
 * va cada decisión. Espejo de `apps/web/lib/decisiones.ts` (`rutaDecision`, `ACCION_DECISION`) y de `gruposDeDecision` de
 * `apps/web/lib/bandeja.ts` (textos del resumen).
 *
 * Reglas que mandan:
 *  · **Aprobar es un toque; rechazar pide motivo** (mínimo [MINIMO_MOTIVO] letras): quien recibe un «no» tiene derecho a saber por qué.
 *  · **Solo en línea.** Encolada, la pantalla diría «autorizado» de algo que el servidor todavía puede negar (otro ya lo decidió,
 *    el gasto pasó del tope, la herramienta ya no está). Sin señal los botones se apagan y se dice por qué.
 *  · **Las cotizaciones no se aprueban aquí**: «Revisar» abre la cotización; no hay botón si la app no la puede abrir.
 *  · **Una API vieja (404) o sin permiso (403) no es un error**: es «sin grupos».
 *
 * Sin Android ni Compose: se prueba entera en la JVM (`DecisionesRulesTest`).
 */
object DecisionesRules {

    /** Lo mínimo que se acepta como motivo de rechazo, en caracteres (igual que la web: `minimo: 5`). */
    const val MINIMO_MOTIVO = 5

    const val TITULO_SECCION = "Lo que me toca decidir"

    const val SIN_CONEXION =
        "Sin conexión. Estas decisiones se toman solo con señal: inténtalo de nuevo cuando la tengas."

    const val MOTIVO_CORTO = "Escribe el motivo del rechazo (mínimo 5 letras)."

    /** Cuando un elemento no se puede aprobar aquí y la API no dijo por qué. */
    const val NO_SE_DECIDE_AQUI = "Esto no se puede decidir desde aquí."

    /**
     * Los cuatro grupos de la API. [accion] es el texto del botón principal (`ACCION_DECISION` de la web); `null` = no se aprueba
     * aquí (cotizaciones). [aprobada] y [rechazada] son lo que dice el aviso al confirmar el servidor.
     */
    enum class Clave(
        val clave: String,
        val accion: String?,
        val tituloPorOmision: String,
        val aprobada: String,
        val rechazada: String,
    ) {
        GASTOS("gastos", "Autorizar", "Gastos por autorizar", "Gasto autorizado.", "Gasto rechazado. Se le avisa con tu motivo."),
        VEHICULOS(
            "vehiculos", "Aprobar", "Préstamos de vehículo",
            "Préstamo de vehículo aprobado.", "Préstamo de vehículo rechazado. Se le avisa con tu motivo.",
        ),
        HERRAMIENTAS(
            "herramientas", "Aprobar", "Herramienta por aprobar",
            "Herramienta aprobada.", "Herramienta rechazada. Se le avisa con tu motivo.",
        ),
        COTIZACIONES("cotizaciones", null, "Cotizaciones por revisar", "", "");

        /** Se aprueba o rechaza desde la bandeja. */
        val seDecideAqui: Boolean get() = accion != null

        companion object {
            fun deTexto(clave: String?): Clave? = entries.firstOrNull { it.clave == clave?.trim()?.lowercase() }
        }
    }

    /** Una solicitud por decidir, ya leída. [llave] la distingue entre grupos (el id solo se repite entre módulos). */
    data class Elemento(
        val clave: Clave,
        val id: Long,
        val titulo: String,
        val detalle: String,
        val persona: String?,
        val montoCentavos: Long?,
        val fecha: String?,
        val href: String,
        val aprobable: Boolean,
        val motivoNo: String?,
    ) {
        val llave: String get() = "${clave.clave}:$id"
    }

    data class Grupo(
        val clave: Clave,
        val titulo: String,
        val cantidad: Int,
        val importeCentavos: Long?,
        val elementos: List<Elemento>,
    )

    // ── Leer la respuesta ────────────────────────────────────────────────────

    /**
     * Los grupos de la respuesta, como la web: sin los vacíos, sin claves que esta versión no conoce y sin filas sin `id`. Un
     * elemento solo es aprobable si la API lo dijo **y** el grupo se decide aquí: las cotizaciones nunca.
     */
    fun grupos(dto: DecisionesDto?): List<Grupo> =
        dto?.grupos.orEmpty().mapNotNull(::grupo)

    private fun grupo(g: GrupoDecisionDto): Grupo? {
        val clave = Clave.deTexto(g.clave) ?: return null
        val elementos = g.elementos.orEmpty().mapNotNull { elemento(clave, it) }
        val cantidad = maxOf(g.cantidad ?: 0, elementos.size)
        if (cantidad <= 0) return null
        return Grupo(
            clave = clave,
            titulo = g.titulo?.trim()?.takeIf { it.isNotEmpty() } ?: clave.tituloPorOmision,
            cantidad = cantidad,
            importeCentavos = AprobacionesRules.centavos(g.importe)?.takeIf { it > 0 },
            elementos = elementos,
        )
    }

    private fun elemento(clave: Clave, e: ElementoDecisionDto): Elemento? {
        val id = e.id ?: return null
        return Elemento(
            clave = clave,
            id = id,
            titulo = e.titulo?.trim()?.takeIf { it.isNotEmpty() } ?: "Solicitud $id",
            detalle = e.detalle?.trim().orEmpty(),
            persona = e.persona?.trim()?.takeIf { it.isNotEmpty() },
            montoCentavos = AprobacionesRules.centavos(e.monto),
            fecha = e.fecha?.takeIf { it.isNotBlank() },
            href = e.href.orEmpty(),
            aprobable = e.aprobable == true && clave.seDecideAqui,
            motivoNo = e.motivoNo?.trim()?.takeIf { it.isNotEmpty() },
        )
    }

    /** Lo que suma la bandeja: la `cantidad` de cada grupo, igual que `contarBandeja` de la web. */
    fun total(grupos: List<Grupo>): Int = grupos.sumOf { it.cantidad }

    /**
     * 403 (no decide nada) y 404 (API vieja que aún no tiene la ruta) no son un error: la bandeja sigue sin estos grupos. Cualquier
     * otro código sí se enseña, con su Reintentar.
     */
    fun sinDecisiones(codigoHttp: Int): Boolean = codigoHttp == 403 || codigoHttp == 404

    /** Quita de la lista el elemento que el servidor acaba de confirmar, y el grupo si se queda sin nada. */
    fun sinElemento(grupos: List<Grupo>, llave: String): List<Grupo> =
        grupos.mapNotNull { g ->
            val resto = g.elementos.filterNot { it.llave == llave }
            if (resto.size == g.elementos.size) {
                g
            } else {
                val cantidad = g.cantidad - 1
                if (cantidad <= 0) null else g.copy(cantidad = cantidad, elementos = resto, importeCentavos = null)
            }
        }

    // ── Qué se enseña ────────────────────────────────────────────────────────

    /** «Ana López · $1,250.00 · Gasolina de la ruta»: solo lo que hay, en ese orden. */
    fun linea(e: Elemento): String = listOfNotNull(
        e.persona,
        e.montoCentavos?.let { Dinero.pesos(it) },
        e.detalle.takeIf { it.isNotBlank() },
    ).joinToString(" · ")

    /**
     * El motivo por el que NO se aprueba aquí, en texto secundario (`motivoNo`). `null` si sí se aprueba o si es una cotización
     * (esas se abren, no se aprueban: no hay nada que explicar).
     */
    fun motivoNoSeDecide(e: Elemento): String? = when {
        e.aprobable || !e.clave.seDecideAqui -> null
        else -> e.motivoNo ?: NO_SE_DECIDE_AQUI
    }

    enum class Botones {
        /** «Autorizar»/«Aprobar» de un toque y «Rechazar» con motivo. */
        DECIDIR,

        /** «Revisar»: abre la cotización. */
        REVISAR,

        /** Solo se lee: no hay nada que apretar. */
        NINGUNO,
    }

    /** Qué botones salen. «Revisar» solo si la app tiene la pantalla de la cotización ([puedeAbrirCotizacion]). */
    fun botones(e: Elemento, puedeAbrirCotizacion: Boolean): Botones = when {
        e.clave == Clave.COTIZACIONES -> if (puedeAbrirCotizacion) Botones.REVISAR else Botones.NINGUNO
        e.aprobable -> Botones.DECIDIR
        else -> Botones.NINGUNO
    }

    /** El texto del botón principal: «Autorizar», «Aprobar» o «Revisar». */
    fun textoAccion(clave: Clave): String = clave.accion ?: "Revisar"

    /**
     * Una frase de lo que espera el grupo, igual que la web: «3 esperan tu autorización · $4,500.00 en total.», «Uno espera tu
     * respuesta.» o «Te pidieron revisar 2 cotizaciones antes de enviarlas.».
     */
    fun resumen(g: Grupo): String {
        val quien = if (g.cantidad == 1) "Uno espera" else "${g.cantidad} esperan"
        return when {
            g.clave == Clave.GASTOS && g.importeCentavos != null ->
                "$quien tu autorización · ${Dinero.pesos(g.importeCentavos)} en total."
            g.clave == Clave.COTIZACIONES ->
                if (g.cantidad == 1) {
                    "Te pidieron revisar una cotización antes de enviarla."
                } else {
                    "Te pidieron revisar ${g.cantidad} cotizaciones antes de enviarlas."
                }
            else -> "$quien tu respuesta."
        }
    }

    /** «5 esperan tu respuesta» sobre todos los grupos, para el título de la sección. */
    fun resumenSeccion(total: Int): String =
        if (total == 1) "Una solicitud espera tu respuesta." else "$total solicitudes esperan tu respuesta."

    // ── Decidir ──────────────────────────────────────────────────────────────

    fun motivoValido(motivo: String?): Boolean = (motivo?.trim()?.length ?: 0) >= MINIMO_MOTIVO

    /**
     * Los botones de decidir solo funcionan con señal y de uno en uno: con otra decisión en camino, el segundo toque se pierde
     * (reordenaría la lista bajo el dedo, y la API no es idempotente: «ya fue decidida»).
     */
    fun puedeDecidir(enLinea: Boolean, hayDecisionEnCamino: Boolean): Boolean = enLinea && !hayDecisionEnCamino

    /** Qué se le dice a quien acaba de decidir, una vez que el servidor confirmó. */
    fun mensajeDecidido(clave: Clave, aprobar: Boolean): String = if (aprobar) clave.aprobada else clave.rechazada

    /** Una decisión lista para mandar: método, ruta relativa a la API y cuerpo JSON. */
    data class Peticion(val metodo: String, val ruta: String, val cuerpo: Map<String, String>)

    /**
     * Ruta y cuerpo de cada decisión: las rutas de siempre de cada módulo, iguales que `rutaDecision` de la web.
     *  · gastos: `PATCH expenses/{id}/approve` `{action: approve|reject, note}`
     *  · vehículos: `PATCH vehicles/{id}/approve` `{action, note}`
     *  · herramientas: aprobar `POST tool-requests/{id}/approve` `{}`; rechazar `POST tool-requests/{id}/reject` `{adminNotes}`
     *  · cotizaciones: `null` (no se deciden aquí).
     * El motivo solo viaja al rechazar y sin espacios de sobra.
     */
    fun peticion(clave: Clave, id: Long, aprobar: Boolean, motivo: String? = null): Peticion? {
        val nota = motivo?.trim()?.takeIf { it.isNotEmpty() }
        fun accion(): Map<String, String> = buildMap {
            put("action", if (aprobar) "approve" else "reject")
            if (!aprobar && nota != null) put("note", nota)
        }
        return when (clave) {
            Clave.GASTOS -> Peticion("PATCH", "expenses/$id/approve", accion())
            Clave.VEHICULOS -> Peticion("PATCH", "vehicles/$id/approve", accion())
            Clave.HERRAMIENTAS ->
                if (aprobar) {
                    Peticion("POST", "tool-requests/$id/approve", emptyMap())
                } else {
                    Peticion("POST", "tool-requests/$id/reject", mapOf("adminNotes" to (nota ?: "")))
                }
            Clave.COTIZACIONES -> null
        }
    }
}
