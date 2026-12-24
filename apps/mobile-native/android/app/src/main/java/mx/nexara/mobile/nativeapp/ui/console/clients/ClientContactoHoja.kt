package mx.nexara.mobile.nativeapp.ui.console.clients

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ClientDto
import mx.nexara.mobile.nativeapp.data.api.UpdateClientContactBody
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * «Editar contacto» en la ficha del cliente: teléfono, correo y dirección fiscal. Con [conFiscales] (quien edita el padrón) es «Editar datos» y
 * lleva también nombre, razón social, RFC, régimen y código postal, que hacen falta para facturar. Solo viaja
 * lo que cambió ([ClientContactoRules.cambios]); «Guardar» se enciende cuando hay algo distinto y todo es válido. Vaciar un campo lo borra.
 * El «no» del servidor (cliente de otra cartera, sin permiso) se pinta aquí mismo, debajo de los campos.
 */
@Composable
internal fun HojaEditarContacto(
    client: ClientDto,
    conFiscales: Boolean,
    guardando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onGuardar: (UpdateClientContactBody) -> Unit,
) {
    var telefono by rememberSaveable(client.id) { mutableStateOf(client.billingPhone.orEmpty()) }
    var correo by rememberSaveable(client.id) { mutableStateOf(client.billingEmail.orEmpty()) }
    var direccion by rememberSaveable(client.id) { mutableStateOf(client.fiscalAddress.orEmpty()) }

    val antes = remember(client.id) { DatosFiscalesRules.de(client) }
    var nombre by rememberSaveable(client.id) { mutableStateOf(antes.nombre) }
    var razonSocial by rememberSaveable(client.id) { mutableStateOf(antes.razonSocial) }
    var rfc by rememberSaveable(client.id) { mutableStateOf(antes.rfc) }
    var codigoPostal by rememberSaveable(client.id) { mutableStateOf(antes.codigoPostal) }
    var regimen by rememberSaveable(client.id) { mutableStateOf(antes.regimen) }

    val fiscales = DatosFiscales(nombre, razonSocial, rfc, codigoPostal, regimen)
    val cambios = ClientContactoRules.cambios(client, telefono, correo, direccion, fiscales.takeIf { conFiscales })

    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        titulo = if (conFiscales) ClientContactoRules.ETIQUETA_COMPLETA else ClientContactoRules.ETIQUETA,
        subtitulo = client.name?.takeIf { it.isNotBlank() },
        abrirCompleta = true,
        etiquetaAccion = "Guardar",
        onAccion = { cambios?.let(onGuardar) },
        accionHabilitada = cambios != null && !guardando,
        accionCargando = guardando,
        etiquetaCancelar = "Cancelar",
    ) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            if (conFiscales) {
                NxFormTextField(
                    value = nombre,
                    onValueChange = { nombre = it.take(DatosFiscalesRules.NOMBRE_MAX) },
                    label = "Nombre del cliente",
                    error = DatosFiscalesRules.errorDeNombre(client, fiscales),
                )
                NxFormTextField(
                    value = razonSocial,
                    onValueChange = { razonSocial = it.take(DatosFiscalesRules.NOMBRE_MAX) },
                    label = "Razón social",
                )
                NxFormTextField(
                    value = rfc,
                    onValueChange = { rfc = DatosFiscalesRules.normalizarRfc(it).take(DatosFiscalesRules.RFC_MAX) },
                    label = "RFC",
                    error = DatosFiscalesRules.errorDeRfc(client, fiscales),
                )
                PickerField(
                    label = "Régimen fiscal",
                    value = DatosFiscalesRules.etiqueta(regimen),
                    placeholder = "Elige el régimen",
                    options = DatosFiscalesRules.regimenesPara(rfc),
                    optionText = { DatosFiscalesRules.etiqueta(it).orEmpty() },
                    onPick = { regimen = it.orEmpty() },
                )
                NxFormTextField(
                    value = codigoPostal,
                    onValueChange = { t -> codigoPostal = t.filter(Char::isDigit).take(5) },
                    label = "Código postal fiscal",
                    error = DatosFiscalesRules.errorDeCodigoPostal(client, fiscales),
                    keyboardType = KeyboardType.Number,
                )
            }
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
            if (conFiscales) {
                DatosFiscalesRules.faltaParaFacturar(fiscales)?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }
            if (error != null) NxAvisoDeAccion(error)
        }
    }
}
