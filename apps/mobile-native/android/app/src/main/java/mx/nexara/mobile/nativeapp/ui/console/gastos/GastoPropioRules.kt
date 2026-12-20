package mx.nexara.mobile.nativeapp.ui.console.gastos

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.GastoDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/**
 * Lo que se corrige en un gasto propio (`PATCH expenses/:id`): cada campo va solo si cambió. [fecha] es `YYYY-MM-DD`.
 */
data class GastoCambios(
    val concepto: String? = null,
    val centavos: Long? = null,
    val categoria: String? = null,
    val esRecurrente: Boolean? = null,
    val fecha: String? = null,
) {
    val vacio: Boolean
        get() = concepto == null && centavos == null && categoria == null && esRecurrente == null && fecha == null
}

/**
 * Cancelar y corregir MI gasto mientras nadie lo ha revisado (tanda 2 de «funciones que faltan», 20-12-2026). Reglas puras; prueba:
 * `GastoPropioRulesTest`. Espejo del servidor (`gastoPropioSinTocar` en `expenses.service.ts`): es de quien lo CAPTURÓ (`createdById`),
 * no de a quien se le carga (`usuarioId`), y sigue «Pendiente». Si el flujo de aprobación ya decidió algo, el servidor lo dice con su motivo.
 */
object GastoPropioRules {
    const val CONCEPTO_MAX = 255

    /** Quién capturó el gasto: `createdById`, y si la fila solo trae al objeto, su `id`. `null` si no se sabe. */
    fun capturadoPor(g: GastoDto): Long? = g.createdById ?: g.createdBy?.id

    /**
     * ¿Se ofrece «Editar» y «Cancelar solicitud»? Lo capturé yo (no basta que se me cargue a mí) y está `Pendiente`. Sin saber quién lo
     * capturó no se ofrece: el servidor contestaría 403.
     */
    fun puedeCancelarOEditar(g: GastoDto, miId: Long?): Boolean {
        if (miId == null || miId <= 0L) return false
        if (g.id == null || g.id <= 0L) return false
        if (capturadoPor(g) != miId) return false
        return GastosRules.estadoDe(g) == GastosRules.Estado.PENDIENTE
    }

    /** El importe como se escribe hoy en el campo: «1250.50», sin comas; vacío si no se lee. */
    fun importeTexto(g: GastoDto): String =
        GastosRules.centavos(g.montoSolicitado)?.takeIf { it > 0L }?.let { Dinero.formatear(it).replace(",", "") }.orEmpty()

    fun errorDeConcepto(concepto: String): String? = when {
        concepto.isBlank() -> "Di en qué se gastó"
        concepto.trim().length > CONCEPTO_MAX -> "Máximo $CONCEPTO_MAX caracteres"
        else -> null
    }

    fun errorDeImporte(texto: String): String? {
        val c = Dinero.parsearCentavos(texto)
        return when {
            texto.isBlank() -> "Captura cuánto se gastó"
            c == null -> "Ese importe no se entiende"
            c <= 0L -> "El importe tiene que ser mayor que cero"
            else -> null
        }
    }

    /**
     * Los cambios contra el gasto tal como está: solo lo que de verdad cambió. [fechaElegida] `null` = «sin cambiar». `null` si no
     * cambió nada o si algún campo no es válido. Con [fotoNueva] la foto sola ya es un cambio: devuelve un [GastoCambios] vacío (la foto
     * viaja aparte).
     */
    fun cambios(
        original: GastoDto,
        concepto: String,
        importe: String,
        categoria: String,
        esRecurrente: Boolean,
        fechaElegida: LocalDate?,
        fotoNueva: Boolean = false,
    ): GastoCambios? {
        if (errorDeConcepto(concepto) != null || errorDeImporte(importe) != null) return null
        val centavos = Dinero.parsearCentavos(importe) ?: return null
        val cambios = GastoCambios(
            concepto = concepto.trim().takeIf { it != GastosRules.conceptoTexto(original) },
            centavos = centavos.takeIf { it != GastosRules.centavos(original.montoSolicitado) },
            categoria = categoria.trim().takeIf { it.isNotEmpty() && !it.equals(original.categoria?.trim(), ignoreCase = true) },
            esRecurrente = esRecurrente.takeIf { it != (original.esRecurrente == true) },
            fecha = fechaElegida?.takeIf { it != GastosRules.fechaDelGasto(original) }?.toString(),
        )
        return if (cambios.vacio && !fotoNueva) null else cambios
    }
}
