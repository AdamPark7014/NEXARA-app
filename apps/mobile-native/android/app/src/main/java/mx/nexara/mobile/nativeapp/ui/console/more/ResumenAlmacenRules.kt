package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.CantidadContadaBody
import mx.nexara.mobile.nativeapp.data.api.FaltanteDto
import mx.nexara.mobile.nativeapp.data.api.RenglonConteoDto
import mx.nexara.mobile.nativeapp.data.api.ResumenAlmacenDto

/**
 * Lo que falta por pedir y los conteos físicos, sin Android. Mismos textos y cuentas que la web
 * (`lib/almacen-resumen-api.ts`); gemela de `ResumenAlmacenReglas.swift`.
 */
object ResumenAlmacenRules {

    enum class Tono { PELIGRO, AVISO, INFO }

    /** A cuántos días sin contar conviene programar uno. */
    private const val DIAS_SIN_CONTAR = 30

    private const val MAX_MATERIAL = 300
    private const val MAX_PARA = 200

    // ── Bajo el mínimo ───────────────────────────────────────────────────────

    /** «2 cajas», «140 pz»: las abreviaturas (pz, m, kg) no llevan plural. */
    fun conUnidad(cantidad: Double, unidad: String?): String {
        val limpia = unidad?.trim()?.ifEmpty { null } ?: "pz"
        val nombre = if (limpia.length > 3) plural(limpia, cantidad) else limpia
        return "${AlmacenRules.formato(cantidad)} $nombre"
    }

    private fun plural(nombre: String, cantidad: Double): String {
        val bajo = nombre.lowercase()
        return when {
            cantidad == 1.0 -> bajo
            bajo.last() in "aeiou" -> "${bajo}s"
            bajo.last() == 'z' -> "${bajo.dropLast(1)}ces"
            else -> "${bajo}es"
        }
    }

    fun agotado(f: FaltanteDto): Boolean = f.agotado ?: ((f.existencia ?: 0.0) <= 0.0)

    /** «Quedan 2 pz · mínimo 5 · Central». */
    fun detalle(f: FaltanteDto): String = listOfNotNull(
        if (agotado(f)) "Sin existencia" else "Quedan ${conUnidad(f.existencia ?: 0.0, f.unidad)}",
        "mínimo ${AlmacenRules.formato(f.minimo ?: 0.0)}",
        f.lugar?.trim()?.ifEmpty { null },
    ).joinToString(" · ")

    fun chip(f: FaltanteDto): Pair<String, Tono> = when (f.pedido?.estado) {
        null -> if (agotado(f)) "Agotado" to Tono.PELIGRO else "Bajo mínimo" to Tono.AVISO
        "APROBADO" -> "Compra aprobada" to Tono.INFO
        "EN_CAMINO" -> "En camino" to Tono.INFO
        else -> "Ya pedido" to Tono.INFO
    }

    fun avance(f: FaltanteDto): Float {
        val minimo = f.minimo?.takeIf { it > 0 } ?: return 0f
        return ((f.existencia ?: 0.0) / minimo).coerceIn(0.0, 1.0).toFloat()
    }

    fun filtrar(filas: List<FaltanteDto>, consulta: String): List<FaltanteDto> {
        val q = consulta.trim().lowercase()
        if (q.isEmpty()) return filas
        return filas.filter { f -> listOfNotNull(f.producto, f.sku, f.lugar).any { q in it.lowercase() } }
    }

    fun sinPedir(filas: List<FaltanteDto>): List<FaltanteDto> = filas.filter { it.pedido == null }

    /** Lo sugerido llega de la API (hasta el máximo); sin máximo, al menos lo que falta para el mínimo. */
    fun cantidadPorPedir(f: FaltanteDto): Int {
        val sugerido = f.sugerido?.takeIf { it > 0 } ?: ((f.minimo ?: 0.0) - (f.existencia ?: 0.0))
        return maxOf(1, kotlin.math.ceil(sugerido).toInt())
    }

