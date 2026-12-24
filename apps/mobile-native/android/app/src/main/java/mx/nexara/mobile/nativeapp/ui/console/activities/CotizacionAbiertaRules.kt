package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.CotizacionDeActividadDto
import mx.nexara.mobile.nativeapp.data.api.GuardarPartidasRequest
import mx.nexara.mobile.nativeapp.data.api.PartidaAbiertaDto
import mx.nexara.mobile.nativeapp.data.api.PartidaAbiertaRequest
import mx.nexara.mobile.nativeapp.ui.console.more.OrdenCompraRules

/** Trabajar una sola cotización desde su actividad, sin Android. Gemela de `CotizacionAbiertaReglas.swift`. */
object CotizacionAbiertaRules {
    data class Renglon(
        val clave: Int,
        val id: Long? = null,
        val concepto: String = "",
        val unidad: String = "pieza",
        val cantidad: String = "1",
        val precio: String = "",
    ) {
        /** Uno nuevo que nadie llenó: no se manda. */
        val enBlanco: Boolean get() = id == null && concepto.isBlank() && precio.isBlank()
    }

    const val MAX_PARTIDAS = 300

    private fun numero(v: Double): String = if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()

    fun desde(partidas: List<PartidaAbiertaDto>?): List<Renglon> = partidas.orEmpty().mapIndexed { i, p ->
        Renglon(i + 1, p.id, p.name.orEmpty(), p.unit.orEmpty(), numero(p.qty ?: 0.0), numero(p.unitPrice ?: 0.0))
    }

    fun conOtro(l: List<Renglon>): List<Renglon> = l + Renglon((l.maxOfOrNull { it.clave } ?: 0) + 1)

    /** Piezas enteras: el servidor no acepta medias. */
    private fun cantidad(texto: String): Int? = texto.trim().replace(",", "").toIntOrNull()?.takeIf { it in 1..100_000 }

    fun falta(l: List<Renglon>): String? {
        l.filter { !it.enBlanco }.forEach { r ->
            val nombre = r.concepto.trim()
            if (nombre.isEmpty()) return "Escribe el concepto de cada partida"
            if (cantidad(r.cantidad) == null) return "La cantidad de «$nombre» va en enteros"
            if (OrdenCompraRules.montoDe(r.precio) == null) return "Revisa el precio de «$nombre»"
        }
        return null
    }

    fun suma(l: List<Renglon>): Double = l.sumOf { (cantidad(it.cantidad) ?: 0) * (OrdenCompraRules.montoDe(it.precio) ?: 0.0) }

    fun cuerpo(version: String, l: List<Renglon>) = GuardarPartidasRequest(
        version,
        l.filter { !it.enBlanco }.map {
            PartidaAbiertaRequest(
                it.id, it.concepto.trim(), it.unidad.trim().ifEmpty { null },
                cantidad(it.cantidad) ?: 0, OrdenCompraRules.montoDe(it.precio) ?: 0.0,
            )
        },
    )

    fun encabezado(a: CotizacionDeActividadDto): String =
        if (a.soyQuienLaTrabaja == true) "Te abrieron la cotización ${a.folio.orEmpty()}" else "Cotización ${a.folio.orEmpty()} abierta a ${a.para.orEmpty()}"

    fun detalle(a: CotizacionDeActividadDto): String {
        val acceso = when {
            a.estado == "revocado" -> "El acceso se cerró antes de terminar."
            a.estado == "terminada" -> "El acceso se cerró al terminar la actividad."
            a.soyQuienLaTrabaja == true -> "Solo esta, hasta que termines la actividad. Te la abrió ${a.otorgadoPor.orEmpty()}."
            else -> "La abrió ${a.otorgadoPor.orEmpty()}."
        }
        val cambios = when (val n = a.cambios ?: 0) {
            0 -> "Sin cambios todavía."
            1 -> "1 cambio guardado."
            else -> "$n cambios guardados."
        }
        return "$acceso $cambios"
    }
}
