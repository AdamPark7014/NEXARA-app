package mx.nexara.mobile.nativeapp.ui.console.supervision

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoHora
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

private enum class PasoRenglon { DATOS, PERSONA, LIGA }

/** Cuántas opciones se pintan sin buscar: la lista completa puede ser de cientos. */
private const val OPCIONES_A_LA_VISTA = 40

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

@Composable
private fun TextoError(texto: String?) {
    texto?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}

/** Una actividad del plan: quién, qué, de qué es y a qué hora. Elegir es otro paso de la MISMA hoja. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaRenglon(vm: SupervisionViewModel, envio: EnvioSupervision, h: HojaSupervision.Editar, onCerrar: () -> Unit, onListo: () -> Unit) {
    val equipo by vm.equipo.collectAsState()
    val todos = equipo?.equipo.orEmpty() + equipo?.otros.orEmpty()
    var r by remember(h.renglon.id) { mutableStateOf(h.renglon) }
    var que by remember(h.renglon.id) {
        mutableStateOf(SupervisionRules.deQueEs(h.renglon) ?: QueEs.PROYECTO.takeIf { !h.renglon.proyectoNombre.isNullOrBlank() } ?: QueEs.SERVICIO.takeIf { !h.renglon.clienteNombre.isNullOrBlank() })
    }
    var paso by remember { mutableStateOf(PasoRenglon.DATOS) }
    val falta = SupervisionRules.faltaEnRenglon(r) ?: SupervisionRules.horaMal(r)

    if (paso != PasoRenglon.DATOS) {
        NxSheet(
            onDismiss = { paso = PasoRenglon.DATOS },
            titulo = when {
                paso == PasoRenglon.PERSONA -> "¿Quién lo hace?"
                que == QueEs.SERVICIO -> "¿De qué cliente?"
                else -> "¿De qué proyecto?"
            },
            fraccionDeAlto = 0.88f,
            etiquetaCancelar = "Volver",
        ) {
            if (paso == PasoRenglon.PERSONA) {
                ElegirPersona(vm, r.personaId) { id, nombre ->
                    r = r.copy(personaId = id, personaNombre = nombre)
                    paso = PasoRenglon.DATOS
                }
            } else {
                ElegirLiga(vm, que) { id, nombre ->
                    r = if (que == QueEs.SERVICIO) {
                        r.copy(clienteId = id, clienteNombre = nombre, proyectoId = null, proyectoNombre = null)
                    } else {
                        r.copy(proyectoId = id, proyectoNombre = nombre, clienteId = null, clienteNombre = null)
                    }
                    paso = PasoRenglon.DATOS
                }
            }
        }
        return
    }

    NxSheet(
        onDismiss = onCerrar,
        titulo = if (h.nuevo) "Agregar al plan" else "Corregir",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = if (h.nuevo) "Agregar" else "Guardar",
        accionHabilitada = falta == null,
        accionCargando = envio.enviando,
        motivoDeshabilitada = falta,
        onAccion = { vm.guardarRenglon(h.destino, r, onListo) },
        etiquetaDestructiva = if (h.nuevo) null else "Quitar del plan",
        onDestructiva = { vm.quitarRenglon(h.destino, r.id, onListo) },
    ) {
        TextoError(envio.error)
        val persona = todos.firstOrNull { it.id == r.personaId }
        NxGrupo(color = NxColors.Surface, pie = SupervisionRules.yaTiene(r.personaId, equipo)) {
            NxFila(
                principal = r.personaNombre?.takeIf { it.isNotBlank() && r.personaId != null } ?: "¿Quién lo hace?",
                secundario = persona?.puesto ?: r.personaNombre?.takeIf { it.isNotBlank() && r.personaId == null }?.let { "El texto decía «$it»." },
                inicio = { NxAvatar(r.personaNombre, fotoUrl = persona?.avatarUrl) },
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
        NxSegmented(
            options = QueEs.entries.map { it.texto },
            selectedIndex = que?.ordinal ?: -1,
            onSelect = { i ->
                val q = QueEs.entries[i]
                que = q
                // Es de una sola cosa: al cambiar se suelta la otra.
                r = r.copy(
                    interna = q == QueEs.INTERNO,
                    proyectoId = r.proyectoId.takeIf { q == QueEs.PROYECTO },
                    proyectoNombre = r.proyectoNombre.takeIf { q == QueEs.PROYECTO },
                    clienteId = r.clienteId.takeIf { q == QueEs.SERVICIO },
                    clienteNombre = r.clienteNombre.takeIf { q == QueEs.SERVICIO },
                )
            },
        )
        when (que) {
            QueEs.INTERNO -> Nota("No se carga a ningún proyecto ni cliente: oficina, compras, capacitación.")
            null -> Nota("Di de qué es: así las horas caen donde deben.")
            else -> NxGrupo(color = NxColors.Surface) {
                NxFila(
                    principal = SupervisionRules.ligaDe(r) ?: if (que == QueEs.PROYECTO) "Elige el proyecto" else "Elige el cliente",
                    onClick = { paso = PasoRenglon.LIGA },
                    negrita = SupervisionRules.deQueEs(r) != null,
                    separador = false,
                )
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            CampoHora("Desde", SupervisionRules.horaDe(r.horarioEstimado)?.toString().orEmpty(), { r = r.copy(horarioEstimado = it) }, Modifier.weight(1f))
            CampoHora("Hasta", r.horarioFin.orEmpty(), { r = r.copy(horarioFin = it) }, Modifier.weight(1f), error = SupervisionRules.horaMal(r))
        }
        if (!r.horarioEstimado.isNullOrBlank() || !r.horarioFin.isNullOrBlank()) {
            NxTextButton("Quitar la hora", onClick = { r = r.copy(horarioEstimado = null, horarioFin = null) })
        }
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
    }
}

/** Mientras no se lee la gente y los proyectos, se espera o se reintenta aquí mismo. */
@Composable
private fun SinEquipo(vm: SupervisionViewModel) {
    val error = vm.errorEquipo.collectAsState().value
    if (error != null) NxErrorBlock(error, onRetry = vm::cargarEquipo) else NxSkeletonList(itemCount = 5, itemHeight = 56.dp)
}

