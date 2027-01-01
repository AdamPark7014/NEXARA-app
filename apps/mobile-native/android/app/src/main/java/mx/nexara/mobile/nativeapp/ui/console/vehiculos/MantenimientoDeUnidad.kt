package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.api.DocumentoDeVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.FilaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.MantenimientoDeUnidadDto
import mx.nexara.mobile.nativeapp.data.api.ServicioFichaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.ui.common.CampoDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.usuarios.recordarEnvio
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.console.viaticos.VisorDeComprobante
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/*
 * «Mantenimiento y papeles» para quien lleva las unidades: el próximo servicio, registrar uno, los papeles con su vencimiento
 * y los datos de la unidad, con su precio. Borrar y leer el manual se quedan en la web. Espejo: `MantenimientoDeUnidadView.swift`.
 */

private const val SERVICIOS_A_LA_VISTA = 5

private fun dia(iso: String?): String = if (iso.isNullOrBlank()) "" else FlotillaRules.fechaCorta(iso)

/** Primero la unidad; de ahí, su hoja. */
@Composable
internal fun HojaMantenimiento(filas: List<FilaVehiculoDto>, onCambio: (String) -> Unit, onCerrar: () -> Unit) {
    var elegida by remember { mutableStateOf(filas.singleOrNull()?.id) }
    val id = elegida
    if (id != null) {
        HojaDeLaUnidad(id, onCambio, onCerrar = { if (filas.size == 1) onCerrar() else elegida = null })
        return
    }
    NxSheet(onDismiss = onCerrar, titulo = "Mantenimiento y papeles", subtitulo = "Elige la unidad", abrirCompleta = true) {
        NxGrupo {
            filas.forEachIndexed { i, v ->
                val papel = v.papel?.texto?.ifBlank { null }
                NxFila(
                    principal = v.nombre?.trim()?.ifEmpty { null } ?: "Vehículo",
                    secundario = v.placas?.trim()?.ifEmpty { null } ?: "Sin placas",
                    onClick = { elegida = v.id },
                    extra = if (papel != null) {
                        {
                            val colores = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors
                            androidx.compose.material3.Text(papel, style = androidx.compose.material3.MaterialTheme.typography.bodyMedium, color = if (v.papel?.vencido == true) colores.dangerText else colores.warningText)
                        }
                    } else {
                        null
                    },
                    separador = i < filas.lastIndex,
                )
            }
        }
    }
}

private sealed interface PasoDeUnidad {
    data object Servicio : PasoDeUnidad
    data object Papel : PasoDeUnidad
    data object Datos : PasoDeUnidad
    data class VerPapel(val d: DocumentoDeVehiculoDto) : PasoDeUnidad
}

