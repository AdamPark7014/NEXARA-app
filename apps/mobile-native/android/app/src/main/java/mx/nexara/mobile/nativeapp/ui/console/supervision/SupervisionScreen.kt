package mx.nexara.mobile.nativeapp.ui.console.supervision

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
import mx.nexara.mobile.nativeapp.data.api.CierreSupervisionDto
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
    data class Editar(val renglon: PlanRenglonDto, val nuevo: Boolean) : HojaSupervision
    data object Pegar : HojaSupervision
    data class Renglon(val plan: PlanDiarioDto, val renglon: PlanRenglonDto) : HojaSupervision
    data class Devolver(val plan: PlanDiarioDto) : HojaSupervision
    data class Persona(val persona: PersonaCierreDto) : HojaSupervision
    data object Entregar : HojaSupervision
}

/**
 * Supervisión (`/erp/supervision`). Cada encargado arma el plan de mañana; el supervisor lo recibe y lo programa de un
 * toque, y al final del día entrega el cierre a dirección, que aquí ve los recibidos.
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
    val veCierre = datos != null && SupervisionRules.veCierre(datos)
    val verCierre = veCierre && (enCierre || !vePlan)

    LaunchedEffect(verCierre) { if (verCierre) vm.cargarCierre() }
    LaunchedEffect(envio.aviso) {
        val aviso = envio.aviso ?: return@LaunchedEffect
        snackbar.showSnackbar(aviso)
        vm.descartarAviso()
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            if (vePlan && veCierre) {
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
                                title = "No tienes gente a tu cargo",
                                subtitle = "Aquí mandan su plan quienes llevan un equipo.",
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

    val cerrar = {
        if (!envio.enviando) {
            vm.limpiarError()
            hoja = null
        }
    }
    when (val h = hoja) {
        is HojaSupervision.Editar -> HojaRenglon(vm, h.renglon, h.nuevo, onCerrar = { hoja = null })
        HojaSupervision.Pegar -> HojaPegar(vm, onCerrar = { hoja = null })
        is HojaSupervision.Renglon -> HojaDeRenglon(vm, envio, h.plan, h.renglon, onAbrirActividad, onCerrar = cerrar) { hoja = null }
        is HojaSupervision.Devolver -> HojaDevolver(vm, envio, h.plan, onCerrar = cerrar) { hoja = null }
        is HojaSupervision.Persona -> HojaPersonaDelCierre(h.persona, onAbrirActividad, onCerrar = { hoja = null })
        HojaSupervision.Entregar -> HojaEntregar(vm, envio, onCerrar = cerrar) { hoja = null }
        // Un fallo fuera de una hoja (mandar el plan, «Programar todo») no se queda callado.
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
                etiqueta = SupervisionRules.tituloDia(dia, vm.hoy),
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
    if (datos.puedeEnviar == true) item(key = "mio") { MiPlan(vm, SupervisionRules.planPropio(datos), onHoja) }
    if (datos.rol != "supervisor") return

    val planes = datos.planes
    val faltan = datos.faltantes.orEmpty()
    val i = datos.indicadores
    if (planes.isNotEmpty()) {
        item(key = "cifras") {
            NxCifrasCompactas(
                listOf(
                    NxMetric("recibidos", "Planes recibidos", planes.size.toString()),
                    NxMetric("actividades", "Actividades", (i?.actividadesProgramadas ?: 0).toString()),
                    NxMetric("sin", "Personas sin nada", (i?.personasSinAsignacion ?: 0).toString()),
                ),
            )
        }
    }
    i?.conflictosHorario.orEmpty().takeIf { it.isNotEmpty() }?.let { choques ->
        item(key = "choques") {
            NxGrupo(titulo = "Se enciman a la misma hora") {
                choques.forEachIndexed { n, c ->
                    NxFila(
                        principal = c.personaNombre.orEmpty(),
                        secundario = "${SupervisionRules.actividades(c.count ?: 0)} a las ${c.horario.orEmpty()}",
                        separador = n < choques.lastIndex,
                    )
                }
            }
        }
    }
    planes.forEach { plan ->
        item(key = "plan-${plan.id}") { PlanRecibido(vm, plan, onHoja, onAbrirActividad) }
    }
    if (faltan.isNotEmpty()) {
        item(key = "faltan") {
            NxGrupo(titulo = "Faltan por mandar") {
                faltan.forEachIndexed { n, p ->
                    NxFila(principal = p.nombre.orEmpty(), inicio = { NxAvatar(p.nombre, fotoUrl = p.avatarUrl) }, separador = n < faltan.lastIndex)
                }
            }
        }
    } else if (planes.isEmpty()) {
        item(key = "nadie") {
            NxEmptyState(title = "Aún no hay planes para este día", subtitle = "Cuando tu gente los mande, aquí los programas.", icon = Icons.Outlined.TaskAlt)
        }
    }
}

/** Lo que esta persona manda: lo que está armando, lo que ya mandó o la invitación a empezar. */
@Composable
private fun MiPlan(vm: SupervisionViewModel, mandado: PlanDiarioDto?, onHoja: (HojaSupervision) -> Unit) {
    val borrador by vm.borrador.collectAsState()
    val envio by vm.envio.collectAsState()
    val fijo = SupervisionRules.yaTieneActividades(mandado)
    val armando = borrador.takeIf { !fijo }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (armando != null) {
            if (armando.isNotEmpty()) {
                NxGrupo(titulo = "Tu plan, sin mandar") {
                    armando.forEachIndexed { i, r ->
                        NxFila(
                            principal = r.actividad?.takeIf { it.isNotBlank() } ?: "Falta escribir qué va a hacer",
                            secundario = SupervisionRules.detalle(r),
                            fin = if (SupervisionRules.faltaEnRenglon(r) != null) ({ NxStatusChip("Incompleta", NxTone.Warning) }) else null,
                            onClick = { onHoja(HojaSupervision.Editar(r, nuevo = false)) },
                            separador = i < armando.lastIndex,
                        )
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSecondaryButton("Agregar", onClick = { onHoja(HojaSupervision.Editar(vm.nuevoRenglon(), nuevo = true)) }, modifier = Modifier.weight(1f))
                NxSecondaryButton("Varias de una vez", onClick = { onHoja(HojaSupervision.Pegar) }, modifier = Modifier.weight(1f))
            }
            NxPrimaryButton("Mandar plan", onClick = vm::enviarPlan, enabled = armando.isNotEmpty(), loading = envio.enviando)
            NxTextButton("Descartar lo que llevo", onClick = vm::descartarBorrador, enabled = !envio.enviando, modifier = Modifier.fillMaxWidth())
            return@Column
        }
        if (mandado == null) {
            NxGrupo(titulo = "Tu plan") {
                NxFila(principal = "Todavía no lo mandas", secundario = "Di qué hará cada quien; tu supervisor lo programa.", separador = false)
            }
            NxPrimaryButton("Armar el plan", onClick = {
                vm.empezar(null)
                onHoja(HojaSupervision.Editar(vm.nuevoRenglon(), nuevo = true))
            })
            return@Column
        }
        val renglones = SupervisionRules.renglonesDe(mandado)
        NxGrupo(titulo = "Tu plan") {
            NxFila(
                principal = SupervisionRules.actividades(renglones.size),
                secundario = mandado.notaSupervisor?.takeIf { it.isNotBlank() }?.let { "Tu supervisor dice: $it" },
                fin = { EstadoDelPlan(mandado) },
                separador = renglones.isNotEmpty(),
                maxLineasSecundario = 6,
            )
            renglones.forEachIndexed { i, r ->
                NxFila(principal = r.actividad.orEmpty(), secundario = SupervisionRules.detalle(r), negrita = false, separador = i < renglones.lastIndex)
            }
        }
        if (!fijo) {
            NxSecondaryButton("Corregir y volver a mandar", onClick = { vm.empezar(mandado) }, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun EstadoDelPlan(plan: PlanDiarioDto) {
    val tono = when {
        plan.estado == "DEVUELTO" -> NxTone.Warning
        plan.estado == "PROGRAMADO" && SupervisionRules.porProgramar(plan) == 0 -> NxTone.Success
        else -> NxTone.Info
    }
    NxStatusChip(SupervisionRules.estado(plan), tono)
}

@Composable
private fun PlanRecibido(vm: SupervisionViewModel, plan: PlanDiarioDto, onHoja: (HojaSupervision) -> Unit, onAbrirActividad: (Long) -> Unit) {
    val envio by vm.envio.collectAsState()
    val renglones = SupervisionRules.renglonesDe(plan)
    val faltan = SupervisionRules.porProgramar(plan)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxGrupo {
            NxFila(
                principal = plan.autor?.nombre?.takeIf { it.isNotBlank() } ?: "Plan recibido",
                secundario = plan.notaSupervisor?.takeIf { it.isNotBlank() && plan.estado == "DEVUELTO" }?.let { "Le pediste: $it" }
                    ?: SupervisionRules.actividades(renglones.size),
                inicio = { NxAvatar(plan.autor?.nombre, fotoUrl = plan.autor?.avatarUrl) },
                fin = { EstadoDelPlan(plan) },
                separador = renglones.isNotEmpty(),
            )
            renglones.forEachIndexed { i, r ->
                val creada = r.actividadCreadaId
                NxFila(
                    principal = r.actividad.orEmpty(),
                    secundario = SupervisionRules.detalle(r),
                    fin = if (creada != null) ({ NxStatusChip("Programada", NxTone.Success) }) else null,
                    onClick = { if (creada != null) onAbrirActividad(creada) else onHoja(HojaSupervision.Renglon(plan, r)) },
                    separador = i < renglones.lastIndex,
                )
            }
        }
        if (faltan > 0) {
            NxPrimaryButton(
                if (faltan == 1) "Programar la que falta" else "Programar las $faltan",
                onClick = { vm.programarTodo(plan) },
                loading = envio.enviando,
            )
        }
        if (plan.estado != "DEVUELTO" && !SupervisionRules.yaTieneActividades(plan)) {
            NxTextButton("Devolver para que lo corrija", onClick = { onHoja(HojaSupervision.Devolver(plan)) }, enabled = !envio.enviando, modifier = Modifier.fillMaxWidth())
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
        val datos = estado.datos
        val error = estado.error
        Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
            estado.avisoRefresco?.let { MoreAvisoDesactualizado(it, onCerrar = vm::cargarCierre) }
            when {
                datos == null && error != null -> NxErrorBlock(error, onRetry = vm::cargarCierre)
                datos == null -> NxSkeletonList(itemCount = 5, itemHeight = 72.dp)
                datos.rol == "direccion" -> CierresRecibidos(datos, onHoja)
                else -> {
                    ResumenDelCierre(datos.personas.orEmpty(), datos.totales.orEmpty(), SupervisionRules.planVsReal(datos.planVsReal), onHoja)
                    if (datos.puedeEntregar == true) {
                        NxPrimaryButton("Entregar a dirección", onClick = { onHoja(HojaSupervision.Entregar) })
                    } else {
                        NxGrupo {
                            NxFila(
                                principal = "Ya lo entregaste a dirección",
                                secundario = datos.cierre?.comentario?.takeIf { it.isNotBlank() },
                                separador = false,
                                maxLineasSecundario = 8,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CierresRecibidos(datos: CierreSupervisionDto, onHoja: (HojaSupervision) -> Unit) {
    val cierres = datos.cierres.orEmpty()
    if (cierres.isEmpty()) {
        NxEmptyState(title = "Sin cierre de este día", subtitle = "Cuando el supervisor lo entregue, aquí lo ves y te avisamos.", icon = Icons.Outlined.TaskAlt)
        return
    }
    cierres.forEach { c ->
        NxGrupo {
            NxFila(
                principal = c.supervisor?.nombre?.takeIf { it.isNotBlank() } ?: "Supervisor",
                secundario = c.comentario?.takeIf { it.isNotBlank() } ?: "Sin comentario",
                inicio = { NxAvatar(c.supervisor?.nombre, fotoUrl = c.supervisor?.avatarUrl) },
                separador = false,
                maxLineasSecundario = 12,
            )
        }
        c.resumenJson?.let { ResumenDelCierre(it.personas.orEmpty(), it.totales.orEmpty(), null, onHoja) }
    }
}

@Composable
private fun ResumenDelCierre(
    personas: List<PersonaCierreDto>,
    totales: Map<String, Int>,
    planVsReal: String?,
    onHoja: (HojaSupervision) -> Unit,
) {
    NxCifrasCompactas(SupervisionRules.CIFRAS.map { (clave, etiqueta) -> NxMetric(clave, etiqueta, (totales[clave] ?: 0).toString()) })
    planVsReal?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2) }
    if (personas.isEmpty()) {
        NxEmptyState(title = "Nadie en este día", subtitle = "No hay personas en tu equipo para la fecha elegida.", icon = Icons.Outlined.TaskAlt)
        return
    }
    NxGrupo(titulo = "Por persona") {
        personas.forEachIndexed { i, p ->
            val asistencia = SupervisionRules.asistencia(p)
            NxFila(
                principal = p.nombre.orEmpty(),
                secundario = SupervisionRules.resumenDe(p),
                inicio = { NxAvatar(p.nombre) },
                fin = if (asistencia != null) ({ NxStatusChip(asistencia, if (p.falta == true) NxTone.Danger else NxTone.Warning) }) else null,
                onClick = { onHoja(HojaSupervision.Persona(p)) },
                separador = i < personas.lastIndex,
            )
        }
    }
}
