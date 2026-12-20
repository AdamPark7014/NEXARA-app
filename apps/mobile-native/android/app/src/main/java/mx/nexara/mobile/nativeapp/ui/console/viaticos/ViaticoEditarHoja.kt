package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * «Editar» de MI viático mientras nadie lo ha revisado (tanda 2 de «funciones que faltan», 20-12-2026): categoría, en qué se gasta y
 * cuánto. Solo viaja lo que cambió ([ViaticoPropioRules.cambios]); «Guardar» se enciende cuando hay algo distinto y todo es válido. Si el
 * monto nuevo deja descuadrado el reparto, se avisa antes: guardar lo quita y se vuelve a repartir desde el detalle.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaEditarViatico(
    viatico: ViaticoDto,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onGuardar: (ViaticoCambios) -> Unit,
) {
    val categoriaInicial = remember(viatico.id) { viatico.categoria?.trim()?.uppercase().orEmpty() }
    var categoria by rememberSaveable(viatico.id) { mutableStateOf(categoriaInicial) }
    var motivo by rememberSaveable(viatico.id) { mutableStateOf(viatico.motivo.orEmpty()) }
    var monto by rememberSaveable(viatico.id) { mutableStateOf(ViaticoPropioRules.montoTexto(viatico)) }

    val cambios = ViaticoPropioRules.cambios(viatico, categoria, motivo, monto)
    val errorMotivo = ViaticoPropioRules.errorDeMotivo(motivo)
    val errorMonto = if (monto.isBlank()) null else ViaticoPropioRules.errorDeMonto(monto)
    val centavosNuevos = Dinero.parsearCentavos(monto)?.takeIf { it > 0L }
    val avisoReparto = ViaticoPropioRules.avisoDeReparto(viatico, centavosNuevos)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Editar viático",
        subtitulo = "Se puede corregir mientras nadie lo haya revisado.",
        abrirCompleta = true,
        etiquetaAccion = "Guardar cambios",
        onAccion = { cambios?.let(onGuardar) },
        accionHabilitada = cambios != null && !enviando,
        accionCargando = enviando,
        etiquetaCancelar = SolicitudPropiaRules.CONSERVAR,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            CampoImporte(
                valor = monto,
                onValorChange = { monto = it },
                label = "¿Cuánto?",
                error = errorMonto,
                enabled = !enviando,
                imeAction = ImeAction.Next,
            )
            if (avisoReparto != null) {
                Text(avisoReparto, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
            }

            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it.take(ViaticoPropioRules.MOTIVO_MAX) },
                label = "Concepto",
                error = if (motivo.isEmpty()) null else errorMotivo,
                singleLine = false,
                minLines = 2,
                imeAction = ImeAction.Done,
            )

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSectionHeader(title = "¿En qué?")
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    CATEGORIAS_VIATICO.forEach { (clave, etiqueta) ->
                        NxFilterChip(
                            selected = categoria == clave,
                            onClick = { categoria = clave },
                            enabled = !enviando,
                            label = { Text(etiqueta) },
                            modifier = Modifier.heightIn(min = AlturaToque),
                        )
                    }
                }
            }

            if (error != null) NxAvisoDeAccion(error)
        }
    }
}
