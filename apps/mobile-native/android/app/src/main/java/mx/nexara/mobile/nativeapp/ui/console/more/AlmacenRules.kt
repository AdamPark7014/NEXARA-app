package mx.nexara.mobile.nativeapp.ui.console.more

import java.math.BigDecimal
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.data.api.MovimientoStockDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Almacén en el teléfono: qué hay y qué está por acabarse. Mover inventario se hace solo
 * con el escáner (`EscanerDeAlmacen`, reglas en `EscaneoRules`); esta lista es de consulta.
 *
 * La tabla de la web tiene producto, SKU, almacén, ubicación, cantidad,
 * reservado, disponible, punto de reorden y costo. En un teléfono nueve columnas
 * se vuelven ilegibles, así que cada existencia es un renglón con el producto
 * arriba, la cantidad grande a la derecha y una barra que compara lo que hay
 * contra el punto de reorden — que es la única pregunta que se hace en campo:
 * ¿alcanza o hay que pedir?
 *
 * Las cantidades son `Decimal` de Prisma y viajan como texto (`"12.5"`) o como
 * número según el campo; todo pasa por [numero], que se traga las dos formas y
 * devuelve `null` si no entiende — nunca un cero fingido.
 *
 * Sin Android: se prueba en la JVM (`AlmacenRulesTest`).
 */
object AlmacenRules {

    /** Lee un `Decimal` del API venga como venga. `null` si no es un número. */
    fun numero(valor: String?): Double? {
        val texto = valor?.trim()?.takeIf { it.isNotEmpty() && it != "null" } ?: return null
        return runCatching { BigDecimal(texto).toDouble() }.getOrNull()
            ?: texto.toDoubleOrNull()
    }

    fun cantidad(nivel: StockLevelDto): Double? = numero(nivel.quantity)

    fun reservado(nivel: StockLevelDto): Double? = numero(nivel.reservedQty)

    fun puntoDeReorden(nivel: StockLevelDto): Double? = numero(nivel.reorderPoint)

    /** Lo que de verdad se puede tomar: existencia menos lo apartado. */
    fun disponible(nivel: StockLevelDto): Double? {
        val hay = cantidad(nivel) ?: return null
        return hay - (reservado(nivel) ?: 0.0)
    }

    /**
     * La misma regla que `getLowStockAlerts` en el servidor: está bajo mínimo si
     * hay un punto de reorden mayor que cero y la existencia no lo supera. Sin
     * punto de reorden configurado no se avisa de nada — nadie dijo cuánto es
     * poco.
     */
    fun bajoMinimo(nivel: StockLevelDto): Boolean {
        val punto = puntoDeReorden(nivel) ?: return false
        if (punto <= 0.0) return false
        val hay = cantidad(nivel) ?: return false
        return hay <= punto
    }

    /** Sin existencia ninguna: el caso que hay que enseñar en rojo, no en ámbar. */
    fun agotado(nivel: StockLevelDto): Boolean = (cantidad(nivel) ?: -1.0) <= 0.0

    /** Coma de miles y punto decimal, hasta dos decimales y sin ceros de más. */
    private val CANTIDAD get() = java.text.DecimalFormat("#,##0.##", java.text.DecimalFormatSymbols(java.util.Locale.US))

    /** «12» · «1,250» · «12.5» · «—». */
    fun formato(valor: Double?): String {
        val v = valor?.takeIf { it.isFinite() } ?: return "—"
        val redondeado = (v * 100).roundToInt() / 100.0
        return CANTIDAD.format(redondeado)
    }

    /** Cuánto de la barra se llena: existencia contra punto de reorden, 0–1. */
    fun progreso(nivel: StockLevelDto): Float? {
        val punto = puntoDeReorden(nivel)?.takeIf { it > 0.0 } ?: return null
        val hay = cantidad(nivel) ?: return null
        return (hay / punto).coerceIn(0.0, 1.0).toFloat()
    }

    /** Producto legible; si no hay nombre, al menos el SKU. */
    fun titulo(nivel: StockLevelDto): String {
        val nombre = nivel.product?.name?.trim()?.ifEmpty { null }
        val sku = nivel.product?.sku?.trim()?.ifEmpty { null }
        return nombre ?: sku ?: "Producto sin nombre"
    }

