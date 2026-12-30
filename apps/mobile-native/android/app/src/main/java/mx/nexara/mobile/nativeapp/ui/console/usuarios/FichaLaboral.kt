package mx.nexara.mobile.nativeapp.ui.console.usuarios

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.api.CambioLaboralBody
import mx.nexara.mobile.nativeapp.data.api.CambioLaboralDto
import mx.nexara.mobile.nativeapp.data.api.ContratoBody
import mx.nexara.mobile.nativeapp.data.api.DatosLaboralesDto
import mx.nexara.mobile.nativeapp.data.api.DocumentoLaboralBody
import mx.nexara.mobile.nativeapp.data.api.DocumentoLaboralDto
import mx.nexara.mobile.nativeapp.data.api.EmpleadoRefDto
import mx.nexara.mobile.nativeapp.data.api.FichaLaboralDto
import mx.nexara.mobile.nativeapp.data.api.FinDeContratoBody
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PersonalRepository
import mx.nexara.mobile.nativeapp.ui.common.CampoDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.common.ProtectedPdfButton
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

private fun fecha(iso: String?): String? = iso?.take(10)?.let { d -> runCatching { NxFormat.fechaCorta(LocalDate.parse(d)) }.getOrNull() }

private enum class Editando { DATOS, CAMBIO, CONTRATO, DOCUMENTO }

/**
 * El expediente laboral de una persona, como `/erp/hr/:id`: sus datos, el sueldo, sus documentos y su historia. Lo abren
 * RH y dirección desde la ficha de la cuenta.
 */
