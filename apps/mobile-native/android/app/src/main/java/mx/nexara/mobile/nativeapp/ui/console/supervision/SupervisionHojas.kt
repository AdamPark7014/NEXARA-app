package mx.nexara.mobile.nativeapp.ui.console.supervision

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.PersonaCierreDto
import mx.nexara.mobile.nativeapp.data.api.PlanDiarioDto
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoHora
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

private enum class PasoRenglon { DATOS, PERSONA, LIGA }

/** Cuántas opciones se pintan sin buscar: la lista completa puede ser de cientos. */
private const val OPCIONES_A_LA_VISTA = 40

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

@Composable
private fun TextoError(texto: String?) {
    texto?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}

/** Una actividad del plan: quién, qué, a qué hora y de qué proyecto o cliente. Elegir es otro paso de la MISMA hoja. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaRenglon(vm: SupervisionViewModel, inicial: PlanRenglonDto, nuevo: Boolean, onCerrar: () -> Unit) {
    val equipo by vm.equipo.collectAsState()
    var r by remember(inicial.id) { mutableStateOf(inicial) }
    var paso by remember { mutableStateOf(PasoRenglon.DATOS) }
    val falta = SupervisionRules.faltaEnRenglon(r)

    if (paso != PasoRenglon.DATOS) {
        NxSheet(
            onDismiss = { paso = PasoRenglon.DATOS },
            titulo = if (paso == PasoRenglon.PERSONA) "¿Quién lo hace?" else "¿De qué proyecto o cliente?",
            fraccionDeAlto = 0.88f,
            etiquetaCancelar = "Volver",
        ) {
            if (paso == PasoRenglon.PERSONA) {
                ElegirPersona(vm, r.personaId) { id, nombre ->
                    r = r.copy(personaId = id, personaNombre = nombre)
                    paso = PasoRenglon.DATOS
                }
            } else {
                ElegirLiga(vm) { liga ->
                    r = r.copy(
                        proyectoId = liga?.proyectoId,
                        proyectoNombre = liga?.nombre?.takeIf { liga.proyectoId != null },
                        clienteId = liga?.clienteId,
                        clienteNombre = liga?.nombre?.takeIf { liga.proyectoId == null },
                    )
                    paso = PasoRenglon.DATOS
                }
            }
        }
        return
    }

    NxSheet(
        onDismiss = onCerrar,
        titulo = if (nuevo) "Agregar al plan" else "Cambiar",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Listo",
        accionHabilitada = falta == null,
        onAccion = {
            vm.guardarRenglon(r)
            onCerrar()
        },
        etiquetaDestructiva = if (nuevo) null else "Quitar del plan",
        onDestructiva = {
            vm.quitarRenglon(r.id)
            onCerrar()
        },
    ) {
        NxGrupo(color = NxColors.Surface) {
            NxFila(
                principal = r.personaNombre?.takeIf { it.isNotBlank() } ?: "¿Quién lo hace?",
                secundario = equipo.firstOrNull { it.id == r.personaId }?.puesto,
                inicio = { NxAvatar(r.personaNombre, fotoUrl = equipo.firstOrNull { it.id == r.personaId }?.avatarUrl) },
                onClick = { paso = PasoRenglon.PERSONA },
                separador = false,
            )
        }
        NxFormTextField(
            value = r.actividad.orEmpty(),
            onValueChange = { r = r.copy(actividad = it.take(500)) },
            label = "¿Qué va a hacer?",
            singleLine = false,
            minLines = 2,
        )
        NxGrupo(color = NxColors.Surface) {
            NxFila(
                principal = SupervisionRules.ligaDe(r) ?: "Proyecto o cliente (opcional)",
                onClick = { paso = PasoRenglon.LIGA },
                negrita = SupervisionRules.ligaDe(r) != null,
                separador = false,
            )
        }
        CampoHora("Hora (opcional)", r.horarioEstimado.orEmpty(), { r = r.copy(horarioEstimado = it) }, Modifier.fillMaxWidth())
        if (!r.horarioEstimado.isNullOrBlank()) NxTextButton("Quitar la hora", onClick = { r = r.copy(horarioEstimado = null) })
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SupervisionRules.PRIORIDADES.forEach { (clave, texto) ->
                NxFilterPill(label = "Prioridad ${texto.lowercase()}", count = null, selected = (r.prioridad ?: "media") == clave, onClick = { r = r.copy(prioridad = clave) })
            }
        }
        NxFormTextField(value = r.como.orEmpty(), onValueChange = { r = r.copy(como = it.take(800)) }, label = "Cómo o hasta dónde (opcional)", singleLine = false)
        NxFormTextField(
            value = r.porque.orEmpty(),
            onValueChange = { r = r.copy(porque = it.take(800)) },
            label = "Para qué (opcional)",
            singleLine = false,
            imeAction = ImeAction.Done,
        )
        falta?.let { Nota(it) }
    }
}

@Composable
private fun ElegirPersona(vm: SupervisionViewModel, elegida: Long?, onElegir: (Long, String) -> Unit) {
    val equipo by vm.equipo.collectAsState()
    var busca by rememberSaveable { mutableStateOf("") }
    if (equipo.size > 8) NxSearchField(value = busca, onValueChange = { busca = it }, placeholder = "Buscar por nombre")
    val visibles = equipo.filter { it.id != null && it.nombre.orEmpty().contains(busca.trim(), ignoreCase = true) }
    if (visibles.isEmpty()) {
        Nota(if (busca.isBlank()) "No se pudo leer a tu equipo. Vuelve y jala la pantalla hacia abajo para reintentar." else "Nadie se llama así.")
        return
    }
    NxGrupo(color = NxColors.Surface) {
        visibles.forEachIndexed { i, p ->
            NxFila(
                principal = p.nombre.orEmpty(),
                secundario = p.puesto,
                inicio = { NxAvatar(p.nombre, fotoUrl = p.avatarUrl) },
                onClick = { p.id?.let { onElegir(it, p.nombre.orEmpty()) } },
                negrita = p.id == elegida,
                separador = i < visibles.lastIndex,
            )
        }
    }
}

@Composable
private fun ElegirLiga(vm: SupervisionViewModel, onElegir: (LigaDePlan?) -> Unit) {
    val ligas by vm.ligas.collectAsState()
    val error by vm.errorLigas.collectAsState()
    var busca by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(Unit) { vm.cargarLigas() }
    NxSearchField(value = busca, onValueChange = { busca = it }, placeholder = "Buscar proyecto o cliente")
    val todas = ligas
    if (todas == null) {
        val fallo = error
        if (fallo != null) NxErrorBlock(fallo, onRetry = vm::cargarLigas) else NxSkeletonList(itemCount = 5, itemHeight = 56.dp)
        return
    }
    val texto = busca.trim()
    val hallados = todas.filter { it.nombre.contains(texto, ignoreCase = true) || it.detalle.orEmpty().contains(texto, ignoreCase = true) }
    NxGrupo(color = NxColors.Surface, pie = if (hallados.size > OPCIONES_A_LA_VISTA) "Hay más. Escribe parte del nombre para encontrarlos." else null) {
        val visibles = hallados.take(OPCIONES_A_LA_VISTA)
        if (texto.isEmpty()) NxFila(principal = "Ninguno, es trabajo interno", onClick = { onElegir(null) }, separador = visibles.isNotEmpty())
        visibles.forEachIndexed { i, l ->
            NxFila(principal = l.nombre, secundario = l.detalle, onClick = { onElegir(l) }, separador = i < visibles.lastIndex)
        }
        if (visibles.isEmpty() && texto.isNotEmpty()) NxFila(principal = "Nada con ese nombre", negrita = false, separador = false)
    }
}

@Composable
internal fun HojaPegar(vm: SupervisionViewModel, onCerrar: () -> Unit) {
    var texto by rememberSaveable { mutableStateOf("") }
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Varias de una vez",
        abrirCompleta = true,
        etiquetaAccion = "Agregar al plan",
        accionHabilitada = texto.isNotBlank(),
        onAccion = {
            vm.agregarDeTexto(texto)
            onCerrar()
        },
    ) {
        Nota("Escribe o dicta una por renglón, con el nombre primero. Por ejemplo: «Ana: instalar 4 cámaras».")
        NxFormTextField(value = texto, onValueChange = { texto = it }, label = "Actividades", singleLine = false, minLines = 6, imeAction = ImeAction.Default)
    }
}

/** Un renglón de un plan recibido, completo antes de programarlo. */
@Composable
internal fun HojaDeRenglon(
    vm: SupervisionViewModel,
    envio: EnvioSupervision,
    plan: PlanDiarioDto,
    r: PlanRenglonDto,
    onAbrirActividad: (Long) -> Unit,
    onCerrar: () -> Unit,
    onListo: () -> Unit,
) {
    val sePuede = plan.estado != "DEVUELTO"
    NxSheet(
        onDismiss = onCerrar,
        titulo = r.actividad.orEmpty(),
        subtitulo = SupervisionRules.detalle(r),
        abrirCompleta = true,
        etiquetaAccion = if (sePuede) "Programar" else null,
        accionHabilitada = r.personaId != null,
        accionCargando = envio.enviando,
        onAccion = if (sePuede) ({ vm.programar(plan, r, onListo) }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        val datos = listOf("Cómo" to r.como, "Para qué" to r.porque, "Cliente" to r.clienteNombre, "Proyecto" to r.proyectoNombre)
            .filter { !it.second.isNullOrBlank() }
        if (datos.isNotEmpty()) {
            NxGrupo(color = NxColors.Surface) {
                datos.forEachIndexed { i, (que, valor) ->
                    NxFila(principal = que, secundario = valor, negrita = false, separador = i < datos.lastIndex, maxLineasSecundario = 12)
                }
            }
        }
        if (!sePuede) Nota("Lo devolviste: se programa cuando lo corrijan y lo vuelvan a mandar.")
        if (sePuede && r.personaId == null) Nota("No trae persona. Devuélvelo para que digan quién lo hace.")
        r.actividadCreadaId?.let { id -> NxTextButton("Abrir la actividad", onClick = { onAbrirActividad(id) }) }
        TextoError(envio.error)
    }
}

@Composable
internal fun HojaDevolver(vm: SupervisionViewModel, envio: EnvioSupervision, plan: PlanDiarioDto, onCerrar: () -> Unit, onListo: () -> Unit) {
    var nota by rememberSaveable { mutableStateOf("") }
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Devolver el plan",
        subtitulo = plan.autor?.nombre,
        abrirCompleta = true,
        etiquetaAccion = "Devolver",
        accionHabilitada = nota.trim().length >= 3,
        accionCargando = envio.enviando,
        onAccion = { vm.devolver(plan, nota, onListo) },
    ) {
        NxFormTextField(value = nota, onValueChange = { nota = it.take(500) }, label = "¿Qué le falta o qué cambia?", singleLine = false, minLines = 3, imeAction = ImeAction.Done)
        Nota("Le llega el aviso con tu nota y lo vuelve a mandar corregido.")
        TextoError(envio.error)
    }
}

