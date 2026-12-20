package mx.nexara.mobile.nativeapp.ui.console.util

import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules

/**
 * Los datos de contacto de una persona o un cliente se TOCAN (tanda 1 de «funciones que faltan», 20-12-2026): llamar,
 * WhatsApp, correo y mapa en vez de un texto que había que copiar a mano. Reglas puras, sin Android: qué acciones se ofrecen
 * según los datos que HAY (nunca un botón que no puede hacer nada) y el `Uri` de cada una. Reusa [OperativoRules.marcar] y
 * [OperativoRules.whatsapp], el helper que ya usan Operativo y Ventas, para que un teléfono se lea igual en todas las pantallas.
 * Prueba: `ContactoRulesTest`. Espejo iOS: `ContactoRules.swift`.
 */
object ContactoRules {
    enum class Tipo(val etiqueta: String, val accionIntent: String) {
        LLAMAR("Llamar", "android.intent.action.DIAL"),
        WHATSAPP("WhatsApp", "android.intent.action.VIEW"),
        CORREO("Correo", "android.intent.action.SENDTO"),
        MAPA("Mapa", "android.intent.action.VIEW"),
    }

    /** Lo que se abre al tocar: [uri] ya armado y [tipo] para el ícono y la acción de Android. */
    data class Accion(val tipo: Tipo, val uri: String)

    private val CORREO_VALIDO = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$")

    /** `mailto:` si el texto parece un correo (algo@dominio.xx); null si no (una nota, «sin correo», vacío). */
    fun correo(valor: String?): String? {
        val t = valor?.trim().orEmpty()
        return if (CORREO_VALIDO.matches(t)) "mailto:$t" else null
    }

    private fun consultaGeo(texto: String): String = "geo:0,0?q=" + java.net.URLEncoder.encode(texto, "UTF-8").replace("+", "%20")

    /** Una dirección con al menos 5 letras o números se busca en el mapa; «—» o «N/A» no. */
    fun mapa(direccion: String?): String? {
        val t = direccion?.trim().orEmpty()
        if (t.count { it.isLetterOrDigit() } < 5) return null
        return consultaGeo(t)
    }

    /**
     * «Cómo llegar» a una actividad: las coordenadas de su sucursal si las hay; si no, su dirección; si no, el nombre del lugar (cliente o
     * proyecto, como la tarjeta de Inicio). null si no hay nada que buscar.
     */
    fun comoLlegar(lat: Double?, lng: Double?, direccion: String?, lugar: String?): String? {
        if (lat != null && lng != null && !lat.isNaN() && !lng.isNaN()) return "geo:0,0?q=$lat,$lng"
        mapa(direccion)?.let { return it }
        val nombre = lugar?.trim().orEmpty()
        return if (nombre.count { it.isLetterOrDigit() } >= 3) consultaGeo(nombre) else null
    }

    /** Las acciones que caben con lo que hay, en el orden de uso: llamar, WhatsApp, correo, mapa. Sin datos, lista vacía. */
    fun acciones(telefono: String?, correo: String?, direccion: String?): List<Accion> = buildList {
        OperativoRules.marcar(telefono)?.let { add(Accion(Tipo.LLAMAR, it)) }
        OperativoRules.whatsapp(telefono)?.let { add(Accion(Tipo.WHATSAPP, it)) }
        correo(correo)?.let { add(Accion(Tipo.CORREO, it)) }
        mapa(direccion)?.let { add(Accion(Tipo.MAPA, it)) }
    }

    /** Solo las de «cómo llegar» y «llamar» (la actividad no necesita WhatsApp ni correo en la tarjeta). */
    fun llegarYLlamar(telefono: String?, direccion: String?): List<Accion> =
        acciones(telefono, null, direccion).filter { it.tipo == Tipo.LLAMAR || it.tipo == Tipo.MAPA }

    /** «Cómo llegar» se rotula así en la actividad (en la ficha del cliente se llama «Mapa»). */
    fun etiqueta(a: Accion, comoLlegar: Boolean = false): String =
        if (comoLlegar && a.tipo == Tipo.MAPA) "Cómo llegar" else a.tipo.etiqueta

    /** Lo que se ofrece en la fila de una persona: [escribir] (su mensaje directo en Chat) y [llamar] (`tel:`, si hay teléfono). */
    data class AccionesPersona(val escribir: Boolean, val llamar: String?) {
        val hay: Boolean get() = escribir || llamar != null
    }

    /**
     * Las acciones de la fila de una persona. «Escribir» solo con Chat en la cuenta ([hayChat]) y nunca a uno mismo; «Llamar» solo con un
     * teléfono que sirva ([OperativoRules.marcar]). Con ninguna, la fila no pinta nada.
     */
    fun persona(personaId: Long?, yoId: Long?, telefono: String?, hayChat: Boolean): AccionesPersona = AccionesPersona(
        escribir = hayChat && personaId != null && personaId > 0L && personaId != yoId,
        llamar = llamarA(personaId, yoId, telefono),
    )

    /** El `tel:` de la persona, o `null`: sin teléfono que sirva, o siendo uno mismo (nadie se llama a sí mismo). */
    fun llamarA(personaId: Long?, yoId: Long?, telefono: String?): String? =
        OperativoRules.marcar(telefono)?.takeUnless { personaId != null && personaId == yoId }

    /** Primer nombre para saludar: «Ana María Pérez» → «Ana»; sin nombre, null. */
    fun primerNombre(nombre: String?): String? = nombre?.trim()?.substringBefore(' ')?.takeIf { it.isNotBlank() }

    /** El borrador que queda escrito al preguntarle a quien no ha checado entrada: se puede cambiar antes de enviar, no sale solo. */
    fun borradorSinEntrada(nombre: String?): String =
        "Hola${primerNombre(nombre)?.let { " $it" }.orEmpty()}, hoy no veo tu entrada registrada. ¿Todo bien?"

    /** El texto que vale la pena copiar (RFC, folio, teléfono): sin espacios en los extremos; null si no hay nada. */
    fun copiable(valor: String?): String? = valor?.trim()?.takeIf { it.isNotEmpty() && it != "—" }
}