@Composable
internal fun HojaExpediente(
    repo: PersonalRepository,
    userId: Long,
    nombre: String,
    /** Desde Nómina, «Capturar sueldo»: en cuanto carga se abre la captura del sueldo, sin buscarla. */
    capturarSueldo: Boolean = false,
    onCerrar: () -> Unit,
) {
    var yaSeOfrecio by rememberSaveable { mutableStateOf(false) }
    var ficha by remember { mutableStateOf<FichaLaboralDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var editando by rememberSaveable { mutableStateOf<Editando?>(null) }
    var documento by remember { mutableStateOf<DocumentoLaboralDto?>(null) }
    var cancelar by remember { mutableStateOf<CambioLaboralDto?>(null) }
    val envio = recordarEnvio()

    LaunchedEffect(userId, intento) {
        error = null
        try {
            ficha = repo.api.ficha(userId)
            if (capturarSueldo && !yaSeOfrecio && ficha?.permisosVista?.puedeEditar == true) {
                yaSeOfrecio = true
                editando = Editando.CAMBIO
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo cargar el expediente")
        }
    }
    val listo: (String) -> Unit = {
        editando = null
        documento = null
        aviso = it
        intento++
    }

    NxSheet(onDismiss = onCerrar, titulo = "Expediente", subtitulo = nombre, fraccionDeAlto = 0.95f, etiquetaCancelar = "Cerrar") {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            error?.let { NxErrorBlock(it, onRetry = { intento++ }) }
            envio.error?.let { NxErrorBlock(it) }
            aviso?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
            val f = ficha
            if (f == null) {
                if (error == null) NxSkeletonList(itemCount = 6, itemHeight = 56.dp)
            } else {
                val edita = f.permisosVista?.puedeEditar == true
                Laborales(f.laborales, edita && !envio.ocupado) { editando = Editando.CONTRATO }
                if (f.permisosVista?.sensibles == true) {
                    val filas = FichaLaboralRules.renglones(f.sensibles)
                    NxGrupo(titulo = "Datos personales", pie = "Solo los ven Recursos Humanos y dirección.") {
                        filas.forEachIndexed { i, (etiqueta, valor) ->
                            NxFila(principal = valor, secundario = etiqueta, negrita = false, separador = i < filas.lastIndex)
                        }
                    }
                }
                val pendientes = f.solicitudesPendientes.orEmpty()
                if (pendientes.isNotEmpty()) {
                    NxGrupo(titulo = "Espera a dirección") {
                        pendientes.forEachIndexed { i, c ->
                            val suyo = edita && FichaLaboralRules.CAMBIOS.any { it.first == c.tipo }
                            NxFila(
                                principal = FichaLaboralRules.resumen(c.tipo, c.payload),
                                secundario = if (suyo) "Toca para cancelarlo" else null,
                                negrita = false,
                                fin = { NxStatusChip("Pendiente", NxTone.Warning) },
                                onClick = if (suyo) ({ cancelar = c }) else null,
                                separador = i < pendientes.lastIndex,
                            )
                        }
                    }
                }
                if (edita) {
                    NxSecondaryButton(text = "Editar datos personales", onClick = { editando = Editando.DATOS }, modifier = Modifier.fillMaxWidth(), enabled = !envio.ocupado)
                    NxSecondaryButton(text = "Cambiar sueldo, puesto o jefe", onClick = { editando = Editando.CAMBIO }, modifier = Modifier.fillMaxWidth(), enabled = !envio.ocupado)
                }
                val documentos = f.documentos.orEmpty()
                NxGrupo(titulo = "Documentos") {
                    if (documentos.isEmpty()) NxFila(principal = "Sin documentos", negrita = false, separador = false)
                    documentos.forEachIndexed { i, d ->
                        NxFila(
                            principal = FichaLaboralRules.documento(d.tipo),
                            secundario = fecha(d.expiresAt)?.let { "Vence el $it" },
                            onClick = { documento = d },
                            separador = i < documentos.lastIndex,
                        )
                    }
                }
                if (edita) {
                    NxSecondaryButton(text = "Agregar documento", onClick = { editando = Editando.DOCUMENTO }, modifier = Modifier.fillMaxWidth(), enabled = !envio.ocupado)
                }
                val historia = f.timeline.orEmpty()
                if (historia.isNotEmpty()) {
                    NxGrupo(titulo = "Historia") {
                        historia.forEachIndexed { i, e ->
                            NxFila(
                                principal = FichaLaboralRules.evento(e.tipo, e.detalle),
                                secundario = listOfNotNull(fecha(e.createdAt), e.actor?.nombre).joinToString(" · "),
                                negrita = false,
                                separador = i < historia.lastIndex,
                            )
                        }
                    }
                }
            }
        }
    }

    val f = ficha
    when (editando) {
        Editando.DATOS -> if (f != null) HojaDatosPersonales(repo, userId, f.sensibles, { editando = null }, listo)
        Editando.CAMBIO -> HojaCambioLaboral(repo, userId, { editando = null }, listo)
        Editando.CONTRATO -> if (f != null) HojaContrato(repo, userId, f.laborales, { editando = null }, listo)
        Editando.DOCUMENTO -> HojaDocumentoNuevo(repo, userId, { editando = null }, listo)
        null -> Unit
    }
    documento?.let { HojaDocumentoAbierto(repo, it, f?.permisosVista?.puedeEditar == true, { documento = null }, listo) }
    cancelar?.let { c ->
        Confirmar(
            titulo = "¿Cancelar este cambio?",
            texto = "${FichaLaboralRules.resumen(c.tipo, c.payload)}. Dirección ya no lo verá y puedes capturarlo de nuevo.",
            accion = "Cancelar el cambio",
            onSi = {
                cancelar = null
                envio.enviar("No se pudo cancelar el cambio") {
                    repo.api.cancelarCambio(c.id).close()
                    listo("Cambio cancelado.")
                }
            },
            onNo = { cancelar = null },
        )
    }
}

@Composable
private fun Laborales(l: DatosLaboralesDto?, edita: Boolean, onEditar: () -> Unit) {
    val filas = listOf(
        "Puesto" to l?.puesto,
        "Área" to l?.area,
        "Jefe directo" to l?.manager?.nombre,
        "Contrato" to l?.tipoContrato,
        "Situación" to l?.estadoRRHH,
        "Ingreso" to fecha(l?.fechaIngreso),
        "Fin de contrato" to fecha(l?.contratoVenceAt),
    )
    NxGrupo(titulo = "Datos laborales") {
        filas.forEachIndexed { i, (etiqueta, valor) ->
            NxFila(principal = valor?.trim()?.ifEmpty { null } ?: "Sin registrar", secundario = etiqueta, negrita = false, separador = i < filas.lastIndex)
        }
    }
    if (edita) NxSecondaryButton(text = "Editar contrato e ingreso", onClick = onEditar, modifier = Modifier.fillMaxWidth())
}

@Composable
private fun HojaDatosPersonales(repo: PersonalRepository, userId: Long, sensibles: Map<String, String?>?, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    val antes = remember { FichaLaboralRules.iniciales(sensibles) }
    var datos by remember { mutableStateOf(antes) }
    val cambios = FichaLaboralRules.cambios(antes, datos)
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Datos personales",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar",
        accionHabilitada = cambios.isNotEmpty(),
        accionCargando = envio.ocupado,
        motivoDeshabilitada = if (cambios.isEmpty()) "Cambia algún dato" else null,
        onAccion = {
            envio.enviar("No se pudieron guardar los datos") {
                repo.api.guardarDatos(userId, cambios).close()
                onHecho("Datos guardados.")
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            FichaLaboralRules.DATOS.forEach { c ->
                val valor = datos[c.clave].orEmpty()
                val poner: (String) -> Unit = { nuevo ->
                    val recortado = nuevo.take(c.largo)
                    datos = datos + (c.clave to if (c.mayusculas) recortado.uppercase() else recortado)
                }
                if (c.teclado == FichaLaboralRules.Teclado.FECHA) {
                    DatePickerField(label = c.etiqueta, value = valor, onValueChange = poner)
                } else {
                    NxFormTextField(
                        value = valor,
                        onValueChange = poner,
                        label = c.etiqueta,
                        keyboardType = when (c.teclado) {
                            FichaLaboralRules.Teclado.NUMERO -> KeyboardType.Number
                            FichaLaboralRules.Teclado.TELEFONO -> KeyboardType.Phone
                            FichaLaboralRules.Teclado.CORREO -> KeyboardType.Email
                            else -> KeyboardType.Text
                        },
                    )
                }
            }
            Text("La CLABE lleva 18 dígitos y el banco se detecta solo.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
    }
}

/** Dirección aprueba el sueldo, el puesto y el jefe; si lo captura dirección, se aplica al momento. */
@Composable
private fun HojaCambioLaboral(repo: PersonalRepository, userId: Long, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    var tipo by rememberSaveable { mutableStateOf(FichaLaboralRules.SUELDO) }
    var valor by rememberSaveable { mutableStateOf("") }
    var comentario by rememberSaveable { mutableStateOf("") }
    var jefe by remember { mutableStateOf<EmpleadoRefDto?>(null) }
    val mandar = if (tipo == FichaLaboralRules.JEFE) jefe?.id?.toString().orEmpty() else valor
    val falta = if (tipo == FichaLaboralRules.JEFE && jefe?.id == userId) "Nadie puede ser su propio jefe" else FichaLaboralRules.faltaCambio(tipo, mandar)
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Cambiar sueldo, puesto o jefe",
        subtitulo = "Dirección lo aprueba. Mientras tanto sigue lo que ya tenía.",
        fraccionDeAlto = 0.8f,
        etiquetaAccion = "Enviar",
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudo enviar el cambio") {
                val r = repo.api.pedirCambio(CambioLaboralBody(userId, tipo, FichaLaboralRules.valorDeCambio(tipo, mandar), comentario.trim().ifEmpty { null }))
                onHecho(if (r.estado == "APROBADA") "Cambio aplicado." else "Enviado a dirección.")
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            PickerField(
                label = "Qué cambia",
                value = FichaLaboralRules.CAMBIOS.first { it.first == tipo }.second,
                placeholder = "Elige",
                options = FichaLaboralRules.CAMBIOS,
                optionText = { it.second },
                onPick = { it?.let { c -> tipo = c.first; valor = "" } },
                allowClear = false,
            )
            when (tipo) {
                FichaLaboralRules.JEFE -> ElegirPersona(repo, jefe) { jefe = it }
                FichaLaboralRules.PUESTO -> NxFormTextField(value = valor, onValueChange = { valor = it }, label = "Puesto nuevo")
                else -> NxFormTextField(value = valor, onValueChange = { valor = it }, label = "Sueldo semanal nuevo", keyboardType = KeyboardType.Decimal)
            }
            NxFormTextField(value = comentario, onValueChange = { comentario = it }, label = "Comentario (opcional)", singleLine = false, minLines = 2)
        }
    }
}

@Composable
private fun HojaContrato(repo: PersonalRepository, userId: Long, l: DatosLaboralesDto?, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    val finAntes = l?.contratoVenceAt.orEmpty().take(10)
    var contrato by rememberSaveable { mutableStateOf(l?.tipoContrato ?: FichaLaboralRules.CONTRATOS.first()) }
    var situacion by rememberSaveable { mutableStateOf(l?.estadoRRHH ?: FichaLaboralRules.SITUACIONES.first()) }
    var ingreso by rememberSaveable { mutableStateOf(l?.fechaIngreso.orEmpty().take(10)) }
    var fin by rememberSaveable { mutableStateOf(finAntes) }
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Contrato e ingreso",
        etiquetaAccion = "Guardar",
        accionCargando = envio.ocupado,
        onAccion = {
            envio.enviar("No se pudo guardar") {
                repo.api.guardarContrato(userId, ContratoBody(contrato, situacion, ingreso.ifBlank { null })).close()
                if (fin != finAntes) repo.api.guardarFinDeContrato(userId, FinDeContratoBody(fin)).close()
                onHecho("Datos guardados.")
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            Elegir("Contrato", FichaLaboralRules.CONTRATOS, contrato) { contrato = it }
            Elegir("Situación", FichaLaboralRules.SITUACIONES, situacion) { situacion = it }
            DatePickerField(label = "Fecha de ingreso", value = ingreso, onValueChange = { ingreso = it })
            DatePickerField(label = "Fin de contrato (vacío si es indeterminado)", value = fin, onValueChange = { fin = it })
        }
    }
}

@Composable
private fun Elegir(etiqueta: String, opciones: List<String>, elegida: String, onElegir: (String) -> Unit) = PickerField(
    label = etiqueta,
    value = elegida,
    placeholder = "Elige",
    options = opciones,
    optionText = { it },
    onPick = { it?.let(onElegir) },
    allowClear = false,
)

@Composable
private fun HojaDocumentoNuevo(repo: PersonalRepository, userId: Long, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    var tipo by rememberSaveable { mutableStateOf("INE") }
    var vence by rememberSaveable { mutableStateOf("") }
    var archivo by remember { mutableStateOf<ComprobanteAdjunto?>(null) }
    val falta = if (archivo == null) "Agrega la foto o el PDF" else null
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Agregar documento",
        fraccionDeAlto = 0.8f,
        etiquetaAccion = "Guardar",
        accionHabilitada = falta == null,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = falta,
        onAccion = {
            envio.enviar("No se pudo guardar el documento") {
                val url = archivo!!.let { repo.subir(it.bytes, it.nombre, it.mime, firmado = false) }
                repo.api.agregarDocumento(DocumentoLaboralBody(userId, tipo, url, vence.ifBlank { null })).close()
                onHecho("Documento guardado.")
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            PickerField(
                label = "Documento",
                value = FichaLaboralRules.documento(tipo),
                placeholder = "Elige",
                options = FichaLaboralRules.DOCUMENTOS,
                optionText = { it.second },
                onPick = { it?.let { d -> tipo = d.first } },
                allowClear = false,
            )
            CampoDeComprobante(
                comprobante = archivo,
                enabled = !envio.ocupado,
                onCambio = { archivo = it },
                titulo = "Foto o PDF",
                tituloCamara = FichaLaboralRules.documento(tipo),
                ayudaCamara = "Encuadra el documento completo y que se lea.",
                quitar = "Quitar",
            )
            DatePickerField(label = "Vence (opcional)", value = vence, onValueChange = { vence = it })
        }
    }
}

@Composable
private fun HojaDocumentoAbierto(repo: PersonalRepository, d: DocumentoLaboralDto, edita: Boolean, onCerrar: () -> Unit, onHecho: (String) -> Unit) {
    val envio = recordarEnvio()
    var quitar by remember { mutableStateOf(false) }
    val nombre = FichaLaboralRules.documento(d.tipo)
    NxSheet(
        onDismiss = onCerrar,
        titulo = nombre,
        subtitulo = fecha(d.expiresAt)?.let { "Vence el $it" },
        etiquetaDestructiva = if (edita) "Quitar" else null,
        onDestructiva = if (edita && !envio.ocupado) ({ quitar = true }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { NxErrorBlock(it) }
            val url = d.archivoUrl.orEmpty()
            if (Regex("\\.(jpe?g|png|webp|heic)$", RegexOption.IGNORE_CASE).containsMatchIn(url)) {
                ProtectedImage(
                    url = url,
                    contentDescription = nombre,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                    contentScale = ContentScale.FillWidth,
                )
            } else {
                ProtectedPdfButton(url = url, label = "Ver el documento", title = nombre)
            }
        }
    }
    if (quitar) {
        Confirmar(
            titulo = "¿Quitar $nombre?",
            texto = "Sale del expediente. Queda anotado quién lo quitó.",
            accion = "Quitar",
            onSi = {
                quitar = false
                envio.enviar("No se pudo quitar el documento") {
                    repo.api.quitarDocumento(d.id).close()
                    onHecho("Documento quitado.")
                }
            },
            onNo = { quitar = false },
        )
    }
}
