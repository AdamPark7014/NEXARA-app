package mx.nexara.mobile.nativeapp.ui.console.gastos

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.GastoDto
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.AlturaToque
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDenseSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi

/**
 * «Editar» de MI gasto mientras nadie lo ha revisado (tanda 2 de «funciones que faltan», 20-12-2026): cuánto, en qué, categoría, de
 * cuándo, si se repite y —si hace falta— otra foto del ticket. Solo viaja lo que cambió ([GastoPropioRules.cambios]); «Guardar» se
 * enciende cuando hay algo distinto y todo es válido. El «no» del servidor se pinta aquí mismo, debajo de los campos.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaEditarGasto(
    gasto: GastoDto,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onGuardar: (GastoCambios, GeoPhoto?) -> Unit,
) {
    val id = gasto.id ?: 0L
    var importe by rememberSaveable(id) { mutableStateOf(GastoPropioRules.importeTexto(gasto)) }
    var concepto by rememberSaveable(id) { mutableStateOf(GastosRules.conceptoTexto(gasto).takeUnless { it == "Gasto sin concepto" }.orEmpty()) }
    var categoria by rememberSaveable(id) { mutableStateOf(gasto.categoria?.trim().orEmpty()) }
    var recurrente by rememberSaveable(id) { mutableStateOf(gasto.esRecurrente == true) }
    // «Sin cambiar» = null: el día del gasto se queda como está hasta que se toca otro.
    var diaElegido by rememberSaveable(id) { mutableStateOf<String?>(null) }
    var foto by remember { mutableStateOf<GeoPhoto?>(null) }
    var camaraAbierta by remember { mutableStateOf(false) }

    val hoy = remember { NxReloj.hoy() }
    val dias = remember(hoy) { GastosRules.opcionesDeFecha(hoy) }
    val fechaActual = GastosRules.fechaDelGasto(gasto)
    val fechaElegida = diaElegido?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    val cambios = GastoPropioRules.cambios(
        original = gasto,
        concepto = concepto,
        importe = importe,
        categoria = categoria,
        esRecurrente = recurrente,
        fechaElegida = fechaElegida,
        fotoNueva = foto != null,
    )

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Editar gasto",
        subtitulo = "Se puede corregir mientras nadie lo haya revisado.",
        abrirCompleta = true,
        etiquetaAccion = "Guardar cambios",
        onAccion = { cambios?.let { onGuardar(it, foto) } },
        accionHabilitada = cambios != null && !enviando,
        accionCargando = enviando,
        etiquetaCancelar = SolicitudPropiaRules.CONSERVAR,
    ) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            CampoImporte(
                valor = importe,
                onValorChange = { importe = it },
                label = "¿Cuánto?",
                error = if (importe.isBlank()) null else GastoPropioRules.errorDeImporte(importe),
                ayuda = "Pesos, con IVA incluido.",
                enabled = !enviando,
                imeAction = ImeAction.Next,
            )

            NxFormTextField(
                value = concepto,
                onValueChange = { concepto = it.take(GastoPropioRules.CONCEPTO_MAX) },
                label = "¿En qué se gastó?",
                error = if (concepto.isEmpty()) null else GastoPropioRules.errorDeConcepto(concepto),
                singleLine = false,
                minLines = 2,
                imeAction = ImeAction.Done,
            )

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NxDenseSectionHeader(title = "Categoría")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GastosRules.CATEGORIAS.forEach { opcion ->
                        NxFilterChip(
                            selected = categoria.equals(opcion, ignoreCase = true),
                            onClick = { categoria = opcion },
                            enabled = !enviando,
                            label = { Text(opcion) },
                            modifier = Modifier.heightIn(min = AlturaToque),
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NxDenseSectionHeader(
                    title = "¿Cuándo?",
                    hint = fechaActual?.let { "Ahora dice ${GastosRules.fechaLarga(it.toString())}." },
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxFilterChip(
                        selected = diaElegido == null,
                        onClick = { diaElegido = null },
                        enabled = !enviando,
                        label = { Text("Sin cambiar") },
                        modifier = Modifier.heightIn(min = AlturaToque),
                    )
                    dias.forEach { opcion ->
                        NxFilterChip(
                            selected = diaElegido == opcion.valorApi,
                            onClick = { diaElegido = opcion.valorApi },
                            enabled = !enviando,
                            label = { Text(opcion.etiqueta) },
                            modifier = Modifier.heightIn(min = AlturaToque),
                        )
                    }
                }
                DatePickerField(
                    label = "Otra fecha",
                    value = diaElegido?.takeIf { d -> dias.none { it.valorApi == d } }.orEmpty(),
                    // Quitarla la deja como estaba.
                    onValueChange = { if (!enviando) diaElegido = it.ifBlank { null }?.let { d -> GastosRules.diaPermitido(d, hoy) } },
                )
            }

            NxFilterChip(
                selected = recurrente,
                onClick = { recurrente = !recurrente },
                enabled = !enviando,
                label = { Text("Se repite cada mes") },
                modifier = Modifier.heightIn(min = AlturaToque),
            )

            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                NxDenseSectionHeader(
                    title = "Foto del ticket",
                    hint = if (foto == null) "Se queda la que ya tiene, salvo que tomes otra." else "Se reemplaza al guardar.",
                )
                foto?.let { nueva ->
                    Image(
                        bitmap = nueva.preview.asImageBitmap(),
                        contentDescription = "Ticket nuevo",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().height(160.dp).clip(RoundedCornerShape(NxUi.RadiusLg)),
                    )
                }
                MoreBotonContorno(
                    onClick = { camaraAbierta = true },
                    enabled = !enviando,
                    modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                ) {
                    Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(8.dp))
                    Text(if (foto == null) "Tomar otra foto del ticket" else "Tomar otra")
                }
            }

            if (error != null) NxAvisoDeAccion(error)
        }
    }

    if (camaraAbierta) {
        LiveCameraCaptureDialog(
            title = "Foto del ticket",
            requireLocation = false,
            subtitle = "Encuadra el ticket completo y que se lea el total.",
            onCaptured = {
                foto = it
                camaraAbierta = false
            },
            onDismiss = { camaraAbierta = false },
        )
    }
}
