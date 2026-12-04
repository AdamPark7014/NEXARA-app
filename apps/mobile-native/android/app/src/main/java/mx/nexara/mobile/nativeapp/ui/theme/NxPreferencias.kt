package mx.nexara.mobile.nativeapp.ui.theme

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Tema que elige la persona en «Mi perfil»: el del sistema, claro u oscuro. */
enum class NxTema(val clave: String, val etiqueta: String) {
    AUTO("auto", "Automático"),
    CLARO("claro", "Claro"),
    OSCURO("oscuro", "Oscuro"),
    ;

    companion object {
        fun deClave(clave: String?): NxTema = entries.firstOrNull { it.clave == clave } ?: AUTO
    }
}

/**
 * Preferencias de apariencia (dirección v2): tema y tamaño de letra propio, que se SUMA al tamaño de
 * letra del teléfono. Viven en el teléfono (no en la cuenta): lo que a una directora de 60 años le queda
 * cómodo no tiene por qué cambiar el teléfono de otra persona.
 */
object NxPreferencias {
    /** Los pasos del deslizador de «Tamaño de letra». 1.0 = el del teléfono sin cambios. */
    val ESCALAS: List<Float> = listOf(0.9f, 1f, 1.15f, 1.3f, 1.5f)
    val ETIQUETAS_ESCALA: List<String> = listOf("Pequeña", "Normal", "Grande", "Muy grande", "Enorme")

    /** Tope de la escala total (teléfono × propia): más allá, ninguna pantalla se sostiene. */
    const val ESCALA_TOTAL_MAXIMA = 2.0f
    const val ESCALA_TOTAL_MINIMA = 0.85f

    private const val PREFS = "nexara_apariencia"
    private const val K_TEMA = "tema"
    private const val K_ESCALA = "escala_letra"

    private var prefs: SharedPreferences? = null
    private val _tema = MutableStateFlow(NxTema.AUTO)
    private val _escala = MutableStateFlow(1f)
    val tema: StateFlow<NxTema> = _tema.asStateFlow()
    val escala: StateFlow<Float> = _escala.asStateFlow()

    /** Lee lo guardado la primera vez; llamarla de nuevo no hace nada. */
    fun asegurar(context: Context) {
        if (prefs != null) return
        val p = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs = p
        _tema.value = NxTema.deClave(p.getString(K_TEMA, null))
        _escala.value = escalaValida(p.getFloat(K_ESCALA, 1f))
    }

    fun cambiarTema(nuevo: NxTema) {
        _tema.value = nuevo
        prefs?.edit()?.putString(K_TEMA, nuevo.clave)?.apply()
    }

    fun cambiarEscala(nueva: Float) {
        val v = escalaValida(nueva)
        _escala.value = v
        prefs?.edit()?.putFloat(K_ESCALA, v)?.apply()
    }

    /** El paso más cercano de [ESCALAS]; lo guardado fuera de rango vuelve a 1. */
    fun escalaValida(valor: Float): Float = ESCALAS.minByOrNull { kotlin.math.abs(it - valor) } ?: 1f

    /** Escala de letra final: la del teléfono por la propia, dentro de los topes. */
    fun escalaTotal(delTelefono: Float, propia: Float): Float =
        (delTelefono * propia).coerceIn(ESCALA_TOTAL_MINIMA, ESCALA_TOTAL_MAXIMA)

    /** ¿Oscuro? Lo elegido; en automático, lo que diga el sistema. */
    fun esOscuro(tema: NxTema, delSistema: Boolean): Boolean = when (tema) {
        NxTema.AUTO -> delSistema
        NxTema.CLARO -> false
        NxTema.OSCURO -> true
    }
}
