package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CalcularCompraRequest
import mx.nexara.mobile.nativeapp.data.api.CompraCalculadaDto
import mx.nexara.mobile.nativeapp.data.api.ConvenioDto
import mx.nexara.mobile.nativeapp.data.api.ConvenioResumenDto
import mx.nexara.mobile.nativeapp.data.api.CreditoProveedorDto
import mx.nexara.mobile.nativeapp.data.api.PartidaCalculadaDto
import mx.nexara.mobile.nativeapp.data.api.PartidaPorCalcular
import mx.nexara.mobile.nativeapp.data.api.PrecioVolumenDto
import mx.nexara.mobile.nativeapp.data.api.PrecioVolumenRequest
import mx.nexara.mobile.nativeapp.data.api.ProductoCodigoDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/** Condiciones de un proveedor y precios por volumen, sin Android. Gemela de `ConvenioReglas.swift`; en la web, `WholesalePanel.tsx`. */
object ConvenioRules {
    data class Condiciones(
        val convenio: Boolean = false,
        val credito: String = "",
        val limite: String = "",
        val descuento: String = "",
        val entrega: String = "",
        val minimo: String = "",
    )

    fun de(c: ConvenioDto) = Condiciones(
        convenio = c.esMayorista == true,
        credito = c.creditoDias?.toString().orEmpty(),
        limite = numero(c.limiteCredito),
        descuento = numero(c.descuentoBase),
        entrega = c.leadTimeDias?.toString().orEmpty(),
        minimo = numero(c.pedidoMinimo),
    )

    /** «1500», «12.5»: sin miles, para volver a escribirlo en el campo. */
    fun numero(v: Double?): String =
        v?.let { java.math.BigDecimal.valueOf(it).stripTrailingZeros().toPlainString() }.orEmpty()

    /** Lo que hay que corregir; `null` si ya se puede guardar. Vacío es «sin pactar», nunca cero. */
    fun falta(c: Condiciones): String? = when {
        !dias(c.credito) -> "Los días de crédito van en número entero"
        !monto(c.limite) -> "Revisa el límite de crédito"
        !monto(c.descuento) || (OrdenCompraRules.montoDe(c.descuento) ?: 0.0) >= 100 -> "El descuento va de 0 a 99.99 %"
        !dias(c.entrega) -> "Los días de entrega van en número entero"
        !monto(c.minimo) -> "Revisa el pedido mínimo"
        else -> null
    }

    private fun dias(t: String) = t.isBlank() || t.trim().toIntOrNull()?.let { it in 0..3650 } == true
    private fun monto(t: String) = t.isBlank() || OrdenCompraRules.montoDe(t) != null

    /** El JSON completo, con `null` en lo que quedó vacío: así se quita una condición que ya no aplica. */
    fun cuerpo(c: Condiciones): String {
        fun de(t: String) = OrdenCompraRules.montoDe(t)?.let(::numero) ?: "null"
        return """{"esMayorista":${c.convenio},"creditoDias":${de(c.credito)},"limiteCredito":${de(c.limite)},""" +
            """"descuentoBase":${de(c.descuento)},"leadTimeDias":${de(c.entrega)},"pedidoMinimo":${de(c.minimo)}}"""
    }

    /** Lo que dice cada proveedor con convenio en la lista. */
    fun resumen(c: ConvenioResumenDto): String {
        val plazo = c.creditoDias?.takeIf { it > 0 }?.let { "Crédito a $it días" } ?: "De contado"
        val debe = c.credito?.saldo?.takeIf { it > 0 }?.let { "se le debe ${NxFormat.money(it)}" }
        return listOfNotNull(plazo, debe).joinToString(" · ")
    }

    /** Lo que se le debe y lo que queda de crédito; `null` si no hay nada que decir. */
    fun saldo(c: CreditoProveedorDto?): String? {
        val debe = c?.saldo ?: 0.0
        val texto = if (debe > 0) "Se le debe ${NxFormat.money(debe)}." else "No se le debe nada."
        val limite = c?.limite ?: return if (debe > 0) texto else null
        val queda = c.disponible ?: 0.0
        return if (queda > 0) "$texto Quedan ${NxFormat.money(queda)} de ${NxFormat.money(limite)} de crédito."
        else "$texto Ya no queda crédito de ${NxFormat.money(limite)}."
    }

    // Precios por volumen

    data class Precio(
        /** El que se corrige; con `null`, uno nuevo. */
        val id: Long? = null,
        val producto: Long? = null,
        val nombre: String = "",
        val desde: String = "",
        val precio: String = "",
        /** `AAAA-MM-DD`, o vacío si no caduca. */
        val vence: String = "",
        val moneda: String = "MXN",
        val empieza: String? = null,
        val retirado: Boolean = false,
    )

    fun nombre(p: ProductoCodigoDto?): String =
        p?.name?.trim()?.ifEmpty { null } ?: p?.sku?.trim()?.ifEmpty { null } ?: "Producto sin nombre"

