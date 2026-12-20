package mx.nexara.mobile.nativeapp.ui.console.clients

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ClientDto
import mx.nexara.mobile.nativeapp.data.api.UpdateClientContactBody
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * «Editar contacto» en la ficha del cliente (tanda 2 de «funciones que faltan», 20-12-2026): teléfono, correo y dirección fiscal. Solo viaja
 * lo que cambió ([ClientContactoRules.cambios]); «Guardar» se enciende cuando hay algo distinto y todo es válido. Vaciar un campo lo borra.
 * El «no» del servidor (cliente de otra cartera, sin permiso) se pinta aquí mismo, debajo de los campos.
 */
@Composable
internal fun HojaEditarContacto(
    client: ClientDto,
    guardando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onGuardar: (UpdateClientContactBody) -> Unit,
) {
    var telefono by rememberSaveable(client.id) { mutableStateOf(client.billingPhone.orEmpty()) }
    var correo by rememberSaveable(client.id) { mutableStateOf(client.billingEmail.orEmpty()) }
    var direccion by rememberSaveable(client.id) { mutableStateOf(client.fiscalAddress.orEmpty()) }

    val cambios = ClientContactoRules.cambios(client, telefono, correo, direccion)

    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        titulo = ClientContactoRules.ETIQUETA,
        subtitulo = client.name?.takeIf { it.isNotBlank() },
        abrirCompleta = true,
        etiquetaAccion = "Guardar",
        onAccion = { cambios?.let(onGuardar) },
        accionHabilitada = cambios != null && !guardando,
        accionCargando = guardando,
        etiquetaCancelar = "Cancelar",
    ) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            NxFormTextField(
                value = telefono,
                onValueChange = { telefono = it.take(ClientContactoRules.TELEFONO_MAX) },
                label = "Teléfono",
                error = ClientContactoRules.errorDeTelefono(telefono),
                keyboardType = KeyboardType.Phone,
            )
            NxFormTextField(
                value = correo,
                onValueChange = { correo = it.take(ClientContactoRules.CORREO_MAX) },
                label = "Correo",
                error = ClientContactoRules.errorDeCorreo(correo),
                keyboardType = KeyboardType.Email,
            )
            NxFormTextField(
                value = direccion,
                onValueChange = { direccion = it.take(ClientContactoRules.DIRECCION_MAX) },
                label = "Dirección fiscal",
                error = ClientContactoRules.errorDeDireccion(direccion),
                singleLine = false,
                minLines = 2,
                imeAction = ImeAction.Done,
            )
            if (error != null) NxAvisoDeAccion(error)
        }
    }
}
