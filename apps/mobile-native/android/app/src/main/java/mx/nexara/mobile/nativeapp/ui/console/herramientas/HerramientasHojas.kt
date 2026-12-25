package mx.nexara.mobile.nativeapp.ui.console.herramientas

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDenseSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi

/**
 * «Nueva herramienta» (Iván): nombre, modelo, serie y las dos fotos que exige el servidor.
 * Con [reemplaza], la que entra en lugar de otra: mismos datos, más por qué se retira la anterior.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaNuevaHerramienta(
    enviando: Boolean,
    error: String?,
    onGuardar: (nombre: String, modelo: String, serie: String, panoramica: GeoPhoto, fotoSerie: GeoPhoto, motivo: String) -> Unit,
    onCerrar: () -> Unit,
    reemplaza: KitPiezaDto? = null,
) {
    var nombre by remember { mutableStateOf(reemplaza?.toolName.orEmpty()) }
    var modelo by remember { mutableStateOf(reemplaza?.model.orEmpty()) }
    var motivo by remember { mutableStateOf("") }
    var serie by remember { mutableStateOf("") }
    var panoramica by remember { mutableStateOf<GeoPhoto?>(null) }
    var fotoSerie by remember { mutableStateOf<GeoPhoto?>(null) }
    /** Qué foto se está tomando: «completa», «serie» o ninguna. */
    var camara by remember { mutableStateOf<String?>(null) }

    val falta = HerramientasRules.faltaParaAlta(nombre, modelo, serie, panoramica != null, fotoSerie != null)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = if (reemplaza == null) "Nueva herramienta" else "Reemplazar por otra",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = if (reemplaza == null) "Dar de alta" else "Reemplazar",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = {
            val completa = panoramica
            val deSerie = fotoSerie
            if (falta == null && completa != null && deSerie != null) {
                onGuardar(nombre, modelo, serie, completa, deSerie, motivo)
            }
        },
    ) {
        reemplaza?.let {
            Text(
                "Se da de baja ${HerramientasRules.tituloPieza(it)}, serie ${it.serialNumber.orEmpty()}, y entra esta en su lugar.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
        NxFormTextField(value = nombre, onValueChange = { nombre = it.take(120) }, label = "Nombre")
        NxFormTextField(value = modelo, onValueChange = { modelo = it.take(120) }, label = "Modelo")
        NxFormTextField(
            value = serie,
            onValueChange = { serie = it.take(120) },
            label = "Número de serie",
            imeAction = ImeAction.Done,
        )
        if (reemplaza != null) {
            NxFormTextField(value = motivo, onValueChange = { motivo = it.take(300) }, label = "¿Por qué se retira la anterior? (opcional)")
        }
        CampoDeFoto(
            titulo = "Foto de la herramienta completa",
            foto = panoramica,
            enabled = !enviando,
            onTomar = { camara = FOTO_COMPLETA },
        )
        CampoDeFoto(
            titulo = "Foto del número de serie",
            foto = fotoSerie,
            enabled = !enviando,
            onTomar = { camara = FOTO_SERIE },
        )
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    }

    camara?.let { cual ->
        LiveCameraCaptureDialog(
            title = if (cual == FOTO_COMPLETA) "Herramienta completa" else "Número de serie",
            requireLocation = false,
            captureLocation = false,
            subtitle = if (cual == FOTO_COMPLETA) {
                "Encuadra la herramienta completa."
            } else {
                "Acércate hasta que se lea el número."
            },
            onCaptured = { foto ->
                if (cual == FOTO_COMPLETA) panoramica = foto else fotoSerie = foto
                camara = null
            },
            onDismiss = { camara = null },
        )
    }
}

private const val FOTO_COMPLETA = "completa"
private const val FOTO_SERIE = "serie"

/** Una foto tomada con la cámara en vivo, con su vista previa. También la usa el comprobante de un pago. */
@Composable
internal fun CampoDeFoto(
    titulo: String,
    foto: GeoPhoto?,
    enabled: Boolean,
    onTomar: () -> Unit,
    hint: String? = null,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        NxDenseSectionHeader(title = titulo, hint = hint)
        foto?.let {
            Image(
                bitmap = it.preview.asImageBitmap(),
                contentDescription = titulo,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(160.dp)
                    .clip(RoundedCornerShape(NxUi.RadiusLg)),
            )
        }
        MoreBotonContorno(
            onClick = onTomar,
            enabled = enabled,
            modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
        ) {
            Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.size(8.dp))
            Text(if (foto == null) "Tomar foto" else "Tomar otra")
        }
    }
}

/** El botón principal de una hoja, con su estado de «enviando» a la vista. */
@Composable
internal fun BotonDeHoja(
    texto: String,
    enviando: Boolean,
    habilitado: Boolean,
    onClick: () -> Unit,
) {
    MoreBoton(
        onClick = onClick,
        enabled = habilitado && !enviando,
        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
    ) {
        if (enviando) {
            CircularProgressIndicator(color = LocalContentColor.current, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
            Spacer(Modifier.size(10.dp))
            Text("Enviando…")
        } else {
            Text(texto, fontWeight = FontWeight.SemiBold)
        }
    }
}