    fun de(p: PrecioVolumenDto) = Precio(
        id = p.id,
        producto = p.productId,
        nombre = nombre(p.product),
        desde = numero(p.cantidadMinima?.toDoubleOrNull()),
        precio = numero(p.unitPrice?.toDoubleOrNull()),
        vence = p.vigenteHasta?.take(10).orEmpty(),
        moneda = p.currency ?: "MXN",
        empieza = p.vigenteDesde?.take(10),
        retirado = p.activo == false,
    )

    /** Los vigentes primero; dentro, por producto y cantidad, como los manda el servidor. */
    fun ordenados(precios: List<PrecioVolumenDto>, hoy: LocalDate): List<PrecioVolumenDto> =
        precios.filter { it.id != null }.sortedBy { if (estado(it, hoy) == null) 0 else 1 }

    /** Por qué ya no cuenta; `null` si está vigente. */
    fun estado(p: PrecioVolumenDto, hoy: LocalDate): String? {
        val vence = p.vigenteHasta?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        return when {
            p.activo == false -> "Retirado"
            vence != null && vence < hoy -> "Venció el ${NxFormat.fechaCorta(vence, hoy)}"
            else -> null
        }
    }

    fun detalle(p: PrecioVolumenDto, hoy: LocalDate): String {
        val vence = p.vigenteHasta?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        return listOfNotNull(
            "Desde ${AlmacenRules.formato(p.cantidadMinima?.toDoubleOrNull())}",
            "${NxFormat.money(p.unitPrice, p.currency)} c/u",
            estado(p, hoy) ?: vence?.let { "hasta el ${NxFormat.fechaCorta(it, hoy)}" },
        ).joinToString(" · ")
    }

    fun falta(p: Precio): String? = when {
        p.producto == null -> "Elige el producto"
        OrdenCompraRules.numeroDe(p.desde) == null -> "Escribe desde cuántas piezas aplica"
        OrdenCompraRules.numeroDe(p.precio) == null -> "Escribe el precio por pieza"
        else -> null
    }

    fun cuerpo(p: Precio) = PrecioVolumenRequest(
        productId = p.producto ?: 0,
        cantidadMinima = OrdenCompraRules.numeroDe(p.desde) ?: 0.0,
        unitPrice = OrdenCompraRules.numeroDe(p.precio) ?: 0.0,
        currency = p.moneda,
        vigenteDesde = p.empieza,
        vigenteHasta = p.vence.ifBlank { null },
    )

    /** El servidor guarda por cantidad: si se corrigió, el precio anterior seguiría vivo y hay que retirarlo. */
    fun porRetirar(antes: Precio, ahora: Precio): Long? =
        antes.id?.takeIf { !antes.retirado && OrdenCompraRules.numeroDe(antes.desde) != OrdenCompraRules.numeroDe(ahora.desde) }

    // Cuánto costaría

    data class Partida(val producto: Long, val nombre: String, val cantidad: String = "1", val lista: String = "")

    fun faltaCalcular(partidas: List<Partida>): String? {
        if (partidas.isEmpty()) return "Agrega al menos un producto"
        partidas.forEach { p ->
            if (OrdenCompraRules.numeroDe(p.cantidad) == null) return "Revisa la cantidad de «${p.nombre}»"
            if (!monto(p.lista)) return "Revisa el precio de lista de «${p.nombre}»"
        }
        return null
    }

    fun cuerpo(partidas: List<Partida>) = CalcularCompraRequest(
        partidas.map { PartidaPorCalcular(it.producto, OrdenCompraRules.numeroDe(it.cantidad) ?: 0.0, OrdenCompraRules.numeroDe(it.lista)) },
    )

    fun detalle(l: PartidaCalculadaDto): String {
        val precio = l.unitPrice ?: 0.0
        if (precio <= 0) return "Sin precio registrado: escribe el de lista"
        val origen = when (l.origen) {
            "ESCALON" -> "precio por volumen"
            "DESCUENTO_BASE" -> "con su descuento"
            else -> "precio de lista"
        }
        return "${AlmacenRules.formato(l.cantidad)} × ${NxFormat.money(precio)} · $origen"
    }

    /** Lo que se ahorra, cuándo llega y cuándo se paga. */
    fun notas(c: CompraCalculadaDto, creditoDias: Int?, hoy: LocalDate): List<String> = listOfNotNull(
        c.ahorro?.takeIf { it > 0 }?.let { "Se ahorran ${NxFormat.money(it)} contra el precio de lista." },
        c.leadTimeDias?.takeIf { it > 0 }?.let { if (it == 1) "Llega en 1 día." else "Llega en $it días." },
        creditoDias?.takeIf { it > 0 }?.let { "Se paga a más tardar el ${NxFormat.fechaCorta(hoy.plusDays(it.toLong()), hoy)}." },
    )
}