@Composable
private fun ElegirPersona(vm: SupervisionViewModel, elegida: Long?, onElegir: (Long, String) -> Unit) {
    val equipo by vm.equipo.collectAsState()
    var busca by rememberSaveable { mutableStateOf("") }
    val datos = equipo ?: return SinEquipo(vm)
    val grupos = listOf("Tu gente" to datos.equipo.orEmpty(), "De otras áreas" to datos.otros.orEmpty())
        .map { (titulo, gente) -> titulo to gente.filter { it.id != null && it.nombre.orEmpty().contains(busca.trim(), ignoreCase = true) } }
        .filter { it.second.isNotEmpty() }
    if (datos.equipo.orEmpty().size + datos.otros.orEmpty().size > 8) NxSearchField(value = busca, onValueChange = { busca = it }, placeholder = "Buscar por nombre")
    if (grupos.isEmpty()) Nota(if (busca.isBlank()) "No tienes a quién asignarle." else "Nadie se llama así.")
    grupos.forEach { (titulo, gente) ->
        NxGrupo(color = NxColors.Surface, titulo = titulo) {
            gente.forEachIndexed { i, p ->
                NxFila(
                    principal = p.nombre.orEmpty(),
                    secundario = SupervisionRules.yaTiene(p.id, datos) ?: p.puesto,
                    inicio = { NxAvatar(p.nombre, fotoUrl = p.avatarUrl) },
                    onClick = { p.id?.let { onElegir(it, p.nombre.orEmpty()) } },
                    negrita = p.id == elegida,
                    separador = i < gente.lastIndex,
                )
            }
        }
    }
}