    /** SKU, bodega y pasillo, uno por renglón. */
    fun ubicacionTexto(nivel: StockLevelDto): String {
        val partes = listOfNotNull(
            nivel.product?.sku?.trim()?.ifEmpty { null },
            nivel.warehouse?.name?.trim()?.ifEmpty { null } ?: nivel.warehouse?.code?.trim()?.ifEmpty { null },
            nivel.location?.name?.trim()?.ifEmpty { null } ?: nivel.location?.code?.trim()?.ifEmpty { null },
        )
        return if (partes.isEmpty()) "Sin almacén asignado" else partes.joinToString("\n")
    }

    /** «m», «pz», «bobinas»: la unidad del producto junto a la cantidad («Hay 610» no decía de qué). */
    fun unidad(nombre: String?, cuantos: Double?): String {
        val u = nombre?.trim()?.lowercase().orEmpty()
        return when {
            u.length <= 3 || ' ' in u || cuantos == 1.0 || u.endsWith("s") -> u
            u.last() in "aeiou" -> u + "s"
            else -> u + "es"
        }
    }

    /** «610 m»: lo que hay, con su unidad. */
    fun existenciaTexto(nivel: StockLevelDto): String =
        "${formato(cantidad(nivel))} ${unidad(nivel.product?.unitName, cantidad(nivel))}".trim()

    /** Las cuentas de la ficha: lo apartado y lo que de verdad se puede tomar. Sin nada apartado sobran. */
    fun cuentas(nivel: StockLevelDto): List<Pair<String, String>> {
        val apartado = reservado(nivel)?.takeIf { it > 0.0 } ?: return emptyList()
        return listOf("Apartado" to formato(apartado), "Libre para usar" to formato(disponible(nivel)))
    }

    /**
     * La línea bajo el nombre: «Quedan 2 · mínimo 5 · 1 libre · Bodega central». El mínimo y lo
     * reservado solo salen cuando los hay (iOS `AlmacenReglas.detalleExistencia`).
     */
    fun detalleTexto(nivel: StockLevelDto, avisaSinMinimo: Boolean = false): String {
        val existencia = existenciaTexto(nivel)
        val partes = mutableListOf(
            when {
                agotado(nivel) -> "Sin existencia"
                bajoMinimo(nivel) -> "Quedan $existencia"
                else -> "Hay $existencia"
            },
        )
        val minimo = puntoDeReorden(nivel)?.takeIf { it > 0.0 }
        // A quien lo puede poner: sin mínimo, «Bajo mínimo» nunca avisa de este producto.
        if (minimo != null) partes += "mínimo ${formato(minimo)}" else if (avisaSinMinimo) partes += "sin mínimo"
        // Lo que se puede usar, no lo apartado: la resta la hacía la persona.
        reservado(nivel)?.takeIf { it > 0.0 }?.let {
            val libres = disponible(nivel) ?: 0.0
            partes += "${formato(libres)} ${if (libres == 1.0) "libre" else "libres"}"
        }
        partes += nivel.warehouse?.name?.trim()?.ifEmpty { null }
            ?: nivel.warehouse?.code?.trim()?.ifEmpty { null }
            ?: "Sin almacén asignado"
        return partes.joinToString(" · ")
    }

    /** «3 productos bajo mínimo», «12 productos», «4 movimientos»: la cuenta va una sola vez, aquí. */
    fun tituloLista(vista: Vista, total: Int): String = when (vista) {
        Vista.BAJO_MINIMO -> if (total == 1) "1 producto bajo mínimo" else "$total productos bajo mínimo"
        Vista.TODO -> if (total == 1) "1 producto" else "$total productos"
        Vista.MOVIMIENTOS -> if (total == 1) "1 movimiento" else "$total movimientos"
    }

    fun subtituloLista(vista: Vista, agotados: Int): String? = when (vista) {
        Vista.BAJO_MINIMO -> if (agotados > 0) "$agotados sin existencia" else null
        Vista.TODO -> null
        Vista.MOVIMIENTOS -> "Del más reciente al más viejo"
    }

    /** Las vistas de la pantalla. Cuál se abre lo dice [vistaInicial]. */
    enum class Vista(val etiqueta: String) {
        BAJO_MINIMO("Bajo mínimo"),
        TODO("Inventario"),
        MOVIMIENTOS("Movimientos"),
    }

