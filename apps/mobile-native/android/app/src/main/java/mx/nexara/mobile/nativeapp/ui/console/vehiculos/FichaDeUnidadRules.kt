package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.MantenimientoDeUnidadDto

/** Los datos de una unidad (`PUT vehicles/ficha/{id}`): qué se captura, qué falta y qué viaja. Espejo: `FichaDeUnidadReglas.swift`. */
object FichaDeUnidadRules {
    enum class Tipo { TEXTO, ENTERO, DECIMAL }

    /** [min] y [max]: los topes de la API; en un texto, [max] son letras. */
    enum class Campo(val clave: String, val etiqueta: String, val tipo: Tipo, val min: Double, val max: Double) {
        NOMBRE("nombre", "Nombre", Tipo.TEXTO, 0.0, 100.0),
        PLACAS("placas", "Placas", Tipo.TEXTO, 0.0, 20.0),
        MARCA("marca", "Marca", Tipo.TEXTO, 0.0, 60.0),
        MODELO("modelo", "Modelo", Tipo.TEXTO, 0.0, 80.0),
        ANIO("anio", "Año", Tipo.ENTERO, 1950.0, 2100.0),
        SERIE("numeroSerie", "Número de serie", Tipo.TEXTO, 0.0, 30.0),
        COMBUSTIBLE("combustible", "Combustible", Tipo.TEXTO, 0.0, 40.0),
        RENDIMIENTO("rendimientoOficial", "Rendimiento de fábrica (km/L)", Tipo.DECIMAL, 0.1, 100.0),
        TANQUE("tanqueLitros", "Tanque (litros)", Tipo.DECIMAL, 1.0, 500.0),
        KILOMETRAJE("odometroAlta", "Kilometraje al registrarla", Tipo.ENTERO, 0.0, 2_000_000.0),
    }

    val IDENTIDAD = listOf(Campo.NOMBRE, Campo.PLACAS, Campo.MARCA, Campo.MODELO, Campo.ANIO, Campo.SERIE)
    val USO = listOf(Campo.RENDIMIENTO, Campo.TANQUE, Campo.KILOMETRAJE)
    val COMBUSTIBLES = listOf("Gasolina", "Diésel", "Híbrido", "Eléctrico")

    /** «12.0» se lee «12»: un número entero no enseña decimales. */
    fun numero(valor: Double?): String = when {
        valor == null -> ""
        valor % 1.0 == 0.0 -> valor.toLong().toString()
        else -> valor.toString()
    }

    fun valores(f: MantenimientoDeUnidadDto): Map<Campo, String> {
        val e = f.especificacion
        return mapOf(
            Campo.NOMBRE to f.vehiculo?.nombre.orEmpty(),
            Campo.PLACAS to f.vehiculo?.placas.orEmpty(),
            Campo.MARCA to e?.marca.orEmpty(),
            Campo.MODELO to e?.modelo.orEmpty(),
            Campo.ANIO to numero(e?.anio),
            Campo.SERIE to e?.numeroSerie.orEmpty(),
            Campo.COMBUSTIBLE to e?.combustible.orEmpty(),
            Campo.RENDIMIENTO to numero(e?.rendimientoOficial),
            Campo.TANQUE to numero(e?.tanqueLitros),
            Campo.KILOMETRAJE to numero(e?.odometroAlta),
        )
    }

    /** «48,210» y «12.5». `null` si no se entiende. */
    fun leer(texto: String): Double? =
        texto.filterNot { it == ',' || it.isWhitespace() }.toDoubleOrNull()?.takeIf { !it.isNaN() && !it.isInfinite() }

    /** El primer dato que la API rechazaría, dicho con su nombre; `null` si todo se puede guardar. */
    fun falta(valores: Map<Campo, String>): String? {
        if (valores[Campo.NOMBRE].isNullOrBlank()) return "Escribe el nombre."
        for (campo in Campo.entries) {
            val texto = valores[campo].orEmpty().trim()
            if (texto.isEmpty()) continue
            if (campo.tipo == Tipo.TEXTO) {
                if (texto.length > campo.max) return "${campo.etiqueta}: hasta ${campo.max.toInt()} letras."
                continue
            }
            val n = leer(texto) ?: return "${campo.etiqueta}: escribe solo números."
            if (campo.tipo == Tipo.ENTERO && n % 1.0 != 0.0) return "${campo.etiqueta}: sin decimales."
            if (n < campo.min || n > campo.max) return "${campo.etiqueta}: revisa la cifra."
        }
        return null
    }

    /** Solo lo que cambió. Un dato borrado viaja como `null` para que la API lo quite; lo que no se tocó ni se menciona. */
    fun cambios(antes: Map<Campo, String>, ahora: Map<Campo, String>): Map<String, Any?> = buildMap {
        for (campo in Campo.entries) {
            val texto = ahora[campo].orEmpty().trim()
            if (texto == antes[campo].orEmpty().trim()) continue
            put(
                campo.clave,
                when {
                    texto.isEmpty() -> null
                    campo.tipo == Tipo.TEXTO -> texto
                    campo.tipo == Tipo.ENTERO -> leer(texto)?.toLong()
                    else -> leer(texto)
                },
            )
        }
    }
}
