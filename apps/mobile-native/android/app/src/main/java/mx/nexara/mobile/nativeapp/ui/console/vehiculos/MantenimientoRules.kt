package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.ConceptoDeProgramaDto

/** Servicios y papeles de una unidad, con los nombres y topes de la web. Espejo: `MantenimientoReglas.swift`. */
object MantenimientoRules {
    /** El manual se sube en la web, donde además se lee. */
    val PAPELES = listOf(
        "TARJETA" to "Tarjeta de circulación",
        "POLIZA" to "Póliza de seguro",
        "VERIFICACION" to "Verificación",
        "OTRO" to "Otro",
    )

    fun nombreDePapel(tipo: String?, nombre: String?): String =
        nombre?.trim()?.ifEmpty { null }
            ?: PAPELES.firstOrNull { it.first == tipo }?.second
            ?: if (tipo == "MANUAL") "Manual del propietario" else "Documento"

    /** [dia]: la fecha ya escrita; vacía si el papel no vence. */
    fun vencimiento(estado: String?, dia: String): String = when {
        dia.isEmpty() -> "Sin vencimiento"
        estado == "VENCIDO" -> "Venció el $dia"
        else -> "Vence el $dia"
    }

    /** Qué se le hizo: lo escrito manda; si no, lo marcado del programa. */
    fun concepto(escrito: String, programa: List<ConceptoDeProgramaDto>, marcados: Set<Long>): String =
        escrito.trim().ifEmpty { programa.filter { it.id in marcados }.mapNotNull { it.concepto }.joinToString(", ") }.take(200)

    /** «48,210» → 48210. `null` si no es un número entero. */
    fun kilometros(texto: String): Int? = texto.filterNot { it == ',' || it.isWhitespace() }.toIntOrNull()?.takeIf { it >= 0 }

    fun faltaServicio(concepto: String, fecha: String, odometro: String): String? = when {
        concepto.isEmpty() -> "Marca qué se le hizo o escríbelo."
        fecha.isBlank() -> "Elige la fecha."
        odometro.isNotBlank() && kilometros(odometro) == null -> "Escribe el kilometraje solo con números."
        else -> null
    }

    /** Lo que viaja: un campo vacío no se manda. */
    fun camposDeServicio(
        fecha: String,
        concepto: String,
        odometro: String,
        costo: String?,
        taller: String,
        marcados: Set<Long>,
    ): Map<String, String> = buildMap {
        put("fecha", fecha)
        put("concepto", concepto)
        kilometros(odometro)?.let { put("odometro", it.toString()) }
        costo?.let { put("costo", it) }
        taller.trim().ifEmpty { null }?.let { put("proveedor", it) }
        if (marcados.isNotEmpty()) put("planIds", marcados.sorted().joinToString(","))
    }

    fun faltaPapel(tipo: String, nombre: String, hayArchivo: Boolean): String? = when {
        tipo == "OTRO" && nombre.isBlank() -> "Escribe qué documento es."
        !hayArchivo -> "Agrega la foto o el PDF."
        else -> null
    }

    fun camposDePapel(tipo: String, nombre: String, venceEl: String): Map<String, String> = buildMap {
        put("tipo", tipo)
        put("nombre", if (tipo == "OTRO") nombre.trim() else nombreDePapel(tipo, null))
        if (venceEl.isNotBlank()) put("venceEl", venceEl)
    }

    fun faltaDato(nombre: String, placas: String): String? = when {
        nombre.isBlank() -> "Escribe el nombre."
        nombre.trim().length > 100 -> "El nombre lleva hasta 100 letras."
        placas.trim().length > 20 -> "Las placas llevan hasta 20 letras."
        else -> null
    }
}