    // ── Quién mira ───────────────────────────────────────────────────────────

    /** Dirección consulta y ve quién movió qué; Iván (`stock.manage`) opera; los demás consultan. */
    enum class Perfil { DIRECCION, OPERA, CONSULTA }

    fun perfil(esDireccion: Boolean, opera: Boolean): Perfil = when {
        esDireccion -> Perfil.DIRECCION
        opera -> Perfil.OPERA
        else -> Perfil.CONSULTA
    }

    /** Solo quien da de alta y registra entradas y salidas lleva el escáner. */
    fun muestraEscaner(perfil: Perfil): Boolean = perfil == Perfil.OPERA

    /** Quien solo consulta pide desde la ficha del producto: quien lo opera lo aparta, y dirección no pide. */
    fun pideDesdeLaFicha(perfil: Perfil): Boolean = perfil == Perfil.CONSULTA

    /** El producto de la ficha, ya elegido en «Pedir material». */
    internal fun paraPedir(nivel: StockLevelDto): mx.nexara.mobile.nativeapp.ui.console.asignar.PiezaElegible? {
        val producto = nivel.product ?: return null
        val id = producto.id?.takeIf { it > 0 } ?: return null
        val unidad = producto.unitName?.trim()?.ifEmpty { null } ?: "pz"
        val libre = (disponible(nivel) ?: 0.0).coerceAtLeast(0.0)
        return mx.nexara.mobile.nativeapp.ui.console.asignar.PiezaElegible(
            id = id,
            nombre = titulo(nivel),
            detalle = if (libre > 0) "${ResumenAlmacenRules.conUnidad(libre, unidad)} libres" else "Sin existencia libre",
            unidad = unidad,
            disponible = libre,
        )
    }

    fun vistas(perfil: Perfil): List<Vista> = when (perfil) {
        Perfil.CONSULTA -> listOf(Vista.BAJO_MINIMO, Vista.TODO)
        Perfil.DIRECCION, Perfil.OPERA -> listOf(Vista.BAJO_MINIMO, Vista.TODO, Vista.MOVIMIENTOS)
    }

    /** Abre en lo que falta; si no falta nada, en el inventario y no en una pestaña vacía. */
    fun vistaInicial(bajoMinimo: Int, existencias: Int): Vista =
        if (bajoMinimo == 0 && existencias > 0) Vista.TODO else Vista.BAJO_MINIMO

    /** Sin ningún mínimo puesto, «Nada bajo mínimo» sería una falsa calma. */
    fun hayMinimos(niveles: List<StockLevelDto>): Boolean = niveles.any { (puntoDeReorden(it) ?: 0.0) > 0.0 }

    /** El renglón de «Bajo mínimo» cuando no hay nada que listar: el título y su explicación. */
    fun nadaBajoMinimo(perfil: Perfil, hayMinimos: Boolean): Pair<String, String> = when {
        hayMinimos -> "Nada bajo mínimo" to "Ningún producto está por acabarse. Toca para ver el inventario."
        perfil == Perfil.OPERA ->
            "Ningún producto tiene mínimo" to "Ponle mínimo a lo que no debe faltar y aquí avisa cuando se esté acabando. Toca para ver el inventario."
        else -> "Ningún producto tiene mínimo" to "Almacén todavía no fija mínimos, así que aquí no sale nada. Toca para ver el inventario."
    }

    // ── Movimientos ──────────────────────────────────────────────────────────

    /** Los mismos nombres que el kardex de la web (`stock-movement-pdf.ts`). */
    fun etiquetaMovimiento(tipo: String?): String = when (tipo?.trim()?.uppercase()) {
        "RECEIPT" -> "Entrada"
        "DISPATCH" -> "Salida"
        "TRANSFER" -> "Traspaso"
        "ADJUSTMENT" -> "Ajuste"
        "RETURN" -> "Devolución"
        "SCRAP" -> "Merma"
        "PRODUCTION_IN" -> "Entrada de producción"
        "PRODUCTION_OUT" -> "Salida a producción"
        else -> "Movimiento"
    }

