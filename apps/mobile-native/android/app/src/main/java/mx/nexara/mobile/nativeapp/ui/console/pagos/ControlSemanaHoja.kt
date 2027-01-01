package mx.nexara.mobile.nativeapp.ui.console.pagos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ControlSemanaDto
import mx.nexara.mobile.nativeapp.data.api.DiaControlDto
import mx.nexara.mobile.nativeapp.data.api.FilaControlDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ControlSemanaRepository
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/** El control semanal en el panel derecho de la tableta: negativo, no es el id de nadie. */
internal const val ID_CONTROL_SEMANA = -1L

/** La gente de la semana puesta en la propia pantalla (RH no ve dinero): quien faltó va primero y un toque abre sus días. */
@Composable
internal fun EquipoDeLaSemana(lunes: LocalDate, vuelta: Int, onAbrir: (Long) -> Unit) {
    val context = LocalContext.current
    val repo = remember(context) { ControlSemanaRepository(context) }
    var datos by remember { mutableStateOf<ControlSemanaDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    LaunchedEffect(vuelta, intento) {
        try {
            datos = repo.semana(lunes.toString())
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            datos = null
            error = e.toUserMessage("No se pudo leer la semana")
        }
    }
    val c = datos
    val falla = error
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        when {
            falla != null -> NxErrorBlock(falla, onRetry = { error = null; intento++ })
            c == null -> NxSkeletonList(itemCount = 6, itemHeight = 56.dp)
            c.filas.isNullOrEmpty() -> NotaDeSemana("No hay personas con nómina en esta semana.")
            else -> {
                val grupos = ControlSemanaRules.porFaltas(c.filas)
                val primera = grupos.flatMap { it.second }.firstNotNullOfOrNull { it.userId }
                NxAbrirPrimero(ID_CONTROL_SEMANA.takeIf { primera != null }) { primera?.let(onAbrir) }
                NotaDeSemana(ControlSemanaRules.resumenEquipo(c.filas))
                grupos.forEach { (titulo, filas) ->
                    NxGrupo(titulo = "$titulo · ${filas.size}") {
                        filas.forEachIndexed { i, f ->
                            NxFila(
                                principal = f.nombre.orEmpty().ifEmpty { "Sin nombre" },
                                secundario = ControlSemanaRules.resumenPersona(f),
                                onClick = f.userId?.let { id -> { onAbrir(id) } },
                                separador = i < filas.lastIndex,
                            )
                        }
                    }
                }
            }
        }
    }
}

private enum class FormularioDeSemana { Descuento, Ajuste, Nota, Reabrir }

/**
 * «Control de la semana»: la gente con sus faltas y horas; al tocar a alguien se corrigen sus días, sus descuentos y su pago.
 * Al final, cerrar o reabrir. Una sola hoja a la vez. Espejo: `ControlSemanaView.swift`.
 */
