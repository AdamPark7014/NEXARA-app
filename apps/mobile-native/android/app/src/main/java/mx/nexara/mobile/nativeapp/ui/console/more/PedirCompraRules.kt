package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.MaterialPedidoRequest
import mx.nexara.mobile.nativeapp.data.api.PedidoCompraDto
import mx.nexara.mobile.nativeapp.data.api.PedirCompraRequest

/**
 * «Pedir compra» en Almacén (Adam, 24-12-2026), sin Android. Gemela de `PedirCompraReglas.swift` y de
 * `lib/pedidos-compra-api.ts` en la web. Quién puede pedir lo dice el servidor (`puedePedir`).
 */
object PedirCompraRules {
    /** «Pedir material» desde Inicio: Almacén abre con la hoja puesta. Se apaga al usarse o al salir de Almacén. */
    var pedirAlAbrir: Boolean = false

    data class Renglon(val clave: Int, val material: String = "", val cantidad: String = "1")

    data class Formulario(
        val para: String = "",
        val renglones: List<Renglon> = listOf(Renglon(1)),
        /** `AAAA-MM-DD`, o vacío. */
        val paraCuando: String = "",
        val urgente: Boolean = false,
        val detalle: String = "",
    ) {
        val sucio: Boolean
            get() = para.isNotBlank() || detalle.isNotBlank() || renglones.any { it.material.isNotBlank() }

        fun conOtroRenglon() = copy(renglones = renglones + Renglon((renglones.maxOfOrNull { it.clave } ?: 0) + 1))
        fun sinRenglon(clave: Int) = copy(renglones = renglones.filter { it.clave != clave })
        fun cambiar(nuevo: Renglon) = copy(renglones = renglones.map { if (it.clave == nuevo.clave) nuevo else it })
    }

    enum class Tono { ESPERA, BIEN, MAL, NEUTRO }

    const val MAX_RENGLONES = 50

    fun cantidadDe(texto: String): Double? =
        texto.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() && it > 0 }

    /** Lo que falta para mandarlo; `null` si ya está. Los renglones en blanco no cuentan. */
    fun falta(f: Formulario): String? {
        if (f.para.trim().length < 3) return "Escribe para qué es la compra"
        val escritos = f.renglones.filter { it.material.isNotBlank() }
        if (escritos.isEmpty()) return "Agrega al menos un material"
        return escritos.firstOrNull { cantidadDe(it.cantidad) == null }
            ?.let { "Revisa la cantidad de «${it.material.trim()}»" }
    }

    fun cuerpo(f: Formulario) = PedirCompraRequest(
        title = f.para.trim(),
        priority = if (f.urgente) "URGENTE" else "NORMAL",
        description = f.detalle.trim().ifEmpty { null },
        requiredDate = f.paraCuando.trim().ifEmpty { null },
        items = f.renglones.filter { it.material.isNotBlank() }
            .map { MaterialPedidoRequest(it.material.trim(), cantidadDe(it.cantidad) ?: 0.0) },
    )

    fun tono(estado: String?): Tono = when (estado) {
        "APPROVED", "ORDERED" -> Tono.BIEN
        "REJECTED" -> Tono.MAL
        "CANCELLED" -> Tono.NEUTRO
        else -> Tono.ESPERA
    }

    /** «2 × Bobina UTP», un renglón por material. */
    fun materiales(p: PedidoCompraDto): String =
        p.materiales.orEmpty().joinToString("\n") { "${AlmacenRules.formato(it.cantidad ?: 0.0)} × ${it.descripcion.orEmpty()}" }

    /** Una fecha sola se lee tal cual; con hora, en el día de México. */
    fun dia(iso: String?): LocalDate? {
        val texto = iso?.trim().orEmpty()
        if (texto.length == 10) return runCatching { LocalDate.parse(texto) }.getOrNull()
        return runCatching { Instant.parse(texto).atZone(ZoneId.of("America/Mexico_City")).toLocalDate() }.getOrNull()
    }

    /** Cuántos siguen sin decidir: lo que dice la fila «Mis pedidos». */
    fun resumen(pedidos: List<PedidoCompraDto>): String {
        val espera = pedidos.count { tono(it.estado) == Tono.ESPERA }
        return when (espera) {
            0 -> "Ninguno por aprobar"
            1 -> "1 por aprobar"
            else -> "$espera por aprobar"
        }
    }
}
