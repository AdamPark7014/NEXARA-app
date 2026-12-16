package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatMensajeAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.ChatRespuestaAsistenteDto

/**
 * Cómo está el asistente, para que se le note en su presencia (`EstadoPresencia` de la web):
 *  - `REPOSO`: respira despacio.
 *  - `ATENTO`: la persona está escribiendo; se acerca un poco.
 *  - `PENSANDO`: busca la respuesta; una luz le da la vuelta.
 *  - `HABLANDO`: acaba de contestar; suelta dos ondas.
 */
enum class EstadoPresencia { REPOSO, ATENTO, PENSANDO, HABLANDO }

/** Un renglón de la conversación privada con el asistente: lo que la persona preguntó o lo que él contestó. */
data class TurnoPrivado(
    /** Estable en pantalla: `g-<id>` para lo guardado, `l-<n>` para lo de esta sesión. */
    val clave: String,
    /** Id en la conversación guardada; `null` en lo que aún no se guardó (o no se pudo). */
    val id: Long?,
    /** Lo escribió la persona (si no, el asistente). */
    val mio: Boolean,
    val texto: String,
    val createdAt: String,
    val fuente: String? = null,
    /** Se preguntó arrobando al asistente en este canal y se contestó en privado. */
    val canalId: Long? = null,
    /** Lo que solo trae una respuesta recién dada: propuestas, a quién preguntarle, sugerencias. */
    val vivo: ChatRespuestaAsistenteDto? = null,
    /** Pregunta que no se pudo contestar: se queda a la vista con su error y «Reintentar». */
    val error: String? = null,
)

/**
 * La conversación privada con el Asistente NEXARA, sin pantalla: cómo cambia la lista de renglones con cada cosa que
 * pasa. Es la misma lógica de `apps/web/components/chat/AsistenteChat.tsx`, para que el teléfono y la web cuenten lo
 * mismo. La API (`chat/asistente/conversacion`) guarda y decide; aquí solo se acomoda lo que se ve.
 */
object AsistenteConversacion {

    private fun deGuardado(m: ChatMensajeAsistenteDto) = TurnoPrivado(
        clave = "g-${m.id}",
        id = m.id,
        mio = m.rol != "asistente",
        texto = m.texto,
        createdAt = m.createdAt,
        fuente = m.fuente,
        canalId = m.canalId,
    )

    /** Lo que estaba guardado, del más viejo al más nuevo (así lo manda la API). */
    fun deGuardados(mensajes: List<ChatMensajeAsistenteDto>): List<TurnoPrivado> = mensajes.map(::deGuardado)

    /** «Ver mensajes anteriores»: lo más viejo va arriba; lo que ya estaba no se repite. */
    fun conAnteriores(actuales: List<TurnoPrivado>, viejos: List<ChatMensajeAsistenteDto>): List<TurnoPrivado> {
        val ya = actuales.map { it.clave }.toSet()
        return viejos.map(::deGuardado).filter { it.clave !in ya } + actuales
    }

    /** Id del renglón guardado más viejo que hay en pantalla: desde ahí se piden los anteriores. */
    fun masViejoGuardado(turnos: List<TurnoPrivado>): Long? = turnos.firstOrNull { it.id != null }?.id

    /** La pregunta se ve en cuanto se manda, antes de que el asistente conteste. */
    fun conPregunta(turnos: List<TurnoPrivado>, clave: String, texto: String, ahora: String): List<TurnoPrivado> =
        turnos + TurnoPrivado(clave = clave, id = null, mio = true, texto = texto.trim(), createdAt = ahora)

    /** «Reintentar»: la misma pregunta vuelve a salir, sin su error y sin repetirse en pantalla. */
    fun sinError(turnos: List<TurnoPrivado>, clave: String): List<TurnoPrivado> =
        turnos.map { if (it.clave == clave) it.copy(error = null) else it }

    /** Llegó la respuesta. Solo la más reciente conserva sus sugerencias: las de antes ya no vienen al caso. */
    fun conRespuesta(turnos: List<TurnoPrivado>, clave: String, r: ChatRespuestaAsistenteDto, ahora: String): List<TurnoPrivado> =
        turnos.map { t -> if (t.vivo != null) t.copy(vivo = t.vivo.copy(sugerencias = emptyList())) else t } +
            TurnoPrivado(clave = clave, id = r.id, mio = false, texto = r.texto, createdAt = ahora, fuente = r.fuente, vivo = r)

    /** La pregunta no se pudo contestar: se queda donde está, con el porqué. */
    fun conError(turnos: List<TurnoPrivado>, clave: String, error: String): List<TurnoPrivado> =
        turnos.map { if (it.clave == clave) it.copy(error = error) else it }

    fun presencia(esperando: Boolean, hablo: Boolean, escribiendo: Boolean): EstadoPresencia = when {
        esperando -> EstadoPresencia.PENSANDO
        hablo -> EstadoPresencia.HABLANDO
        escribiendo -> EstadoPresencia.ATENTO
        else -> EstadoPresencia.REPOSO
    }

    /** Clave del último renglón del asistente: el único que lleva su presencia al lado. */
    fun ultimoDelAsistente(turnos: List<TurnoPrivado>): String? = turnos.lastOrNull { !it.mio }?.clave

    /**
     * Al volver a abrir el chat manda lo guardado (ahí ya está lo que se preguntó arrobándolo en un canal). Lo que se
     * contestó en esta sesión conserva sus propuestas y sugerencias, que la conversación guardada no trae.
     */
    fun alRecargar(actuales: List<TurnoPrivado>, guardados: List<ChatMensajeAsistenteDto>): List<TurnoPrivado> {
        val vivos = actuales.filter { it.id != null && it.vivo != null }.associateBy { it.id }
        return guardados.map { m ->
            val turno = deGuardado(m)
            vivos[turno.id]?.let { turno.copy(vivo = it.vivo) } ?: turno
        }
    }

    /** Una respuesta vacía no es respuesta: se trata como que el asistente no contestó. */
    fun sirve(r: ChatRespuestaAsistenteDto?): Boolean = r != null && r.texto.isNotBlank()

    /**
     * Una fila de la pantalla: el separador de un día (`dia` es su clave y `fecha` la del primer renglón de ese día,
     * para escribir «Hoy», «Ayer» o la fecha) o un renglón de la conversación (`turno`).
     */
    class Fila(val dia: String?, val fecha: String?, val turno: TurnoPrivado?)

    /** La conversación con un separador al empezar cada día. `diaDe` saca la clave del día de una fecha ISO. */
    fun conDias(turnos: List<TurnoPrivado>, diaDe: (String) -> String): List<Fila> {
        val filas = mutableListOf<Fila>()
        var ultimo: String? = null
        for (turno in turnos) {
            val dia = diaDe(turno.createdAt)
            if (dia != ultimo) {
                filas += Fila(dia, turno.createdAt, null)
                ultimo = dia
            }
            filas += Fila(null, null, turno)
        }
        return filas
    }
}
