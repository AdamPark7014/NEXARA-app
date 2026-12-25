package mx.nexara.mobile.nativeapp.ui.console.material

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import mx.nexara.mobile.nativeapp.data.api.SolicitudMaterialDto
import mx.nexara.mobile.nativeapp.data.material.MaterialRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.asignar.FotoDePieza
import mx.nexara.mobile.nativeapp.ui.console.asignar.TipoDePieza
import mx.nexara.mobile.nativeapp.ui.console.herramientas.FotosDeEvidencia
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.intentar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/** Los cuatro pasos que llevan cantidades o fotos: aprobar, entregar, comprobar y recibir lo que sobró. Si falla, lo capturado sigue ahí. */
@Composable
internal fun HojaDePaso(paso: MaterialRules.Paso, x: SolicitudMaterialDto, onListo: (String) -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { MaterialRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val filas = remember(paso, x) { MaterialRules.renglones(paso, x) }
    val valores = remember(paso, x) {
        mutableStateMapOf<Long, String>().apply { filas.forEach { put(it.id, MaterialRules.comoTexto(MaterialRules.propuesta(paso, it, x))) } }
    }
    var fotos by remember { mutableStateOf<List<GeoPhoto>>(emptyList()) }
    var camara by remember { mutableStateOf(false) }
    var nota by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val falta = MaterialRules.falta(paso, x, valores, fotos.size)

    fun enviar() {
        if (enviando || falta != null) return
        val cantidades = filas.associate { it.id to (MaterialRules.cantidad(valores[it.id].orEmpty(), MaterialRules.unidad(it)) ?: 0.0) }
        alcance.intentar(
            fallo = "No se pudo guardar",
            alEmpezar = { enviando = true; error = null },
            alFallar = { texto, _ -> enviando = false; error = texto },
            alTerminar = { onListo(paso.listo) },
        ) {
            when (paso) {
                MaterialRules.Paso.APROBAR -> repo.aprobar(x.id, cantidades)
                MaterialRules.Paso.ENTREGAR -> repo.entregar(x.id, fotos)
                MaterialRules.Paso.COMPROBAR -> repo.comprobar(x.id, cantidades, nota, fotos)
                MaterialRules.Paso.RECIBIR -> repo.recibir(x.id, cantidades)
            }
        }
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = MaterialRules.tituloDelPaso(paso, x),
        subtitulo = MaterialRules.trabajo(x),
        fraccionDeAlto = 0.92f,
        etiquetaAccion = paso.boton,
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = ::enviar,
    ) {
        error?.let { NxAvisoDeAccion(it) }
        paso.ayuda?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted) }
        NxGrupo {
            filas.forEachIndexed { i, r ->
                NxFila(
                    principal = MaterialRules.nombre(r),
                    secundario = MaterialRules.detalle(paso, r, x),
                    inicio = { FotoDePieza(r.imagenUrl, TipoDePieza.MATERIAL) },
                    separador = i < filas.lastIndex,
                    extra = if (!paso.conCantidad) null else {
                        { CampoCantidad(MaterialRules.unidad(r), valores[r.id].orEmpty(), habilitado = !enviando) { valores[r.id] = it } }
                    },
                )
            }
        }
        paso.foto?.let { titulo ->
            FotosDeEvidencia(
                titulo = titulo,
                fotos = fotos,
                maximo = MaterialRules.MAX_FOTOS,
                enabled = !enviando,
                onTomar = { camara = true },
                onQuitar = { quitada -> fotos = fotos.filter { it !== quitada } },
            )
        }
        if (paso.conNota) {
            NxFormTextField(
                value = nota,
                onValueChange = { nota = it.take(500) },
                label = "Nota (opcional)",
                singleLine = false,
                minLines = 2,
                readOnly = enviando,
                imeAction = ImeAction.Done,
            )
        }
    }
    if (camara) {
        LiveCameraCaptureDialog(
            title = paso.foto.orEmpty(),
            requireLocation = false,
            captureLocation = false,
            subtitle = if (paso == MaterialRules.Paso.ENTREGAR) "Encuadra todo lo que se lleva." else "Que se vea en dónde quedó.",
            onCaptured = { foto ->
                fotos = (fotos + foto).take(MaterialRules.MAX_FOTOS)
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}

@Composable
internal fun HojaRechazarMaterial(x: SolicitudMaterialDto, onListo: (String) -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { MaterialRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    var motivo by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val falta = "Escribe por qué no.".takeIf { motivo.trim().length < MaterialRules.MOTIVO_MINIMO }
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Rechazar material",
        subtitulo = "${MaterialRules.persona(x)} recibe el motivo en su aviso.",
        etiquetaAccion = "Rechazar",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = {
            if (falta == null && !enviando) {
                alcance.intentar(
                    fallo = "No se pudo rechazar",
                    alEmpezar = { enviando = true; error = null },
                    alFallar = { texto, _ -> enviando = false; error = texto },
                    alTerminar = { onListo("Rechazado. Ya le avisamos.") },
                ) { repo.rechazar(x.id, motivo) }
            }
        },
    ) {
        error?.let { NxAvisoDeAccion(it) }
        NxFormTextField(
            value = motivo,
            onValueChange = { motivo = it.take(300) },
            label = "Por qué no",
            singleLine = false,
            minLines = 2,
            readOnly = enviando,
            imeAction = ImeAction.Done,
        )
    }
}

/** Cancelar no se deshace: se pregunta, diciendo qué pasa con lo apartado. */
@Composable
internal fun DialogoCancelarMaterial(x: SolicitudMaterialDto, onCancelar: () -> Unit, onCerrar: () -> Unit) {
    val apartado = MaterialRules.Estatus.de(x) == MaterialRules.Estatus.APARTADO
    AlertDialog(
        onDismissRequest = onCerrar,
        title = { Text(if (apartado) "¿Cancelar la entrega?" else "¿Cancelar la solicitud?") },
        text = { Text(if (apartado) "Lo apartado para ${MaterialRules.persona(x)} queda libre y se le avisa." else "Si todavía lo necesitas, tendrás que pedirlo otra vez.") },
        confirmButton = { TextButton(onClick = onCancelar) { Text("Sí, cancelar", color = NxColors.DangerText) } },
        dismissButton = { TextButton(onClick = onCerrar) { Text("No") } },
    )
}