@Composable
internal fun HojaDeLaUnidad(id: Long, onCambio: (String) -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { VehiclesRepository(contexto.applicationContext) }
    var ficha by remember(id) { mutableStateOf<MantenimientoDeUnidadDto?>(null) }
    var error by remember(id) { mutableStateOf<String?>(null) }
    var vuelta by remember(id) { mutableIntStateOf(0) }
    var paso by remember(id) { mutableStateOf<PasoDeUnidad?>(null) }
    var archivo by remember(id) { mutableStateOf<Pair<String, String>?>(null) }

    LaunchedEffect(id, vuelta) {
        error = null
        try {
            ficha = repo.mantenimiento(id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo abrir la unidad")
        }
    }

    val f = ficha
    val listo: (MantenimientoDeUnidadDto, String) -> Unit = { nueva, aviso ->
        ficha = nueva
        paso = null
        onCambio(aviso)
    }
    val volver = { paso = null }
    archivo?.let { (url, titulo) -> VisorDeComprobante(url = url, titulo = titulo, onClose = { archivo = null }) }
    if (f != null) {
        when (val p = paso) {
            null -> Unit
            PasoDeUnidad.Servicio -> return HojaServicio(repo, id, f, volver) { listo(it, "Servicio registrado.") }
            PasoDeUnidad.Papel -> return HojaPapel(repo, id, volver) { listo(it, "Documento guardado.") }
            is PasoDeUnidad.VerPapel -> return HojaVencimiento(repo, id, p.d, volver) { listo(it, "Vencimiento corregido.") }
            PasoDeUnidad.Datos -> return HojaDatos(repo, id, f, volver) { listo(it, "Datos guardados.") }
        }
    }

    NxSheet(
        onDismiss = onCerrar,
        titulo = f?.vehiculo?.nombre?.trim()?.ifEmpty { null } ?: "Vehículo",
        subtitulo = f?.let { it.vehiculo?.placas?.trim()?.ifEmpty { null } ?: "Sin placas" },
        fraccionDeAlto = 0.92f,
        etiquetaCancelar = "Cerrar",
    ) {
        val falla = error
        when {
            f != null -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (falla != null) NxErrorBlock(falla, onRetry = { vuelta++ })
                GrupoDeServicios(f, onArchivo = { url, titulo -> archivo = url to titulo })
                NxSecondaryButton("Registrar servicio", onClick = { paso = PasoDeUnidad.Servicio })
                GrupoDePapeles(f.documentos.orEmpty(), onAbrir = { paso = PasoDeUnidad.VerPapel(it) }, onArchivo = { url, titulo -> archivo = url to titulo })
                NxSecondaryButton("Agregar documento", onClick = { paso = PasoDeUnidad.Papel })
                NxSecondaryButton("Datos de la unidad", onClick = { paso = PasoDeUnidad.Datos })
            }
            falla != null -> NxErrorState(message = falla, onRetry = { vuelta++ })
            else -> NxSkeletonList(itemCount = 5)
        }
    }
}

@Composable
private fun GrupoDeServicios(f: MantenimientoDeUnidadDto, onArchivo: (String, String) -> Unit) {
    val servicios = f.servicios.orEmpty()
    var todos by remember { mutableStateOf(false) }
    val visibles = if (todos) servicios else servicios.take(SERVICIOS_A_LA_VISTA)
    NxGrupo(titulo = "Servicios") {
        NxFila(principal = "Próximo servicio", secundario = FlotillaRules.textoServicio(f.proximoServicio), negrita = false)
        NxFila(
            principal = "Kilometraje",
            secundario = f.odometro?.km?.let { FlotillaRules.km(it.toDouble()) } ?: "Sin registrar",
            negrita = false,
            separador = visibles.isNotEmpty(),
        )
        visibles.forEachIndexed { i, s ->
            val url = s.comprobanteUrl?.ifBlank { null }
            NxFila(
                principal = s.concepto?.trim()?.ifEmpty { null } ?: "Servicio",
                secundario = detalle(s),
                onClick = url?.let { { onArchivo(it, "Comprobante del servicio") } },
                separador = i < visibles.lastIndex || visibles.size < servicios.size,
            )
        }
        if (visibles.size < servicios.size) {
            NxFila(principal = "Ver ${servicios.size - visibles.size} más", onClick = { todos = true }, separador = false)
        }
    }
}

private fun detalle(s: ServicioFichaDto): String = listOfNotNull(
    dia(s.fecha).ifEmpty { null },
    s.odometro?.let { FlotillaRules.km(it) },
    s.proveedor?.trim()?.ifEmpty { null },
    s.costo?.takeIf { it > 0 }?.let { FlotillaRules.pesos(it) },
    if (s.comprobanteUrl.isNullOrBlank()) null else "Con comprobante",
).joinToString(" · ")

