package mx.nexara.mobile.nativeapp.data.parametros

import android.content.Context
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import kotlin.math.roundToInt

/**
 * Los parámetros de la empresa que la app usa sin red: radio de la zona de la actividad y del sitio, tamaño y calidad de foto, lote de evidencias y la jornada
 * (entrada, salida y tolerancia). Vienen en `GET me/navigation` → `parametros` (API: `apps/api/src/parametros/catalogo.ts`, ola 2 de «módulos por perfil»,
 * PAR-03 y PAR-07) y la dirección los cambia en Configuración › Reglas de la empresa.
 *
 * **Respaldo.** Cada lectura trae su valor fijo de siempre (lo que estaba escrito en el código): sin dato, fuera de rango o con el tipo equivocado (una API
 * vieja que no manda `parametros`, una empresa sin filas, un valor roto) la app se porta exactamente como antes. Los rangos los decide la API; aquí se repiten
 * solo para no creerle un valor absurdo a una respuesta dañada.
 *
 * Sin Android en la lógica (se prueba en la JVM: `ParametrosEmpresaTest`); el guardado en el teléfono vive en [ParametrosEmpresaStore].
 */
object ParametrosEmpresa {
    // ── Claves (las del catálogo de la API) ─────────────────────────────────
    const val CLAVE_RADIO_GEOCERCA = "actividades.radio_geocerca_m"
    const val CLAVE_RADIO_SITIO = "asistencia.radio_sitio_m"
    const val CLAVE_FOTO_MAX_PX = "evidencias.foto_max_px"
    const val CLAVE_FOTO_CALIDAD = "evidencias.foto_calidad"
    const val CLAVE_LOTE_MAX = "evidencias.lote_max"
    const val CLAVE_JORNADA_ENTRADA = "jornada.entrada"
    const val CLAVE_JORNADA_SALIDA = "jornada.salida"
    const val CLAVE_GRACIA_MIN = "jornada.gracia_min"

    // ── Respaldos: lo que estaba fijo en el código ──────────────────────────
    const val RADIO_GEOCERCA_FABRICA = 500
    const val RADIO_SITIO_FABRICA = 300
    const val FOTO_MAX_PX_FABRICA = 1280
    const val FOTO_CALIDAD_FABRICA = 0.6

    /** La bandeja de Android siempre mandó 50 por lote (la API de fábrica acepta hasta 100). */
    const val LOTE_MAX_FABRICA = 50
    const val JORNADA_ENTRADA_FABRICA = "10:00"
    const val JORNADA_SALIDA_FABRICA = "18:00"
    const val GRACIA_MIN_FABRICA = 15

    private val HORA = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")
    private val CLAVES = setOf(
        CLAVE_RADIO_GEOCERCA, CLAVE_RADIO_SITIO, CLAVE_FOTO_MAX_PX, CLAVE_FOTO_CALIDAD, CLAVE_LOTE_MAX,
        CLAVE_JORNADA_ENTRADA, CLAVE_JORNADA_SALIDA, CLAVE_GRACIA_MIN,
    )

    @Volatile
    private var valores: Map<String, Any?> = emptyMap()

    /** Lo que mandó la API (o lo guardado): solo las claves que la app conoce. `null` o vacío = todo de fábrica. */
    fun fijar(crudos: Map<String, Any?>?) {
        valores = crudos.orEmpty().filterKeys { it in CLAVES }
    }

    /** Vuelve a los valores de fábrica (cierre de sesión y pruebas). */
    fun restaurar() {
        valores = emptyMap()
    }

    /** Lo que hay ahora, para guardarlo en el teléfono. */
    fun actuales(): Map<String, Any?> = valores

    // ── Lecturas con su respaldo ────────────────────────────────────────────

    /** Radio de la zona de una actividad, en metros: quien inicia debe terminarla dentro de él (100–5,000). */
    val radioGeocercaM: Int get() = entero(CLAVE_RADIO_GEOCERCA, RADIO_GEOCERCA_FABRICA, 100, 5_000)

    /** Radio del sitio al checar, en metros (50–2,000). */
    val radioSitioM: Int get() = entero(CLAVE_RADIO_SITIO, RADIO_SITIO_FABRICA, 50, 2_000)

    /** Lado mayor al que se reduce cada foto antes de subirla (640–4,096 px). */
    val fotoMaxPx: Int get() = entero(CLAVE_FOTO_MAX_PX, FOTO_MAX_PX_FABRICA, 640, 4_096)

