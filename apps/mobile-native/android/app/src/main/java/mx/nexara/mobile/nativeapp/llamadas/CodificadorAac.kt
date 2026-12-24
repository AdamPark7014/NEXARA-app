package mx.nexara.mobile.nativeapp.llamadas

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import java.io.ByteArrayOutputStream
import kotlin.math.min

/**
 * El audio mezclado de la llamada a AAC «ADTS» (16 kHz, una pista, 48 kbps), el mismo formato con el que Reuniones
 * graba las juntas y que el servidor ya transcribe: un minuto pesa unos 360 KB en vez de 1.9 MB.
 */
object CodificadorAac {
    private const val BITRATE = 48_000

    /** `null` si el teléfono no pudo codificar (sin códec libre): esa parte se pierde, la llamada no. */
    fun codificar(pcm: ShortArray): ByteArray? {
        if (pcm.isEmpty()) return null
        val formato = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, MezcladorLlamada.HZ, 1).apply {
            setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
            setInteger(MediaFormat.KEY_BIT_RATE, BITRATE)
        }
        val codec = runCatching { MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC) }.getOrNull() ?: return null
        return try {
            codec.configure(formato, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            vaciar(codec, pcm)
        } catch (e: IllegalStateException) {
            null
        } finally {
            runCatching { codec.stop() }
            codec.release()
        }
    }

    private fun vaciar(codec: MediaCodec, pcm: ShortArray): ByteArray? {
        val salida = ByteArrayOutputStream(pcm.size / 4)
        val info = MediaCodec.BufferInfo()
        var leidas = 0
        var entregado = false
        // Un códec que se traba no puede dejar colgada la subida: un minuto de voz se codifica en menos de un segundo.
        val limite = System.nanoTime() + LIMITE_NS
        while (System.nanoTime() < limite) {
            if (!entregado) {
                val i = codec.dequeueInputBuffer(ESPERA_US)
                if (i >= 0) {
                    val bufer = codec.getInputBuffer(i) ?: continue
                    bufer.clear()
                    val n = min(bufer.remaining() / 2, pcm.size - leidas)
                    bufer.order(java.nio.ByteOrder.nativeOrder()).asShortBuffer().put(pcm, leidas, n)
                    val us = leidas * 1_000_000L / MezcladorLlamada.HZ
                    leidas += n
                    entregado = leidas >= pcm.size
                    codec.queueInputBuffer(i, 0, n * 2, us, if (entregado) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
                }
            }
            val o = codec.dequeueOutputBuffer(info, ESPERA_US)
            if (o < 0) continue
            val datos = codec.getOutputBuffer(o)
            val esConfiguracion = info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
            if (datos != null && info.size > 0 && !esConfiguracion) {
                val frame = ByteArray(info.size)
                datos.position(info.offset)
                datos.get(frame)
                salida.write(encabezado(frame.size))
                salida.write(frame)
            }
            codec.releaseOutputBuffer(o, false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return salida.toByteArray()
        }
        return null
    }

    /** Los 7 bytes que lleva cada frame ADTS: AAC-LC, 16 kHz (índice 8), una pista, sin CRC. */
    fun encabezado(cuerpo: Int): ByteArray {
        val largo = cuerpo + 7
        val indiceHz = 8
        val canales = 1
        return byteArrayOf(
            0xFF.toByte(),
            0xF1.toByte(),
            ((1 shl 6) or (indiceHz shl 2) or (canales shr 2)).toByte(),
            (((canales and 3) shl 6) or (largo shr 11)).toByte(),
            ((largo shr 3) and 0xFF).toByte(),
            (((largo and 7) shl 5) or 0x1F).toByte(),
            0xFC.toByte(),
        )
    }

    private const val ESPERA_US = 10_000L
    private const val LIMITE_NS = 15_000_000_000L
}
