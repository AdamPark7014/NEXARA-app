package mx.nexara.mobile.nativeapp.ui.console.supervision

import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.AlertDialog
import mx.nexara.mobile.nativeapp.ui.persona.LocalAbrirPersona
import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.TaskAlt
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.AccesoAlPlanDto
import mx.nexara.mobile.nativeapp.data.api.CierreSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.CoordinadorDto
import mx.nexara.mobile.nativeapp.data.api.PersonaCierreDto
import mx.nexara.mobile.nativeapp.data.api.PlanDiarioDto
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.data.api.PlanesSupervisionDto
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCifrasCompactas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

internal sealed interface HojaSupervision {
    data class Editar(val renglon: PlanRenglonDto, val nuevo: Boolean, val destino: DestinoRenglon) : HojaSupervision
    data class Pegar(val destino: DestinoRenglon) : HojaSupervision
    data class Renglon(val planId: Long, val renglon: PlanRenglonDto, val acceso: AccesoAlPlanDto?, val autor: String?) : HojaSupervision
    data class Devolver(val plan: PlanDiarioDto) : HojaSupervision
    data class Fallas(val texto: String) : HojaSupervision
    data class Persona(val persona: PersonaCierreDto) : HojaSupervision
    data class Entregar(val anterior: String?) : HojaSupervision
}

internal fun Tono.nx(): NxTone = when (this) {
    Tono.BIEN -> NxTone.Success
    Tono.INFO -> NxTone.Info
    Tono.AVISO -> NxTone.Warning
    Tono.MAL -> NxTone.Danger
    Tono.NEUTRO -> NxTone.Neutral
}

private fun chip(m: Marca?): (@Composable () -> Unit)? = m?.let { { NxStatusChip(it.texto, it.tono.nx()) } }

/**
 * Supervisión (`/erp/supervision`). Cada encargado arma el plan de mañana; el supervisor general lo programa y al final del
 * día entrega el cierre a dirección. Qué se ve y qué se puede hacer lo dice el servidor.
 */
@Composable
fun SupervisionScreen(onAbrirActividad: (Long) -> Unit, vm: SupervisionViewModel = viewModel()) {
    val planes by vm.planes.collectAsState()
    val cierre by vm.cierre.collectAsState()
    val envio by vm.envio.collectAsState()
    var enCierre by rememberSaveable { mutableStateOf(false) }
    var hoja by remember { mutableStateOf<HojaSupervision?>(null) }
    val snackbar = rememberNxSnackbarHostState()

    val datos = planes.datos
    val vePlan = datos != null && SupervisionRules.vePlan(datos)
    val verCierre = datos != null && SupervisionRules.veCierre(datos) && enCierre

    LaunchedEffect(verCierre) { if (verCierre) vm.cargarCierre() }
    LaunchedEffect(envio.aviso) {
        val aviso = envio.aviso ?: return@LaunchedEffect
        snackbar.showSnackbar(aviso)
        vm.descartarAviso()
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            if (datos != null && SupervisionRules.veCierre(datos)) {
                NxTabs(
                    options = listOf("Plan de mañana", "Cierre del día"),
                    selectedIndex = if (verCierre) 1 else 0,
                    onSelect = { enCierre = it == 1 },
                )
            }
            NxPullToRefreshBox(
                isRefreshing = if (verCierre) cierre.refrescando else planes.refrescando,
                onRefresh = { if (verCierre) vm.cargarCierre() else vm.cargarPlanes() },
                modifier = Modifier.weight(1f).fillMaxWidth(),
            ) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(NxMedidas.MargenLateral),
                    verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
                ) {
                    val error = planes.error
                    when {
                        verCierre -> cierreDelDia(vm, onHoja = { hoja = it })
                        datos == null -> item(key = "carga") {
                            if (error != null) NxErrorBlock(error, onRetry = vm::cargarPlanes) else NxSkeletonList(itemCount = 5, itemHeight = 72.dp)
                        }
                        !vePlan -> item(key = "sin-gente") {
                            NxEmptyState(
                                title = "Nada para ti en este plan",
                                subtitle = "Aquí planea quien tiene gente a cargo. Lo tuyo de mañana sale en Actividades.",
                                icon = Icons.Outlined.TaskAlt,
                            )
                        }
                        else -> planDeManana(vm, datos, onHoja = { hoja = it }, onAbrirActividad = onAbrirActividad)
                    }
                }
            }
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 24.dp))
    }

    val listo = { hoja = null }
    val cerrar = {
        if (!envio.enviando) {
            vm.limpiarError()
            hoja = null
        }
    }
    when (val h = hoja) {
        is HojaSupervision.Editar -> HojaRenglon(vm, envio, h, onCerrar = cerrar, onListo = listo)
        is HojaSupervision.Pegar -> HojaPegar(vm, envio, h.destino, onEscribir = { hoja = it }, onCerrar = cerrar, onListo = listo)
        is HojaSupervision.Renglon -> HojaDeRenglon(vm, envio, h, onHoja = { hoja = it }, onCerrar = cerrar, onListo = listo)
        is HojaSupervision.Devolver -> HojaDevolver(vm, envio, h.plan, onCerrar = cerrar, onListo = listo)
        is HojaSupervision.Fallas -> HojaFallas(h.texto, onCerrar = listo)
        is HojaSupervision.Persona -> HojaPersonaDelCierre(h.persona, onAbrirActividad, onCerrar = listo)
        is HojaSupervision.Entregar -> HojaEntregar(vm, envio, h.anterior, onCerrar = cerrar, onListo = listo)
        // Un fallo fuera de una hoja (mandar el plan, recordar) no se queda callado.
        null -> LaunchedEffect(envio.error) {
            val error = envio.error ?: return@LaunchedEffect
            snackbar.showSnackbar(error)
            vm.limpiarError()
        }
    }
}

