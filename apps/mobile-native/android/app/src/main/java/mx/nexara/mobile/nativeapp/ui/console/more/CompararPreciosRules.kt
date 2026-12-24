package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ComparacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ComparacionPreciosDto
import mx.nexara.mobile.nativeapp.data.api.CrearComparacionRequest
import mx.nexara.mobile.nativeapp.data.api.PrecioRequest
import mx.nexara.mobile.nativeapp.data.api.PreciosDeProveedorDto
import mx.nexara.mobile.nativeapp.data.api.RenglonDePrecioDto
import mx.nexara.mobile.nativeapp.data.api.RequisicionDto

/** Comparar precios entre proveedores, sin Android. Gemela de `CompararPreciosReglas.swift`; en la web, `ComparacionCotizaciones.tsx`. */
object CompararPreciosRules {
    /** Lo escrito en un renglón. */
    data class Captura(val precio: String = "", val dias: String = "")

    data class Precio(val linea: Long, val cuerpo: PrecioRequest)

    data class Formulario(
        val requisicion: Long? = null,
        val proveedores: List<Long> = emptyList(),
        /** `AAAA-MM-DD`, o vacío. */
        val limite: String = "",
        val nota: String = "",
    ) {
        val sucio: Boolean get() = requisicion != null || proveedores.isNotEmpty() || limite.isNotBlank() || nota.isNotBlank()

        fun alternar(proveedor: Long) =
            copy(proveedores = if (proveedor in proveedores) proveedores - proveedor else proveedores + proveedor)
    }

    private const val MAX_DIAS = 730

    fun abierta(c: ComparacionPreciosDto?): Boolean = c != null && c.status != "AWARDED" && c.status != "CANCELLED"

    fun estado(status: String?): String = when (status) {
        "DRAFT", "SENT" -> "Esperando precios"
        "QUOTED" -> "Con precios"
        "AWARDED" -> "Ya se compró"
        "CANCELLED" -> "Cancelada"
        else -> "En proceso"
    }

    fun tono(status: String?): OrdenCompraRules.Tono = when (status) {
        "DRAFT", "SENT" -> OrdenCompraRules.Tono.ESPERA
        "AWARDED" -> OrdenCompraRules.Tono.BIEN
        "CANCELLED" -> OrdenCompraRules.Tono.NEUTRO
        else -> OrdenCompraRules.Tono.CURSO
    }

    fun titulo(c: ComparacionPreciosDto): String = c.requisition?.title?.trim()?.ifEmpty { null } ?: c.rfqNumber ?: "Comparación"

    fun resumen(todas: List<ComparacionPreciosDto>): String {
        val abiertas = todas.count(::abierta)
        return when (abiertas) {
            0 -> "Pide precio a varios y elige"
            1 -> "1 abierta"
            else -> "$abiertas abiertas"
        }
    }

    /** Primero las abiertas; cada grupo queda como vino del servidor. */
    fun ordenadas(todas: List<ComparacionPreciosDto>): List<ComparacionPreciosDto> = todas.sortedBy { if (abierta(it)) 0 else 1 }

    /** Lo pedido que todavía se puede cotizar: ni rechazado, ni cancelado, ni vacío. */
    fun cotizables(todas: List<RequisicionDto>): List<RequisicionDto> = todas.filter {
        it.id != null && it.status != "REJECTED" && it.status != "CANCELLED" && !it.items.isNullOrEmpty()
    }

    fun nombreDe(r: RequisicionDto): String =
        listOfNotNull(r.title?.trim()?.ifEmpty { null }, r.reqNumber).joinToString(" · ")

    fun falta(f: Formulario): String? = when {
        f.requisicion == null -> "Elige qué se va a comprar"
        f.proveedores.isEmpty() -> "Elige al menos un proveedor"
        else -> null
    }

    fun cuerpo(f: Formulario) = CrearComparacionRequest(
        requisitionId = f.requisicion ?: 0,
        supplierIds = f.proveedores,
        dueDate = f.limite.trim().ifEmpty { null },
        notes = f.nota.trim().ifEmpty { null },
    )