@Composable
private fun ElegirLiga(vm: SupervisionViewModel, que: QueEs?, onElegir: (Long, String) -> Unit) {
    val equipo by vm.equipo.collectAsState()
    var busca by rememberSaveable { mutableStateOf("") }
    val datos = equipo ?: return SinEquipo(vm)
    val esCliente = que == QueEs.SERVICIO
    val todas: List<Triple<Long?, String, String?>> =
        if (esCliente) datos.clientes.orEmpty().map { Triple(it.id, it.nombre.orEmpty(), null) } else datos.proyectos.orEmpty().map { Triple(it.id, it.nombre.orEmpty(), it.cliente) }
    if (todas.isEmpty()) return Nota(if (esCliente) "No hay clientes de Servicios activos." else "No hay proyectos abiertos.")
    NxSearchField(value = busca, onValueChange = { busca = it }, placeholder = if (esCliente) "Buscar cliente" else "Buscar proyecto o cliente")
    val texto = busca.trim()
    val hallados = todas.filter { it.second.contains(texto, ignoreCase = true) || it.third.orEmpty().contains(texto, ignoreCase = true) }
    if (hallados.isEmpty()) return Nota("Nada con ese nombre.")
    NxGrupo(color = NxColors.Surface, pie = if (hallados.size > OPCIONES_A_LA_VISTA) "Hay más. Escribe parte del nombre para encontrarlos." else null) {
        val visibles = hallados.take(OPCIONES_A_LA_VISTA)
        visibles.forEachIndexed { i, (id, nombre, cliente) ->
            NxFila(principal = nombre, secundario = cliente, onClick = { id?.let { onElegir(it, nombre) } }, separador = i < visibles.lastIndex)
        }
    }
}

/** Un plan que llegó por WhatsApp, o dictado con el micrófono del teclado: se parte en renglones y se revisan. */
@Composable
internal fun HojaPegar(
    vm: SupervisionViewModel,
    envio: EnvioSupervision,
    destino: DestinoRenglon,
    onEscribir: (HojaSupervision) -> Unit,
    onCerrar: () -> Unit,
    onListo: () -> Unit,
) {
    val planes by vm.planes.collectAsState()
    val autor by vm.autor.collectAsState()
    var texto by rememberSaveable { mutableStateOf("") }
    val ajeno = destino == DestinoRenglon.Ajeno
    val autores = planes.datos?.takeIf { ajeno }?.let { SupervisionRules.autores(it, vm.yo) }.orEmpty()
    val falta = when {
        ajeno && autor == null -> "Di de quién es el plan"
        texto.trim().length < 3 -> "Pega o dicta el plan"
        else -> null
    }
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (ajeno) "Anotar un plan" else "Pegar o dictar",
        abrirCompleta = true,
        etiquetaAccion = "Separar en actividades",
        accionHabilitada = falta == null,
        accionCargando = envio.enviando,
        motivoDeshabilitada = falta,
        onAccion = { vm.separar(destino, texto, onListo) },
    ) {
        TextoError(envio.error)
        if (ajeno) {
            PickerField(
                label = "De quién es el plan",
                value = autores.firstOrNull { it.first == autor }?.second,
                placeholder = "Elige de quién",
                options = autores,
                optionText = { it.second },
                onPick = { it?.let { a -> vm.elegirAutor(a.first) } },
                allowClear = false,
            )
        }
        NxFormTextField(
            value = texto,
            onValueChange = { texto = it.take(SupervisionRules.MAX_TEXTO) },
            label = "Texto del plan",
            singleLine = false,
            minLines = 6,
            imeAction = ImeAction.Default,
        )
        Nota("Dilo como lo dirías por WhatsApp. La IA lo parte en actividades con persona, proyecto y horario, y las revisas antes de mandarlas.")
        if (ajeno && autor != null) {
            NxTextButton("Mejor escribo una por una", onClick = { onEscribir(HojaSupervision.Editar(vm.nuevoRenglon(), nuevo = true, destino = destino)) }, enabled = !envio.enviando)
        }
    }
}