@Composable
private fun GrupoDePapeles(papeles: List<DocumentoDeVehiculoDto>, onAbrir: (DocumentoDeVehiculoDto) -> Unit, onArchivo: (String, String) -> Unit) {
    NxGrupo(titulo = "Papeles") {
        if (papeles.isEmpty()) {
            NxFila(principal = "Sin papeles", secundario = "Con su vencimiento, el aviso llega antes.", negrita = false, separador = false)
        }
        papeles.forEachIndexed { i, d ->
            val titulo = MantenimientoRules.nombreDePapel(d.tipo, d.nombre)
            NxFila(
                principal = titulo,
                secundario = MantenimientoRules.vencimiento(d.estado, dia(d.venceEl)),
                fin = {
                    when (d.estado) {
                        "VENCIDO" -> NxStatusChip("Vencido", NxTone.Danger)
                        "PRONTO" -> NxStatusChip("Por vencer", NxTone.Warning)
                        else -> Unit
                    }
                },
                // El manual no vence: se abre directo.
                onClick = { if (d.tipo == "MANUAL" && !d.url.isNullOrBlank()) onArchivo(d.url, titulo) else onAbrir(d) },
                separador = i < papeles.lastIndex,
            )
        }
    }
}

@Composable
private fun HojaServicio(
    repo: VehiclesRepository,
    id: Long,
    f: MantenimientoDeUnidadDto,
    onCerrar: () -> Unit,
    onListo: (MantenimientoDeUnidadDto) -> Unit,
) {
    val envio = recordarEnvio()
    val programa = f.programa.orEmpty()
    var fecha by remember { mutableStateOf(NxFormat.hoyMexico().toString()) }
    var odometro by remember { mutableStateOf(f.odometro?.km?.toString().orEmpty()) }
    var marcados by remember { mutableStateOf(emptySet<Long>()) }
    var escrito by remember { mutableStateOf("") }
    var taller by remember { mutableStateOf("") }
    var costo by remember { mutableStateOf("") }
    var comprobante by remember { mutableStateOf<ComprobanteAdjunto?>(null) }
    val concepto = MantenimientoRules.concepto(escrito, programa, marcados)
    val falta = MantenimientoRules.faltaServicio(concepto, fecha, odometro)
    NxSheet(
        onDismiss = { if (!envio.ocupado) onCerrar() },
        titulo = "Registrar servicio",
        subtitulo = f.vehiculo?.nombre,
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar servicio",
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudo guardar el servicio") {
                val pesos = Dinero.parsearCentavos(costo)?.let { Dinero.aApi(it).toString() }
                val campos = MantenimientoRules.camposDeServicio(fecha, concepto, odometro, pesos, taller, marcados)
                onListo(repo.registrarServicio(id, campos, comprobante))
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            if (programa.isNotEmpty()) {
                NxGrupo(titulo = "Qué se le hizo") {
                    programa.forEachIndexed { i, p ->
                        val marcado = p.id in marcados
                        NxFila(
                            principal = p.concepto.orEmpty(),
                            modifier = Modifier.toggleable(value = marcado, enabled = !envio.ocupado, role = Role.Checkbox) {
                                marcados = if (marcado) marcados - p.id else marcados + p.id
                            },
                            fin = { Checkbox(checked = marcado, onCheckedChange = null, enabled = !envio.ocupado) },
                            flecha = false,
                            negrita = false,
                            separador = i < programa.lastIndex,
                        )
                    }
                }
            }
            NxFormTextField(
                value = escrito,
                onValueChange = { escrito = it.take(200) },
                label = if (programa.isEmpty()) "Qué se le hizo" else "Otra cosa (opcional)",
                singleLine = false,
            )
            DatePickerField(label = "Fecha", value = fecha, onValueChange = { fecha = it })
            NxFormTextField(value = odometro, onValueChange = { odometro = it }, label = "Kilometraje (opcional)", keyboardType = KeyboardType.Number)
            if (f.acceso?.veCostos == true) CampoImporte(valor = costo, onValorChange = { costo = it }, label = "Costo (opcional)", enabled = !envio.ocupado)
            NxFormTextField(value = taller, onValueChange = { taller = it.take(120) }, label = "Taller (opcional)")
            CampoDeComprobante(
                comprobante = comprobante,
                enabled = !envio.ocupado,
                onCambio = { comprobante = it },
                tituloCamara = "Comprobante del servicio",
            )
        }
    }
}