// ── Plan de mañana ───────────────────────────────────────────────────────────

private fun LazyListScope.planDeManana(
    vm: SupervisionViewModel,
    datos: PlanesSupervisionDto,
    onHoja: (HojaSupervision) -> Unit,
    onAbrirActividad: (Long) -> Unit,
) {
    item(key = "dia") {
        val dia by vm.diaPlan.collectAsState()
        val estado by vm.planes.collectAsState()
        // El aviso va con el navegador: como renglón propio, vacío dejaba un hueco doble.
        Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
            NxPeriodNavigator(
                etiqueta = dia?.let { SupervisionRules.tituloDia(it, vm.hoy) }.orEmpty(),
                onAnterior = { vm.moverPlan(-1) },
                onSiguiente = { vm.moverPlan(1) },
            )
            estado.avisoRefresco?.let { MoreAvisoDesactualizado(it, onCerrar = vm::cargarPlanes) }
        }
    }
    // Al cambiar de día se sabe quién puede qué, pero sus planes aún no llegan.
    if (datos.planes == null) {
        item(key = "carga") {
            val estado by vm.planes.collectAsState()
            if (estado.avisoRefresco == null) NxSkeletonList(itemCount = 4, itemHeight = 72.dp)
        }
        return
    }
    val porDecidir = datos.porDecidir.orEmpty()
    if (porDecidir.isNotEmpty()) {
        item(key = "decidir") {
            NxGrupo(titulo = "Te toca decidir") {
                porDecidir.forEachIndexed { i, d ->
                    val r = d.renglon ?: return@forEachIndexed
                    NxFila(
                        principal = r.personaNombre.orEmpty(),
                        secundario = "Está en «${r.choque?.proyecto.orEmpty()}» y ${d.autor.orEmpty()} lo planeó en «${r.proyectoNombre.orEmpty()}».",
                        inicio = { NxAvatar(r.personaNombre, fotoUrl = r.personaAvatar) },
                        fin = chip(SupervisionRules.marca(r)),
                        onClick = { d.planId?.let { onHoja(HojaSupervision.Renglon(it, r, acceso = null, autor = d.autor)) } },
                        separador = i < porDecidir.lastIndex,
                        maxLineasSecundario = 3,
                    )
                }
            }
        }
    }
    if (SupervisionRules.mandaElSuyo(datos)) {
        item(key = "mio") { MiPlan(vm, datos, onHoja, onAbrirActividad) }
        item(key = "gente") { TuGente(vm, SupervisionRules.planPropio(datos), onHoja) }
    }
    if (datos.rol != "supervisor") return

    val recibidos = SupervisionRules.recibidos(datos)
    val faltan = SupervisionRules.faltanPorMandar(datos, vm.yo)
    if (datos.puedeCerrar == true) item(key = "anotar") { AnotarPlan(vm, datos, onHoja) }
    recibidos.forEach { plan ->
        item(key = "plan-${plan.id}") { PlanRecibido(vm, plan, recibidos, onHoja, onAbrirActividad) }
    }
    if (faltan.isNotEmpty()) item(key = "faltan") { FaltanPorMandar(vm, faltan, datos.horaPlan) }
    if (recibidos.isEmpty() && faltan.isEmpty() && datos.puedeEnviar != true) {
        item(key = "nadie") {
            NxEmptyState(title = "Aún no hay planes para este día", subtitle = "Cuando tu gente los mande, aquí los programas.", icon = Icons.Outlined.TaskAlt)
        }
    }
}

