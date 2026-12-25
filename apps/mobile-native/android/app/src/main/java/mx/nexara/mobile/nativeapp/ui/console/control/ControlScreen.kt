package mx.nexara.mobile.nativeapp.ui.console.control

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.ui.console.CoreMenu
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
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusDot

// ARGB de las reglas: se pintan con `nxTinta` (tokens `*-text`, claro y oscuro).
private const val ROJO = 0xFFB42020L
private const val NARANJA = 0xFF9A5B06L

/**
 * Centro de control en el teléfono, para dirección: lo que Nexara encontró, hizo sola y espera tu decisión.
 *
 * Solo LECTURA, a propósito (ver `ControlRepository`): mover una función, activar una regla o soltar el
 * botón rojo se hace en la web, y el botón del pie la abre. La app enseña únicamente lo que una persona de
 * dirección puede decidir o corregir; el detalle de ingeniería (salud del servidor, reglas en prueba,
 * funciones automáticas y los pendientes técnicos) se queda en la web.
 *
 * API (`GET /api/control/resumen`): el bloque `pendientes` mezcla pendientes de ingeniería con decisiones de
 * dirección y no trae un campo para distinguirlos; mientras no exista `audiencia` ('direccion' | 'ingenieria')
 * la app no lo enseña ni lo cuenta.
 */
@Composable
fun ControlScreen(vm: ControlViewModel = viewModel()) {
    val st by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }
    val uri = LocalUriHandler.current
    val abrirWeb = { runCatching { uri.openUri(CoreMenu.CORE_WEB_BASE + "/erp/control") } }

    NxScreenScaffold(isRefreshing = st.refrescando, onRefresh = { vm.refrescar() }) {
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
            else -> Contenido(r, st.avisoRefresco, onDescartarAviso = vm::descartarAviso, onAbrirWeb = { abrirWeb() })
        }
    }
}

@Composable
private fun Contenido(r: ResumenControlDto, aviso: String?, onDescartarAviso: () -> Unit, onAbrirWeb: () -> Unit) {
    val generado = ControlRules.instante(r.generadoAt)
    val ahora = generado ?: NxReloj.ahora()
    val tres = ControlRules.tres(r, ahora)
    val rojo = ControlRules.botonRojo(r)
    LazyColumn(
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
        if (aviso != null) item { Aviso(aviso, NARANJA, accion = "Entendido", onAccion = onDescartarAviso) }
        if (rojo) item {
            Aviso("Nexara está en pausa: las funciones automáticas nuevas están apagadas. Se reanudan desde la web.", NARANJA)
        }
        item {
            NxCifrasCompactas(
                listOf(
                    NxMetric("espera", "por aprobar", tres.espera?.cifra ?: "—", color = if (tres.espera?.alerta == true) NARANJA else null),
                    NxMetric("encontro", "por corregir", tres.encontro?.cifra ?: "—", color = if (tres.encontro?.alerta == true) NARANJA else null),
                    NxMetric("hizo", "automáticas", tres.hizo?.cifra ?: "—"),
                ),
            )
        }

        // Lo que espera tu aprobación va primero en el teléfono (como en la web a lo angosto).
        item {
            NxSeccionMaqueta("Esperan tu aprobación") {
                when (val b = ControlRules.bloque(r.escalacion)) {
                    is ControlRules.Bloque.Caido -> NxErrorBlock(b.error)
                    is ControlRules.Bloque.Listo -> {
                        val a = ControlRules.atoradas(b.datos)
                        NxGrupo(pie = ControlRules.explicacionAvisos(a), vidrio = true) {
                            if (a.grupos.isEmpty()) NxFilaMaqueta("Nada está detenido")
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
                                    onClick = onAbrirWeb,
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
                                    onClick = onAbrirWeb,
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            NxGrupo(
                pie = "Nexara nunca cambia sola pagos, nómina, horas trabajadas ni facturas, y nunca escribe a clientes. " +
                    "Borrar datos y publicar las apps siempre pide tu aprobación.",
                vidrio = true,
            ) {
                NxFilaMaqueta(
                    titulo = "Abrir en la web",
                    modifier = Modifier.clickable(role = Role.Button, onClick = onAbrirWeb),
                    subtitulo = "Servidor y funciones automáticas",
                    derecha = { Icon(Icons.AutoMirrored.Outlined.OpenInNew, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(18.dp)) },
                )
            }
        }
    }
}

/** Una fila de este centro, igual que en iPhone: qué es (hasta tres líneas) y, abajo, su estado en color con el detalle. Tocarla abre la web. */
@Composable
private fun FilaDeControl(titulo: String, estado: String, tinta: Color, detalle: String, separador: Boolean, onClick: () -> Unit) {
    if (separador) HorizontalDivider(Modifier.padding(start = 14.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).padding(horizontal = 14.dp, vertical = 10.dp),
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
        Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
    }
}

@Composable
private fun Aviso(texto: String, color: Long, accion: String? = null, onAccion: (() -> Unit)? = null) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxStatusDot(texto, color = color, maxLines = 4)
            if (accion != null && onAccion != null) {
                MoreBotonContorno(onClick = onAccion) { Text(accion) }
            }
        }
    }
}