    /** Lo que ya está guardado, como se escribe en el campo («1250», «12.5»). */
    fun guardado(r: RenglonDePrecioDto): Captura = Captura(
        precio = r.unitPrice?.toBigDecimalOrNull()?.stripTrailingZeros()?.toPlainString().orEmpty(),
        dias = r.leadTimeDays?.toString().orEmpty(),
    )

    fun captura(r: RenglonDePrecioDto, escrito: Map<Long, Captura>): Captura = escrito[r.id] ?: guardado(r)

    private fun renglones(d: ComparacionDetalleDto): List<Pair<PreciosDeProveedorDto, RenglonDePrecioDto>> =
        d.suppliers.orEmpty().flatMap { p -> p.lines.orEmpty().map { p to it } }

    private fun cambiados(d: ComparacionDetalleDto, escrito: Map<Long, Captura>) =
        renglones(d).filter { (_, r) -> r.id != null && captura(r, escrito) != guardado(r) }

    fun hayCambios(d: ComparacionDetalleDto, escrito: Map<Long, Captura>): Boolean = cambiados(d, escrito).isNotEmpty()

    /** Lo primero que no se puede guardar, con el artículo y el proveedor; `null` si todo está bien. */
    fun problema(d: ComparacionDetalleDto, escrito: Map<Long, Captura>): String? {
        cambiados(d, escrito).forEach { (p, r) ->
            val c = captura(r, escrito)
            val donde = "«${r.description.orEmpty()}» con ${p.supplierName.orEmpty()}"
            if (c.precio.isBlank()) {
                return if (r.unitPrice != null) "El precio de $donde se corrige, no se deja vacío" else "Falta el precio de $donde"
            }
            if (OrdenCompraRules.numeroDe(c.precio) == null) return "Revisa el precio de $donde"
            if (c.dias.isNotBlank() && dias(c.dias) == null) return "Los días de entrega de $donde van en número entero"
        }
        return null
    }

    private fun dias(texto: String): Int? = texto.trim().toIntOrNull()?.takeIf { it in 0..MAX_DIAS }

    /** Solo los renglones que cambiaron. */
    fun porGuardar(d: ComparacionDetalleDto, escrito: Map<Long, Captura>): List<Precio> =
        cambiados(d, escrito).mapNotNull { (_, r) ->
            val c = captura(r, escrito)
            val precio = OrdenCompraRules.numeroDe(c.precio) ?: return@mapNotNull null
            Precio(r.id ?: return@mapNotNull null, PrecioRequest(precio, dias(c.dias), r.notes))
        }

    fun avance(p: PreciosDeProveedorDto): String = "${p.quotedLines ?: 0} de ${p.totalLines ?: 0} con precio"

    fun completo(p: PreciosDeProveedorDto): Boolean = (p.totalLines ?: 0) > 0 && p.quotedLines == p.totalLines

    /** «Mejor precio», «Entrega más rápida», las dos o ninguna. Con un solo proveedor completo no hay con quién comparar. */
    fun ventajas(d: ComparacionDetalleDto, p: PreciosDeProveedorDto): List<String> {
        if (p.supplierId == null || d.suppliers.orEmpty().count(::completo) < 2) return emptyList()
        return listOfNotNull(
            "Mejor precio".takeIf { p.supplierId == d.bestPriceSupplierId },
            // Sin días escritos el servidor cuenta cero: no es una entrega rápida, es un dato que falta.
            "Entrega más rápida".takeIf {
                p.supplierId == d.bestLeadTimeSupplierId && p.lines.orEmpty().all { it.leadTimeDays != null }
            },
        )
    }

    /** Por qué no se puede comprar todavía a ese proveedor; `null` si ya se puede. */
    fun motivoParaNoComprar(p: PreciosDeProveedorDto, conCambios: Boolean, aprueba: Boolean): String? = when {
        !aprueba -> "Lo elige quien aprueba las compras"
        conCambios -> "Guarda los precios antes de elegir"
        !completo(p) -> "Faltan precios de este proveedor"
        else -> null
    }
}
