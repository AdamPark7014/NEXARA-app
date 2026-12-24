package mx.nexara.mobile.nativeapp.llamadas

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min

/**
 * Junta en una sola pista lo que se oye en la llamada (tu micrófono y cada persona) para su minuta: lo que en la web
 * hace el navegador con su mezclador de audio. LiveKit entrega cada voz por separado en trozos de 10 ms, cada una con
 * su frecuencia; aquí se pasan a 16 kHz en una pista (voz) y se suman en el momento en que sonaron.
 *
 * Puro (sin Android) para probarlo en la JVM. Los trozos llegan de varios hilos: por eso cada paso va sincronizado.
 */
class MezcladorLlamada(private val inicioMs: Long) {
    /** Hasta dónde va escrita cada voz, en muestras desde [inicioMs]. */
    private val cursores = HashMap<String, Long>()
    private var base = 0L
    private var suma = IntArray(HZ * 65)

    /** Un trozo de voz de una sola pista que terminó de sonar en [ahoraMs]. */
    @Synchronized
    fun agregar(fuente: String, pcm: ShortArray, hz: Int, ahoraMs: Long) {
        if (pcm.isEmpty() || hz <= 0) return
        val voz = a16k(pcm, hz)
        val fin = muestraDe(ahoraMs)
        val esperado = fin - voz.size
        var desde = cursores[fuente] ?: max(esperado, 0L)
        // Se calló o hubo un corte: lo siguiente cae en su momento. Un retraso chico no abre un hueco en la voz.
        if (esperado - desde > TOLERANCIA) desde = esperado
        // El sistema entregó de golpe más audio del que cabe en el tiempo que pasó: ese sobrante no se inventa.
        if (desde - fin > TOLERANCIA) return
        desde = max(desde, base)
        val pos = (desde - base).toInt()
        crecer(pos + voz.size)
        for (i in voz.indices) suma[pos + i] += voz[i].toInt()
        cursores[fuente] = desde + voz.size
    }

    /** Lo mezclado desde el corte anterior hasta [ahoraMs]; el silencio también cuenta, para que el tiempo cuadre. */
    @Synchronized
    fun cortar(ahoraMs: Long): ShortArray {
        val hasta = max(muestraDe(ahoraMs), base)
        val n = (hasta - base).toInt()
        crecer(n)
        val salida = ShortArray(n) { suma[it].coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort() }
        // Lo que un trozo dejó escrito más allá del corte pasa al siguiente.
        System.arraycopy(suma, n, suma, 0, suma.size - n)
        suma.fill(0, suma.size - n, suma.size)
        base = hasta
        return salida
    }

    private fun muestraDe(ms: Long): Long = max(0L, ms - inicioMs) * HZ / 1000

    private fun crecer(hasta: Int) {
        if (hasta > suma.size) suma = suma.copyOf(max(hasta, suma.size * 2))
    }

    companion object {
        /** Voz: la misma frecuencia del dictado y de las juntas. */
        const val HZ = 16_000

        /** 200 ms: menos que eso es retraso del sistema, no silencio. */
        private const val TOLERANCIA = HZ / 5L

        /** De la frecuencia del teléfono (44.1 o 48 kHz) a 16 kHz, promediando lo que cabe en cada muestra. */
        private fun a16k(pcm: ShortArray, hz: Int): ShortArray {
            if (hz == HZ) return pcm
            val n = (pcm.size.toLong() * HZ / hz).toInt()
            return ShortArray(n) { i ->
                val desde = (i.toLong() * hz / HZ).toInt()
                val hasta = min(pcm.size, max(desde + 1, ((i + 1).toLong() * hz / HZ).toInt()))
                var total = 0
                for (k in desde until hasta) total += pcm[k]
                (total / (hasta - desde)).toShort()
            }
        }

        /** PCM de 16 bits con las pistas intercaladas (así lo da LiveKit) a una sola pista. No mueve el búfer. */
        fun aUnaPista(datos: ByteBuffer, canales: Int): ShortArray {
            val pcm = datos.duplicate().order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
            val pistas = canales.coerceAtLeast(1)
            return ShortArray(pcm.remaining() / pistas) { i ->
                var total = 0
                for (c in 0 until pistas) total += pcm.get(i * pistas + c)
                (total / pistas).toShort()
            }
        }
    }
}