@Composable
internal fun ControlSemanaHoja(lunes: LocalDate, personaInicial: Long? = null, onCambio: () -> Unit, onCerrar: () -> Unit) {
    val context = LocalContext.current
    val repo = remember(context) { ControlSemanaRepository(context) }
    val scope = rememberCoroutineScope()
    val semana = lunes.toString()
    var datos by remember { mutableStateOf<ControlSemanaDto?>(null) }
    var errorCarga by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var persona by remember { mutableStateOf(personaInicial) }
    var dia by remember { mutableStateOf<String?>(null) }
    var formulario by remember { mutableStateOf<FormularioDeSemana?>(null) }
    var ocupado by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    var cerrando by remember { mutableStateOf(false) }

    LaunchedEffect(semana, intento) {
        try {
            datos = repo.semana(semana)
            errorCarga = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            // Con dinero no se deja lo viejo a la vista.
            datos = null
            errorCarga = e.toUserMessage("No se pudo leer la semana")
        }
    }

    /** Guarda y vuelve a leer: lo que se ve siempre es lo que dejó el servidor. */
    fun hacer(falla: String, accion: suspend () -> String?) {
        if (ocupado) return
        ocupado = true
        error = null
        aviso = null
        scope.launch {
            try {
                aviso = accion()
                dia = null
                formulario = null
                onCambio()
                intento++
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                error = e.toUserMessage(falla)
            } finally {
                ocupado = false
            }
        }
    }

    val c = datos
    val fila = c?.filas.orEmpty().firstOrNull { it.userId == persona }
    val userId = fila?.userId
    val fechaElegida = dia
    val diaElegido = fila?.dias.orEmpty().firstOrNull { fechaElegida != null && it.fecha == fechaElegida }
    val abierto = formulario
    val volver = {
        if (!ocupado) {
            dia = null
            formulario = null
            error = null
        }
    }

    when {
        c != null && fila != null && userId != null && diaElegido != null -> HojaDia(diaElegido, ocupado, error, volver) { lugar ->
            hacer("No se pudo cambiar el día") {
                repo.cambiarDia(semana, userId, diaElegido.fecha.orEmpty(), lugar)
                null
            }
        }

        c != null && abierto == FormularioDeSemana.Reabrir -> HojaTexto(
            titulo = "Reabrir la semana",
            subtitulo = "Los pagos que ya se hicieron no se tocan.",
            etiqueta = "Motivo",
            inicial = "",
            accion = "Reabrir",
            maximo = 300,
            falta = ControlSemanaRules::faltaReabrir,
            ocupado = ocupado,
            error = error,
            onVolver = volver,
        ) { motivo ->
            hacer("No se pudo reabrir la semana") {
                repo.reabrir(semana, motivo).avisos.orEmpty().joinToString(" ").ifBlank { "Semana reabierta: ya se puede corregir." }
            }
        }

        c != null && fila != null && userId != null && abierto == FormularioDeSemana.Nota -> HojaTexto(
            titulo = "Nota de la semana",
            subtitulo = fila.nombre,
            etiqueta = "Nota",
            inicial = fila.notaFila.orEmpty(),
            accion = "Guardar",
            maximo = 500,
            falta = { if (it.trim() == fila.notaFila.orEmpty().trim()) "Todavía no cambias nada" else null },
            ocupado = ocupado,
            error = error,
            onVolver = volver,
        ) { nota ->
            hacer("No se pudo guardar la nota") {
                repo.guardarNota(semana, userId, nota)
                null
            }
        }

        c != null && fila != null && userId != null && abierto == FormularioDeSemana.Descuento -> HojaDescuento(fila, ocupado, error, volver) { concepto, centavos ->
            hacer("No se pudo agregar el descuento") {
                repo.agregarDescuento(semana, userId, concepto, centavos)
                null
            }
        }

        c != null && fila != null && userId != null && abierto == FormularioDeSemana.Ajuste -> HojaAjuste(fila, ocupado, error, volver) { centavos, motivo ->
            hacer("No se pudo ajustar el pago") {
                repo.ajustarPago(semana, userId, centavos, motivo)
                "Ajuste guardado."
            }
        }

        c != null && fila != null && userId != null -> HojaPersona(
            fila = fila,
            c = c,
            ocupado = ocupado,
            error = error,
            aviso = aviso,
            onDia = { error = null; dia = it },
            onAbrir = { error = null; formulario = it },
            onAceptar = {
                hacer("No se pudieron aceptar los descuentos") {
                    repo.aceptarSugeridos(semana, userId)
                    null
                }
            },
            onQuitar = { id ->
                hacer("No se pudo quitar el descuento") {
                    repo.quitarDescuento(id)
                    null
                }
            },
            onVolver = {
                if (!ocupado) {
                    error = null
                    aviso = null
                    if (personaInicial != null) onCerrar() else persona = null
                }
            },
        )

        else -> NxSheet(

            idEnPanel = ID_CONTROL_SEMANA,
            onDismiss = { if (!ocupado) onCerrar() },
            titulo = "Control de la semana",
            subtitulo = PagoSemanalRules.titulo(lunes),
            fraccionDeAlto = 0.92f,
        ) {
            val falla = errorCarga
            when {
                falla != null -> NxErrorBlock(falla, onRetry = { errorCarga = null; intento++ })
                c == null -> NxSkeletonList(itemCount = 6, itemHeight = 56.dp)
                c.filas.isNullOrEmpty() -> NotaDeSemana("No hay personas con nómina en esta semana.")
                else -> {
                    NotaDeSemana(ControlSemanaRules.estado(c))
                    if (personaInicial != null) NotaDeSemana("Esa persona no está en la nómina de esta semana.", NxColors.WarningText)
                    aviso?.let { NotaDeSemana(it, NxColors.Slate) }
                    error?.let { NotaDeSemana(it, NxColors.DangerText) }
                    NxGrupo {
                        ControlSemanaRules.porDecidirPrimero(c.filas).forEachIndexed { i, f ->
                            val pendiente = ControlSemanaRules.faltaDecidir(f)
                            NxFila(
                                principal = f.nombre.orEmpty().ifEmpty { "Sin nombre" },
                                secundario = ControlSemanaRules.resumenPersona(f).takeUnless { pendiente },
                                extra = if (pendiente) ({ Text(ControlSemanaRules.resumenPersona(f), style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText) }) else null,
                                onClick = if (ocupado) null else ({ error = null; aviso = null; persona = f.userId }),
                                separador = i < c.filas.lastIndex,
                            )
                        }
                    }
                    if (c.permisos?.cerrar == true && !ControlSemanaRules.cerrada(c)) {
                        NxSecondaryButton("Cerrar la semana", onClick = { cerrando = true }, modifier = Modifier.fillMaxWidth(), loading = ocupado)
                    }
                    if (c.permisos?.reabrir == true && ControlSemanaRules.cerrada(c)) {
                        NxSecondaryButton(
                            "Reabrir la semana",
                            onClick = { error = null; formulario = FormularioDeSemana.Reabrir },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = !ocupado,
                        )
                    }
                }
            }
        }
    }

    if (cerrando && c != null) {
        AlertDialog(
            onDismissRequest = { cerrando = false },
            title = { Text("¿Cerrar la semana?", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate) },
            text = { Text(ControlSemanaRules.textoCierre(c.filas.orEmpty()), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) },
            confirmButton = {
                TextButton(onClick = {
                    cerrando = false
                    hacer("No se pudo cerrar la semana") { ControlSemanaRules.resultadoCierre(repo.cerrar(semana)) }
                }) { Text("Sí, cerrar") }
            },
            dismissButton = { TextButton(onClick = { cerrando = false }) { Text("Todavía no") } },
        )
    }
}

