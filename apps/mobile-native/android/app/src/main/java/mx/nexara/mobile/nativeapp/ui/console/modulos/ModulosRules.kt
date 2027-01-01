package mx.nexara.mobile.nativeapp.ui.console.modulos

import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.Puesto
import java.text.Normalizer
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules
import mx.nexara.mobile.nativeapp.ui.console.more.MoreHubRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo

/**
 * La lanzadera «Módulos» (dirección v2, 04-12-2026). Sin Compose ni Android: se prueba en la JVM
 * (`ModulosRulesTest`). Reglas:
 *  - Solo salen los módulos que el rol puede abrir (los mismos de `CoreMenu`) más Clientes si el rol lo ve.
 *  - Cinco familias: Clientes y obra · Equipo · Recursos · Dinero · Plataforma; cada una con un tono.
 *  - Los favoritos suben con su dato vivo y NO se repiten abajo.
 *  - Desde letra grande la cuadrícula pasa a lista.
 */
object ModulosRules {

    const val CLAVE_CLIENTES = "clientes"

    /** Máximo de favoritos: más de cuatro dejan de ser «lo que más uso». */
    const val MAX_FAVORITOS = 4

    /** Desde esta escala de letra (teléfono × propia) los mosaicos de 4 columnas no caben: lista. */
    const val ESCALA_LISTA = 1.15f

    data class Modulo(
        val clave: String,
        val etiqueta: String,
        /** Etiqueta de una línea para el mosaico («Control», no «Centro de control»). */
        val etiquetaCorta: String,
        val familia: NxFamiliaModulo,
        /** Grados de tono respecto a la familia, para que no sean todos idénticos. */
        val variacion: Double,
        val extra: CoreExtraModule?,
    )

    private fun extra(m: CoreExtraModule, familia: NxFamiliaModulo, variacion: Double, corta: String = m.label) =
        Modulo(m.key, m.label, corta, familia, variacion, m)

    /** Los módulos, en el orden en que se pintan dentro de su familia. */
    val CATALOGO: List<Modulo> = listOf(
        Modulo(CLAVE_CLIENTES, "Clientes", "Clientes", NxFamiliaModulo.CLIENTES_OBRA, -28.0, null),
        extra(CoreExtraModule.COTIZACIONES, NxFamiliaModulo.CLIENTES_OBRA, 0.0),
        extra(CoreExtraModule.PROYECTOS, NxFamiliaModulo.CLIENTES_OBRA, 20.0),
        extra(CoreExtraModule.SERVICIOS, NxFamiliaModulo.CLIENTES_OBRA, -48.0),
        extra(CoreExtraModule.OPERATIVO, NxFamiliaModulo.CLIENTES_OBRA, 100.0),
        // Entre Clientes (−28) y Cotizaciones (0): azul propio, ΔE ≥ 0.03 con todas (NxTintasTest).
        extra(CoreExtraModule.VENTAS, NxFamiliaModulo.CLIENTES_OBRA, -12.0),
        // Verde azulado: el único hueco con ΔE ≥ 0.03 de todas las demás (NxTintasTest).
        extra(CoreExtraModule.DOCUMENTOS, NxFamiliaModulo.CLIENTES_OBRA, -90.0),
        extra(CoreExtraModule.APROBACIONES, NxFamiliaModulo.EQUIPO, -26.0),
        // Verde: hueco con ΔE ≥ 0.03 de todas las demás (NxTintasTest).
        extra(CoreExtraModule.SUPERVISION, NxFamiliaModulo.EQUIPO, -36.0),
        extra(CoreExtraModule.KPIS_EQUIPO, NxFamiliaModulo.EQUIPO, 14.0),
        extra(CoreExtraModule.ALMACEN, NxFamiliaModulo.RECURSOS, 0.0),
        extra(CoreExtraModule.HERRAMIENTAS, NxFamiliaModulo.RECURSOS, -18.0),
        extra(CoreExtraModule.VEHICULOS, NxFamiliaModulo.RECURSOS, 14.0),
        extra(CoreExtraModule.REUNIONES, NxFamiliaModulo.RECURSOS, 36.0),
        extra(CoreExtraModule.GASTOS, NxFamiliaModulo.DINERO, 14.0),
        extra(CoreExtraModule.PAGOS_EMPLEADOS, NxFamiliaModulo.DINERO, -8.0),
        extra(CoreExtraModule.VIATICOS, NxFamiliaModulo.DINERO, -30.0),
        // Violeta: hueco con ΔE ≥ 0.03 de todas las demás (NxTintasTest).
        extra(CoreExtraModule.FACTURAS, NxFamiliaModulo.DINERO, -19.0),
        extra(CoreExtraModule.USUARIOS, NxFamiliaModulo.PLATAFORMA, -30.0),
        extra(CoreExtraModule.CONTROL, NxFamiliaModulo.PLATAFORMA, 0.0, corta = "Control"),
    )