/** Lo que falta mandar: se corrige aquí y sale junto. */
@Composable
private fun PorMandar(
    vm: SupervisionViewModel,
    filas: List<PlanRenglonDto>,
    destino: DestinoRenglon,
    titulo: String,
    boton: String,
    onHoja: (HojaSupervision) -> Unit,
) {
    val envio by vm.envio.collectAsState()
    if (filas.isEmpty()) return
    NxGrupo(titulo = titulo) {
        filas.forEachIndexed { i, r ->
            val falta = SupervisionRules.faltaEnRenglon(r)
            NxFila(
                principal = r.actividad?.takeIf { it.isNotBlank() } ?: "Falta escribir qué va a hacer",
                secundario = listOfNotNull(SupervisionRules.detalle(r), falta?.let { "$it." }).joinToString("\n"),
                fin = if (falta != null) ({ NxStatusChip("Incompleta", NxTone.Warning) }) else null,
                onClick = { onHoja(HojaSupervision.Editar(r, nuevo = false, destino = destino)) },
                separador = i < filas.lastIndex,
                maxLineasSecundario = 4,
            )
        }
    }
    NxPrimaryButton(boton, onClick = { vm.mandar(destino) }, loading = envio.enviando)
    var preguntando by remember { mutableStateOf(false) }
    NxTextButton("Vaciar borrador", onClick = { preguntando = true }, enabled = !envio.enviando, modifier = Modifier.fillMaxWidth())
    if (preguntando) {
        AlertDialog(
            onDismissRequest = { preguntando = false },
            title = { Text("¿Vaciar el borrador?") },
            text = { Text(SupervisionRules.avisoDeVaciar(filas.size)) },
            confirmButton = {
                TextButton(onClick = { preguntando = false; vm.vaciar(destino) }) { Text("Vaciar", color = NxColors.DangerText) }
            },
            dismissButton = { TextButton(onClick = { preguntando = false }) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun AgregarOPegar(
    vm: SupervisionViewModel,
    destino: DestinoRenglon,
    onHoja: (HojaSupervision) -> Unit,
    /** Sin nada armado, agregar es el paso que sigue; con algo, el principal es «Mandar el plan». */
    primero: Boolean = false,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val agregar = { onHoja(HojaSupervision.Editar(vm.nuevoRenglon(), nuevo = true, destino = destino)) }
        if (primero) NxPrimaryButton("Agregar", onClick = agregar, modifier = Modifier.weight(1f))
        else NxSecondaryButton("Agregar", onClick = agregar, modifier = Modifier.weight(1f))
        NxSecondaryButton("Pegar o dictar", onClick = { onHoja(HojaSupervision.Pegar(destino)) }, modifier = Modifier.weight(1f))
    }
}

/** El plan de quien lo hace: lo que ya mandó, que se corrige actividad por actividad, y lo que está armando. */
@Composable
private fun MiPlan(vm: SupervisionViewModel, datos: PlanesSupervisionDto, onHoja: (HojaSupervision) -> Unit, onAbrirActividad: (Long) -> Unit) {
    val mias by vm.mias.collectAsState()
    val plan = SupervisionRules.planPropio(datos)
    val enviado = plan?.takeIf { it.estado != "DEVUELTO" }
    val devuelto = plan != null && enviado == null
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (devuelto) {
            NxGrupo(titulo = "Te devolvieron el plan") {
                NxFila(
                    principal = plan?.notaSupervisor?.takeIf { it.isNotBlank() } ?: "Hay que corregirlo",
                    secundario = "Corrígelo aquí abajo y vuelve a mandarlo.",
                    separador = false,
                )
            }
        }
        if (enviado != null) {
            val renglones = enviado.renglones.orEmpty()
            NxGrupo(titulo = "Tu plan") {
                NxFila(
                    principal = SupervisionRules.actividades(renglones.size),
                    secundario = listOfNotNull(
                        SupervisionRules.horaDelDia(enviado.createdAt).takeIf { it.isNotEmpty() }?.let { "Mandado a las $it" },
                        enviado.supervisor?.nombre?.takeIf { enviado.estado != "PROGRAMADO" }?.let { "lo programa $it" },
                    ).joinToString(" · ").ifEmpty { null },
                    fin = chip(SupervisionRules.estado(enviado)),
                    separador = renglones.isNotEmpty(),
                    maxLineasSecundario = 3,
                )
                Renglones(enviado, onHoja, onAbrirActividad)
            }
        } else if (mias.isEmpty() && !devuelto) {
            NxGrupo(titulo = "Tu plan") {
                NxFila(
                    principal = if (datos.seEspera == false) "Sin plan para ese día" else "Todavía no lo mandas",
                    secundario = SupervisionRules.entregaDelPlan(
                        vm.diaPlan.collectAsState().value,
                        datos.horaPlan,
                        java.time.LocalDateTime.now(java.time.ZoneId.of("America/Mexico_City")),
                        seEspera = datos.seEspera != false,
                    ),
                    separador = false,
                    maxLineasSecundario = 3,
                )
            }
        }
        if (enviado == null || enviado.acceso?.editar == true) AgregarOPegar(vm, DestinoRenglon.Mio, onHoja, primero = enviado == null && mias.isEmpty())
        PorMandar(
            vm, mias, DestinoRenglon.Mio,
            titulo = if (enviado != null) "Agregar a tu plan" else "Sin mandar",
            boton = when {
                enviado != null -> "Agregar ${SupervisionRules.actividades(mias.size)}"
                devuelto -> "Volver a mandarlo"
                else -> "Mandar el plan"
            },
            onHoja = onHoja,
        )
    }
}

/** A quién le falta algo ese día. */
@Composable
private fun TuGente(vm: SupervisionViewModel, plan: PlanDiarioDto?, onHoja: (HojaSupervision) -> Unit) {
    val equipo by vm.equipo.collectAsState()
    val mias by vm.mias.collectAsState()
    val datos = equipo ?: return
    val gente = SupervisionRules.gente(datos, plan?.takeIf { it.estado != "DEVUELTO" }?.renglones.orEmpty() + mias)
    if (gente.isEmpty() || SupervisionRules.sobraLaLista(gente, vm.yo)) return
    NxGrupo(titulo = SupervisionRules.tituloDeGente(gente, vm.yo), pie = SupervisionRules.pieDeGente(gente, vm.yo).ifEmpty { null }) {
        gente.forEachIndexed { i, g ->
            NxFila(
                principal = g.persona.nombre.orEmpty() + if (g.persona.id == vm.yo) " (tú)" else "",
                secundario = if (g.libre) "Sin nada todavía" else g.tiene.joinToString("\n"),
                inicio = { NxAvatar(g.persona.nombre, modifier = Modifier.abrePersona(g.persona.id, g.persona.nombre), fotoUrl = g.persona.avatarUrl) },
                onClick = {
                    onHoja(HojaSupervision.Editar(vm.nuevoRenglon(g.persona.id, g.persona.nombre), nuevo = true, destino = DestinoRenglon.Mio))
                },
                separador = i < gente.lastIndex,
                maxLineasSecundario = 6,
            )
        }
    }
}

/** El plan que llegó por WhatsApp o de palabra, a nombre de su coordinador. */
@Composable
private fun AnotarPlan(vm: SupervisionViewModel, datos: PlanesSupervisionDto, onHoja: (HojaSupervision) -> Unit) {
    val ajenas by vm.ajenas.collectAsState()
    val autor by vm.autor.collectAsState()
    val autores = SupervisionRules.autores(datos, vm.yo)
    if (autores.isEmpty()) return
    val deQuien = autores.firstOrNull { it.first == autor }?.second
    val yaMando = SupervisionRules.recibidos(datos).any { it.autorId == autor && it.acceso?.editar == true }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (ajenas.isEmpty()) {
            NxGrupo(vidrio = true) {
                NxFila(
                    principal = "Anotar un plan",
                    secundario = "El que llegó por WhatsApp o de palabra",
                    inicio = { NxIconoTintado("actividades") },
                    onClick = { onHoja(HojaSupervision.Pegar(DestinoRenglon.Ajeno)) },
                    separador = false,
                )
            }
        } else {
            PorMandar(
                vm, ajenas, DestinoRenglon.Ajeno,
                titulo = "${deQuien ?: "Plan"}, por revisar",
                boton = if (yaMando) "Agregar al plan" else "Anotar el plan",
                onHoja = onHoja,
            )
            AgregarOPegar(vm, DestinoRenglon.Ajeno, onHoja)
        }
    }
}

@Composable
private fun Renglones(plan: PlanDiarioDto, onHoja: (HojaSupervision) -> Unit, onAbrirActividad: (Long) -> Unit) {
    val renglones = plan.renglones.orEmpty()
    val planId = plan.id ?: return
    renglones.forEachIndexed { i, r ->
        val creada = r.actividadCreadaId
        val abrir: (() -> Unit)? = when {
            creada != null -> ({ onAbrirActividad(creada) })
            plan.acceso?.programar == true || r.choque != null -> ({ onHoja(HojaSupervision.Renglon(planId, r, plan.acceso, plan.autor?.nombre)) })
            plan.acceso?.editar == true -> ({
                onHoja(HojaSupervision.Editar(SupervisionRules.borradorDe(r, revisado = true), nuevo = false, destino = DestinoRenglon.Plan(planId)))
            })
            else -> null
        }
        NxFila(
            principal = r.actividad.orEmpty(),
            secundario = SupervisionRules.detalle(r),
            fin = chip(SupervisionRules.marca(r)),
            onClick = abrir,
            separador = i < renglones.lastIndex,
            maxLineasSecundario = 3,
        )
    }
}

/** Un plan recibido: se abre uno a la vez, y ahí mismo se programa, se corrige o se devuelve. */
@Composable
private fun PlanRecibido(
    vm: SupervisionViewModel,
    plan: PlanDiarioDto,
    recibidos: List<PlanDiarioDto>,
    onHoja: (HojaSupervision) -> Unit,
    onAbrirActividad: (Long) -> Unit,
) {
    val envio by vm.envio.collectAsState()
    val elegido by vm.elegido.collectAsState()
    val abierto = SupervisionRules.abierto(recibidos, elegido)?.id == plan.id
    val mio = plan.autorId == vm.yo
    val renglones = plan.renglones.orEmpty()
    val faltan = SupervisionRules.porProgramar(plan).size
    val acceso = plan.acceso
    val planId = plan.id
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxGrupo {
            NxFila(
                principal = if (mio) "Tu gente directa" else plan.autor?.nombre?.takeIf { it.isNotBlank() } ?: "Plan recibido",
                secundario = SupervisionRules.detalleDelPlan(plan, mio),
                inicio = { NxAvatar(plan.autor?.nombre, modifier = Modifier.abrePersona(plan.autor?.id, plan.autor?.nombre), fotoUrl = plan.autor?.avatarUrl) },
                fin = chip(SupervisionRules.estado(plan)),
                onClick = if (abierto) null else ({ vm.abrirPlan(planId) }),
                separador = abierto,
            )
            if (abierto) {
                if (plan.estado == "DEVUELTO") {
                    NxFila(principal = "Le pediste", secundario = plan.notaSupervisor?.takeIf { it.isNotBlank() } ?: "Que lo corrija", separador = renglones.isNotEmpty(), maxLineasSecundario = 6)
                }
                if (renglones.isEmpty()) {
                    NxFila(principal = plan.texto?.takeIf { it.isNotBlank() } ?: "Este plan llegó sin actividades.", negrita = false, separador = false)
                }
                Renglones(plan, onHoja, onAbrirActividad)
            }
        }
        if (!abierto) return@Column
        if (acceso?.programar == true && faltan > 0) {
            NxPrimaryButton(
                when {
                    faltan == renglones.size -> "Programar todo"
                    faltan == 1 -> "Programar la que falta"
                    else -> "Programar las $faltan que faltan"
                },
                onClick = { vm.programarTodo(plan) { onHoja(HojaSupervision.Fallas(it)) } },
                loading = envio.enviando,
            )
        }
        if (acceso?.retomar == true) {
            NxSecondaryButton("Retomarlo como llegó", onClick = { vm.retomar(plan) }, enabled = !envio.enviando, modifier = Modifier.fillMaxWidth())
        }
        if (acceso?.editar == true && planId != null) {
            NxSecondaryButton(
                "Agregar actividad",
                onClick = { onHoja(HojaSupervision.Editar(vm.nuevoRenglon(), nuevo = true, destino = DestinoRenglon.Plan(planId))) },
                enabled = !envio.enviando,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (acceso?.devolver == true) {
            NxTextButton("Devolver para que lo corrija", onClick = { onHoja(HojaSupervision.Devolver(plan)) }, enabled = !envio.enviando, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun FaltanPorMandar(vm: SupervisionViewModel, faltan: List<CoordinadorDto>, horaPlan: String?) {
    val envio by vm.envio.collectAsState()
    val ahora = java.time.LocalDateTime.now(java.time.ZoneId.of("America/Mexico_City"))
    val dia by vm.diaPlan.collectAsState()
    val venceA = horaPlan.takeIf { SupervisionRules.yaVencio(dia, it, ahora) }
    NxGrupo(titulo = "Faltan por mandar") {
        faltan.forEachIndexed { i, c ->
            NxFila(
                principal = c.nombre.orEmpty(),
                secundario = SupervisionRules.detalleDeQuienFalta(c, venceA),
                inicio = { NxAvatar(c.nombre, fotoUrl = c.avatarUrl) },
                fin = { NxTextButton("Recordar", onClick = { vm.recordar(c) }, enabled = !envio.enviando) },
                separador = i < faltan.lastIndex,
                maxLineasSecundario = 3,
            )
        }
    }
}

// ── Cierre del día ───────────────────────────────────────────────────────────

private fun LazyListScope.cierreDelDia(vm: SupervisionViewModel, onHoja: (HojaSupervision) -> Unit) {
    item(key = "dia-cierre") {
        val dia by vm.diaCierre.collectAsState()
        NxPeriodNavigator(
            etiqueta = SupervisionRules.tituloDia(dia, vm.hoy),
            onAnterior = { vm.moverCierre(-1) },
            onSiguiente = { vm.moverCierre(1) },
            siguienteHabilitado = dia.isBefore(vm.hoy),
        )
    }
    item(key = "cierre") {
        val estado by vm.cierre.collectAsState()
        val dia by vm.diaCierre.collectAsState()
        val datos = estado.datos
        val error = estado.error
        Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
            estado.avisoRefresco?.let { MoreAvisoDesactualizado(it, onCerrar = vm::cargarCierre) }
            when {
                datos == null && error != null -> NxErrorBlock(error, onRetry = vm::cargarCierre)
                datos == null -> NxSkeletonList(itemCount = 5, itemHeight = 72.dp)
                datos.rol == "direccion" -> CierresRecibidos(datos, esHoy = dia == vm.hoy, onHoja)
                else -> CierrePropio(datos, esHoy = dia == vm.hoy, onHoja)
            }
        }
    }
}

@Composable
private fun CierrePropio(datos: CierreSupervisionDto, esHoy: Boolean, onHoja: (HojaSupervision) -> Unit) {
    val entregado = datos.cierre
    ResumenDelCierre(datos.personas.orEmpty(), datos.totales.orEmpty(), SupervisionRules.lineaDelDia(datos.totales.orEmpty(), datos.planVsReal), onHoja)
    when {
        datos.soloLectura == true ->
            Text("El cierre a dirección lo entrega el supervisor general.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        entregado != null -> {
            NxGrupo {
                NxFila(
                    principal = SupervisionRules.horaDelDia(entregado.createdAt).let { if (it.isEmpty()) "Entregado a dirección" else "Entregado a las $it" },
                    secundario = entregado.comentario?.takeIf { it.isNotBlank() } ?: "Sin comentario",
                    separador = false,
                    maxLineasSecundario = 12,
                )
            }
            if (datos.puedeCorregir == true) {
                NxSecondaryButton("Corregir", onClick = { onHoja(HojaSupervision.Entregar(entregado.comentario.orEmpty())) }, modifier = Modifier.fillMaxWidth())
            }
        }
        datos.puedeEntregar == true -> {
            if (esHoy) Text("Se entrega a las ${SupervisionRules.enHoras(datos.horaCierre)}.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            NxPrimaryButton("Entregar a dirección", onClick = { onHoja(HojaSupervision.Entregar(null)) })
        }
    }
}

/** Lo que ve dirección: los cierres entregados y, mientras no lleguen, cómo va el día. */
@Composable
private fun CierresRecibidos(datos: CierreSupervisionDto, esHoy: Boolean, onHoja: (HojaSupervision) -> Unit) {
    val cierres = datos.cierres.orEmpty()
    val pendientes = datos.pendientes.orEmpty()
    if (cierres.isEmpty() && pendientes.isEmpty()) {
        NxEmptyState(title = "Sin cierre de este día", subtitle = "No hay un supervisor general que lo entregue. Se elige en Usuarios.", icon = Icons.Outlined.TaskAlt)
        return
    }
    cierres.forEach { c ->
        CabezaDeCierre(c.supervisor?.nombre, c.supervisor?.avatarUrl, c.comentario?.takeIf { it.isNotBlank() } ?: "Sin comentario", Marca("Entregado", Tono.BIEN))
        c.resumenJson?.let { ResumenDelCierre(it.personas.orEmpty(), it.totales.orEmpty(), SupervisionRules.lineaDelDia(it.totales.orEmpty(), null), onHoja) }
    }
    pendientes.forEach { p ->
        CabezaDeCierre(
            p.supervisor?.nombre,
            p.supervisor?.avatarUrl,
            if (esHoy) "Así va el día. Lo entrega a las ${SupervisionRules.enHoras(datos.horaCierre)}." else "No entregó su cierre.",
            Marca(if (esHoy) "En curso" else "Sin entregar", Tono.AVISO),
        )
        ResumenDelCierre(p.personas.orEmpty(), p.totales.orEmpty(), SupervisionRules.lineaDelDia(p.totales.orEmpty(), null), onHoja)
    }
}

@Composable
private fun CabezaDeCierre(nombre: String?, foto: String?, linea: String, marca: Marca) {
    NxGrupo {
        NxFila(
            principal = nombre?.takeIf { it.isNotBlank() } ?: "Supervisor general",
            secundario = linea,
            inicio = { NxAvatar(nombre, fotoUrl = foto) },
            fin = chip(marca),
            separador = false,
            maxLineasSecundario = 12,
        )
    }
}

@Composable
private fun ResumenDelCierre(personas: List<PersonaCierreDto>, totales: Map<String, Int>, linea: String, onHoja: (HojaSupervision) -> Unit) {
    val abrirPersona = LocalAbrirPersona.current
    NxCifrasCompactas(SupervisionRules.cifras(totales).map { (etiqueta, n) -> NxMetric(etiqueta, etiqueta, n.toString()) })
    if (linea.isNotEmpty()) Text(linea, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
    if (personas.isEmpty()) {
        NxEmptyState(title = "Nadie en este día", subtitle = "No hay personas a cargo para la fecha elegida.", icon = Icons.Outlined.TaskAlt)
        return
    }
    val (con, sin) = SupervisionRules.enOrden(personas)
    if (con.isNotEmpty()) {
        NxGrupo(titulo = "Por persona") {
            con.forEachIndexed { i, p ->
                NxFila(
                    principal = p.nombre.orEmpty(),
                    secundario = SupervisionRules.nota(p).ifEmpty { null },
                    inicio = { NxAvatar(p.nombre, fotoUrl = p.avatarUrl) },
                    fin = {
                        val hechas = SupervisionRules.hechas(p)
                        val total = p.programadas ?: 0
                        NxStatusChip("$hechas de $total", if (hechas >= total) NxTone.Success else if ((p.noCumplidas ?: 0) > 0) NxTone.Danger else NxTone.Warning)
                    },
                    onClick = { onHoja(HojaSupervision.Persona(p)) },
                    separador = i < con.lastIndex,
                )
            }
        }
    }
    if (sin.isNotEmpty()) {
        NxGrupo(titulo = "Sin actividades") {
            sin.forEachIndexed { i, p ->
                NxFila(
                    principal = p.nombre.orEmpty(),
                    secundario = SupervisionRules.nota(p).ifEmpty { if (p.checo == true) "Checó" else null },
                    inicio = { NxAvatar(p.nombre, fotoUrl = p.avatarUrl) },
                    onClick = p.userId?.let { id -> abrirPersona?.let { abrir -> { abrir(id) } } },
                    separador = i < sin.lastIndex,
                )
            }
        }
    }
}