@Composable
private fun HojaPersona(
    fila: FilaControlDto,
    c: ControlSemanaDto,
    ocupado: Boolean,
    error: String?,
    aviso: String?,
    onDia: (String) -> Unit,
    onAbrir: (FormularioDeSemana) -> Unit,
    onAceptar: () -> Unit,
    onQuitar: (String) -> Unit,
    onVolver: () -> Unit,
) {
    val editar = c.permisos?.editar == true
    val verMontos = c.permisos?.verMontos == true
    NxSheet(
        idEnPanel = ID_CONTROL_SEMANA,
        onDismiss = onVolver,
        titulo = fila.nombre.orEmpty().ifEmpty { "Sin nombre" },
        subtitulo = ControlSemanaRules.resumenPersona(fila),
        fraccionDeAlto = 0.92f,
        etiquetaCancelar = "Atrás",
    ) {
        if (!editar) {
            NotaDeSemana(if (ControlSemanaRules.cerrada(c)) "La semana está cerrada: para corregir hay que reabrirla." else "Solo consulta: corregir es de dirección y RH.")
        }
        aviso?.let { NotaDeSemana(it, NxColors.Slate) }
        error?.let { NotaDeSemana(it, NxColors.DangerText) }
        val dias = fila.dias.orEmpty()
        if (dias.isNotEmpty()) {
            NxGrupo(titulo = "Días") {
                dias.forEachIndexed { i, d ->
                    NxFila(
                        principal = HorariosRules.diaConMayuscula(d.fecha),
                        secundario = ControlSemanaRules.detalleDia(d),
                        fin = {
                            Text(
                                ControlSemanaRules.lugar(d),
                                style = MaterialTheme.typography.bodyMedium,
                                color = if (d.lugar == "Falta") NxColors.WarningText else NxColors.Slate,
                            )
                        },
                        onClick = if (editar && !ocupado) ({ onDia(d.fecha.orEmpty()) }) else null,
                        flecha = editar,
                        separador = i < dias.lastIndex,
                    )
                }
            }
        }
        if (verMontos) {
            val descuentos = fila.descuentos.orEmpty()
            NxGrupo(titulo = "Descuentos") {
                if (descuentos.isEmpty()) NxFila(principal = "Sin descuentos esta semana", separador = false, negrita = false)
                descuentos.forEachIndexed { i, d ->
                    val id = d.id
                    val propio = d.sugerido != true || d.aceptado == true
                    NxFila(
                        principal = d.concepto.orEmpty(),
                        secundario = "${PagoSemanalRules.pesos(d.monto)} · ${ControlSemanaRules.detalleDescuento(d)}",
                        fin = if (editar && propio && id != null) {
                            { NxTextButton("Quitar", onClick = { onQuitar(id) }, enabled = !ocupado, contentColor = NxColors.DangerText) }
                        } else {
                            null
                        },
                        separador = i < descuentos.lastIndex,
                    )
                }
            }
            if (editar) {
                val sugeridos = ControlSemanaRules.porAceptar(fila)
                if (sugeridos.isNotEmpty()) {
                    val total = Dinero.pesos(sugeridos.sumOf { PagoSemanalRules.centavos(it.monto) })
                    NxSecondaryButton("Aceptar los sugeridos ($total)", onClick = onAceptar, modifier = Modifier.fillMaxWidth(), loading = ocupado)
                }
                NxTextButton("Agregar descuento", onClick = { onAbrir(FormularioDeSemana.Descuento) }, enabled = !ocupado)
                NxGrupo(titulo = "Pago") {
                    NxFila(
                        principal = "Ajustar lo que se le paga",
                        secundario = "Sumar o restar, con su motivo",
                        onClick = { if (!ocupado) onAbrir(FormularioDeSemana.Ajuste) },
                        separador = false,
                    )
                }
            }
        }
        if (editar || !fila.notaFila.isNullOrBlank()) {
            NxGrupo(titulo = "Nota") {
                NxFila(
                    principal = fila.notaFila?.takeIf { it.isNotBlank() } ?: "Agregar una nota de la semana",
                    onClick = if (editar) ({ if (!ocupado) onAbrir(FormularioDeSemana.Nota) }) else null,
                    maxLineasPrincipal = 4,
                    negrita = false,
                    separador = false,
                )
            }
        }
        fila.avisos.orEmpty().forEach { NotaDeSemana(it) }
    }
}

