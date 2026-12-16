package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.MesaHiloDto
import mx.nexara.mobile.nativeapp.data.api.MesaMensajeDto
import mx.nexara.mobile.nativeapp.data.api.MesaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.MesaPersonalDto

/**
 * Mesa de clientes dentro del Chat (Adam, 16-12-2026; paridad con la web `lib/mesa-clientes.ts` +
 * `components/chat/MesaClientes.tsx` y con iOS `UI/Chat/ChatMesa.swift`).
 *
 * Cada prospecto que deja sus datos en el asistente del sitio abre un hilo en el canal «Prospectos». El hilo es la
 * conversación interna de quien lo atiende: lo ven gerencia y quien gerencia agregue. Al prospecto se le contesta por
 * WhatsApp, con un toque. La API (`chat/mesa-clientes`) decide quién ve cada hilo y rechaza cualquier mensaje suelto
 * en el canal; aquí solo van las reglas de lo que se pinta. La pantalla está en `ChatMesaViews.kt`.
 */
object ChatMesa {
    /** Slug del canal: uno por empresa. */
    const val SLUG = "mesa-clientes"

    const val VACIO_TITULO = "Aún no hay prospectos"
    const val VACIO_TEXTO = "Cuando alguien deje sus datos en el asistente del sitio, aquí se abre su hilo con lo que preguntó."
    const val PLACEHOLDER_NOTA = "Escribe una nota para el equipo"
    const val QUIEN_VE = "Quién ve este hilo"
    const val AYUDA_AGREGAR =
        "Entra al chat de prospectos y ve solo este hilo. En el CRM el prospecto queda a su nombre si no tenía a nadie."
    const val SOLO_GERENCIA = "Gerencia decide quién entra a cada hilo. Si hace falta alguien más, pídeselo por aquí mismo."

    fun esMesa(slug: String?): Boolean = slug == SLUG

    /** Quién atiende, en palabras, y si ya hay alguien (sin nadie, la fila lo marca). */
    data class Atiende(val texto: String, val asignado: Boolean)

    fun dePila(nombre: String?): String =
        nombre.orEmpty().trim().split(Regex("\\s+")).firstOrNull { it.isNotBlank() } ?: "Alguien"

    /** Gerencia está en todos los hilos: no cuenta como quien atiende. */
    fun quienAtiende(personas: List<MesaPersonaDto>): Atiende {
        val atienden = personas.filterNot { it.gerencia }.map { dePila(it.nombre) }
        return when (atienden.size) {
            0 -> Atiende("Sin asignar", false)
            1 -> Atiende("Atiende ${atienden[0]}", true)
            2 -> Atiende("Atienden ${atienden[0]} y ${atienden[1]}", true)
            else -> Atiende("Atienden ${atienden[0]} y ${atienden.size - 1} más", true)
        }
    }

    /** El dato de contacto que se enseña: el teléfono (ya viene legible), si no el correo, si no se dice que falta. */
    fun contacto(h: MesaHiloDto): String =
        h.telefono?.trim()?.takeIf { it.isNotEmpty() }
            ?: h.correo?.trim()?.takeIf { it.isNotEmpty() }
            ?: "Sin datos de contacto"

    fun iniciales(nombre: String?): String {
        val partes = nombre.orEmpty().trim().split(Regex("\\s+")).filter { it.isNotBlank() }
        if (partes.isEmpty()) return "?"
        return partes.take(2).joinToString("") { it.take(1).uppercase() }
    }

    /** Lo último del hilo, en una línea para la fila de la lista. */
    fun resumenDeUltimo(h: MesaHiloDto): String {
        val u = h.ultimo ?: return "Sin notas todavía"
        val linea = u.texto.split("\n").first().trim()
        if (u.de != null && u.de != ChatAsistente.NOMBRE) return "${dePila(u.de)}: $linea"
        // La ficha del asistente repite el nombre que la fila ya trae: se queda en de dónde llegó.
        if (linea.startsWith("Prospecto nuevo desde el sitio")) return "Nuevo, llegó del sitio"
        if (linea.endsWith("volvió a escribir desde el sitio.")) return "Volvió a escribir desde el sitio"
        return linea
    }

