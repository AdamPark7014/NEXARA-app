package mx.nexara.mobile.nativeapp.ui.console.historial

import java.util.UUID

/**
 * La `Idempotency-Key` de la nota que se está mandando.
 *
 * Contrato con el servidor: si la misma persona manda la misma clave para el mismo registro, el
 * servidor no guarda otra nota, contesta la que ya guardó. Por eso el mismo texto repetido (tras un
 * error del servidor, por ejemplo) lleva **la misma clave** que el primer envío; si la nota queda en
 * la cola sin conexión, la cola la guarda con ella y la manda igual en cada reenvío.
 *
 * Un texto distinto es otra nota: clave nueva. Cuando la nota ya salió (o la cola la tiene), se
 * [suelta]: la siguiente nota igual, escrita a propósito, no se confunde con esta.
 *
 * Pura (sin Android) para probarla en la JVM.
 *
 * @param nueva de dónde sale una clave nueva; en pruebas se reemplaza.
 */
class ClaveDeEnvio(private val nueva: () -> String = { UUID.randomUUID().toString() }) {

    private var actual: Pair<String, String>? = null

    /** La clave de este texto: la de antes si es el mismo, una nueva si no. */
    @Synchronized
    fun para(texto: String): String {
        actual?.takeIf { it.first == texto }?.let { return it.second }
        return nueva().also { actual = texto to it }
    }

    /** La nota salió o quedó en la cola (que ya guarda su clave): la siguiente es otra. */
    @Synchronized
    fun soltar() {
        actual = null
    }
}