/** Un renglón de un plan: lo que hay que saber de él, decidir si la persona se mueve, programarlo o corregirlo. */
@Composable
internal fun HojaDeRenglon(
    vm: SupervisionViewModel,
    envio: EnvioSupervision,
    h: HojaSupervision.Renglon,
    onHoja: (HojaSupervision) -> Unit,
    onCerrar: () -> Unit,
    onListo: () -> Unit,
) {
    val dia by vm.diaPlan.collectAsState()
    val r = h.renglon
    val programa = h.acceso?.programar == true
    val edita = h.acceso?.editar == true
    val planComo = PlanDiarioDto(id = h.planId)
    NxSheet(
        onDismiss = onCerrar,
        titulo = r.actividad.orEmpty(),
        subtitulo = SupervisionRules.detalle(r),
        abrirCompleta = true,
        etiquetaAccion = if (programa) "Programar" else null,
        accionHabilitada = r.personaId != null,
        accionCargando = envio.enviando,
        motivoDeshabilitada = "Falta elegir a la persona".takeIf { programa && r.personaId == null },
        onAccion = if (programa) ({ vm.programar(planComo, r, onListo) }) else null,
        etiquetaDestructiva = if (edita) "Quitar del plan" else null,
        onDestructiva = if (edita) ({ vm.quitarRenglon(DestinoRenglon.Plan(h.planId), r.id, onListo) }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        TextoError(envio.error)
        val avisos = dia?.let { SupervisionRules.avisos(r, it) }.orEmpty()
        val datos = avisos.map { "Ojo" to it } + listOf(
            "Lo planeó" to h.autor, "Cómo" to r.como, "Para qué" to r.porque, "Ese día está en" to r.choque?.titulo,
        ).filter { !it.second.isNullOrBlank() }
        if (datos.isNotEmpty()) {
            NxGrupo(color = NxColors.Surface) {
                datos.forEachIndexed { i, (que, valor) ->
                    NxFila(principal = que, secundario = valor, negrita = false, separador = i < datos.lastIndex, maxLineasSecundario = 12)
                }
            }
        }
        val si = SupervisionRules.puedeDecirSi(r)
        val no = SupervisionRules.puedeDecirNo(r)
        if (si || no) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (si) NxSecondaryButton("Sí se mueve", onClick = { vm.decidir(h.planId, r, true, onListo) }, enabled = !envio.enviando, modifier = Modifier.weight(1f))
                if (no) NxSecondaryButton("No se mueve", onClick = { vm.decidir(h.planId, r, false, onListo) }, enabled = !envio.enviando, modifier = Modifier.weight(1f))
            }
        }
        if (edita) {
            NxSecondaryButton(
                "Corregir",
                onClick = {
                    vm.limpiarError()
                    onHoja(HojaSupervision.Editar(SupervisionRules.borradorDe(r, revisado = true), nuevo = false, destino = DestinoRenglon.Plan(h.planId)))
                },
                enabled = !envio.enviando,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/** Lo que no se pudo programar, completo: en un aviso que se va solo no se alcanza a leer. */
@Composable
internal fun HojaFallas(texto: String, onCerrar: () -> Unit) {
    NxSheet(onDismiss = onCerrar, titulo = "Falta resolver", etiquetaCancelar = "Entendido") {
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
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
        subtitulo = SupervisionRules.nota(p).ifEmpty { "Llegó a tiempo" },
        abrirCompleta = true,
        etiquetaCancelar = "Cerrar",
    ) {
        val suyas = p.actividades.orEmpty()
        if (suyas.isEmpty()) {
            Nota("Sin actividades ese día.")
        } else {
            NxGrupo(color = NxColors.Surface) {
                suyas.forEachIndexed { i, a ->
                    val marca = SupervisionRules.bucket(a.bucket)
                    NxFila(
                        principal = a.titulo.orEmpty(),
                        secundario = if (a.fuera == true) "Fuera de plan" else a.estatus.takeIf { marca == null },
                        fin = marca?.let { { NxStatusChip(it.texto, it.tono.nx()) } },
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

/** [anterior]: el comentario ya entregado, si se está corrigiendo. */
@Composable
internal fun HojaEntregar(vm: SupervisionViewModel, envio: EnvioSupervision, anterior: String?, onCerrar: () -> Unit, onListo: () -> Unit) {
    var comentario by rememberSaveable { mutableStateOf(anterior.orEmpty()) }
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (anterior == null) "Entregar a dirección" else "Corregir el cierre",
        abrirCompleta = true,
        etiquetaAccion = if (anterior == null) "Entregar" else "Entregar corregido",
        accionCargando = envio.enviando,
        onAccion = { vm.entregarCierre(comentario, corrige = anterior != null, onListo = onListo) },
    ) {
        NxFormTextField(
            value = comentario,
            onValueChange = { comentario = it.take(2000) },
            label = "Comentario para dirección (opcional)",
            singleLine = false,
            minLines = 4,
            imeAction = ImeAction.Done,
        )
        Nota("Qué no salió y por qué, y qué pasa a mañana. Dirección recibe el aviso con las cifras del día.")
        TextoError(envio.error)
    }
}
