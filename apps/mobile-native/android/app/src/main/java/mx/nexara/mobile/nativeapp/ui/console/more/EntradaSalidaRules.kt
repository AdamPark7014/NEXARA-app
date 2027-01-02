package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ProductoCodigoDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto

/**
 * «Entrada» y «Salida» desde la pantalla de Almacén, sin leer una etiqueta: el artículo se elige en una lista.
 * Aquí se arma esa lista, sin Android: un renglón por artículo con lo que hay entre todos los almacenes y, si no se
 * puede sacar, por qué. El servidor lo vuelve a revisar (existencia menos lo apartado). Espejo de
 * `EntradaSalidaReglas.swift`.
 */
internal object EntradaSalidaRules {
    const val SIN_CLAVE = "Sin clave"
    const val SIN_EXISTENCIA = "Sin existencia"
    const val TODO_APARTADO = "Todo apartado"

    /** Con menos letras no se pregunta al catálogo: saldría medio catálogo. */
    const val MIN_BUSQUEDA = 2

    /** Los que se pintan sin buscar: con cientos de artículos la hoja tardaba en abrir. */
    const val A_LA_VISTA = 40

    /** [clave] es con lo que el servidor encuentra el artículo; [bloqueo] dice por qué no se puede elegir. */
    data class Articulo(
        val productId: Long?,
        val nombre: String,
        val clave: String?,
        val detalle: String,
        val bloqueo: String? = null,
    ) {
        /** El motivo va al final del renglón solo si el renglón no lo dice ya. */
        val motivoAlFinal: String? get() = bloqueo?.takeIf { it != detalle }
    }

    fun titulo(sale: Boolean): String = if (sale) "¿Qué sale?" else "¿Qué entra?"

    /** Solo una entrada pregunta al catálogo: lo que nunca ha tenido existencias no puede salir. */
    fun buscaEnCatalogo(sale: Boolean, consulta: String): Boolean = !sale && consulta.trim().length >= MIN_BUSQUEDA

    /** Un renglón por artículo. En una salida, primero lo que sí se puede sacar. */
    fun deInventario(niveles: List<StockLevelDto>, sale: Boolean): List<Articulo> {
        val porArticulo = niveles
            .filter { it.product != null }
            .groupBy { it.product?.id?.toString() ?: "clave:${it.product?.sku?.trim()?.lowercase()}" }
        val lista = porArticulo.values.map { grupo ->
            val primero = grupo.first()
            val clave = primero.product?.sku?.trim()?.ifEmpty { null }
            val hay = grupo.sumOf { AlmacenRules.cantidad(it) ?: 0.0 }
            val libres = grupo.sumOf { (AlmacenRules.disponible(it) ?: 0.0).coerceAtLeast(0.0) }
            Articulo(
                productId = primero.product?.id,
                nombre = AlmacenRules.titulo(primero),
                clave = clave,
                detalle = detalle(hay, libres, primero.product?.unitName, sale),
                bloqueo = when {
                    clave == null -> SIN_CLAVE
                    !sale -> null
                    hay <= 0.0 -> SIN_EXISTENCIA
                    libres <= 0.0 -> TODO_APARTADO
                    else -> null
                },
            )
        }
        return lista.sortedWith(compareBy({ sale && it.bloqueo != null }, { it.nombre.lowercase() }))
    }

    /** «Hay 610 metros · 530 libres»: lo apartado solo importa al sacar. */
    private fun detalle(hay: Double, libres: Double, unidad: String?, sale: Boolean): String {
        if (hay <= 0.0) return SIN_EXISTENCIA
        val existencia = "Hay ${AlmacenRules.formato(hay)} ${AlmacenRules.unidad(unidad, hay)}".trim()
        if (!sale || libres <= 0.0 || libres >= hay) return existencia
        return "$existencia · ${AlmacenRules.formato(libres)} ${if (libres == 1.0) "libre" else "libres"}"
    }

    /** Por nombre o por clave, como el buscador de la pantalla. */
    fun filtrar(lista: List<Articulo>, consulta: String): List<Articulo> {
        val q = consulta.trim().lowercase()
        if (q.isEmpty()) return lista
        return lista.filter { it.nombre.lowercase().contains(q) || it.clave?.lowercase()?.contains(q) == true }
    }

    /** Lo que está en el catálogo y todavía no en el almacén: solo sirve para darle entrada. */
    fun delCatalogo(encontrados: List<ProductoCodigoDto>, yaEstan: List<Articulo>): List<Articulo> {
        val ids = yaEstan.mapNotNull { it.productId }.toSet()
        val claves = yaEstan.mapNotNull { it.clave?.lowercase() }.toSet()
        return encontrados.mapNotNull { p ->
            val id = p.id
            if (id != null && id in ids) return@mapNotNull null
            val clave = listOf(p.sku, p.codigoBarras, p.ean, p.upc).firstNotNullOfOrNull { it?.trim()?.ifEmpty { null } }
            if (clave != null && clave.lowercase() in claves) return@mapNotNull null
            Articulo(
                productId = id,
                nombre = p.name?.trim()?.ifEmpty { null } ?: clave ?: "Producto sin nombre",
                clave = clave,
                detalle = if (clave != null) "$SIN_EXISTENCIA · clave $clave" else SIN_EXISTENCIA,
                bloqueo = if (clave == null) SIN_CLAVE else null,
            )
        }
    }

    /** Lo que se lee cuando no hay renglones que enseñar. */
    fun vacio(sale: Boolean, consulta: String): String {
        val q = consulta.trim()
        return when {
            sale && q.isEmpty() -> "Todavía no hay nada en el almacén. Primero registra una entrada."
            sale -> "Nada del almacén coincide con «$q»."
            q.isEmpty() -> "El almacén todavía no tiene artículos. Busca el que llega por nombre o clave."
            q.length < MIN_BUSQUEDA -> "Escribe al menos dos letras para buscarlo en el catálogo."
            else -> "Ningún artículo coincide con «$q»."
        }
    }

    /** Sin buscar solo se pintan los primeros [A_LA_VISTA]; de los demás se dice cuántos son y cómo llegar a ellos. */
    fun losDeMas(total: Int): String? {
        val mas = total - A_LA_VISTA
        return when {
            mas <= 0 -> null
            mas == 1 -> "Hay 1 más. Escribe el nombre o la clave para encontrarlo."
            else -> "Hay $mas más. Escribe el nombre o la clave para encontrarlos."
        }
    }
}
