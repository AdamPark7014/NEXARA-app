package mx.nexara.mobile.nativeapp.ui.console.perfil

import android.content.Context
import android.content.Intent
import android.net.Uri
import mx.nexara.mobile.nativeapp.access.OrgEmails

/** Los destinos de «Ayuda y soporte» y «Eliminar mi cuenta»: los mismos de la web y de iOS, no inventados para esta pantalla. */
object PerfilSoporte {
    /** El buzón de soporte que la app ya usa (`OrgEmails.CAROLINA`). No hay un WhatsApp de soporte en la app: no se ofrece uno. */
    const val CORREO = OrgEmails.CAROLINA

    /** Misma página que abre iOS (`NxAppMeta.eliminarCuentaURL`): la baja se pide desde la app y se gestiona en la web. */
    const val ELIMINAR_CUENTA_URL = "https://nexara.com.mx/legal/eliminar-cuenta"

    const val ASUNTO = "Ayuda con la app de NEXARA"

    /**
     * Abre la app de correo con el mensaje a soporte ya armado (asunto y datos del teléfono, sin contraseñas ni tokens).
     * `false` si el teléfono no tiene app de correo: quien llama copia la dirección y lo dice.
     */
    fun abrirCorreo(context: Context, cuerpo: String): Boolean {
        val intent = Intent(Intent.ACTION_SENDTO).apply {
            data = Uri.parse("mailto:")
            putExtra(Intent.EXTRA_EMAIL, arrayOf(CORREO))
            putExtra(Intent.EXTRA_SUBJECT, ASUNTO)
            putExtra(Intent.EXTRA_TEXT, "\n\n—\n$cuerpo")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching { context.startActivity(intent) }.isSuccess
    }
}
