package mx.nexara.mobile.nativeapp.ui.console.control

import mx.nexara.mobile.nativeapp.ui.persona.LocalAbrirPersona
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import mx.nexara.mobile.nativeapp.access.DeepLinkParser
import mx.nexara.mobile.nativeapp.navigation.PendingDeepLink
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCifrasCompactas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusDot
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

// ARGB de las reglas: se pintan con `nxTinta` (tokens `*-text`, claro y oscuro).
internal const val NARANJA = 0xFF9A5B06L

/**
 * Centro de control en el teléfono, para dirección, completo: el resumen, las reglas que se prenden y se apagan, y los
 * parámetros de la empresa con quién firma y las llamadas (Adam, 25-12-2026: «que todos los parámetros los contenga la
 * aplicación embebidos»). Cada fila abre su propia hoja; nada manda a la computadora.
 *
 * API (`GET /api/control/resumen`): el bloque `pendientes` mezcla pendientes de ingeniería con decisiones de
 * dirección y no trae un campo para distinguirlos; mientras no exista `audiencia` ('direccion' | 'ingenieria')
 * la app no lo enseña ni lo cuenta.
 */
@Composable
fun ControlScreen(vm: ControlViewModel = viewModel()) {
    val st by vm.state.collectAsState()
    val empresa by vm.empresa.collectAsState()
    var pestana by rememberSaveable { mutableStateOf(0) }
    val snackbar = rememberNxSnackbarHostState()
    LaunchedEffect(Unit) { vm.arrancar() }
    LaunchedEffect(st.hecho) {
        val hecho = st.hecho ?: return@LaunchedEffect
        snackbar.showSnackbar(hecho)
        vm.descartarHecho()
    }
    LaunchedEffect(pestana, st.sinPermiso) { if (pestana == EMPRESA && !st.sinPermiso) vm.abrirEmpresa() }

    val enEmpresa = pestana == EMPRESA && !st.sinPermiso
    NxScreenScaffold(
        isRefreshing = if (enEmpresa) empresa.cargando && empresa.parametros != null else st.refrescando,
        onRefresh = { if (enEmpresa) vm.cargarEmpresa() else vm.refrescar() },
        cabeceraFija = if (st.resumen == null || st.sinPermiso) {
            null
        } else {
            { NxTabs(listOf("Resumen", "Reglas", "Empresa"), selectedIndex = pestana, onSelect = { pestana = it }) }
        },
    ) {
        val r = st.resumen
        when {
            st.sinPermiso -> Box(Modifier.fillMaxSize().padding(NxMedidas.MargenLateral)) {
                NxEmptyState(
                    title = "Esta pantalla es de la plataforma",
                    subtitle = "Tu cuenta no la puede abrir. Si crees que deberías verla, pídelo a la plataforma.",
                    icon = IconosModulo.Control,
                )
            }
            st.cargando && r == null -> Column(Modifier.padding(NxMedidas.MargenLateral)) { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
            r == null -> Column(Modifier.padding(NxMedidas.MargenLateral)) {
                NxErrorBlock(st.error ?: "No pudimos leer el estado de Nexara.", onRetry = { vm.refrescar() })
            }
            pestana == EMPRESA -> EmpresaPestana(vm, st, empresa, r)
            pestana == REGLAS -> ReglasPestana(vm, st, r)
            else -> Contenido(r, st.avisoRefresco, onDescartarAviso = vm::descartarAviso, onReglas = { pestana = REGLAS })
        }
        NxSnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(NxMedidas.MargenLateral))
    }
}

private const val REGLAS = 1
private const val EMPRESA = 2