    /** «Nombre (SKU)»: con el SKU entre paréntesis el servidor reconoce el artículo y lo marca «Ya pedido». */
    fun descripcion(f: FaltanteDto): String {
        val cola = f.sku?.trim()?.ifEmpty { null }?.let { " ($it)" }.orEmpty()
        return f.producto.orEmpty().take(MAX_MATERIAL - cola.length) + cola
    }

    /** «Pedir compra» ya lleno con lo que falta: solo queda revisar cantidades. */
    fun formulario(faltantes: List<FaltanteDto>): PedirCompraRules.Formulario {
        val filas = faltantes.take(PedirCompraRules.MAX_RENGLONES)
        val para = if (filas.size == 1) "Reponer ${filas.first().producto.orEmpty()}" else "Reponer ${filas.size} artículos de almacén"
        return PedirCompraRules.Formulario(
            para = para.take(MAX_PARA),
            renglones = filas.mapIndexed { i, f -> PedirCompraRules.Renglon(i + 1, descripcion(f), cantidadPorPedir(f).toString()) },
            urgente = filas.any(::agotado),
        )
    }

    // ── Valor ────────────────────────────────────────────────────────────────

    /** Sin ningún costo capturado, $0.00 no es lo que vale el inventario: es que no se sabe, y no se pinta como cero. */
    fun seSabeElValor(r: ResumenAlmacenDto): Boolean {
        val valor = r.valor ?: return false
        val total = valor.total ?: return false
        return total > 0.0 || (valor.sinCosto ?: 0) == 0
    }

    /** Sin cifra, el título dice qué falta: «Valor del inventario» sin número parecía una falla. */
    fun tituloDelValor(r: ResumenAlmacenDto): String =
        if (seSabeElValor(r)) "Valor del inventario" else "Faltan costos para saber cuánto vale el inventario"

    /** Lo que hay que saber para leer la cifra: cuántos artículos suma y cuántos no traen costo. */
    fun detalleDelValor(r: ResumenAlmacenDto): String {
        val n = r.articulos ?: 0
        val sin = r.valor?.sinCosto ?: 0
        return listOfNotNull(if (n == 1) "1 artículo" else "$n artículos", "$sin sin costo capturado".takeIf { sin > 0 }).joinToString(" · ")
    }

    // ── Conteo ───────────────────────────────────────────────────────────────

    data class AvisoDeConteo(val titulo: String, val detalle: String, val boton: String)

    /** `null` si se contó hace poco y no hay nada programado: no hay nada que decir. */
    fun avisoDeConteo(r: ResumenAlmacenDto): AvisoDeConteo? {
        val conteo = r.conteo ?: return null
        val dias = conteo.diasDesdeElUltimo
        val ultimo = when (dias) {
            null -> "nunca se ha contado"
            0 -> "el último fue hoy"
            1 -> "el último fue ayer"
            else -> "el último fue hace $dias días"
        }
        val toca = conteo.toca
        if (toca == null) {
            if (dias != null && dias < DIAS_SIN_CONTAR) return null
            if ((r.articulos ?: 0) == 0) return null
            // Quien no puede programarlo no puede hacer nada con el aviso.
            if (r.puede?.mover != true) return null
            return AvisoDeConteo("Hace falta un conteo", ultimo.replaceFirstChar { it.uppercase() }, "Programar conteo")
        }
        val empezado = toca.empezado == true
        val cuantos = if (toca.articulos == 1) "1 artículo" else "${toca.articulos ?: 0} artículos"
        val para = if (empezado) null else diaCercano(toca.para, r.hoy)
        return AvisoDeConteo(
            titulo = "Conteo ${if (empezado) "a medias" else "pendiente"} · ${toca.almacen.orEmpty()}",
            detalle = "$cuantos${para?.let { ", para $it" }.orEmpty()} · $ultimo",
            boton = if (empezado) "Seguir conteo" else "Empezar conteo",
        )
    }

