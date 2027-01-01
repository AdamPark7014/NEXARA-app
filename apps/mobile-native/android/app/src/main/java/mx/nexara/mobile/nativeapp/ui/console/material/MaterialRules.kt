package mx.nexara.mobile.nativeapp.ui.console.material

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale
import kotlin.math.max
import kotlin.math.round
import mx.nexara.mobile.nativeapp.data.api.RenglonMaterialDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudMaterialDto
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.Tono

/**
 * Las cuentas y los textos del material del almacén, sin Android. La regla manda en la API (`warehouse/material/material-reglas.ts`); aquí
 * se valida antes para decir qué falta sin gastar un viaje. Web: `lib/material-api.ts`; espejo iOS: `MaterialReglas.swift`.
 */
object MaterialRules {
    const val MAX_FOTOS = 6
    const val MAX_RENGLONES = 30
    const val MOTIVO_MINIMO = 3

    enum class Estatus(val texto: String, val tono: Tono) {
        PENDIENTE("Por aprobar", Tono.AVISO),
        APARTADO("Apartado", Tono.INFO),
        ENTREGADO("Por comprobar", Tono.AVISO),
        POR_DEVOLVER("Por regresar", Tono.AVISO),
        CERRADO("Comprobado", Tono.EXITO),
        RECHAZADO("Rechazado", Tono.PELIGRO),
        CANCELADO("Cancelado", Tono.NEUTRO),
        ;

        companion object {
            fun de(x: SolicitudMaterialDto): Estatus? = entries.firstOrNull { it.name == x.estatus }
        }
    }

    /** Qué se mira: quien opera el almacén, lo de todos; los demás, lo suyo. */
    enum class Vista(val etiqueta: String) { ABIERTAS("Por atender"), TODAS("Todo"), MIO("Lo mío") }

    fun vistas(opera: Boolean, pide: Boolean): List<Vista> = when {
        !opera -> listOf(Vista.MIO)
        pide -> Vista.entries
        else -> listOf(Vista.ABIERTAS, Vista.TODAS)
    }

    enum class Accion(val verbo: String) {
        APROBAR("Aprobar"),
        RECHAZAR("Rechazar"),
        ENTREGAR("Entregar"),
        RECIBIR("Recibir"),
        COMPROBAR("Comprobar"),
        CANCELAR("Cancelar"),
        ;

        /** Las que se dicen en rojo y no son el paso que sigue. */
        val niega: Boolean get() = this == RECHAZAR || this == CANCELAR
    }

    /** Qué puede hacer quien mira, en el estado en que va. La API lo vuelve a revisar. */
    fun acciones(x: SolicitudMaterialDto, miId: Long?, opera: Boolean): List<Accion> {
        val mio = esMio(x, miId)
        return when (Estatus.de(x)) {
            Estatus.PENDIENTE -> when {
                mio -> listOf(Accion.CANCELAR)
                opera -> listOf(Accion.APROBAR, Accion.RECHAZAR)
                else -> emptyList()
            }
            Estatus.APARTADO -> if (opera) listOf(Accion.ENTREGAR, Accion.CANCELAR) else emptyList()
            Estatus.ENTREGADO -> if (mio) listOf(Accion.COMPROBAR) else emptyList()
            Estatus.POR_DEVOLVER -> if (opera) listOf(Accion.RECIBIR) else emptyList()
            else -> emptyList()
        }
    }

    fun esMio(x: SolicitudMaterialDto, miId: Long?): Boolean = miId != null && x.usuario?.id == miId

    /** Lo que sigue para la persona cuando no le toca un botón. */
    fun queSigue(x: SolicitudMaterialDto, miId: Long?, opera: Boolean): String? = if (!esMio(x, miId)) {
        null
    } else {
        when (Estatus.de(x)) {
            Estatus.PENDIENTE -> "Lo pediste tú: lo aprueba dirección.".takeIf { opera }
            Estatus.APARTADO -> "Pasa por él al almacén."
            Estatus.POR_DEVOLVER -> "Lleva al almacén lo que sobró."
            else -> null
        }
    }

    // ── Cantidades ───────────────────────────────────────────────────────────

    private val FORMATO = DecimalFormat("#,##0.##", DecimalFormatSymbols(Locale.US))
    private val CANTIDAD = Regex("^\\d+(\\.\\d{1,2})?$")

    fun unidad(r: RenglonMaterialDto): String = r.unidad?.trim()?.ifEmpty { null } ?: "pz"

    fun nombre(r: RenglonMaterialDto): String = r.nombre?.trim()?.ifEmpty { null } ?: r.sku?.trim()?.ifEmpty { null } ?: "Artículo ${r.productId}"

    /** Solo lo que va por metro admite fracciones. */
    fun admiteFraccion(unidad: String): Boolean = unidad == "m"

