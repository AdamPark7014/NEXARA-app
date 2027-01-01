package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.CrearOrdenCompraRequest
import mx.nexara.mobile.nativeapp.data.api.OrdenCompraDto
import mx.nexara.mobile.nativeapp.data.api.PartidaOrdenRequest
import mx.nexara.mobile.nativeapp.data.api.ProveedorDto
import mx.nexara.mobile.nativeapp.data.api.ProveedorRequest

/** Órdenes de compra y proveedores en Almacén, sin Android. Gemela de `OrdenCompraReglas.swift`; en la web, `erp/procurement`. */
object OrdenCompraRules {
    data class Renglon(val clave: Int, val articulo: String = "", val cantidad: String = "1", val precio: String = "") {
        val enBlanco: Boolean get() = articulo.isBlank() && precio.isBlank()
    }

    data class Formulario(
        val proveedor: String = "",
        val renglones: List<Renglon> = listOf(Renglon(1)),
        /** `AAAA-MM-DD`, o vacío. */
        val llega: String = "",
        val paraQue: String = "",
        val conIva: Boolean = true,
    ) {
        val sucio: Boolean get() = proveedor.isNotBlank() || llega.isNotBlank() || paraQue.isNotBlank() || renglones.any { !it.enBlanco }

        fun conOtroRenglon() = copy(renglones = renglones + Renglon((renglones.maxOfOrNull { it.clave } ?: 0) + 1))
        fun sinRenglon(clave: Int) = copy(renglones = renglones.filter { it.clave != clave })
        fun cambiar(nuevo: Renglon) = copy(renglones = renglones.map { if (it.clave == nuevo.clave) nuevo else it })
    }

    enum class Tono { ESPERA, CURSO, BIEN, NEUTRO }

    const val MAX_RENGLONES = 50
    const val IVA = 16.0
    private const val MAX_SUGERENCIAS = 4
    private val CON_MILES = Regex("""\d{1,3}(,\d{3})+(\.\d*)?""")
    private val RFC = Regex("""[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}""")

    /** «1,250.50» y «$1,250» son miles; «12,5» es doce y medio. */
    fun numeroDe(texto: String): Double? = montoDe(texto)?.takeIf { it > 0 }

    /** Igual, y acepta el cero. */
    fun montoDe(texto: String): Double? {
        val limpio = texto.trim().removePrefix("$").trim()
        val normal = if (CON_MILES.matches(limpio)) limpio.replace(",", "") else limpio.replace(',', '.')
        return normal.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }
    }

    /** Lo que falta para crearla; `null` si ya está. Un renglón a medias se señala: en la web se perdía sin avisar. */
    fun falta(f: Formulario): String? {
        if (f.proveedor.isBlank()) return "Escribe el proveedor"
        val escritos = f.renglones.filter { !it.enBlanco }
        if (escritos.isEmpty()) return "Agrega al menos un artículo con su precio"
        escritos.forEach { r ->
            val nombre = r.articulo.trim()
            if (nombre.isEmpty()) return "Falta decir qué artículo es"
            if (numeroDe(r.cantidad) == null) return "Revisa la cantidad de «$nombre»"
            if (numeroDe(r.precio) == null) return "Escribe el precio de «$nombre»"
        }
        return null
    }

    fun iva(f: Formulario): Double = if (f.conIva) Math.round(subtotal(f) * IVA) / 100.0 else 0.0

    fun total(f: Formulario): Double = subtotal(f) + iva(f)

    /** Lo escrito: el precio de cada artículo va sin IVA. */
    fun subtotal(f: Formulario): Double =
        f.renglones.filter { !it.enBlanco }.sumOf { (numeroDe(it.cantidad) ?: 0.0) * (numeroDe(it.precio) ?: 0.0) }

    fun cuerpo(f: Formulario, hoy: String) = CrearOrdenCompraRequest(
        supplierName = f.proveedor.trim(),
        orderDate = hoy,
        expectedDate = f.llega.trim().ifEmpty { null },
        notes = f.paraQue.trim().ifEmpty { null }?.let { "Para: $it" },
        items = f.renglones.filter { !it.enBlanco }.map {
            PartidaOrdenRequest(it.articulo.trim(), numeroDe(it.cantidad) ?: 0.0, numeroDe(it.precio) ?: 0.0, if (f.conIva) IVA else 0.0)
        },
    )

    /** Los ya registrados que se parecen a lo escrito; ninguno si ya está escrito completo. */
    fun sugerencias(proveedores: List<ProveedorDto>, texto: String): List<String> {
        val busca = texto.trim().lowercase()
        val nombres = proveedores.mapNotNull { it.name?.trim()?.takeIf(String::isNotEmpty) }
        if (nombres.any { it.lowercase() == busca }) return emptyList()
        return nombres.filter { it.lowercase().contains(busca) }.take(MAX_SUGERENCIAS)
    }

    /** El servidor da de alta al que no existe: se dice antes de mandarla, por si fue un dedazo. */
    fun esNuevo(proveedores: List<ProveedorDto>, texto: String): Boolean =
        texto.isNotBlank() && proveedores.none { it.name?.trim() == texto.trim() }

    /** [rfcAntes]: el servidor no borra un RFC ya guardado; se dice en vez de contestar «guardado». */
    fun faltaProveedor(nombre: String, rfc: String, rfcAntes: String = ""): String? = when {
        nombre.isBlank() -> "Ponle el nombre o razón social"
        rfc.isBlank() && rfcAntes.isNotBlank() -> "El RFC ya guardado se corrige, no se deja vacío"
        rfc.isNotBlank() && !RFC.matches(rfc.trim().uppercase()) -> "El RFC lleva 12 caracteres (empresa) o 13 (persona)"
        else -> null
    }

    fun cuerpoProveedor(nombre: String, rfc: String, nota: String) = ProveedorRequest(
        name = nombre.trim(),
        rfc = rfc.trim().uppercase().ifEmpty { null },
        description = nota.trim().ifEmpty { null },
    )

    fun estado(status: String?): String = when (status) {
        "DRAFT", "PENDING" -> "Por aprobar"
        "SENT" -> "Enviada"
        "CONFIRMED" -> "Confirmada"
        "PARTIALLY_RECEIVED" -> "Recibida en parte"
        "RECEIVED" -> "Recibida"
        "INVOICED" -> "Facturada"
        "CANCELLED" -> "Cancelada"
        else -> "En proceso"
    }

    fun tono(status: String?): Tono = when (status) {
        "DRAFT", "PENDING" -> Tono.ESPERA
        "RECEIVED", "INVOICED" -> Tono.BIEN
        "CANCELLED" -> Tono.NEUTRO
        else -> Tono.CURSO
    }

    /** «2 × Bobina UTP», un renglón por partida. */
    fun partidas(o: OrdenCompraDto): String = o.items.orEmpty().joinToString("\n") {
        "${AlmacenRules.formato(it.quantity?.toDoubleOrNull() ?: 0.0)} × ${it.description.orEmpty()}"
    }

    fun resumen(ordenes: List<OrdenCompraDto>): String {
        val espera = ordenes.count { tono(it.status) == Tono.ESPERA }
        return if (espera == 0) "Ninguna por aprobar" else "$espera por aprobar"
    }
}