    /** Entradas en verde, salidas y traspasos en azul, ajustes y mermas en ámbar, el resto neutro. */
    fun tonoMovimiento(tipo: String?): NxTone = when (tipo?.trim()?.uppercase()) {
        "RECEIPT", "PRODUCTION_IN", "RETURN" -> NxTone.Success
        "DISPATCH", "TRANSFER", "PRODUCTION_OUT" -> NxTone.Info
        "ADJUSTMENT", "SCRAP" -> NxTone.Warning
        else -> NxTone.Neutral
    }

    fun tituloMovimiento(m: MovimientoStockDto): String =
        m.product?.name?.trim()?.ifEmpty { null } ?: m.product?.sku?.trim()?.ifEmpty { null } ?: "Producto sin nombre"

    private fun almacenDe(a: mx.nexara.mobile.nativeapp.data.api.StockAlmacenDto?): String? =
        a?.name?.trim()?.ifEmpty { null } ?: a?.code?.trim()?.ifEmpty { null }

    /** «Central → Obra» · «Entra a Central» · «Sale de Central». `null` si el movimiento no dice almacén. */
    fun rutaMovimiento(m: MovimientoStockDto): String? {
        val desde = almacenDe(m.fromWarehouse)
        val hacia = almacenDe(m.toWarehouse)
        return when {
            desde != null && hacia != null -> "$desde → $hacia"
            hacia != null -> "Entra a $hacia"
            desde != null -> "Sale de $desde"
            else -> null
        }
    }

    /** Quién lo hizo es lo que dirección viene a ver; sin dato se dice, no se inventa. */
    fun quienLoHizo(m: MovimientoStockDto): String =
        m.createdBy?.nombre?.trim()?.ifEmpty { null }?: "Sin persona registrada"

    fun filtrarMovimientos(movimientos: List<MovimientoStockDto>, consulta: String): List<MovimientoStockDto> {
        val q = consulta.trim().lowercase()
        if (q.isEmpty()) return movimientos
        return movimientos.filter { m ->
            listOfNotNull(
                m.product?.name,
                m.product?.sku,
                m.createdBy?.nombre,
                m.fromWarehouse?.name,
                m.toWarehouse?.name,
                m.movementNumber,
            ).any { it.lowercase().contains(q) }
        }
    }

    // ── Vacíos ───────────────────────────────────────────────────────────────

    /** Cada quien lee qué sigue. */
    fun vacioSinExistencias(perfil: Perfil): String = when (perfil) {
        Perfil.DIRECCION -> "Todavía no hay productos con existencia. Cuando almacén dé de alta el primero y registre su entrada, aquí lo ves."
        Perfil.OPERA -> "Todavía no hay productos con existencia. Escanea el primero, dalo de alta y registra su entrada."
        Perfil.CONSULTA -> "Todavía no hay productos con existencia. Cuando almacén los registre, aquí ves qué hay y en dónde."
    }

    fun vacioMovimientos(perfil: Perfil): String = when (perfil) {
        Perfil.OPERA -> "Cada movimiento que registres queda aquí, con quién lo hizo."
        else -> "Cada entrada y salida que registre almacén queda aquí, con quién la hizo."
    }

    /** Búsqueda por producto, SKU o almacén; sin texto devuelve la lista entera. */
    fun filtrar(niveles: List<StockLevelDto>, consulta: String): List<StockLevelDto> {
        val q = consulta.trim().lowercase()
        if (q.isEmpty()) return niveles
        return niveles.filter { nivel ->
            listOfNotNull(
                nivel.product?.name,
                nivel.product?.sku,
                nivel.warehouse?.name,
                nivel.warehouse?.code,
            ).any { it.lowercase().contains(q) }
        }
    }

    /**
     * Orden de la lista de alertas: primero lo agotado, después lo más cerca del
     * mínimo, y a igualdad, por nombre. Así la primera pantalla ya es la lista
     * de compras.
     */
    fun ordenarPorUrgencia(niveles: List<StockLevelDto>): List<StockLevelDto> =
        niveles.sortedWith(
            compareBy(
                { if (agotado(it)) 0 else 1 },
                { progreso(it) ?: 1f },
                { titulo(it).lowercase() },
            ),
        )

    /** Orden del inventario completo: alfabético, que es como se busca a ojo. */
    fun ordenarPorNombre(niveles: List<StockLevelDto>): List<StockLevelDto> =
        niveles.sortedWith(compareBy({ titulo(it).lowercase() }, { ubicacionTexto(it).lowercase() }))
}
