package mx.nexara.mobile.nativeapp.ui.console.more

import java.math.BigDecimal
import java.math.RoundingMode
import mx.nexara.mobile.nativeapp.data.api.OrdenPorRecibirDto
import mx.nexara.mobile.nativeapp.data.api.PartidaPorRecibirDto
import mx.nexara.mobile.nativeapp.data.api.PartidaRecibidaRequest
import mx.nexara.mobile.nativeapp.data.api.RecepcionRecienteDto
import mx.nexara.mobile.nativeapp.data.api.RecibirOrdenRequest

/** «Por recibir» en Almacén, sin Android. Gemela de `PorRecibirReglas.swift` y de `lib/por-recibir-api.ts` en la web. */
object PorRecibirRules {
    /** Lo que llegó de cada partida, como se escribe. Empieza en lo que falta: lo normal es que llegue completo. */
    fun inicial(o: OrdenPorRecibirDto): Map<Long, String> =
        o.partidas.orEmpty().associate { it.id to texto(it.falta ?: 0.0) }

    /** Sin separador de miles: «1,000» se leería como uno. */
    fun texto(valor: Double): String =
        BigDecimal.valueOf(valor).setScale(4, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()

    /** Vacío es cero (no llegó); `null` si no es una cantidad. */
    fun cantidadDe(escrito: String?): Double? {
        val limpio = escrito?.trim().orEmpty().replace(',', '.')
        if (limpio.isEmpty()) return 0.0
        return limpio.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }
    }

    /** Lo que impide registrarlo; `null` si ya está. */
    fun problema(o: OrdenPorRecibirDto, captura: Map<Long, String>): String? {
        var llego = false
        o.partidas.orEmpty().forEach { p ->
            val n = cantidadDe(captura[p.id]) ?: return "Revisa la cantidad de «${nombre(p)}»"
            val falta = p.falta ?: 0.0
            if (n > falta) return "De «${nombre(p)}» solo faltan ${texto(falta)}. Si llegó de más, regístralo como entrada."
            if (n > 0) llego = true
        }
        return if (llego) null else "Indica al menos una cantidad que haya llegado"
    }

    fun cuerpo(o: OrdenPorRecibirDto, captura: Map<Long, String>, almacenId: Long?, nota: String) = RecibirOrdenRequest(
        partidas = o.partidas.orEmpty().mapNotNull { p ->
            cantidadDe(captura[p.id])?.takeIf { it > 0 }?.let { PartidaRecibidaRequest(p.id, it) }
        },
        almacenId = almacenId,
        nota = nota.trim().ifEmpty { null },
    )

    /** Lo que se confirma antes de registrar: qué sigue faltando. */
    fun loQueFaltara(o: OrdenPorRecibirDto, captura: Map<Long, String>): String {
        val faltan = o.partidas.orEmpty().mapNotNull { p ->
            val resto = BigDecimal.valueOf(p.falta ?: 0.0) - BigDecimal.valueOf(cantidadDe(captura[p.id]) ?: 0.0)
            if (resto.signum() > 0) "${texto(resto.toDouble())} × ${nombre(p)}" else null
        }
        return if (faltan.isEmpty()) "Con esto la orden queda completa." else "Quedan por llegar: ${faltan.joinToString(", ")}."
    }

    fun nombre(p: PartidaPorRecibirDto): String = p.descripcion?.trim()?.ifEmpty { null } ?: "Artículo"

    /** «Faltan 6 de 10 pz». */
    fun avance(p: PartidaPorRecibirDto): String {
        val unidad = p.unidad?.trim()?.ifEmpty { null }?.let { " $it" }.orEmpty()
        return "Faltan ${texto(p.falta ?: 0.0)} de ${texto(p.pedido ?: 0.0)}$unidad"
    }

    /** «Syscom · 3 artículos · llegó una parte». */
    fun resumen(o: OrdenPorRecibirDto): String {
        val n = o.partidas.orEmpty().size
        return listOfNotNull(
            o.proveedor?.trim()?.ifEmpty { null },
            if (n == 1) "1 artículo" else "$n artículos",
            if (o.enParte == true) "llegó una parte" else null,
        ).joinToString(" · ")
    }

    /** «4 × Cámara domo», un renglón por artículo. */
    fun articulos(r: RecepcionRecienteDto): List<String> =
        r.articulos.orEmpty().map { "${texto(it.cantidad ?: 0.0)} × ${it.descripcion?.trim()?.ifEmpty { null } ?: "Artículo"}" }

    /** «PO-000021 · 4 × Cámara domo y 1 más». */
    fun resumen(r: RecepcionRecienteDto): String {
        val lineas = articulos(r)
        val llego = lineas.firstOrNull()?.let { if (lineas.size > 1) "$it y ${lineas.size - 1} más" else it }
        return listOfNotNull(r.orden?.trim()?.ifEmpty { null }, llego).joinToString(" · ")
    }

    /** Lo que dice la fila de Almacén. */
    fun cuenta(ordenes: List<OrdenPorRecibirDto>): String {
        if (ordenes.isEmpty()) return "Nada en camino. Ve lo recibido hace poco"
        val atrasadas = ordenes.count { it.atrasada == true }
        val total = if (ordenes.size == 1) "1 orden espera mercancía" else "${ordenes.size} órdenes esperan mercancía"
        return when (atrasadas) {
            0 -> total
            1 -> "$total, 1 atrasada"
            else -> "$total, $atrasadas atrasadas"
        }
    }
}