    fun porClave(clave: String): Modulo? = CATALOGO.firstOrNull { it.clave == clave }

    /**
     * La tinta de un módulo (relleno del mosaico y su versión suave). Es LA fuente: la lanzadera, los accesos
     * rápidos, las filas de aprobación y el chat piden aquí el color de «Gastos» o «Almacén», así el módulo se
     * reconoce igual en toda la app (cada uno lleva su tono dentro del de su familia, a ≥ 22° del vecino).
     */
    fun tintaDe(clave: String, oscuro: Boolean): mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta {
        val m = porClave(clave)
        return mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas.deModulo(m?.familia ?: NxFamiliaModulo.PLATAFORMA, m?.variacion ?: 0.0, oscuro)
    }

    /** Lo que el rol puede abrir: sus extras de `CoreMenu` y, si lo ve, Clientes. */
    fun visibles(extras: List<CoreExtraModule>, tieneClientes: Boolean, soloMiPlan: Boolean = false): List<Modulo> =
        CATALOGO.filter { m -> if (m.extra == null) tieneClientes else m.extra in extras }
            .map { m -> if (soloMiPlan && m.extra == CoreExtraModule.SUPERVISION) m.copy(etiqueta = MI_PLAN, etiquetaCorta = MI_PLAN) else m }

    /** Supervisión, para quien no supervisa a nadie: ahí solo ve su propio plan. Mismo nombre en web e iOS. */
    const val MI_PLAN = "Mi plan"

    /** Agrupados por familia en el orden del enum; las familias sin módulos no salen. */
    fun porFamilia(modulos: List<Modulo>): List<Pair<NxFamiliaModulo, List<Modulo>>> =
        NxFamiliaModulo.entries.mapNotNull { f -> modulos.filter { it.familia == f }.takeIf { it.isNotEmpty() }?.let { f to it } }

    private val DE_SU_PUESTO: Map<Puesto, List<CoreExtraModule>> = mapOf(
        Puesto.CONTADORA to listOf(CoreExtraModule.FACTURAS, CoreExtraModule.GASTOS, CoreExtraModule.VIATICOS, CoreExtraModule.PAGOS_EMPLEADOS),
        Puesto.GESTORA to listOf(CoreExtraModule.VIATICOS, CoreExtraModule.VEHICULOS),
        Puesto.OBRA to listOf(CoreExtraModule.PROYECTOS, CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS),
        Puesto.SOPORTE to listOf(CoreExtraModule.SERVICIOS, CoreExtraModule.HERRAMIENTAS),
        Puesto.DISENO to listOf(CoreExtraModule.PROYECTOS, CoreExtraModule.COTIZACIONES, CoreExtraModule.HERRAMIENTAS),
        Puesto.ALMACEN to listOf(CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS),
        Puesto.RH to listOf(CoreExtraModule.USUARIOS, CoreExtraModule.PAGOS_EMPLEADOS),
    )

    /**
     * Favoritos por omisión, según su puesto: lo que una persona con firma abre cada día (Aprobaciones y Cotizaciones); si no
     * tiene esos, Herramientas y Viáticos, que tiene todo el personal.
     */
    fun favoritosPorOmision(visibles: List<Modulo>, puesto: Puesto = Puesto.POR_MODULOS): List<String> {
        val claves = visibles.map { it.clave }.toSet()
        // La contadora abría con «Nada por aprobar» y Cotizaciones, que no son su trabajo.
        DE_SU_PUESTO[puesto].orEmpty().map { it.key }.filter { it in claves }.ifEmpty { null }?.let { return it }
        val firma = listOf(CoreExtraModule.APROBACIONES.key, CoreExtraModule.COTIZACIONES.key).filter { it in claves }
        if (firma.isNotEmpty()) return firma
        return listOf(CoreExtraModule.HERRAMIENTAS.key, CoreExtraModule.VIATICOS.key).filter { it in claves }
    }