/** Tocar un lugar lo guarda; no hay botón aparte. */
@Composable
private fun HojaDia(d: DiaControlDto, ocupado: Boolean, error: String?, onVolver: () -> Unit, onElegir: (String?) -> Unit) {
    NxSheet(
        idEnPanel = ID_CONTROL_SEMANA,
        onDismiss = onVolver,
        titulo = HorariosRules.diaConMayuscula(d.fecha),
        subtitulo = ControlSemanaRules.detalleDia(d),
        fraccionDeAlto = 0.92f,
        etiquetaCancelar = "Atrás",
    ) {
        error?.let { NotaDeSemana(it, NxColors.DangerText) }
        NxGrupo(titulo = "¿Qué fue ese día?") {
            ControlSemanaRules.LUGARES.forEachIndexed { i, lugar ->
                NxFila(
                    principal = lugar,
                    negrita = lugar == d.lugar,
                    fin = if (lugar == d.lugar) ({ Text("Ahora", style = MaterialTheme.typography.bodySmall, color = NxColors.BrandDark) }) else null,
                    onClick = if (ocupado || lugar == d.lugar) null else ({ onElegir(lugar) }),
                    flecha = false,
                    separador = i < ControlSemanaRules.LUGARES.lastIndex,
                )
            }
        }
        if (d.lugarOrigen == "manual") {
            NxTextButton("Volver a lo que calcula el sistema", onClick = { onElegir(null) }, enabled = !ocupado)
        }
        if (ocupado) NotaDeSemana("Guardando…")
    }
}

