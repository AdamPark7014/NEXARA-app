package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.MiLugarDto
import kotlin.math.abs

/**
 * «Tu lugar» del Inicio (Adam, 20-12-2026): en qué posición está cada quien entre los de su rango. La regla vive en la API
 * (`GET desempeno/mi-lugar`, `apps/api/src/desempeno/desempeno-reglas.ts`) y la app NO recalcula nada: aquí solo se decide qué
 * se enseña y con qué palabras. Es el espejo exacto de `lecturaDeLugar` en `apps/web/lib/inicio-lugar.ts`; los casos de
 * `MiLugarRulesTest` salen de `apps/web/lib/inicio-lugar.spec.ts`. Nunca llega el nombre ni el dato de otra persona.
 */
object MiLugarRules {
    const val SEMANA = "semana"
    const val MES = "mes"

    enum class Sentido { SUBE, BAJA, IGUAL }

    data class Cifra(val etiqueta: String, val valor: String, val destaca: Boolean = false)

    data class Tendencia(val texto: String, val lectura: String, val sentido: Sentido)

    /** Para la barra: dónde cae su índice, el promedio y el mejor (0…1; con 100 de índice a la mitad). */
    data class Barra(val indice: Float, val promedio: Float?, val mejor: Float?)

    data class Lectura(
        /** «3.º de 8», o «Sin lugar aún» si todavía no llega al mínimo de actividades medidas. */
        val principal: String,
        val conLugar: Boolean,
        /** Una línea que dice cómo va frente a su rango. */
        val mensaje: String?,
        /** Por qué no tiene lugar (solo cuando no lo tiene). */
        val motivo: String?,
        val cifras: List<Cifra>,
        val tendencia: Tendencia?,
        val barra: Barra?,
        /** «Campo y soporte · esta semana». */
        val subtitulo: String,
        /** Todo en una frase, para TalkBack. */
        val lectura: String,
    )

    /** «de 9 en Campo y soporte» (o «de 9» sin rango), igual que iOS. */
    fun deCuantos(l: mx.nexara.mobile.nativeapp.data.api.MiLugarDto): String {
        val titulo = l.tituloGrupo
        return if (titulo.isNullOrBlank()) "de ${l.total}" else "de ${l.total} en $titulo"
    }

    /** «3.º». */
    fun ordinal(n: Int) = "$n.º"

    /** Los enteros sin «.0»; lo que traiga decimales, tal cual. */
    internal fun numero(n: Double): String = if (n % 1.0 == 0.0) n.toLong().toString() else n.toString()

    /** Qué mostrar. `null` = la tarjeta no va (dirección, RH y quien no se mide no compiten; sin respuesta tampoco). */
    fun lectura(l: MiLugarDto?): Lectura? {
        if (l == null || l.grupo == null || l.sinLugar?.codigo == "no_se_mide") return null
        val mes = l.periodo == MES
        val anterior = if (mes) "el mes pasado" else "la semana pasada"
        val anteriorCorto = if (mes) "mes pasado" else "semana pasada"
        val subtitulo = listOfNotNull(l.tituloGrupo?.takeIf { it.isNotBlank() }, if (mes) "este mes" else "esta semana").joinToString(" · ")
        val posicion = l.posicion
        val indice = l.indice

        if (posicion == null || indice == null || l.sinLugar != null) {
            val motivo = l.sinLugar?.motivo
            return Lectura(
                principal = "Sin lugar aún",
                conLugar = false,
                mensaje = null,
                motivo = motivo,
                cifras = emptyList(),
                tendencia = null,
                barra = null,
                subtitulo = subtitulo,
                lectura = listOfNotNull("Tu lugar, $subtitulo", "Sin lugar aún", motivo).joinToString(". "),
            )
        }

        val promedio = l.promedioGrupo
        val mensaje: String? = if (l.total > 1 && posicion == 1) {
            "Vas al frente de tu rango."
        } else if (promedio == null || l.total < 2) {
            null
        } else if (indice > promedio) {
            "Estás arriba del promedio de tu rango."
        } else if (indice < promedio) {
            "Estás por debajo del promedio de tu rango."
        } else {
            "Vas justo en el promedio de tu rango."
        }

        fun puntos(n: Double): String {
            val cifra = numero(n)
            return if (n == 1.0) "$cifra punto" else "$cifra puntos"
        }
        val t = l.tendencia
        val tendencia = t?.let {
            when (it.sentido) {
                "igual" -> Tendencia("Igual que $anterior", "Igual que $anterior", Sentido.IGUAL)
                "sube", "baja" -> {
                    val sube = it.sentido == "sube"
                    val magnitud = abs(it.delta)
                    Tendencia(
                        texto = "${if (sube) "▲" else "▼"} ${numero(magnitud)} vs $anteriorCorto",
                        lectura = "${if (sube) "Subes" else "Bajas"} ${puntos(magnitud)} contra $anterior",
                        sentido = if (sube) Sentido.SUBE else Sentido.BAJA,
                    )
                }
                else -> null
            }
        }

        val cifras = buildList {
            add(Cifra("Tu índice", numero(indice), destaca = true))
            if (promedio != null) add(Cifra("Promedio", numero(promedio)))
            if (l.mejorIndice != null && l.total > 1) add(Cifra("El mejor", numero(l.mejorIndice)))
        }

        // Igual que la barra de la web: el ancho es el índice menos 50 (con 100 a la mitad), entre 4 y 100 %.
        fun ancho(n: Double): Float = (n - 50).coerceIn(4.0, 100.0).toFloat() / 100f
        val barra = Barra(
            indice = ancho(indice),
            promedio = promedio?.let(::ancho),
            mejor = l.mejorIndice?.takeIf { l.total > 1 }?.let(::ancho),
        )
        val principal = "${ordinal(posicion)} de ${l.total}"
        return Lectura(
            principal = principal,
            conLugar = true,
            mensaje = mensaje,
            motivo = null,
            cifras = cifras,
            tendencia = tendencia,
            barra = barra,
            subtitulo = subtitulo,
            lectura = listOfNotNull(
                "Tu lugar, $subtitulo",
                principal,
                cifras.joinToString(", ") { "${it.etiqueta} ${it.valor}" },
                tendencia?.lectura,
                mensaje,
            ).joinToString(". "),
        )
    }
}