    /** Los favoritos que se pintan: lo guardado (o lo de omisión) que el rol todavía puede abrir, sin repetir. */
    fun favoritos(guardados: List<String>?, visibles: List<Modulo>, puesto: Puesto = Puesto.POR_MODULOS): List<Modulo> {
        val base = guardados ?: favoritosPorOmision(visibles, puesto)
        val mapa = visibles.associateBy { it.clave }
        return base.distinct().mapNotNull { mapa[it] }.take(MAX_FAVORITOS)
    }

    /** Los que quedan para las familias: fuera de edición no se repiten los favoritos. */
    fun restantes(visibles: List<Modulo>, favoritos: List<Modulo>, editando: Boolean): List<Modulo> =
        if (editando) visibles else visibles.filter { v -> favoritos.none { it.clave == v.clave } }

    /** Marca o desmarca; no pasa de [MAX_FAVORITOS]. Devuelve la lista nueva y si cupo. */
    fun alternarFavorito(actuales: List<String>, clave: String): Pair<List<String>, Boolean> =
        when {
            clave in actuales -> actuales.filterNot { it == clave } to true
            actuales.size >= MAX_FAVORITOS -> actuales to false
            else -> (actuales + clave) to true
        }

    /** La instrucción mientras se editan los favoritos: qué hace un toque y cuántos caben (mismo texto que en iPhone). */
    fun textoDeEdicion(cantidad: Int): String =
        if (cantidad >= MAX_FAVORITOS) {
            "Ya tienes $MAX_FAVORITOS favoritos: quita uno para elegir otro."
        } else {
            "Toca un módulo para marcarlo o quitarlo. Máximo $MAX_FAVORITOS favoritos."
        }

    fun usaLista(escalaTotal: Float): Boolean = escalaTotal >= ESCALA_LISTA

    // ── Búsqueda ─────────────────────────────────────────────────────────────

    fun normalizar(texto: String): String =
        Normalizer.normalize(texto.trim().lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "")

    /** Nombre, familia o lo que hace el módulo; sin distinguir acentos ni mayúsculas. */
    fun coincide(modulo: Modulo, consulta: String, resumen: String): Boolean {
        val q = normalizar(consulta)
        if (q.isEmpty()) return true
        if (normalizar(modulo.etiqueta).contains(q)) return true
        // En la descripción, solo una palabra que empiece así: «de» o «los» sacaban casi todos los módulos.
        return q.length >= LETRAS_EN_DESCRIPCION && listOf(modulo.familia.titulo, resumen).any { " ${normalizar(it)}".contains(" $q") }
    }

    private const val LETRAS_EN_DESCRIPCION = 4

    /** Primero el que empieza así, luego el que lo lleva en el nombre y al final el que solo lo menciona. */
    fun cercania(modulo: Modulo, consulta: String): Int {
        val q = normalizar(consulta)
        val nombre = normalizar(modulo.etiqueta)
        return if (nombre.startsWith(q)) 0 else if (nombre.contains(q)) 1 else 2
    }

    /** Menos de dos letras no consulta a la red: solo filtra módulos. */
    fun consultaRemota(consulta: String): Boolean = consulta.trim().length >= 2

    enum class TipoResultado(val titulo: String) {
        MODULO("Módulos"),
        PERSONA("Personas"),
        CLIENTE("Clientes"),
        COTIZACION("Cotizaciones"),
    }

    data class Resultado(
        val tipo: TipoResultado,
        /** Clave del módulo o id de la persona, cliente o cotización. */
        val id: Long,
        val clave: String,
        val titulo: String,
        val detalle: String?,
        /** El retrato, solo en personas. */
        val foto: String? = null,
    )