@Composable
internal fun HojaPersonaDelCierre(p: PersonaCierreDto, onAbrirActividad: (Long) -> Unit, onCerrar: () -> Unit) {
    NxSheet(
        onDismiss = onCerrar,
        titulo = p.nombre.orEmpty(),
        subtitulo = SupervisionRules.asistencia(p) ?: "Llegó a tiempo",
        abrirCompleta = true,
        etiquetaCancelar = "Cerrar",
    ) {
        val suyas = p.actividades.orEmpty()
        if (suyas.isEmpty()) {
            Nota("Sin actividades ese día.")
        } else {
            NxGrupo(color = NxColors.Surface) {
                suyas.forEachIndexed { i, a ->
                    NxFila(
                        principal = a.titulo.orEmpty(),
                        secundario = a.estatus,
                        onClick = a.id?.let { id ->
                            {
                                onCerrar()
                                onAbrirActividad(id)
                            }
                        },
                        separador = i < suyas.lastIndex,
                    )
                }
            }
        }
    }
}

@Composable
internal fun HojaEntregar(vm: SupervisionViewModel, envio: EnvioSupervision, onCerrar: () -> Unit, onListo: () -> Unit) {
    var comentario by rememberSaveable { mutableStateOf("") }
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Entregar a dirección",
        abrirCompleta = true,
        etiquetaAccion = "Entregar",
        accionCargando = envio.enviando,
        onAccion = { vm.entregarCierre(comentario, onListo) },
    ) {
        NxFormTextField(
            value = comentario,
            onValueChange = { comentario = it.take(2000) },
            label = "Comentario para dirección (opcional)",
            singleLine = false,
            minLines = 4,
            imeAction = ImeAction.Done,
        )
        Nota("Dirección recibe el aviso con las cifras de hoy y el detalle por persona.")
        TextoError(envio.error)
    }
}
