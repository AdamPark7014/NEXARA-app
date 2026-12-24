package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.AlmacenDto
import mx.nexara.mobile.nativeapp.data.api.AlmacenRequest
import mx.nexara.mobile.nativeapp.data.api.LoteDto
import mx.nexara.mobile.nativeapp.data.api.LoteRequest
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/** Lotes, presentaciones y almacenes. Espejo de `LotesReglas.swift`. */
object LotesRules {
    /** [urgente]: caducó o caduca en 30 días o menos, como en la web. */
    data class Caducidad(val texto: String, val urgente: Boolean = false, val vencido: Boolean = false)

    private const val DIAS_DE_AVISO = 30L

    private fun dia(iso: String?): LocalDate? = iso?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    fun caducidad(iso: String?, hoy: LocalDate): Caducidad {
        val fecha = dia(iso) ?: return Caducidad("Sin caducidad")
        val dias = ChronoUnit.DAYS.between(hoy, fecha)
        return when {
            dias < 0 -> Caducidad("Caducó hace ${cuantos(-dias)}", urgente = true, vencido = true)
            dias == 0L -> Caducidad("Caduca hoy", urgente = true)
            dias <= DIAS_DE_AVISO -> Caducidad("Caduca en ${cuantos(dias)}", urgente = true)
            else -> Caducidad("Caduca el ${NxFormat.fechaCorta(fecha, hoy)}")
        }
    }

    private fun cuantos(dias: Long): String = if (dias == 1L) "1 día" else "$dias días"

    /** Lo que caduca antes, arriba; al final, lo que no caduca. */
    fun ordenados(lotes: List<LoteDto>): List<LoteDto> =
        lotes.filter { it.id != null }.sortedWith(compareBy(nullsLast()) { dia(it.expirationDate) })

    fun resumen(lotes: List<LoteDto>, hoy: LocalDate): String {
        val urgentes = lotes.count { caducidad(it.expirationDate, hoy).urgente }
        val total = if (lotes.size == 1) "1 lote" else "${lotes.size} lotes"
        return if (urgentes == 0) total else "$total · $urgentes por caducar o caducado${if (urgentes == 1) "" else "s"}"
    }

    fun detalle(l: LoteDto): String = listOfNotNull(
        l.lotNumber?.trim()?.ifEmpty { null }?.let { "Lote $it" },
        l.notes?.trim()?.ifEmpty { null },
    ).joinToString(" · ")

    /** Qué falta para guardar el lote; `null` = listo. */
    fun falta(numero: String, producto: Long?, fabricado: String, caduca: String): String? {
        val hecho = dia(fabricado)
        val vence = dia(caduca)
        return when {
            producto == null -> "Elige el producto"
            numero.isBlank() -> "Escribe el número de lote"
            hecho != null && vence != null && vence < hecho -> "La caducidad no puede ser antes de la fabricación"
            else -> null
        }
    }

    /** Al corregir ([corrige]), lo que se dejó vacío viaja como texto vacío: así se quita. En un alta no viaja. */
    fun cuerpo(numero: String, producto: Long, fabricado: String, caduca: String, notas: String, corrige: Boolean): LoteRequest {
        val opcional = { v: String -> v.trim().let { if (it.isEmpty() && !corrige) null else it } }
        return LoteRequest(
            lotNumber = numero.trim(),
            productId = producto,
            expirationDate = opcional(caduca),
            manufacturingDate = opcional(fabricado),
            notes = opcional(notas),
        )
    }

    /** «Bodega Norte» propone «BODEGA», el mismo código que arma la web. */
    fun codigo(nombre: String): String =
        nombre.trim().uppercase().take(6).replace(Regex("\\s"), "-").trim('-')

    fun cuerpo(a: AlmacenDto): AlmacenRequest {
        val nombre = a.name.orEmpty().trim()
        return AlmacenRequest(
            name = nombre,
            code = a.code.orEmpty().trim().uppercase().ifEmpty { codigo(nombre) },
            address = a.address.orEmpty().trim(),
            city = a.city.orEmpty().trim(),
        )
    }

    fun detalle(a: AlmacenDto): String =
        listOfNotNull(a.code, a.city, a.address).map { it.trim() }.filter { it.isNotEmpty() }.joinToString(" · ")

    /** «Caja (12 pz)». */
    fun presentacion(nombre: String?, piezas: Double?): String {
        val limpio = nombre.orEmpty().trim().ifEmpty { "Caja" }
        return if (piezas != null && piezas > 0) "$limpio (${AlmacenRules.formato(piezas)} pz)" else limpio
    }

    fun faltaPresentacion(nombre: String, piezas: Double?): String? = when {
        nombre.isBlank() -> "Escribe cómo se llama: caja, paquete, rollo…"
        piezas == null || piezas <= 0 -> "Escribe cuántas piezas trae"
        else -> null
    }

    /** «Son 36 piezas», mientras se escribe cuántas cajas. */
    fun enPiezas(cantidad: Double?, piezas: Double?): String? {
        if (cantidad == null || cantidad <= 0 || piezas == null || piezas <= 0) return null
        val total = cantidad * piezas
        return if (total == 1.0) "Es 1 pieza" else "Son ${AlmacenRules.formato(total)} piezas"
    }
}