    /** «12.5» o «12,5» → 12.5. `null` si no es una cantidad que se pueda surtir. */
    fun cantidad(texto: String, unidad: String): Double? {
        val limpio = texto.trim().replace(',', '.')
        if (!CANTIDAD.matches(limpio)) return null
        val n = limpio.toDoubleOrNull() ?: return null
        return n.takeIf { admiteFraccion(unidad) || it % 1.0 == 0.0 }
    }

    /** Un número como se escribe en el campo: «12», «30.5». */
    fun comoTexto(n: Double): String = FORMATO.format(n).replace(",", "")

    /** «2 cajas», «140 pz»: la misma regla del resumen de Almacén. */
    fun conUnidad(n: Double, unidad: String): String = mx.nexara.mobile.nativeapp.ui.console.more.ResumenAlmacenRules.conUnidad(n, unidad)

    /** Lo que falta por regresar de un renglón. */
    fun sobra(r: RenglonMaterialDto): Double {
        val apartada = r.apartada ?: 0.0
        return max(0.0, round((apartada - (r.usada ?: apartada)) * 100) / 100)
    }

    /** Cómo va un renglón, en una línea. */
    fun comoVa(r: RenglonMaterialDto): String {
        val u = unidad(r)
        val pedida = r.pedida ?: 0.0
        val apartada = r.apartada ?: return conUnidad(pedida, u)
        if (apartada == 0.0) return "pidió ${conUnidad(pedida, u)}, no se surtió"
        val base = if (apartada < pedida) "${conUnidad(apartada, u)} de ${conUnidad(pedida, u)}" else conUnidad(apartada, u)
        val usada = r.usada ?: return base
        val devuelta = r.devuelta ?: 0.0
        val sobra = sobra(r)
        return when {
            devuelta > 0 -> "$base · usó ${conUnidad(usada, u)}, regresó ${conUnidad(devuelta, u)}"
            sobra > 0 -> "$base · usó ${conUnidad(usada, u)}, regresa ${conUnidad(sobra, u)}"
            else -> "$base · se usó todo"
        }
    }

    /** Qué tiene mal lo escrito al pedir o asignar; vacío no es un error, es que falta. */
    fun problemaAlElegir(texto: String, unidad: String, disponible: Double, asigna: Boolean): String? {
        if (texto.isBlank()) return null
        val n = cantidad(texto, unidad) ?: return if (admiteFraccion(unidad)) "Escribe metros, ej. 12.5" else "Va por pieza completa"
        return when {
            n <= 0 -> "Tiene que ser más de cero"
            asigna && n > disponible -> "Solo hay ${conUnidad(disponible, unidad)}"
            else -> null
        }
    }

    // ── Los pasos con cantidades o fotos ─────────────────────────────────────

    enum class Paso(val boton: String, val listo: String, val foto: String?, val conNota: Boolean, val conCantidad: Boolean, val ayuda: String?) {
        APROBAR(
            "Aprobar y apartar", "Aprobado y apartado. Ya le avisamos.", null, false, true,
            "Cambia la cantidad si vas a surtir menos. Con 0 ese artículo no se surte.",
        ),
        ENTREGAR("Entregar", "Entregado. Salió del inventario.", "Foto de lo que sale", false, false, null),
        COMPROBAR(
            "Comprobar", "Listo, quedó comprobado.", "Foto de dónde quedó", true, true,
            "Escribe cuánto usaste. Lo que sobre lo regresas al almacén.",
        ),
        RECIBIR(
            "Recibir", "Recibido. Ya está de vuelta en el inventario.", null, false, true,
            "Si llegó menos, corrige la cantidad: la diferencia queda como usada.",
        ),
    }

    fun paso(a: Accion): Paso? = when (a) {
        Accion.APROBAR -> Paso.APROBAR
        Accion.ENTREGAR -> Paso.ENTREGAR
        Accion.COMPROBAR -> Paso.COMPROBAR
        Accion.RECIBIR -> Paso.RECIBIR
        Accion.RECHAZAR, Accion.CANCELAR -> null
    }

    fun renglones(p: Paso, x: SolicitudMaterialDto): List<RenglonMaterialDto> = x.items.orEmpty().filter { r ->
        when (p) {
            Paso.APROBAR -> true
            Paso.ENTREGAR, Paso.COMPROBAR -> (r.apartada ?: 0.0) > 0
            Paso.RECIBIR -> sobra(r) > 0 && r.devuelta == null
        }
    }

    private fun libres(r: RenglonMaterialDto, x: SolicitudMaterialDto): Double = x.disponibles?.get(r.productId.toString()) ?: r.pedida ?: 0.0

    fun tope(p: Paso, r: RenglonMaterialDto, x: SolicitudMaterialDto): Double = when (p) {
        Paso.APROBAR -> libres(r, x)
        Paso.RECIBIR -> sobra(r)
        else -> r.apartada ?: 0.0
    }