@Composable
private fun HojaDescuento(fila: FilaControlDto, ocupado: Boolean, error: String?, onVolver: () -> Unit, onGuardar: (String, Long) -> Unit) {
    var concepto by remember { mutableStateOf("") }
    var importe by remember { mutableStateOf("") }
    val falta = ControlSemanaRules.faltaDescuento(concepto, importe)
    NxSheet(
        idEnPanel = ID_CONTROL_SEMANA,
        onDismiss = onVolver,
        titulo = "Agregar descuento",
        subtitulo = fila.nombre,
        etiquetaAccion = "Agregar",
        accionHabilitada = falta == null && !ocupado,
        accionCargando = ocupado,
        motivoDeshabilitada = falta,
        onAccion = { Dinero.parsearCentavos(importe)?.let { if (falta == null) onGuardar(concepto.trim(), it) } },
    ) {
        NxFormTextField(value = concepto, onValueChange = { concepto = it.take(120) }, label = "Concepto (préstamo, uniforme…)")
        CampoImporte(valor = importe, onValorChange = { importe = it }, label = "¿Cuánto?", enabled = !ocupado)
        error?.let { NotaDeSemana(it, NxColors.DangerText) }
    }
}

@Composable
private fun HojaAjuste(fila: FilaControlDto, ocupado: Boolean, error: String?, onVolver: () -> Unit, onGuardar: (Long, String) -> Unit) {
    var resta by remember { mutableStateOf(false) }
    var importe by remember { mutableStateOf("") }
    var motivo by remember { mutableStateOf("") }
    val falta = ControlSemanaRules.faltaAjuste(importe, motivo)
    NxSheet(
        idEnPanel = ID_CONTROL_SEMANA,
        onDismiss = onVolver,
        titulo = "Ajustar pago",
        subtitulo = fila.nombre,
        etiquetaAccion = "Guardar",
        accionHabilitada = falta == null && !ocupado,
        accionCargando = ocupado,
        motivoDeshabilitada = falta,
        onAccion = { Dinero.parsearCentavos(importe)?.let { if (falta == null) onGuardar(if (resta) -it else it, motivo.trim()) } },
    ) {
        NxSegmented(options = listOf("Sumar", "Restar"), selectedIndex = if (resta) 1 else 0, onSelect = { resta = it == 1 })
        CampoImporte(valor = importe, onValorChange = { importe = it }, label = "¿Cuánto?", enabled = !ocupado)
        NxFormTextField(value = motivo, onValueChange = { motivo = it.take(500) }, label = "Motivo")
        NotaDeSemana("Queda en «Cómo se calculó» con tu nombre. Para deshacerlo, haz otro ajuste al revés.")
        error?.let { NotaDeSemana(it, NxColors.DangerText) }
    }
}

@Composable
private fun HojaTexto(
    titulo: String,
    subtitulo: String?,
    etiqueta: String,
    inicial: String,
    accion: String,
    maximo: Int,
    falta: (String) -> String?,
    ocupado: Boolean,
    error: String?,
    onVolver: () -> Unit,
    onGuardar: (String) -> Unit,
) {
    var texto by remember { mutableStateOf(inicial) }
    val motivo = falta(texto)
    NxSheet(
        idEnPanel = ID_CONTROL_SEMANA,
        onDismiss = onVolver,
        titulo = titulo,
        subtitulo = subtitulo,
        etiquetaAccion = accion,
        accionHabilitada = motivo == null && !ocupado,
        accionCargando = ocupado,
        motivoDeshabilitada = motivo,
        onAccion = { if (motivo == null) onGuardar(texto.trim()) },
    ) {
        NxFormTextField(value = texto, onValueChange = { texto = it.take(maximo) }, label = etiqueta, singleLine = false, minLines = 3)
        error?.let { NotaDeSemana(it, NxColors.DangerText) }
    }
}

@Composable
private fun NotaDeSemana(texto: String, color: Color = NxColors.Muted) = Text(texto, style = MaterialTheme.typography.bodySmall, color = color)
