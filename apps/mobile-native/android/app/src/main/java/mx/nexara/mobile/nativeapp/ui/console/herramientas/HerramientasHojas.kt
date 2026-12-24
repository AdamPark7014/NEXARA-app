package mx.nexara.mobile.nativeapp.ui.console.herramientas

import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import java.time.LocalDate
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.HerramientaActividadDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoElegido
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGasto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.OpcionesDestino
import mx.nexara.mobile.nativeapp.ui.console.viaticos.SeccionDestinoGasto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDenseSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/** Lo que tarda en buscar desde la última letra: en campo, una petición por tecla es una pantalla parpadeando. */
private const val ESPERA_BUSQUEDA_MS = 350L

/**
 * «Pedir préstamo»: qué herramienta, cuándo la regresas, para qué y, si quieres, para qué actividad.
 *
 * El botón dice qué falta en vez de quedarse gris y callado. Si la búsqueda no encuentra nada no es un
 * error: hoy el inventario está vacío, y el texto dice qué sigue.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaPedirPrestamo(
    hoy: LocalDate,
    enviando: Boolean,
    error: String?,
    buscar: suspend (String) -> List<KitPiezaDto>,
    cargarActividades: suspend () -> List<HerramientaActividadDto>,
    cargarDestinos: suspend () -> OpcionesDestino,
    onPedir: (piezaId: Long, regreso: LocalDate, motivo: String, actividadId: Long?, destino: DestinoElegido) -> Unit,
    onCerrar: () -> Unit,
) {
    val estadoHoja = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var consulta by remember { mutableStateOf("") }
    var resultados by remember { mutableStateOf<List<KitPiezaDto>?>(null) }
    var errorBusqueda by remember { mutableStateOf<String?>(null) }
    var pieza by remember { mutableStateOf<KitPiezaDto?>(null) }
    var regresoTexto by remember { mutableStateOf("") }
    var motivo by remember { mutableStateOf("") }
    var actividades by remember { mutableStateOf<List<HerramientaActividadDto>>(emptyList()) }
    var actividad by remember { mutableStateOf<HerramientaActividadDto?>(null) }
    var menuAbierto by remember { mutableStateOf(false) }
    var destino by remember { mutableStateOf<DestinoGasto?>(null) }
    var eleccion by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var opcionesDestino by remember { mutableStateOf<OpcionesDestino?>(null) }

    LaunchedEffect(Unit) { actividades = cargarActividades() }
    LaunchedEffect(Unit) { opcionesDestino = cargarDestinos() }

    // Cambiar la consulta cancela la búsqueda en curso: siempre gana la última letra.
    LaunchedEffect(consulta) {
        errorBusqueda = null
        val texto = consulta.trim()
        if (texto.isEmpty()) {
            resultados = null
            return@LaunchedEffect
        }
        delay(ESPERA_BUSQUEDA_MS)
        try {
            resultados = buscar(texto)
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            resultados = null
            errorBusqueda = e.toUserMessage("No se pudo buscar en el inventario")
        }
    }

    val regreso = HerramientasRules.fecha(regresoTexto)
    val proyectoId = eleccion?.first.takeIf { destino == DestinoGasto.PROYECTO }
    val clienteId = eleccion?.first.takeIf { destino == DestinoGasto.SERVICIO }
    val falta = HerramientasRules.faltaParaPedir(pieza?.id, regreso, motivo, hoy)
        ?: HerramientasRules.faltaProposito(destino, proyectoId, clienteId)

    NxModalSheet(onDismissRequest = { if (!enviando) onCerrar() }, sheetState = estadoHoja) {
        Column(
            modifier = Modifier
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                "Pedir préstamo",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )

            NxDenseSectionHeader(title = "¿Qué herramienta?", hint = HerramientasRules.AYUDA_BUSQUEDA)
            val elegida = pieza
            if (elegida != null) {
                NxFilterChip(
                    selected = true,
                    onClick = { pieza = null },
                    enabled = !enviando,
                    label = {
                        Text(
                            listOf(HerramientasRules.tituloPieza(elegida))
                                .plus(HerramientasRules.renglonesPieza(elegida))
                                .joinToString(" · "),
                        )
                    },
                    modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                )
            } else {
                NxSearchField(
                    value = consulta,
                    onValueChange = { consulta = it },
                    placeholder = "Buscar herramienta",
                )
                errorBusqueda?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
                resultados?.let { lista ->
                    if (lista.isEmpty()) {
                        val vacio = HerramientasRules.vacioDeBusqueda(consulta)
                        NxEmptyState(title = vacio.titulo, subtitle = vacio.texto, icon = IconosModulo.Herramientas)
                    }
                    lista.forEach { opcion ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = opcion.yaPedida != true) { pieza = opcion }
                                .padding(vertical = 10.dp),
                        ) {
                            Text(
                                HerramientasRules.tituloPieza(opcion),
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = NxColors.Slate,
                            )
                            Text(
                                HerramientasRules.renglonesPieza(opcion).joinToString(" · "),
                                style = MaterialTheme.typography.labelMedium,
                                color = NxColors.Muted,
                            )
                            // El servidor no acepta dos solicitudes de la misma pieza: se dice antes de llenar la hoja.
                            if (opcion.yaPedida == true) {
                                Text("Alguien ya la pidió", style = MaterialTheme.typography.labelMedium, color = NxColors.WarningText)
                            }
                        }
                    }
                }
            }

            DatePickerField(
                label = "¿Cuándo la regresas?",
                value = regresoTexto,
                onValueChange = { regresoTexto = it },
            )

            SeccionDestinoGasto(
                destino = destino,
                onDestino = { destino = it },
                eleccion = eleccion,
                onEleccion = { eleccion = it },
                foraneo = false,
                onForaneo = {},
                opciones = opcionesDestino,
                error = null,
                habilitado = !enviando,
                conForaneo = false,
                titulo = "¿Para qué es?",
            )

            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it.take(500) },
                label = "¿Por qué la necesitas?",
                singleLine = false,
                minLines = 2,
                imeAction = ImeAction.Done,
            )

            // Sin actividades abiertas no hay nada que elegir: es un préstamo suelto.
            if (actividades.isNotEmpty()) {
                Box {
                    MoreBotonContorno(
                        onClick = { menuAbierto = true },
                        enabled = !enviando,
                        modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                    ) {
                        Text(actividad?.let(::textoActividad) ?: "Actividad (opcional)")
                    }
                    DropdownMenu(expanded = menuAbierto, onDismissRequest = { menuAbierto = false }) {
                        DropdownMenuItem(
                            text = { Text("Sin actividad") },
                            onClick = {
                                actividad = null
                                menuAbierto = false
                            },
                        )
                        actividades.forEach { opcion ->
                            DropdownMenuItem(
                                text = { Text(textoActividad(opcion)) },
                                onClick = {
                                    actividad = opcion
                                    menuAbierto = false
                                },
                            )
                        }
                    }
                }
            }

            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }

            BotonDeHoja(
                texto = "Pedir préstamo",
                enviando = enviando,
                habilitado = falta == null,
                onClick = {
                    val id = pieza?.id
                    val fecha = regreso
                    val para = destino
                    if (falta == null && id != null && fecha != null && para != null) {
                        onPedir(
                            id,
                            fecha,
                            motivo,
                            actividad?.id,
                            DestinoElegido(destino = para, proyectoId = proyectoId, servicioClienteId = clienteId),
                        )
                    }
                },
            )
            falta?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText) }
            TextButton(
                onClick = onCerrar,
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) { Text("Cancelar") }
        }
    }
}

private fun textoActividad(a: HerramientaActividadDto): String =
    listOfNotNull(a.anNumber?.trim()?.ifEmpty { null }, a.titulo?.trim()?.ifEmpty { null })
        .joinToString(" · ")
        .ifEmpty { "Actividad ${a.id}" }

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
    val estadoHoja = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var nombre by remember { mutableStateOf(reemplaza?.toolName.orEmpty()) }
    var modelo by remember { mutableStateOf(reemplaza?.model.orEmpty()) }
    var motivo by remember { mutableStateOf("") }
    var serie by remember { mutableStateOf("") }
    var panoramica by remember { mutableStateOf<GeoPhoto?>(null) }
    var fotoSerie by remember { mutableStateOf<GeoPhoto?>(null) }
    /** Qué foto se está tomando: «completa», «serie» o ninguna. */
    var camara by remember { mutableStateOf<String?>(null) }

    val falta = HerramientasRules.faltaParaAlta(nombre, modelo, serie, panoramica != null, fotoSerie != null)

    NxModalSheet(onDismissRequest = { if (!enviando) onCerrar() }, sheetState = estadoHoja) {
        Column(
            modifier = Modifier
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                if (reemplaza == null) "Nueva herramienta" else "Reemplazar por otra",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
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
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            BotonDeHoja(
                texto = if (reemplaza == null) "Dar de alta" else "Reemplazar",
                enviando = enviando,
                habilitado = falta == null,
                onClick = {
                    val completa = panoramica
                    val deSerie = fotoSerie
                    if (falta == null && completa != null && deSerie != null) {
                        onGuardar(nombre, modelo, serie, completa, deSerie, motivo)
                    }
                },
            )
            falta?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText) }
            TextButton(
                onClick = onCerrar,
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) { Text("Cancelar") }
        }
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