@Composable
private fun HojaPapel(repo: VehiclesRepository, id: Long, onCerrar: () -> Unit, onListo: (MantenimientoDeUnidadDto) -> Unit) {
    val envio = recordarEnvio()
    var tipo by remember { mutableStateOf("POLIZA") }
    var nombre by remember { mutableStateOf("") }
    var venceEl by remember { mutableStateOf("") }
    var archivo by remember { mutableStateOf<ComprobanteAdjunto?>(null) }
    val falta = MantenimientoRules.faltaPapel(tipo, nombre, archivo != null)
    NxSheet(
        onDismiss = { if (!envio.ocupado) onCerrar() },
        titulo = "Agregar documento",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar",
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            archivo?.let { a ->
                envio.enviar("No se pudo subir el documento") {
                    onListo(repo.agregarDocumento(id, MantenimientoRules.camposDePapel(tipo, nombre, venceEl), a))
                }
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            PickerField(
                label = "Documento",
                value = MantenimientoRules.nombreDePapel(tipo, null),
                placeholder = "Elige cuál es",
                options = MantenimientoRules.PAPELES,
                optionText = { it.second },
                onPick = { it?.let { p -> tipo = p.first } },
                allowClear = false,
            )
            if (tipo == "OTRO") NxFormTextField(value = nombre, onValueChange = { nombre = it.take(160) }, label = "Qué documento es")
            CampoDeVencimiento(venceEl) { venceEl = it }
            CampoDeComprobante(
                comprobante = archivo,
                enabled = !envio.ocupado,
                onCambio = { archivo = it },
                titulo = "Foto o PDF",
                tituloCamara = "Documento",
                ayudaCamara = "Encuadra la hoja completa y que se lea la vigencia.",
                quitar = "Quitar el archivo",
            )
        }
    }
}

/** La fecha es opcional: una puesta por error se puede quitar. */
@Composable
private fun CampoDeVencimiento(valor: String, onCambio: (String) -> Unit) {
    Column {
        DatePickerField(label = "Vence (opcional)", value = valor, onValueChange = onCambio)
        if (valor.isNotBlank()) NxTextButton("Quitar la fecha", onClick = { onCambio("") })
    }
}