    /** Agrupa los resultados en el orden de [TipoResultado] y con un máximo por grupo. */
    fun agruparResultados(resultados: List<Resultado>, maxPorGrupo: Int = 5): List<Pair<TipoResultado, List<Resultado>>> =
        TipoResultado.entries.mapNotNull { t -> resultados.filter { it.tipo == t }.take(maxPorGrupo).takeIf { it.isNotEmpty() }?.let { t to it } }

    // ── Dato vivo de los favoritos ───────────────────────────────────────────

    data class Cifra(val valor: String, val pie: String)

    fun cifraAprobaciones(pendientes: Int): Cifra =
        if (pendientes <= 0) Cifra("0", "por aprobar") else Cifra(pendientes.toString(), "por aprobar")

    /** «$297,133.00» con su pie «por cerrar · MXN»: un solo formato de dinero en toda la app y la moneda dicha una vez, en el pie. */
    fun cifraCotizaciones(porCerrar: String, moneda: String = "MXN"): Cifra = Cifra(porCerrar, "por cerrar · $moneda")

    /** Lo que está por cerrar en pesos; si nada está en pesos, lo de la otra moneda con su nombre. */
    fun cifraCotizaciones(cifras: CotizacionesRules.Cifras): Cifra {
        val otra = cifras.otras.firstOrNull { it.porCerrarCentavos > 0 }.takeIf { cifras.porCerrarCentavos == 0L }
        return cifraCotizaciones(Dinero.pesos(otra?.porCerrarCentavos ?: cifras.porCerrarCentavos), otra?.moneda ?: "MXN")
    }

    /** Lo que dice el favorito sin dato vivo: lo que la persona hace ahí. */
    fun resumen(modulo: Modulo, rol: MoreHubRules.Rol): String =
        if (modulo.etiqueta == MI_PLAN) "Tu plan del día" else modulo.extra?.let { MoreHubRules.resumen(it, rol) } ?: MoreHubRules.RESUMEN_CLIENTES

    // ── Vertientes (reestructura por vertientes, 12-12-2026) ─────────────────

    /**
     * Las cuatro áreas de Nexara (Adam, 18-12-2026: «son 4 puntos, no 3, es proyectos, servicios, comercial y
     * operativo»). Cada una abre el módulo que guarda ese trabajo; Comercial y Operativo abren el módulo Operativo en su
     * área. Mismas frases y orden que la web (`apps/web/lib/inicio-cuadros.ts`).
     */
    enum class Vertiente(val titulo: String, val frase: String) {
        PROYECTOS("Proyectos", "Obra, instalaciones, CCTV, planeación, cronología y cierre"),
        SERVICIOS("Servicios", "Clientes de servicio y sus sucursales"),
        COMERCIAL("Comercial", "Clientes que solo piden suministro de equipo"),
        OPERATIVO("Operativo", "Tareas internas, traslados y lo administrativo"),
    }

    /** Un cuadro grande: la vertiente y el módulo que abre (`null` = la pestaña Actividades). */
    data class CuadroVertiente(val vertiente: Vertiente, val modulo: Modulo?)

    /**
     * Los cuadros grandes de la persona. Solo salen cuando lleva Proyectos o Clientes: quien nada más tiene sus
     * actividades (instaladores, soporte) ve directo sus módulos, sin cuadros que abran lo mismo que su pestaña. Por lo
     * mismo, sin el módulo Operativo no hay cuadro Operativo, y un cuadro solo no agrupa nada: su módulo va con los demás.
     */
    fun vertientes(visibles: List<Modulo>): List<CuadroVertiente> {
        val proyectos = visibles.firstOrNull { it.clave == CoreExtraModule.PROYECTOS.key }
        // Como la web (`destinos: ["erp-servicios", "erp-clients"]`): el módulo Servicios nuevo y, si no lo lleva, Clientes.
        val servicios = visibles.firstOrNull { it.clave == CoreExtraModule.SERVICIOS.key }
            ?: visibles.firstOrNull { it.clave == CLAVE_CLIENTES }
        val operativo = visibles.firstOrNull { it.clave == CoreExtraModule.OPERATIVO.key }
        if (proyectos == null && servicios == null) return emptyList()
        return buildList {
            proyectos?.let { add(CuadroVertiente(Vertiente.PROYECTOS, it)) }
            servicios?.let { add(CuadroVertiente(Vertiente.SERVICIOS, it)) }
            // Comercial vive dentro del módulo Operativo (área Comercial): sin ese módulo no hay dónde abrirlo.
            operativo?.let { add(CuadroVertiente(Vertiente.COMERCIAL, it)) }
            operativo?.let { add(CuadroVertiente(Vertiente.OPERATIVO, it)) }
        }.takeIf { it.size > 1 }.orEmpty()
    }

