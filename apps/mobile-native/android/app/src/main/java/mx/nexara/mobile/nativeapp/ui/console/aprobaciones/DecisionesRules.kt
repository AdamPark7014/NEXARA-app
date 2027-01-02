package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import com.squareup.moshi.Moshi
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.ComoSeDecideDto
import mx.nexara.mobile.nativeapp.data.api.DecisionesDto
import mx.nexara.mobile.nativeapp.data.api.ElementoDecisionDto
import mx.nexara.mobile.nativeapp.data.api.GrupoDecisionDto
import mx.nexara.mobile.nativeapp.data.api.RutaDecisionDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/**
 * «Lo que me toca decidir» en el teléfono (Adam, 20-12-2026: que los mandos altos decidan todo sin vueltas, en web y teléfono).
 *
 * `GET me/decisiones` trae todo lo que espera a quien abre la app (desde el 21-12-2026 también viáticos, multas, firmas, permisos,
 * bajas, renovaciones, requisiciones, motivos de asistencia y peticiones); la API ya filtró por permiso y quitó lo propio. Lo enseñan
 * la bandeja de Aprobaciones y «Te toca decidir» del Inicio. Cada grupo dice con qué ruta se decide (`decision`), así un tipo de
 * aprobación nuevo aparece y se decide sin publicar otra versión. Aquí se decide qué se enseña de cada uno, qué botón sale y a qué
 * ruta va cada decisión. Espejo de `apps/web/lib/decisiones.ts` (`rutaDecision`, `ACCION_DECISION`) y de `gruposDeDecision` de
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


    /** Lo que dice el renglón mientras se puede deshacer: todavía no ha salido nada. */
    const val SE_MANDA_ENSEGUIDA = "Se manda en 5 segundos"

    /** Pasados los 5 s, cuánto se espera a que haya señal o termine otra decisión antes de soltar el botón. */
    const val ESPERA_TURNO_MS = 15_000L

    /** El segundo golpe de un doble toque llega antes de esto: no es que alguien quiera deshacer. */
    fun yaSePuedeDeshacer(transcurridoMs: Long): Boolean = transcurridoMs >= 600L

    /** Una decisión ya tomada tiene que salir aunque la pantalla se cierre: no depende de ella. */
    internal val envios = kotlinx.coroutines.CoroutineScope(
        kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.Main.immediate,
    )

    const val SIN_CONEXION =
        "Sin conexión. Estas decisiones se toman solo con señal: inténtalo de nuevo cuando la tengas."

    const val MOTIVO_CORTO = "Escribe el motivo del rechazo (mínimo 5 letras)."

    /** Cuando un elemento no se puede aprobar aquí y la API no dijo por qué. */
    const val NO_SE_DECIDE_AQUI = "Esto no se puede decidir desde aquí."

    /**
     * Los grupos de la API. [accion] es el texto del botón principal si la API no lo manda (`ACCION_DECISION` de la web); `null` = no
     * se aprueba aquí (cotizaciones, evidencias y cargos: antes hay que ver el documento o las fotos). [aprobada] y [rechazada] son lo
     * que dice el aviso al confirmar el servidor; vacías, el aviso se arma con el título de lo decidido.
     */
    enum class Clave(
        val clave: String,
        val accion: String?,
        val tituloPorOmision: String,
        val aprobada: String = "",
        val rechazada: String = "",
    ) {
        GASTOS("gastos", "Aprobar", "Gastos por aprobar", "Gasto aprobado.", "Gasto rechazado. Se le avisa con tu motivo."),
        VEHICULOS(
            "vehiculos", "Aprobar", "Préstamos de vehículo",
            "Préstamo de vehículo aprobado.", "Préstamo de vehículo rechazado. Se le avisa con tu motivo.",
        ),
        HERRAMIENTAS(
            "herramientas", "Aprobar", "Herramienta por aprobar",
            "Herramienta aprobada.", "Herramienta rechazada. Se le avisa con tu motivo.",
        ),
        MATERIALES(
            "materiales", "Aprobar", "Material por aprobar",
            "Material aprobado y apartado.", "Material rechazado. Se le avisa con tu motivo.",
        ),
        COTIZACIONES("cotizaciones", null, "Cotizaciones por revisar"),
        VIATICOS("viaticos", "Aprobar", "Viáticos por aprobar"),
        MULTAS("multas", "Aprobar", "Multas por aprobar"),
        FIRMAS("firmas", "Aprobar", "Firmas pendientes"),
        RH_SOLICITUDES("rhSolicitudes", "Aprobar", "Permisos y cambios"),
        BAJAS("bajas", "Aprobar", "Bajas por aprobar"),
        SOLICITUDES("solicitudes", "Aceptar", "Peticiones de tus compañeros"),
        RENOVACIONES("renovaciones", "Aprobar", "Renovaciones de herramienta"),
        REQUISICIONES("requisiciones", "Aprobar", "Requisiciones por aprobar"),
        MOTIVOS("motivos", "Aceptar", "Motivos de asistencia"),
        EVIDENCIAS("evidencias", null, "Evidencias por revisar"),
        CARGOS("cargos", null, "Cargos por pérdida"),
        INCIDENCIAS("incidencias", "Aprobar", "Incidencias por decidir", "Ya está en su nómina.", "No se descuenta. Quedó otra vez por decidir."),

        /** Un tipo que esta versión no conoce: solo entra si la API dice con qué ruta se decide. */
        OTRA("", "Aprobar", "Por decidir");

        /** Se aprueba o rechaza desde la bandeja. */
        val seDecideAqui: Boolean get() = accion != null

        companion object {
            fun deTexto(clave: String?): Clave? =
                clave?.trim()?.takeIf { it.isNotEmpty() }?.let { t -> entries.firstOrNull { it.clave.equals(t, ignoreCase = true) } }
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
        /** Con qué ruta se decide, si la API lo dijo; si no, la de siempre de su módulo. */
        val decision: ComoSeDecideDto? = null,
        /** El verbo del botón, si la API lo dijo. */
        val accion: String? = null,
        /** Lo que pasa al aprobar, cuando hay que confirmarlo antes (una baja cierra la cuenta). */
        val confirmar: String? = null,
        /** La clave tal como la mandó la API: distingue entre sí los tipos que esta versión no conoce. */
        val claveApi: String = clave.clave,
        /** Título de su grupo («Viáticos por autorizar»): en Inicio van todos juntos y la fila tiene que decir qué es. */
        val grupo: String = clave.tituloPorOmision,
        /** La foto del ticket: se mira antes de aprobar. */
        val comprobante: String? = null,
        /** Lo que cambia la decisión («Ocupado: lo tiene Ana»): va aparte y en ámbar, ya fuera de [detalle]. */
        val alerta: String? = null,
        /** El detalle con el nombre de cada dato («Cuándo», «Motivo»); vacío con una API anterior. */
        val datos: List<Pair<String, String>> = emptyList(),
    ) {
        val llave: String get() = "$claveApi:$id"

        /** Su id en el panel derecho de la tableta: muy negativo, para no marcar el renglón de una firma con el mismo número. */
        val idEnPanel: Long get() = -(1L shl 40) - (llave.hashCode().toLong() and 0xffffffffL)
    }

    data class Grupo(
        val clave: Clave,
        val titulo: String,
        val cantidad: Int,
        val importeCentavos: Long?,
        val elementos: List<Elemento>,
        val claveApi: String = clave.clave,
    )

    // ── Leer la respuesta ────────────────────────────────────────────────────

    /**
     * Los grupos de la respuesta, como la web: sin los vacíos y sin filas sin `id`. Una clave que esta versión no conoce entra solo si
     * la API dice cómo se decide. Un elemento solo es aprobable si la API lo dijo **y** el grupo se decide aquí: las cotizaciones nunca.
     */
    fun grupos(dto: DecisionesDto?): List<Grupo> =
        dto?.grupos.orEmpty().mapNotNull(::grupo)

    private fun grupo(g: GrupoDecisionDto): Grupo? {
        val claveApi = g.clave?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val clave = Clave.deTexto(claveApi) ?: Clave.OTRA.takeIf { sirve(g.decision) } ?: return null
        // La API dice «por autorizar»; en la app hay un solo verbo.
        val titulo = AprobacionesRules.enGlosario(g.titulo?.trim()?.takeIf { it.isNotEmpty() }) ?: clave.tituloPorOmision
        val elementos = g.elementos.orEmpty().mapNotNull { elemento(clave, claveApi, titulo, g, it) }
        val cantidad = maxOf(g.cantidad ?: 0, elementos.size)
        if (cantidad <= 0) return null
        return Grupo(
            clave = clave,
            titulo = titulo,
            cantidad = cantidad,
            importeCentavos = AprobacionesRules.centavos(g.importe)?.takeIf { it > 0 },
            elementos = elementos,
            claveApi = claveApi,
        )
    }

    private fun elemento(clave: Clave, claveApi: String, titulo: String, g: GrupoDecisionDto, e: ElementoDecisionDto): Elemento? {
        val id = e.id ?: return null
        val decision = g.decision?.takeIf { sirve(it) }
        return Elemento(
            clave = clave,
            id = id,
            titulo = e.titulo?.trim()?.takeIf { it.isNotEmpty() } ?: "Solicitud $id",
            detalle = sinAlerta(e.detalle?.trim().orEmpty(), e.alerta),
            persona = e.persona?.trim()?.takeIf { it.isNotEmpty() },
            montoCentavos = AprobacionesRules.centavos(e.monto),
            fecha = e.fecha?.takeIf { it.isNotBlank() },
            href = e.href.orEmpty(),
            aprobable = e.aprobable == true && clave.seDecideAqui && (decision ?: comoAntes(clave)) != null,
            motivoNo = e.motivoNo?.trim()?.takeIf { it.isNotEmpty() },
            decision = decision,
            accion = AprobacionesRules.enGlosario(g.accion?.trim()?.takeIf { it.isNotEmpty() }),
            confirmar = e.confirmar?.trim()?.takeIf { it.isNotEmpty() },
            claveApi = claveApi,
            grupo = titulo,
            comprobante = e.comprobante?.trim()?.takeIf { it.isNotEmpty() },
            alerta = e.alerta?.trim()?.takeIf { it.isNotEmpty() },
            datos = e.datos.orEmpty().mapNotNull { d ->
                val nombre = d.nombre?.trim().orEmpty()
                d.valor?.trim()?.takeIf { it.isNotEmpty() && nombre.isNotEmpty() }?.let { nombre to it }
            },
        )
    }

    /** El detalle sin la alerta que ya se enseña aparte: la API la manda en los dos para las versiones que no la leen. */
    fun sinAlerta(detalle: String, alerta: String?): String {
        val quitar = alerta?.trim()?.takeIf { it.isNotEmpty() } ?: return detalle
        return when {
            detalle == quitar -> ""
            detalle.startsWith("$quitar · ") -> detalle.removePrefix("$quitar · ")
            else -> detalle.replaceFirst(" · $quitar", "")
        }
    }

    /**
     * Lo que enseña la bandeja de Aprobaciones: las firmas del flujo y las evidencias ya tienen ahí su propia sección (con su detalle y
     * su lote); repetirlas aquí las contaría dos veces.
     */
    fun paraBandeja(grupos: List<Grupo>): List<Grupo> = grupos.filterNot { it.clave in CON_SECCION_PROPIA }

    private val CON_SECCION_PROPIA = setOf(Clave.FIRMAS, Clave.EVIDENCIAS)

    /** Las firmas del flujo sin las de gastos que ya salen en «Gastos por autorizar»: es la misma decisión, no dos. */
    fun sinRepetir(firmas: List<AprobacionPendienteDto>, grupos: List<Grupo>): List<AprobacionPendienteDto> {
        val gastos = grupos.filter { it.clave == Clave.GASTOS }.flatMap { g -> g.elementos.map { it.id } }.toSet()
        return firmas.filterNot { it.instance?.entityType?.trim().equals("EXPENSE", ignoreCase = true) && it.instance?.entityId in gastos }
    }

    /** La API ya junta aquí los viáticos (aunque hoy no haya): la bandeja no los cuenta otra vez de su módulo. */
    fun cubreViaticos(dto: DecisionesDto?): Boolean = dto?.cubre.orEmpty().any { Clave.deTexto(it) == Clave.VIATICOS }

    /** Lo que suma la bandeja: la `cantidad` de cada grupo, igual que `contarBandeja` de la web. */
    fun total(grupos: List<Grupo>): Int = grupos.sumOf { it.cantidad }

    /**
     * El número de Aprobaciones (el módulo y el Inicio), igual al de la web. La API nueva ya trae las firmas y las evidencias, sin repetir
     * la firma de un gasto que también espera autorización; con una anterior se suman las firmas del flujo ([firmas]). `null` = no se
     * pudo leer nada: la cifra no se enseña, para no decir «0» de algo que no se sabe.
     */
    fun cuenta(dto: DecisionesDto?, firmas: Int?): Int? {
        if (dto == null) return firmas
        val grupos = grupos(dto)
        return if (cubreFirmas(dto)) total(grupos) else (firmas ?: 0) + total(paraBandeja(grupos))
    }

    fun cubreFirmas(dto: DecisionesDto?): Boolean = dto?.cubre.orEmpty().any { Clave.deTexto(it) == Clave.FIRMAS }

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

    /** Quién lo pide, salvo que el título ya lo diga («Permiso · Pablo Nieto»). */
    private fun personaSiFalta(e: Elemento): String? =
        e.persona?.trim()?.takeIf { it.isNotEmpty() && !e.titulo.contains(it, ignoreCase = true) }

    /** «Ana López · $1,250.00 · Gasolina de la ruta»: solo lo que hay, en ese orden. */
    fun linea(e: Elemento): String = listOfNotNull(
        personaSiFalta(e),
        e.montoCentavos?.let { Dinero.pesos(it) },
        e.detalle.takeIf { it.isNotBlank() },
    ).joinToString(" · ")

    /**
     * El motivo por el que NO se aprueba aquí, en texto secundario (`motivoNo`). `null` si sí se aprueba o si es una cotización
     * (esas se abren, no se aprueban: no hay nada que explicar).
     */
    fun motivoNoSeDecide(e: Elemento): String? = when {
        e.aprobable || e.clave == Clave.COTIZACIONES -> null
        // «Revisar» la abre ahí mismo: mandar a «Usuarios, en Incidencias» era un segundo camino a lo mismo.
        e.clave == Clave.INCIDENCIAS -> e.motivoNo
        else -> e.motivoNo ?: NO_SE_DECIDE_AQUI
    }

    /** Una incidencia o un cargo no los pide nadie: son de esa persona. */
    fun rotuloDePersona(clave: Clave): String = if (clave == Clave.INCIDENCIAS || clave == Clave.CARGOS) "De" else "Lo pide"

    /** Lo que se ve al abrir el renglón, dicho en él: con foto, que se vea la foto antes de aprobar. */
    fun invitacion(e: Elemento): String = if (e.comprobante != null) "Ver comprobante" else "Ver o rechazar"

    /** Ancho del panel desde el que la foto del comprobante cabe junto a los datos. */
    const val ANCHO_FOTO_AL_LADO = 640

    /** En el panel ancho de la tableta la foto va junto a los datos: debajo, los botones la tapaban y parecía recortada. */
    fun fotoAlLado(conComprobante: Boolean, enPanel: Boolean, anchoDp: Int): Boolean = conComprobante && enPanel && anchoDp >= ANCHO_FOTO_AL_LADO

    /** Lo que mide esa foto: lo que deja la ventana sin barras, título ni botones, para que quepa entera sin bajar. */
    fun altoDeFotoAlLado(altoDeVentanaDp: Int): Int = (altoDeVentanaDp - 430).coerceIn(200, 440)

    enum class Botones {
        /** «Autorizar»/«Aprobar» de un toque y «Rechazar» con motivo. */
        DECIDIR,

        /** «Revisar»: lo abre (la cotización, las fotos de la evidencia, la firma). */
        REVISAR,

        /** Solo se lee: no hay nada que apretar. */
        NINGUNO,
    }

    /** [INCIDENCIA] es lo que se abre en una hoja dentro de Aprobaciones: una incidencia o un cargo por pérdida. */
    enum class Destino { COTIZACION, EVIDENCIA, FIRMAS, INCIDENCIA }

    /** A dónde lleva «Revisar» lo que no se decide en la fila; `null`: la app no tiene dónde abrirlo. */
    fun destino(clave: Clave): Destino? = when (clave) {
        Clave.COTIZACIONES -> Destino.COTIZACION
        Clave.EVIDENCIAS -> Destino.EVIDENCIA
        Clave.FIRMAS -> Destino.FIRMAS
        Clave.INCIDENCIAS, Clave.CARGOS -> Destino.INCIDENCIA
        else -> null
    }

    /** Qué botones salen. «Revisar» solo si la app tiene la pantalla de la cotización ([puedeAbrirCotizacion]). */
    fun botones(e: Elemento, puedeAbrirCotizacion: Boolean): Botones =
        botones(e, if (puedeAbrirCotizacion) setOf(Destino.COTIZACION) else emptySet())

    /** Lo mismo con todo lo que quien mira puede abrir desde donde está. */
    fun botones(e: Elemento, abre: Set<Destino>): Botones = when {
        e.aprobable -> Botones.DECIDIR
        destino(e.clave)?.let { it in abre } == true -> Botones.REVISAR
        else -> Botones.NINGUNO
    }

    /** El texto del botón principal: «Aprobar», «Aceptar» o «Revisar». */
    fun textoAccion(clave: Clave): String = clave.accion ?: "Revisar"

    /** El de una fila: el verbo que mandó la API y, si no se decide ahí, «Revisar». */
    fun textoAccion(e: Elemento): String = if (e.aprobable) e.accion ?: textoAccion(e.clave) else "Revisar"

    /**
     * Una frase de lo que espera el grupo, igual que la web: «3 esperan tu autorización · suman $4,500.00 MXN.», «Uno espera tu
     * respuesta.» o «Te pidieron revisar 2 cotizaciones antes de enviarlas.».
     */
    fun resumen(g: Grupo): String? = when {
        // Con una sola, su importe ya va en el renglón.
        g.importeCentavos != null && g.cantidad > 1 && (g.clave == Clave.GASTOS || g.clave == Clave.VIATICOS) ->
            "Suman ${Dinero.pesos(g.importeCentavos)} MXN"
        g.clave == Clave.COTIZACIONES -> "Te pidieron revisarla antes de enviarla".takeIf { g.cantidad == 1 } ?: "Te pidieron revisarlas antes de enviarlas"
        else -> null
    }

    /** «Viáticos por autorizar · 2»; con una sola el número sobra: seis títulos seguidos terminaban en «· 1». */
    fun tituloDeGrupo(g: Grupo): String = if (g.cantidad > 1) "${g.titulo} · ${g.cantidad}" else g.titulo

    // ── «Te toca decidir» del Inicio ─────────────────────────────────────────

    /** Cuántas caben en Inicio sin tocar «Ver las N», igual que la web (`EN_INICIO`). */
    const val EN_INICIO = 3

    private val DIA_Y_MES = Regex("""(\d{1,2}) (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\b(?: (\d{1,2}:\d{2}))?""")

    private val DIA_DE_SEMANA = Regex("""(lun|mar|mié|jue|vie|sáb|dom) (\d{1,2})""")

    /** «dom 28 dic» y «28 dic 22:42» no se parten en dos renglones («28 / dic»). */
    fun sinPartirFechas(texto: String): String =
        texto.replace(DIA_Y_MES) { m -> m.groupValues.drop(1).filter { it.isNotEmpty() }.joinToString("\u00A0") }
            .replace(DIA_DE_SEMANA) { m -> "${m.groupValues[1]}\u00A0${m.groupValues[2]}" }

    /**
     * Todas las decisiones en una sola fila: primero lo que se decide ahí mismo y, dentro de eso, lo de más dinero (como
     * `ordenarDecisiones` de la web). [sin]: lo que ese Inicio ya enseña en otra parte.
     */
    fun paraInicio(grupos: List<Grupo>, sin: Set<Clave> = emptySet()): List<Elemento> =
        grupos.filterNot { it.clave in sin }.flatMap { it.elementos }
            .sortedWith(compareByDescending<Elemento> { it.aprobable }.thenByDescending { it.montoCentavos ?: 0L })

    /** Cuántas esperan de verdad: la API manda hasta 20 por grupo, pero dice cuántas son. */
    fun cuantas(grupos: List<Grupo>, sin: Set<Clave> = emptySet()): Int = total(grupos.filterNot { it.clave in sin })

    /**
     * «Viáticos por autorizar · Ana · $1,250.00 · Transporte»: en Inicio la fila dice además de qué se trata. Con tres datos o más en el
     * detalle (fechas, quién falta, cuántos días le tocan), uno por renglón: de corrido era un párrafo gris que nadie leía.
     */
    fun lineaEnInicio(e: Elemento, conGrupo: Boolean = true): String {
        val grupo = if (conGrupo) e.grupo else ""
        // Con el nombre de cada dato si la API lo manda: «Motivo: viaje familiar» se lee; el valor suelto, no.
        val partes = e.datos.map { (nombre, valor) -> "$nombre: $valor" }.ifEmpty { e.detalle.split(" · ").filter { it.isNotBlank() } }
        if (e.datos.isEmpty() && partes.size < 3) return listOf(grupo, linea(e)).filter { it.isNotBlank() }.joinToString(" · ")
        return (listOf(listOf(grupo, linea(e.copy(detalle = ""))).filter { it.isNotBlank() }.joinToString(" · ")) + partes)
            .filter { it.isNotBlank() }.joinToString("\n")
    }

    /**
     * Lo mismo en un renglón: quién y cuánto; sin importe, los dos primeros datos del detalle (cuándo y cuánto tiempo o para qué).
     * El detalle completo sale al abrirlo.
     */
    fun lineaCorta(e: Elemento): String {
        val partes = listOfNotNull(personaSiFalta(e), e.montoCentavos?.let { Dinero.pesos(it) })
        val clave = e.detalle.split(" · ").take(2).joinToString(" · ").takeIf { e.montoCentavos == null && it.isNotBlank() }
        return (partes + (clave ?: grupoCorto(e.grupo))).filter { it.isNotBlank() }.joinToString(" · ")
    }

    /**
     * El renglón cerrado de la bandeja, bajo el título de su grupo: quién, cuánto y los dos primeros datos. De corrido eran seis
     * renglones de letra gris; lo demás sale al tocarlo.
     */
    fun lineaDeBandeja(e: Elemento): String = linea(e.copy(detalle = e.detalle.split(" · ").filter { it.isNotBlank() }.take(2).joinToString(" · ")))

    /** Dónde va el importe dentro de la línea, para resaltarlo: es lo que se decide. */
    fun rangoDelMonto(linea: String, montoCentavos: Long?): IntRange? {
        val monto = Dinero.pesos(montoCentavos ?: return null)
        val desde = linea.indexOf(monto).takeIf { it >= 0 } ?: return null
        return desde until desde + monto.length
    }

    /** «Gastos por autorizar» → «Gastos»: el botón de la fila ya dice qué falta y el título entero no cabía («Gastos p…»). */
    fun grupoCorto(titulo: String): String = titulo.replace(Regex(" (por (autorizar|aprobar|revisar|decidir)|pendientes)$"), "")

    // ── Decidir ──────────────────────────────────────────────────────────────

    fun motivoValido(motivo: String?): Boolean = (motivo?.trim()?.length ?: 0) >= MINIMO_MOTIVO

    /**
     * Los botones de decidir solo funcionan con señal y de uno en uno: con otra decisión en camino, el segundo toque se pierde
     * (reordenaría la lista bajo el dedo, y la API no es idempotente: «ya fue decidida»).
     */
    fun puedeDecidir(enLinea: Boolean, hayDecisionEnCamino: Boolean): Boolean = enLinea && !hayDecisionEnCamino

    /**
     * Lo que avisa el servidor si aquello ya estaba decidido así («Ya lo había autorizado Luis.»): pasa cuando la respuesta se perdió
     * y se volvió a tocar, o cuando alguien se adelantó. `null` si la decisión es esta.
     */
    fun avisoDelServidor(respuesta: String): String? = runCatching {
        val dato = Moshi.Builder().build().adapter(Any::class.java).fromJson(respuesta)
        ((dato as? Map<*, *>)?.get("avisoDecision") as? String)?.takeIf { it.isNotBlank() }
    }.getOrNull()

    /** Qué se le dice a quien acaba de decidir, una vez que el servidor confirmó. */
    fun mensajeDecidido(clave: Clave, aprobar: Boolean): String = if (aprobar) clave.aprobada else clave.rechazada

    /** El de una fila, diciendo cuál fue: «Aprobaste «Casetas».» con el verbo de su botón. */
    fun mensajeDecidido(e: Elemento, aprobar: Boolean): String {
        if (e.clave == Clave.INCIDENCIAS) return mensajeDecidido(e.clave, aprobar)
        val verbo = when {
            !aprobar -> "Rechazaste"
            textoAccion(e) == "Aceptar" -> "Aceptaste"
            else -> "Aprobaste"
        }
        val apartado = if (e.clave == Clave.MATERIALES && aprobar) " Quedó apartado." else ""
        return "$verbo «${e.titulo}».$apartado"
    }

    /** Una decisión lista para mandar: método, ruta relativa a la API y cuerpo JSON. */
    data class Peticion(val metodo: String, val ruta: String, val cuerpo: Map<String, Any>)

    /** Solo rutas de la propia API: relativas, sin salirse de ella y con el lugar del id (la misma regla de la web). */
    private val RUTA_VALIDA = Regex("""^[a-z][a-z0-9-]*(/[a-z0-9-]+)*/\{id\}(/[a-z0-9-]+)*$""")

    private fun sirve(r: RutaDecisionDto?): Boolean =
        r != null && (r.metodo == "PATCH" || r.metodo == "POST") && RUTA_VALIDA.matches(r.ruta.orEmpty())

    private fun sirve(d: ComoSeDecideDto?): Boolean = d != null && sirve(d.aprobar) && sirve(d.rechazar)

    private fun porAccion(ruta: String) = ComoSeDecideDto(
        aprobar = RutaDecisionDto("PATCH", ruta, mapOf("action" to "approve")),
        rechazar = RutaDecisionDto("PATCH", ruta, mapOf("action" to "reject"), campoMotivo = "note"),
    )

    /** Las rutas de una API que todavía no manda `decision`. */
    private fun comoAntes(clave: Clave): ComoSeDecideDto? = when (clave) {
        Clave.GASTOS -> porAccion("expenses/{id}/approve")
        Clave.VEHICULOS -> porAccion("vehicles/{id}/approve")
        Clave.HERRAMIENTAS -> ComoSeDecideDto(
            aprobar = RutaDecisionDto("POST", "tool-requests/{id}/approve"),
            rechazar = RutaDecisionDto("POST", "tool-requests/{id}/reject", campoMotivo = "adminNotes"),
        )
        else -> null
    }

    /** La petición de una fila: la ruta que mandó la API y, si no mandó, la de siempre. `null`: se decide abriéndolo. */
    fun peticion(e: Elemento, aprobar: Boolean, motivo: String? = null): Peticion? =
        peticion(e.clave, e.id, aprobar, motivo, e.decision)

    /**
     * Ruta y cuerpo de cada decisión, iguales que `rutaDecision` de la web: los que manda la API en [decision] o, con una API anterior,
     * las rutas de siempre:
     *  · gastos: `PATCH expenses/{id}/approve` `{action: approve|reject, note}`
     *  · vehículos: `PATCH vehicles/{id}/approve` `{action, note}`
     *  · herramientas: aprobar `POST tool-requests/{id}/approve` `{}`; rechazar `POST tool-requests/{id}/reject` `{adminNotes}`
     *  · cotizaciones: `null` (no se deciden aquí).
     * El motivo solo viaja al rechazar y sin espacios de sobra.
     */
    fun peticion(clave: Clave, id: Long, aprobar: Boolean, motivo: String? = null, decision: ComoSeDecideDto? = null): Peticion? {
        if (!clave.seDecideAqui || id <= 0) return null
        val como = decision?.takeIf { sirve(it) } ?: comoAntes(clave) ?: return null
        val r = (if (aprobar) como.aprobar else como.rechazar) ?: return null
        val nota = motivo?.trim().orEmpty()
        return Peticion(
            metodo = r.metodo.orEmpty(),
            ruta = r.ruta.orEmpty().replace("{id}", id.toString()),
            cuerpo = buildMap {
                r.cuerpo.orEmpty().forEach { (campo, valor) -> if (valor != null) put(campo, valor) }
                if (!aprobar && r.campoMotivo != null) put(r.campoMotivo, nota)
            },
        )
    }
}
