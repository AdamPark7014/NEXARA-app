package mx.nexara.mobile.nativeapp.ui.console.more

/** El mínimo de un artículo por almacén: debajo de esa cifra sale como «Bajo mínimo». Gemelo de `MinimoReglas.swift`. */
object MinimoRules {

    /** «12», «2,5» o «2.5»; null si no es una cantidad de cero o más. */
    fun leer(texto: String): Double? =
        texto.trim().replace(',', '.').takeIf { it.isNotEmpty() }?.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }

    /** Lo que ya tiene, sin decimales de sobra; vacío si no tiene mínimo. */
    fun inicial(actual: Double?): String = when {
        actual == null || actual <= 0 -> ""
        actual % 1.0 == 0.0 -> actual.toLong().toString()
        else -> actual.toString()
    }

    /**
     * El producto elegido ya tenía otro código y el servidor pide confirmar el cambio. El otro 409 («ya es de…») no
     * se puede forzar: el código es de otro producto.
     */
    fun pideReemplazo(codigoHttp: Int?, mensaje: String?): Boolean =
        codigoHttp == 409 && mensaje.orEmpty().contains("reemplazar", ignoreCase = true)

    fun aviso(nombre: String, minimo: Double): String =
        if (minimo == 0.0) "«$nombre» ya no avisa por mínimo." else "«$nombre» avisa cuando queden ${inicial(minimo)} o menos."
}
