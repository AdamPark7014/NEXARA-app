package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

/**
 * Dónde se aplica el margen general de una cotización (`marginMode` de la API; decisión de Adam del 05-12-2026: «déjalo editable a consideración de quien la maneje»).
 *
 * - [ANTES_IVA]: el margen sube el subtotal y el IVA se calcula sobre lo ya con margen. Así nacen las cotizaciones nuevas.
 * - [DESPUES_IVA]: la forma de siempre. Subtotal e IVA van sin margen y el margen se suma al final. Así quedan las que ya existían.
 *
 * El total es el mismo número en los dos modos: cambia cómo se desglosa. La app no calcula nada con esto; solo elige el modo, lo manda y pinta lo que contesta la API.
 */
enum class MargenModo(val clave: String, val etiqueta: String, val explicacion: String) {
    ANTES_IVA("ANTES_IVA", "Margen antes del IVA", "El margen entra al subtotal y el IVA se calcula sobre él"),
    DESPUES_IVA("DESPUES_IVA", "Margen después del IVA", "El margen se suma al final, sobre el total con IVA"),
    ;

    companion object {
        /** Con lo que nace una cotización nueva. */
        val NUEVA: MargenModo = ANTES_IVA

        /** Lo que se asume de una cotización guardada que no trae el campo (API vieja o cotización de antes): la forma de siempre. */
        val HEREDADA: MargenModo = DESPUES_IVA

        /** Igual que `margenModoGuardado` de la API: lo que no sea exactamente `ANTES_IVA` es la forma de siempre. */
        fun deApi(valor: String?): MargenModo = if (valor == ANTES_IVA.clave) ANTES_IVA else HEREDADA

        /** El modo que manda la API en `valores-por-omision`; null si no manda uno reconocible (API vieja). */
        fun conocido(valor: String?): MargenModo? = entries.firstOrNull { it.clave == valor }
    }
}