    fun propuesta(p: Paso, r: RenglonMaterialDto, x: SolicitudMaterialDto): Double =
        if (p == Paso.APROBAR) minOf(r.pedida ?: 0.0, libres(r, x)) else tope(p, r, x)

    fun detalle(p: Paso, r: RenglonMaterialDto, x: SolicitudMaterialDto): String {
        val u = unidad(r)
        return when (p) {
            Paso.APROBAR -> "Pide ${conUnidad(r.pedida ?: 0.0, u)} · hay ${conUnidad(libres(r, x), u)}"
            Paso.ENTREGAR -> conUnidad(r.apartada ?: 0.0, u)
            Paso.COMPROBAR -> "Te entregaron ${conUnidad(r.apartada ?: 0.0, u)}"
            Paso.RECIBIR -> "Debe regresar ${conUnidad(sobra(r), u)}"
        }
    }

    /** Lo que falta para dar el paso; `null` si ya se puede. */
    fun falta(p: Paso, x: SolicitudMaterialDto, valores: Map<Long, String>, fotos: Int): String? {
        val filas = renglones(p, x)
        if (p.conCantidad) {
            filas.forEach { r ->
                val u = unidad(r)
                val n = cantidad(valores[r.id].orEmpty(), u)
                    ?: return "${nombre(r)}: ${if (admiteFraccion(u)) "revisa la cantidad" else "va por pieza completa"}."
                val tope = tope(p, r, x)
                if (n > tope) return "${nombre(r)}: son ${conUnidad(tope, u)} como máximo."
            }
            if (p == Paso.APROBAR && filas.all { cantidad(valores[it.id].orEmpty(), unidad(it)) == 0.0 }) {
                return "Surte al menos un artículo, o recházala."
            }
        }
        return "Falta una foto.".takeIf { p.foto != null && fotos == 0 }
    }

    // ── Textos ───────────────────────────────────────────────────────────────

    fun persona(x: SolicitudMaterialDto): String = x.usuario?.nombre?.trim()?.ifEmpty { null } ?: "Sin persona registrada"

    /** Lo que espera respuesta, para decirlo al abrir Almacén: «2 pedidos de material por aprobar» y de quién. */
    fun porAprobar(filas: List<SolicitudMaterialDto>, miId: Long?): Pair<String, String>? {
        // Nadie aprueba lo suyo.
        val suyos = filas.filter { Estatus.de(it) == Estatus.PENDIENTE && !esMio(it, miId) }
        if (suyos.isEmpty()) return null
        val titulo = if (suyos.size == 1) "Un pedido de material por aprobar" else "${suyos.size} pedidos de material por aprobar"
        return titulo to suyos.map(::persona).distinct().joinToString(", ")
    }

    /** Lo ya aprobado que nadie ha entregado: Inicio lo avisaba y Almacén no lo enseñaba. */
    fun porEntregar(filas: List<SolicitudMaterialDto>): Pair<String, String>? {
        val suyos = filas.filter { Estatus.de(it) == Estatus.APARTADO }
        if (suyos.isEmpty()) return null
        val titulo = if (suyos.size == 1) "Un pedido de material por entregar" else "${suyos.size} pedidos de material por entregar"
        return titulo to suyos.map(::persona).distinct().joinToString(", ") + " · ya está apartado"
    }

    fun trabajo(x: SolicitudMaterialDto): String =
        x.actividad?.titulo?.trim()?.ifEmpty { null } ?: x.para?.trim()?.ifEmpty { null } ?: "Material"

    fun tituloDelPaso(p: Paso, x: SolicitudMaterialDto): String = when (p) {
        Paso.APROBAR -> "Aprobar material de ${persona(x)}"
        Paso.ENTREGAR -> "Entregar material a ${persona(x)}"
        Paso.COMPROBAR -> "Comprobar material"
        Paso.RECIBIR -> "Recibir lo que regresa ${persona(x)}"
    }

    fun quienAsigno(x: SolicitudMaterialDto, miId: Long?): String? = x.asignadoPor?.nombre?.trim()?.ifEmpty { null }?.let {
        if (esMio(x, miId)) "Te lo asignó $it" else "Lo asignó $it"
    }

    fun vacio(v: Vista): Pair<String, String> = when (v) {
        Vista.MIO -> "No tienes material pedido" to
            "Pide lo que necesitas y aquí ves si ya está apartado, qué te entregaron y qué falta comprobar."
        Vista.ABIERTAS -> "Nadie espera material" to ASIGNADO_QUEDA_APARTADO
        Vista.TODAS -> "Todavía no se entrega material" to ASIGNADO_QUEDA_APARTADO
    }

    private const val ASIGNADO_QUEDA_APARTADO =
        "Si asignas material, queda apartado: la persona pasa por él y comprueba en qué lo usó."
}
