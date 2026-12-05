package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Done
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ChatReceiptDto

/**
 * Las palomitas de un mensaje PROPIO, como las de WhatsApp: una = enviado (nadie lo tiene), dos = entregado (alguien ya lo tiene) y dos en
 * azul claro = leído por todos los destinatarios. La cuenta la hace la API (`chat-receipt.ts`); aquí solo se lee su `state`.
 * Sin Android: `ChatReciboRulesTest`.
 */
object ChatReciboRules {
    enum class Estado { ENVIADO, ENTREGADO, LEIDO }

    /** Sin recibo (recién enviado, API anterior o estado desconocido) cuenta como enviado: nunca se inventa un «leído». */
    fun estado(r: ChatReceiptDto?): Estado = when (r?.state?.trim()?.lowercase()) {
        "read" -> Estado.LEIDO
        "delivered" -> Estado.ENTREGADO
        else -> Estado.ENVIADO
    }

    fun texto(e: Estado): String = when (e) {
        Estado.ENVIADO -> "Enviado"
        Estado.ENTREGADO -> "Entregado"
        Estado.LEIDO -> "Leído"
    }

    /**
     * Lo que lee el lector de pantalla: «Enviado», «Entregado» o «Leído»; en grupos con varios destinatarios, cuántos lo vieron
     * («Entregado, visto por 2 de 5»).
     */
    fun descripcion(r: ChatReceiptDto?): String {
        val e = estado(r)
        val destinatarios = r?.recipientCount ?: 0
        val vistos = r?.readCount ?: 0
        return if (e == Estado.ENTREGADO && destinatarios > 1 && vistos > 0) "${texto(e)}, visto por $vistos de $destinatarios" else texto(e)
    }

    /** El azul de «leído» sobre el verde de la burbuja propia: claro, ≥ 3:1 contra el verde de marca (WCAG 1.4.11). */
    val AZUL_LEIDO: Color = Color(0xFFBFE6FF)
}

/** Una palomita (enviado) o dos (entregado, leído) de 16 dp, en blanco o en azul claro, con su estado para TalkBack. */
@Composable
fun ChatPalomitas(receipt: ChatReceiptDto?, modifier: Modifier = Modifier, enBurbujaPropia: Boolean = true) {
    val e = ChatReciboRules.estado(receipt)
    val tinta = when {
        !enBurbujaPropia -> Color.Unspecified
        e == ChatReciboRules.Estado.LEIDO -> ChatReciboRules.AZUL_LEIDO
        else -> Color.White
    }
    Icon(
        imageVector = if (e == ChatReciboRules.Estado.ENVIADO) Icons.Filled.Done else Icons.Filled.DoneAll,
        contentDescription = null,
        tint = tinta,
        modifier = modifier.size(16.dp).semantics { contentDescription = ChatReciboRules.descripcion(receipt) },
    )
}