    /** Compresión JPEG, de 0.3 a 1. */
    val fotoCalidad: Double get() = decimal(CLAVE_FOTO_CALIDAD, FOTO_CALIDAD_FABRICA, 0.3, 1.0)

    /** La misma calidad en el entero que pide `Bitmap.compress` (0.6 → 60). */
    val fotoCalidadPct: Int get() = (fotoCalidad * 100).roundToInt().coerceIn(30, 100)

    /** Cuántas evidencias se aprueban de una vez en la bandeja (10–500). */
    val loteMax: Int get() = entero(CLAVE_LOTE_MAX, LOTE_MAX_FABRICA, 10, 500)

    /** Hora de entrada de la oficina, «HH:mm» en 24 h. */
    val jornadaEntrada: String get() = hora(CLAVE_JORNADA_ENTRADA, JORNADA_ENTRADA_FABRICA)

    /** Hora de salida de la oficina, «HH:mm» en 24 h. */
    val jornadaSalida: String get() = hora(CLAVE_JORNADA_SALIDA, JORNADA_SALIDA_FABRICA)

    /** Minutos después de la entrada que aún no son retardo (0–60). */
    val graciaMin: Int get() = entero(CLAVE_GRACIA_MIN, GRACIA_MIN_FABRICA, 0, 60)

    // ── Lectura defensiva: el tipo y el rango se comprueban en cada lectura ──

    private fun numero(clave: String): Double? = when (val v = valores[clave]) {
        is Number -> v.toDouble()
        is String -> v.trim().replace(',', '.').toDoubleOrNull()
        else -> null
    }?.takeIf { it.isFinite() }

    private fun entero(clave: String, fabrica: Int, min: Int, max: Int): Int {
        val n = numero(clave) ?: return fabrica
        if (n != Math.floor(n) || n < min || n > max) return fabrica
        return n.toInt()
    }

    private fun decimal(clave: String, fabrica: Double, min: Double, max: Double): Double {
        val n = numero(clave) ?: return fabrica
        return if (n < min || n > max) fabrica else n
    }

    private fun hora(clave: String, fabrica: String): String {
        val t = (valores[clave] as? String)?.trim() ?: return fabrica
        // La API manda «09:30»; «9:30» también se entiende.
        val normal = if (t.length == 4 && t[1] == ':') "0$t" else t
        return if (HORA.matches(normal)) normal else fabrica
    }
}

/**
 * Guarda los parámetros en el teléfono (para tenerlos sin red y al arrancar en frío) y los pasa a [ParametrosEmpresa].
 * Van atados a la empresa de la sesión: los de otra empresa nunca se usan.
 */
class ParametrosEmpresaStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("nexara_parametros_empresa", Context.MODE_PRIVATE)
    private val adaptador = Moshi.Builder().build()
        .adapter<Map<String, Any?>>(Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java))

    /**
     * Llegó `me/navigation`. Con `parametros` se guardan y rigen; sin él (una API vieja) se deja lo que ya había para esa empresa, porque que la API no los
     * mande no significa que la empresa los haya quitado.
     */
    fun recibir(empresaId: Long?, parametros: Map<String, Any?>?) {
        if (parametros == null) return
        ParametrosEmpresa.fijar(parametros)
        if (empresaId == null || empresaId <= 0L) return
        prefs.edit()
            .putLong(CLAVE_EMPRESA, empresaId)
            .putString(CLAVE_JSON, runCatching { adaptador.toJson(ParametrosEmpresa.actuales()) }.getOrNull())
            .apply()
    }

    /** Al arrancar: lo guardado, solo si es de la empresa de la sesión. Sin sesión o de otra empresa, de fábrica. */
    fun cargar(empresaId: Long?) {
        val guardada = prefs.getLong(CLAVE_EMPRESA, 0L)
        if (empresaId == null || empresaId <= 0L || guardada != empresaId) {
            ParametrosEmpresa.restaurar()
            return
        }
        val json = prefs.getString(CLAVE_JSON, null)
        ParametrosEmpresa.fijar(json?.let { runCatching { adaptador.fromJson(it) }.getOrNull() })
    }

    /** Cierre de sesión: nada de esta empresa queda para la siguiente persona. */
    fun olvidar() {
        prefs.edit().clear().apply()
        ParametrosEmpresa.restaurar()
    }

    private companion object {
        const val CLAVE_EMPRESA = "empresa_id"
        const val CLAVE_JSON = "valores"
    }
}