    /** Los módulos de abajo: los visibles menos los que ya abre un cuadro grande. */
    fun sinVertientes(visibles: List<Modulo>, vertientes: List<CuadroVertiente>): List<Modulo> {
        val arriba = vertientes.mapNotNull { it.modulo?.clave }.toSet()
        return visibles.filterNot { it.clave in arriba }
    }

    /**
     * Lo que atiende cada puesto, al frente de la tira del Inicio de tableta: contabilidad veía Actividades, Asistencia y
     * Cotizaciones antes que Facturación. Los demás conservan su orden.
     */
    fun alFrente(puesto: InicioV2Rules.Puesto): List<String> = when (puesto) {
        InicioV2Rules.Puesto.CONTADORA -> listOf(CoreExtraModule.FACTURAS, CoreExtraModule.VIATICOS, CoreExtraModule.GASTOS, CoreExtraModule.PAGOS_EMPLEADOS).map { it.key }
        InicioV2Rules.Puesto.GESTORA -> listOf(CoreExtraModule.VIATICOS, CoreExtraModule.VEHICULOS).map { it.key }
        InicioV2Rules.Puesto.SOPORTE -> listOf(CoreExtraModule.SERVICIOS.key)
        InicioV2Rules.Puesto.DISENO -> listOf(CoreExtraModule.PROYECTOS.key)
        InicioV2Rules.Puesto.ALMACEN -> listOf(CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS).map { it.key }
        InicioV2Rules.Puesto.RH -> listOf(CoreExtraModule.USUARIOS, CoreExtraModule.PAGOS_EMPLEADOS).map { it.key }
        else -> emptyList()
    }

    /** [claves] en el orden de la tira: «Resumen», lo de [puesto] y lo demás como venía. */
    fun ordenDeTira(claves: List<String>, puesto: InicioV2Rules.Puesto): List<String> {
        val frente = alFrente(puesto).filter { it in claves }
        return claves.filter { it == "resumen" } + frente + claves.filter { it != "resumen" && it !in frente }
    }

    /**
     * El color de cada vertiente, el mismo de la web (13-12-2026): Proyectos azul (`--m-proyectos`), Servicios violeta
     * (`--m-asistencia`), Comercial azul acero (`--m-clientes`, 18-12) y Operativo tierra (`--m-almacen`) de
     * `apps/web/app/ui-v2.scss`. En oscuro, como la web,
     * 12 % más negro.
     */
    fun colorDeVertiente(v: Vertiente): Long = when (v) {
        Vertiente.PROYECTOS -> 0xFF0680B8
        Vertiente.SERVICIOS -> 0xFF7A68BA
        Vertiente.COMERCIAL -> 0xFF4D75C1
        Vertiente.OPERATIVO -> 0xFFB05E2A
    }

    fun tintaDeVertiente(cuadro: CuadroVertiente, oscuro: Boolean): mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta {
        val base = androidx.compose.ui.graphics.Color(colorDeVertiente(cuadro.vertiente))
        val relleno = if (oscuro) androidx.compose.ui.graphics.lerp(base, androidx.compose.ui.graphics.Color.Black, 0.12f) else base
        return mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta(relleno, relleno.copy(alpha = if (oscuro) 0.28f else 0.12f), relleno)
    }

    /** Texto para TalkBack de un mosaico: «Aprobaciones, 6 por aprobar» o «Almacén». */
    fun descripcion(modulo: Modulo, cifra: Cifra?, favorito: Boolean = false): String =
        buildString {
            append(modulo.etiqueta)
            if (cifra != null) append(", ${cifra.valor} ${cifra.pie}")
            if (favorito) append(", favorito")
        }
}