@Composable
private fun HojaVencimiento(
    repo: VehiclesRepository,
    id: Long,
    d: DocumentoDeVehiculoDto,
    onCerrar: () -> Unit,
    onListo: (MantenimientoDeUnidadDto) -> Unit,
) {
    val envio = recordarEnvio()
    val antes = remember { d.venceEl.orEmpty().take(10) }
    var venceEl by remember { mutableStateOf(antes) }
    var viendo by remember { mutableStateOf(false) }
    val titulo = MantenimientoRules.nombreDePapel(d.tipo, d.nombre)
    val url = d.url?.ifBlank { null }
    if (viendo && url != null) VisorDeComprobante(url = url, titulo = titulo, onClose = { viendo = false })
    NxSheet(
        onDismiss = { if (!envio.ocupado) onCerrar() },
        titulo = titulo,
        abrirCompleta = true,
        etiquetaAccion = "Guardar vencimiento",
        accionHabilitada = venceEl != antes,
        accionCargando = envio.ocupado,
        onAccion = {
            envio.enviar("No se pudo corregir el vencimiento") { onListo(repo.corregirVencimiento(id, d.id, venceEl)) }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            if (url != null) NxSecondaryButton("Ver documento", onClick = { viendo = true })
            CampoDeVencimiento(venceEl) { venceEl = it }
            Text(
                "Si ya se renovó, agrega el documento nuevo con su fecha.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
    }
}

/** Los datos de la unidad y, para quien ve costos, su precio: con eso la API saca cuánto cuesta cada kilómetro. */
@Composable
private fun HojaDatos(
    repo: VehiclesRepository,
    id: Long,
    f: MantenimientoDeUnidadDto,
    onCerrar: () -> Unit,
    onListo: (MantenimientoDeUnidadDto) -> Unit,
) {
    val envio = recordarEnvio()
    val antes = remember { FichaDeUnidadRules.valores(f) }
    val precioDeAntes = remember { FichaDeUnidadRules.numero(f.costos?.ficha?.valor) }
    val sinPrograma = f.programa.isNullOrEmpty()
    var valores by remember { mutableStateOf(antes) }
    var precio by remember { mutableStateOf(precioDeAntes) }
    var conPrograma by remember { mutableStateOf(sinPrograma) }
    val cambios = FichaDeUnidadRules.cambios(antes, valores)
    val centavos = Dinero.parsearCentavos(precio)?.takeIf { it > 0 }
    val nuevoPrecio = if (precio != precioDeAntes) centavos?.let { Dinero.aApi(it) } else null
    val falta = FichaDeUnidadRules.falta(valores)
        ?: if (precio.isNotBlank() && centavos == null) "Precio de compra: revisa la cifra." else null
    @Composable
    fun campo(c: FichaDeUnidadRules.Campo) = NxFormTextField(
        value = valores[c].orEmpty(),
        onValueChange = { valores = valores + (c to it) },
        label = c.etiqueta,
        keyboardType = when (c.tipo) {
            FichaDeUnidadRules.Tipo.TEXTO -> KeyboardType.Text
            FichaDeUnidadRules.Tipo.ENTERO -> KeyboardType.Number
            FichaDeUnidadRules.Tipo.DECIMAL -> KeyboardType.Decimal
        },
    )
    NxSheet(
        onDismiss = { if (!envio.ocupado) onCerrar() },
        titulo = "Datos de la unidad",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar",
        accionHabilitada = falta == null && (cambios.isNotEmpty() || nuevoPrecio != null || (sinPrograma && conPrograma)),
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudieron guardar los datos") {
                onListo(repo.guardarFicha(id, cambios, nuevoPrecio, sinPrograma && conPrograma, f.vehiculo?.updatedAt))
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            FichaDeUnidadRules.IDENTIDAD.forEach { campo(it) }
            PickerField(
                label = FichaDeUnidadRules.Campo.COMBUSTIBLE.etiqueta,
                value = valores[FichaDeUnidadRules.Campo.COMBUSTIBLE].orEmpty(),
                placeholder = "Elige cuál usa",
                options = FichaDeUnidadRules.COMBUSTIBLES,
                optionText = { it },
                onPick = { valores = valores + (FichaDeUnidadRules.Campo.COMBUSTIBLE to it.orEmpty()) },
                allowClear = true,
            )
            FichaDeUnidadRules.USO.forEach { campo(it) }
            if (f.acceso?.veCostos == true) {
                CampoImporte(
                    valor = precio,
                    onValorChange = { precio = it },
                    label = "Precio de compra",
                    ayuda = "Con esto se calcula cuánto cuesta cada kilómetro.",
                    enabled = !envio.ocupado,
                )
            }
            if (sinPrograma) {
                NxFila(
                    principal = "Usar el programa de mantenimiento de la empresa",
                    secundario = "Avisa cuándo toca aceite, frenos y lo demás.",
                    modifier = Modifier.toggleable(value = conPrograma, enabled = !envio.ocupado, role = Role.Checkbox) { conPrograma = it },
                    fin = { Checkbox(checked = conPrograma, onCheckedChange = null, enabled = !envio.ocupado) },
                    flecha = false,
                    separador = false,
                )
            }
        }
    }
}