    /** «hoy», «ayer», «mañana» o «lun 14», contra el día que dice el servidor. */
    fun diaCercano(dia: String?, hoy: String?): String? {
        val d = runCatching { LocalDate.parse(dia.orEmpty().take(10)) }.getOrNull() ?: return null
        val h = runCatching { LocalDate.parse(hoy.orEmpty().take(10)) }.getOrNull() ?: return null
        return when (ChronoUnit.DAYS.between(h, d)) {
            0L -> "hoy"
            -1L -> "ayer"
            1L -> "mañana"
            in -6L..6L -> "${DIAS[d.dayOfWeek.value - 1]} ${d.dayOfMonth}"
            else -> "${d.dayOfMonth} ${MESES[d.monthValue - 1]}"
        }
    }

    private val DIAS = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** Lo contado: cero también cuenta. `null` si no es un número. */
    fun contado(texto: String): Double? =
        texto.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }

    /** Lo ya guardado, para abrir la captura con ello: por producto. */
    fun capturaInicial(items: List<RenglonConteoDto>): Map<Long, String> = items.mapNotNull { item ->
        val id = item.productId ?: return@mapNotNull null
        AlmacenRules.numero(item.countedQty)?.let { id to sinMiles(it) }
    }.toMap()

    /** Para un campo que se vuelve a leer como número: sin coma de miles. */
    private fun sinMiles(n: Double): String = AlmacenRules.formato(n).replace(",", "")

    /** Primero lo que falta por contar, y luego por nombre. El orden se fija al abrir: no salta mientras se escribe. */
    fun ordenar(items: List<RenglonConteoDto>): List<RenglonConteoDto> =
        items.sortedWith(compareBy({ it.countedQty != null }, { nombre(it).lowercase() }))

    fun nombre(item: RenglonConteoDto): String =
        item.product?.name?.trim()?.ifEmpty { null } ?: item.product?.sku?.trim()?.ifEmpty { null } ?: "Producto"

    /** «En sistema 10 · faltan 3», «En sistema 10 · sobran 2», «En sistema 10 · cuadra». */
    fun comparacion(item: RenglonConteoDto, texto: String): String {
        val sistema = AlmacenRules.numero(item.expectedQty) ?: 0.0
        val base = "En sistema ${AlmacenRules.formato(sistema)}"
        val hay = contado(texto) ?: return base
        val diferencia = hay - sistema
        return when {
            kotlin.math.abs(diferencia) < 0.005 -> "$base · cuadra"
            diferencia < 0 -> "$base · faltan ${AlmacenRules.formato(-diferencia)}"
            else -> "$base · sobran ${AlmacenRules.formato(diferencia)}"
        }
    }

    /**
     * Lo que no se puede guardar, con su nombre; `null` si todo está bien. En blanco es «sin contar», no un error,
     * salvo que ya estuviera contado: el servidor conservaría la cantidad anterior sin que se note.
     */
    fun capturaMala(items: List<RenglonConteoDto>, captura: Map<Long, String>): String? = items.firstNotNullOfOrNull { item ->
        val texto = captura[item.productId].orEmpty()
        when {
            texto.isBlank() && item.countedQty != null -> "«${nombre(item)}» ya estaba contado: escribe cuánto hay"
            texto.isNotBlank() && contado(texto) == null -> "Revisa la cantidad de «${nombre(item)}»"
            else -> null
        }
    }

    fun cuerpo(items: List<RenglonConteoDto>, captura: Map<Long, String>): List<CantidadContadaBody> = items.mapNotNull { item ->
        val id = item.productId ?: return@mapNotNull null
        contado(captura[id].orEmpty())?.let { CantidadContadaBody(id, it) }
    }

    /** «4 de 12 contados». */
    fun progreso(items: List<RenglonConteoDto>, captura: Map<Long, String>): String =
        "${cuerpo(items, captura).size} de ${items.size} contados"

    fun avisoDeCierre(items: List<RenglonConteoDto>, captura: Map<Long, String>): String {
        val faltan = when (val n = items.size - cuerpo(items, captura).size) {
            0 -> ""
            1 -> " Falta 1 artículo por contar: se queda como está."
            else -> " Faltan $n artículos por contar: se quedan como están."
        }
        return "Las diferencias entre lo contado y el sistema se ajustarán en el stock.$faltan Esto no se puede deshacer."
    }
}
