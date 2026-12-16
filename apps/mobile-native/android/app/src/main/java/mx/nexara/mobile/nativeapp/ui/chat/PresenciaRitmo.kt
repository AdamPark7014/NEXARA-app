package mx.nexara.mobile.nativeapp.ui.chat

import kotlin.math.PI
import kotlin.math.cos

/**
 * El ritmo de la presencia del Asistente NEXARA, sin pantalla: cuánto respira, cuánto giran sus luces y cuándo late
 * el emblema, a partir del tiempo en segundos. Son los tiempos y tamaños de la web
 * (`apps/web/components/asistente/presencia.module.css`), para que el orbe se mueva igual en el teléfono. Lo dibuja
 * [PresenciaAsistente]; iOS lleva lo mismo en `UI/Chat/PresenciaRitmo.swift`.
 *
 * `t` es el tiempo desde que el orbe apareció y `tEstado` el tiempo desde que cambió de estado.
 */
internal object PresenciaRitmo {

    /** Onda que suelta al hablar: cuánto se abre respecto de la esfera y qué tan visible está. */
    class Onda(val escala: Float, val opacidad: Float)

    private const val LATIDO = 0.09f
    private const val LATIDO_AL_HABLAR_S = 0.55f
    private const val LATIDOS_AL_HABLAR = 4
    private const val ONDA_S = 1.1f
    private const val ONDAS = 2

    /** Va de 0 a 1 y regresa a 0 en un periodo, suave en los dos extremos. */
    private fun vaiven(t: Float, periodo: Float): Float =
        (0.5 - 0.5 * cos(2.0 * PI * (t / periodo))).toFloat()

    private fun vuelta(t: Float, segundosPorVuelta: Float): Float = (t / segundosPorVuelta * 360f) % 360f

    /** Segundos de una respiración completa: tranquila en reposo, más viva cuando atiende y cuando piensa. */
    fun periodoRespiro(estado: EstadoPresencia): Float = when (estado) {
        EstadoPresencia.PENSANDO -> 2f
        EstadoPresencia.ATENTO -> 3.2f
        EstadoPresencia.REPOSO, EstadoPresencia.HABLANDO -> 4.8f
    }

    /** 0 = sin aire, 1 = lleno. */
    fun respiro(estado: EstadoPresencia, t: Float): Float = vaiven(t, periodoRespiro(estado))

    fun escalaEsfera(respiro: Float): Float = 1f + 0.06f * respiro

    fun escalaHalo(respiro: Float): Float = 1f + 0.22f * respiro

    fun opacidadHalo(respiro: Float): Float = 0.42f + 0.36f * respiro

    /** Grados de la rueda de color del borde: una vuelta cada 16 s. */
    fun giroBorde(t: Float): Float = vuelta(t, 16f)

    /** La segunda luz del borde gira al revés, una vuelta cada 11 s. */
    fun giroBordeContrario(t: Float): Float = -vuelta(t, 11f)

    /** La luz blanca de «pensando»: una vuelta cada segundo y medio. */
    fun giroLuz(tEstado: Float): Float = vuelta(tEstado, 1.5f)

    fun escalaEmblema(estado: EstadoPresencia, tEstado: Float): Float = when (estado) {
        EstadoPresencia.REPOSO -> 1f
        EstadoPresencia.ATENTO -> 1.06f
        EstadoPresencia.PENSANDO -> 1f + LATIDO * vaiven(tEstado, 1f)
        EstadoPresencia.HABLANDO ->
            if (tEstado >= LATIDO_AL_HABLAR_S * LATIDOS_AL_HABLAR) 1f else 1f + LATIDO * vaiven(tEstado, LATIDO_AL_HABLAR_S)
    }

    /** Solo al hablar, y solo dos ondas: después el orbe vuelve a respirar tranquilo. */
    fun onda(estado: EstadoPresencia, tEstado: Float): Onda? {
        if (estado != EstadoPresencia.HABLANDO || tEstado < 0f || tEstado >= ONDA_S * ONDAS) return null
        val avance = (tEstado % ONDA_S) / ONDA_S
        return Onda(escala = 1f + 0.9f * avance, opacidad = 0.55f * (1f - avance))
    }
}