    /** Sobre la caja de la nota: el prospecto no lee el hilo; se le contesta por fuera. */
    fun avisoInterno(h: MesaHiloDto): String {
        val como = when {
            !h.whatsapp.isNullOrBlank() -> "Contéstale por WhatsApp y anota aquí en qué quedaron."
            !h.correo.isNullOrBlank() -> "Contéstale por correo y anota aquí en qué quedaron."
            else -> "Anota aquí lo que se vaya sabiendo."
        }
        return "${dePila(h.nombre)} no lee este hilo. $como"
    }

    /** A quién puede agregar gerencia: el personal que todavía no está en el hilo. */
    fun porAgregar(personal: List<MesaPersonalDto>, h: MesaHiloDto): List<MesaPersonalDto> {
        val dentro = h.personas.map { it.id }.toSet()
        return personal.filter { it.id !in dentro }
    }

    /** Solo quien lleva la mesa saca gente de un hilo, y a gerencia no se le saca. */
    fun sePuedeQuitar(lleva: Boolean, persona: MesaPersonaDto): Boolean = lleva && !persona.gerencia

    /**
     * El hilo abierto, buscado en la lista más reciente: así un prospecto nuevo que llega no cambia el hilo que se está
     * leyendo, y si a la persona la sacaron del hilo, deja de verlo.
     */
    fun hiloVigente(hilos: List<MesaHiloDto>, elegido: Long?): MesaHiloDto? =
        if (elegido == null) null else hilos.firstOrNull { it.leadId == elegido }

    /**
     * Una fila del hilo: el separador de un día (`dia` es su clave y `fecha` la de su primera nota, para escribir
     * «Hoy», «Ayer» o la fecha) o una nota.
     */
    class Fila(val dia: String?, val fecha: String?, val nota: MesaMensajeDto?)

    /** Las notas con un separador al empezar cada día. `diaDe` saca la clave del día de una fecha ISO. */
    fun conDias(notas: List<MesaMensajeDto>, diaDe: (String) -> String): List<Fila> {
        val filas = mutableListOf<Fila>()
        var ultimo: String? = null
        for (nota in notas) {
            val dia = diaDe(nota.cuando)
            if (dia != ultimo) {
                filas += Fila(dia, nota.cuando, null)
                ultimo = dia
            }
            filas += Fila(null, null, nota)
        }
        return filas
    }

    /** La ficha la deja el asistente (a nombre de alguien de gerencia): nunca cuenta como nota propia. */
    fun esMia(nota: MesaMensajeDto, yoId: Long): Boolean = !nota.asistente && nota.autor.id != null && nota.autor.id == yoId

    /** La nota recién guardada entra al final; si el refresco ya la había traído, no se repite. */
    fun trasGuardar(notas: List<MesaMensajeDto>?, nueva: MesaMensajeDto): List<MesaMensajeDto> {
        val actuales = notas.orEmpty()
        return if (actuales.any { it.id == nueva.id }) actuales else actuales + nueva
    }

    fun tituloQuitar(p: MesaPersonaDto): String = "¿Quitar a ${p.nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "esta persona"} del hilo?"

    fun textoQuitar(p: MesaPersonaDto): String = "${dePila(p.nombre)} dejará de ver este hilo. Lo que ya escribió se queda."

    fun yaVe(nombre: String?): String = "${dePila(nombre)} ya ve este hilo."

    fun yaNoVe(nombre: String?): String = "${dePila(nombre)} ya no ve este hilo."

    /** Una persona en la lista de «Agregar a alguien»: nombre y puesto. */
    fun renglonDePersonal(p: MesaPersonalDto): String {
        val nombre = p.nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Persona ${p.id}"
        val puesto = p.puesto?.trim()?.takeIf { it.isNotEmpty() }
        return if (puesto != null) "$nombre · $puesto" else nombre
    }
}