@Composable
private fun Contenido(r: ResumenControlDto, aviso: String?, onDescartarAviso: () -> Unit, onReglas: () -> Unit) {
    val generado = ControlRules.instante(r.generadoAt)
    val ahora = generado ?: NxReloj.ahora()
    val tres = ControlRules.tres(r, ahora)
    val rojo = ControlRules.botonRojo(r)
    // Una fila abierta a la vez: enseña sus casos debajo, sin salir de aquí.
    var abierta by rememberSaveable { mutableStateOf<String?>(null) }
    val alternar = { clave: String -> abierta = if (abierta == clave) null else clave }
    val lista = rememberLazyListState()
    val alcance = rememberCoroutineScope()
    // Antes de «Aprobaciones detenidas» van la hora, los avisos que haya y las cifras.
    val primeraSeccion = 2 + (if (aviso != null) 1 else 0) + (if (rojo) 1 else 0)
    val fallas = ControlRules.fallas(r)
    // Con algo caído, eso va primero; sin fallas, hasta abajo.
    val antes = if (fallas > 0) 1 else 0
    val comoEsta: @Composable () -> Unit = {
        NxSeccionMaqueta("Cómo está Nexara") {
            NxGrupo(
                pie = "Nexara nunca cambia sola pagos, nómina, horas trabajadas ni facturas, y nunca escribe a clientes. " +
                    "Borrar datos y publicar las apps siempre pide tu aprobación.",
                vidrio = true,
            ) {
                val salud = (ControlRules.bloque(r.salud) as? ControlRules.Bloque.Listo)?.let { ControlRules.salud(it.datos) }.orEmpty()
                val (estadoDeHoy, ver) = ControlRules.resumenSalud(salud)
                FilaDeControl(
                    titulo = "Servidor y servicios",
                    estado = estadoDeHoy,
                    tinta = if (fallas > 0) NxColors.DangerText else if (ver) NxColors.WarningText else NxColors.Muted,
                    detalle = "",
                    separador = false,
                    casos = salud.map { ControlRules.Caso(it.id, it.titulo, listOf(it.palabra, it.detalle).filter(String::isNotBlank).joinToString(" · "), null) },
                    abierta = abierta == "salud",
                    onAlternar = { alternar("salud") },
                )
            }
        }
    }
    LazyColumn(
        state = lista,
        contentPadding = PaddingValues(
            start = NxMedidas.MargenLateral,
            end = NxMedidas.MargenLateral,
            top = NxMedidas.MargenLateral,
            bottom = NxMedidas.RellenoFab,
        ),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        modifier = Modifier.fillMaxSize(),
    ) {
        item {
            Text(
                ControlRules.actualizadoTexto(generado, NxReloj.ahora()),
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
        if (aviso != null) item { AvisoDeControl(aviso, NARANJA, accion = "Entendido", onAccion = onDescartarAviso) }
        if (rojo) item {
            AvisoDeControl("Nexara está en pausa: las funciones automáticas nuevas están apagadas. Se reanudan en Reglas.", NARANJA)
        }
        item {
            NxCifrasCompactas(
                listOf(
                    NxMetric("espera", "por aprobar", tres.espera?.cifra ?: "—", color = if (tres.espera?.alerta == true) NARANJA else null),
                    NxMetric("encontro", "temas por corregir", tres.encontro?.cifra ?: "—", color = if (tres.encontro?.alerta == true) NARANJA else null),
                    if (fallas > 0) NxMetric("fallas", "con falla", fallas.toString(), color = 0xFFDC2626)
                    else NxMetric("hizo", "automáticas", tres.hizo?.cifra ?: "—"),
                ),
                onSelect = { clave ->
                    when (clave) {
                        "espera" -> alcance.launch { lista.animateScrollToItem(primeraSeccion + antes) }
                        "encontro" -> alcance.launch { lista.animateScrollToItem(primeraSeccion + antes + 1) }
                        "fallas" -> {
                            if (abierta != "salud") alternar("salud")
                            alcance.launch { lista.animateScrollToItem(primeraSeccion) }
                        }
                        else -> onReglas()
                    }
                },
            )
        }

        if (fallas > 0) item { comoEsta() }

        // Lo que espera tu aprobación va primero en el teléfono (como en la web a lo angosto).
        item {
            NxSeccionMaqueta("Aprobaciones detenidas") {
                when (val b = ControlRules.bloque(r.escalacion)) {
                    is ControlRules.Bloque.Caido -> NxErrorBlock(b.error)
                    is ControlRules.Bloque.Listo -> {
                        val a = ControlRules.atoradas(b.datos)
                        NxGrupo(pie = ControlRules.explicacionAvisos(a), vidrio = true) {
                            if (a.grupos.isEmpty()) NxFilaMaqueta("Ninguna aprobación detenida")
                            a.grupos.forEachIndexed { i, g ->
                                val plazo = ControlRules.plazo(g.masVieja, a.horasAviso, a.horasSuperior)
                                FilaDeControl(
                                    titulo = g.titulo,
                                    // El estado siempre con palabra: «Pasó el plazo de 24 h», no un punto de color.
                                    estado = plazo.texto,
                                    tinta = when (plazo.nivel) {
                                        ControlRules.NivelPlazo.VENCIDO -> NxColors.DangerText
                                        ControlRules.NivelPlazo.AVISO -> NxColors.WarningText
                                        ControlRules.NivelPlazo.EN_TIEMPO -> NxColors.Muted
                                    },
                                    detalle = if (g.soloSeCuenta) "${g.nota} · de pagos y nómina no se avisa a nadie" else g.nota,
                                    separador = i > 0,
                                    casos = g.casos,
                                    abierta = abierta == "espera-${g.fuente}",
                                    onAlternar = { alternar("espera-${g.fuente}") },
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            NxSeccionMaqueta("Por corregir") {
                when (val b = ControlRules.bloque(r.hallazgos)) {
                    is ControlRules.Bloque.Caido -> NxErrorBlock(b.error)
                    is ControlRules.Bloque.Listo -> {
                        val h = ControlRules.hallazgos(b.datos, ahora)
                        val pie = when {
                            h.filas.isNotEmpty() -> "Datos que Nexara encontró mal."
                            b.datos.modo == "apagado" -> "La revisión automática de datos está apagada: nadie los revisa."
                            else -> "Se revisaron ${h.reglas} puntos."
                        }
                        NxGrupo(pie = pie, vidrio = true) {
                            if (h.filas.isEmpty()) NxFilaMaqueta("Nada por corregir")
                            h.filas.forEachIndexed { i, f ->
                                val cuanto = if (f.registros.isEmpty()) "" else "${f.registros} ${if (f.registros == "1") "registro" else "registros"}"
                                FilaDeControl(
                                    titulo = f.titulo,
                                    // «Importante» es ámbar (hay que ir a verlo); el rojo queda para la alarma.
                                    estado = if (f.importante) "Importante" else "Por revisar",
                                    tinta = if (f.importante) NxColors.WarningText else NxColors.Muted,
                                    detalle = listOf(f.area, cuanto, f.hace).filter { it.isNotBlank() }.joinToString(" · "),
                                    separador = i > 0,
                                    casos = f.casos,
                                    abierta = abierta == "dato-${f.id}",
                                    onAlternar = { alternar("dato-${f.id}") },
                                )
                            }
                        }
                    }
                }
            }
        }

        if (fallas == 0) item { comoEsta() }
    }
}

/**
 * Una fila de este centro, igual que en iPhone: qué es (hasta tres líneas) y, abajo, su estado en color con el detalle.
 * Tocarla abre sus casos ahí mismo; cada caso con pantalla en la app lleva a ella. Sin casos, la fila solo se lee.
 */
@Composable
private fun FilaDeControl(
    titulo: String,
    estado: String,
    tinta: Color,
    detalle: String,
    separador: Boolean,
    casos: List<ControlRules.Caso>,
    abierta: Boolean,
    onAlternar: () -> Unit,
) {
    if (separador) HorizontalDivider(Modifier.padding(start = 14.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
    val toque = if (casos.isEmpty()) {
        Modifier
    } else {
        Modifier
            .clickable(role = Role.Button, onClickLabel = if (abierta) "Cerrar" else "Ver cada uno", onClick = onAlternar)
            .semantics { stateDescription = if (abierta) "Abierta" else "Cerrada" }
    }
    Row(
        Modifier.fillMaxWidth().then(toque).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(titulo, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = tinta, fontWeight = FontWeight.Medium)) { append(estado) }
                    if (detalle.isNotBlank()) append(" · $detalle")
                },
                fontSize = 13.sp,
                color = NxColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (casos.isNotEmpty()) {
            Icon(
                if (abierta) Icons.Outlined.KeyboardArrowUp else Icons.Outlined.KeyboardArrowDown,
                contentDescription = null,
                tint = NxColors.Muted,
                modifier = Modifier.size(20.dp),
            )
        }
    }
    AnimatedVisibility(abierta && casos.isNotEmpty()) {
        Column(Modifier.padding(bottom = 6.dp)) { casos.forEach { CasoDeControl(it) } }
    }
}

/** Un caso dentro de su fila: más pequeño y sangrado, para que se lea como parte de ella. */
@Composable
private fun CasoDeControl(caso: ControlRules.Caso) {
    val abrirPersona = LocalAbrirPersona.current
    val abrir: (() -> Unit)? = caso.ruta?.let { ruta -> { DeepLinkParser.parseWebPath(ruta)?.let(PendingDeepLink::publish); Unit } }
        ?: caso.persona?.let { id -> abrirPersona?.let { ficha -> { ficha(id) } } }
    Row(
        Modifier
            .fillMaxWidth()
            .then(if (abrir != null) Modifier.clickable(role = Role.Button, onClick = abrir) else Modifier)
            .heightIn(min = 48.dp)
            .padding(start = 28.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(caso.titulo, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = NxColors.Slate, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (caso.detalle.isNotBlank()) {
                Text(caso.detalle, fontSize = 13.sp, color = NxColors.Muted, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
        }
        if (abrir != null) Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
    }
}

@Composable
internal fun AvisoDeControl(texto: String, color: Long, accion: String? = null, onAccion: (() -> Unit)? = null) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxStatusDot(texto, color = color, maxLines = 4)
            if (accion != null && onAccion != null) {
                MoreBotonContorno(onClick = onAccion) { Text(accion) }
            }
        }
    }
}
