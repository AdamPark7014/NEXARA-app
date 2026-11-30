package mx.nexara.mobile.nativeapp.ui.console.control

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.ui.console.CoreMenu
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDenseSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetricStrip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusDot
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi

private const val ROJO = 0xFFB42020L
private const val NARANJA = 0xFF9A5B06L
private const val VERDE = 0xFF12733AL
private const val ESCALA_RELOJ = 40.0

/**
 * Centro de control en el teléfono: lo que Nexara encontró, lo que hizo sola y lo que espera decisión.
 *
 * Solo LECTURA, a propósito (ver `ControlRepository`): mover una función, activar una regla o el botón rojo se
 * hace en la web, y el botón del pie la abre. Las frases son las mismas que en la web (`ControlRules`).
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
            st.sinPermiso -> Box(Modifier.fillMaxSize().padding(16.dp)) {
                NxEmptyState(
                    title = "Esta pantalla es de la plataforma",
                    subtitle = "Tu cuenta no lo puede abrir. Si crees que deberías verlo, pídelo a la plataforma.",
                )
            }
            st.cargando && r == null -> Column(Modifier.padding(16.dp)) { NxSkeletonList(itemCount = 6) }
            r == null -> Column(Modifier.padding(16.dp)) {
                NxErrorBlock(st.error ?: "No pudimos leer el estado de Nexara.", onRetry = { vm.refrescar() })
            }
            else -> Contenido(r, st.avisoRefresco, onDescartarAviso = vm::descartarAviso, onAbrirWeb = { abrirWeb() })
        }
    }
}

@Composable
private fun Contenido(r: ResumenControlDto, aviso: String?, onDescartarAviso: () -> Unit, onAbrirWeb: () -> Unit) {
    val ahora = ControlRules.instante(r.generadoAt) ?: Instant.now()
    val tres = ControlRules.tres(r, ahora)
    val rojo = ControlRules.botonRojo(r)
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        item {
            Column {
                Text("Lo que Nexara encontró, lo que hizo sola y lo que espera tu decisión.", color = NxColors.Muted, fontSize = 14.sp)
                Text("Actualizado ${ControlRules.diaCorto(ahora, Instant.now())}, ${ControlRules.horaCorta(ahora)}", color = NxColors.Muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
            }
        }
        if (aviso != null) item { Aviso(aviso, NARANJA, accion = "Entendido", onAccion = onDescartarAviso) }
        if (rojo) item { Aviso("Las reglas nuevas están apagadas: el botón rojo está oprimido. Se suelta en la web.", NARANJA) }
        item {
            NxMetricStrip(
                items = listOf(
                    NxMetric("encontro", "¿Qué encontró?", tres.encontro?.cifra ?: "—", tres.encontro?.let { "${it.unidad} · ${it.detalle}" } ?: "Este bloque no se pudo leer", if (tres.encontro?.alerta == true) ROJO else null),
                    NxMetric("hizo", "¿Qué hizo sola?", tres.hizo?.cifra ?: "—", tres.hizo?.let { "${it.unidad} · ${it.detalle}" } ?: "Este bloque no se pudo leer"),
                    NxMetric("espera", "¿Qué espera tu decisión?", tres.espera?.cifra ?: "—", tres.espera?.let { "${it.unidad} · ${it.detalle}" } ?: "Este bloque no se pudo leer", if (tres.espera?.alerta == true) NARANJA else null),
                ),
            )
        }

        // Lo que espera decisión va primero en el teléfono (como en la web a lo angosto).
        item { NxDenseSectionHeader("Espera tu decisión") }
        when (val b = ControlRules.bloque(r.escalacion)) {
            is ControlRules.Bloque.Caido -> item { NxErrorBlock(b.error) }
            is ControlRules.Bloque.Listo -> {
                val a = ControlRules.atoradas(b.datos)
                item {
                    Text(
                        if (a.avisa) "Atoradas en aprobaciones. A las ${a.horasAviso.toInt()} h se avisa a quien decide y a las ${a.horasSuperior.toInt()} h a su superior."
                        else "Atoradas en aprobaciones. Con la escalación activa, a las ${a.horasAviso.toInt()} h avisaría a quien decide y a las ${a.horasSuperior.toInt()} h a su superior. Hoy no avisa a nadie.",
                        color = NxColors.Muted, fontSize = 12.sp,
                    )
                }
                if (a.grupos.isEmpty()) item { Linea("Nada espera el sí de nadie.") }
                items(a.grupos, key = { "g-" + it.fuente }) { g ->
                    NxPanelShell {
                        Text(g.titulo, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = NxColors.Slate)
                        if (g.soloSeCuenta) Text("Solo se cuenta: de pagos y nómina no se avisa a nadie.", fontSize = 13.sp, color = NxColors.Muted)
                        Reloj(g, a.horasAviso, a.horasSuperior)
                        Text(g.nota, fontSize = 12.sp, color = NxColors.Muted)
                    }
                }
            }
        }
        when (val b = ControlRules.bloque(r.pendientes)) {
            is ControlRules.Bloque.Caido -> item { NxErrorBlock(b.error) }
            is ControlRules.Bloque.Listo -> {
                item { NxDenseSectionHeader("Pide tu sí", hint = "${b.datos.size}") }
                if (b.datos.isEmpty()) item { Linea("Nada pide tu sí.") }
                items(b.datos, key = { "p-" + (it.clave ?: it.titulo) }) { p ->
                    NxPanelShell {
                        Text(p.titulo.orEmpty(), fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = NxColors.Slate)
                        Text(p.detalle.orEmpty(), fontSize = 13.sp, color = NxColors.Muted)
                        Text(listOf(p.nota.orEmpty(), ControlRules.desdeDia(p.desde)).filter { it.isNotEmpty() }.joinToString(" · "), fontSize = 12.sp, color = NxColors.Muted)
                    }
                }
            }
        }

        item { NxDenseSectionHeader("Salud") }
        when (val b = ControlRules.bloque(r.salud)) {
            is ControlRules.Bloque.Caido -> item { NxErrorBlock(b.error) }
            is ControlRules.Bloque.Listo -> item {
                NxPanelShell(contentPadding = PaddingValues(0.dp)) {
                    ControlRules.salud(b.datos).forEachIndexed { i, s ->
                        if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(s.titulo, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = NxColors.Slate)
                                if (s.detalle.isNotEmpty()) Text(s.detalle, fontSize = 12.sp, color = NxColors.Muted)
                            }
                            NxStatusDot(s.palabra, color = when (s.estado) { "rojo" -> ROJO; "aviso" -> NARANJA; else -> VERDE })
                        }
                    }
                }
            }
        }

        item { NxDenseSectionHeader("Lo que está mal en los datos") }
        when (val b = ControlRules.bloque(r.hallazgos)) {
            is ControlRules.Bloque.Caido -> item { NxErrorBlock(b.error) }
            is ControlRules.Bloque.Listo -> {
                val h = ControlRules.hallazgos(b.datos, ahora)
                if (h.filas.isEmpty()) item {
                    Linea(if (b.datos.modo == "apagado") "El vigilante de datos está apagado: nadie revisa los datos." else "El vigilante revisó ${h.reglas} reglas y no encontró nada roto.")
                }
                items(h.filas, key = { "h-" + it.id }) { f ->
                    NxPanelShell(modifier = Modifier.semantics { contentDescription = "${if (f.importante) "Importante. " else ""}${f.titulo}. ${f.registros} registros. ${f.hace}" }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            NxStatusDot(if (f.importante) "Importante" else "Por revisar", color = if (f.importante) ROJO else null)
                            Text("  ${f.area} · ${f.regla}", fontSize = 12.sp, color = NxColors.Muted)
                        }
                        Text(f.titulo, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = NxColors.Slate)
                        Text("${f.registros} ${if (f.registros == "1") "registro" else "registros"} · ${f.desde} · ${f.hace}", fontSize = 12.sp, color = NxColors.Muted)
                    }
                }
            }
        }

        item { NxDenseSectionHeader("Reglas aprendiendo") }
        when (val b = ControlRules.bloque(r.reglas)) {
            is ControlRules.Bloque.Caido -> item { NxErrorBlock(b.error) }
            is ControlRules.Bloque.Listo -> {
                val g = ControlRules.reglas(b.datos, ahora)
                items(g.filas, key = { "r-" + it.clave }) { f ->
                    NxPanelShell {
                        Text(f.titulo, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = NxColors.Slate)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            NxStatusDot(
                                when { f.modo == "activa" -> "Activa"; f.modo == "apagada" -> "Apagada"; f.lista -> "Lista para decidir"; else -> "Aprendiendo" },
                                color = when { f.modo == "activa" -> VERDE; f.lista -> NARANJA; else -> null },
                            )
                            if (f.modo == "aprendizaje") Text("  ${f.avance}", fontSize = 12.sp, color = NxColors.Muted)
                        }
                        Text(f.cuenta, fontSize = 13.sp, color = NxColors.Muted)
                    }
                }
            }
        }

        item { NxDenseSectionHeader("Cuánto hace Nexara sola") }
        when (val b = ControlRules.bloque(r.funciones)) {
            is ControlRules.Bloque.Caido -> item { NxErrorBlock(b.error) }
            is ControlRules.Bloque.Listo -> item {
                NxPanelShell(contentPadding = PaddingValues(0.dp)) {
                    b.datos.funciones.orEmpty().forEachIndexed { i, f ->
                        if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(f.titulo.orEmpty(), fontSize = 14.sp, fontWeight = FontWeight.Medium, color = NxColors.Slate)
                                Text(f.descripcion.orEmpty(), fontSize = 12.sp, color = NxColors.Muted)
                            }
                            NxStatusDot(ControlRules.palabraPosicion(f.posicion), color = if (f.posicion == "activo") VERDE else null)
                        }
                    }
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onAbrirWeb, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text("Cambiar funciones y reglas en la web")
                }
                Text(
                    "Nexara nunca cambia sola pagos, nómina, minutos trabajados ni facturas, y nunca manda mensajes a clientes. Crear tablas, borrar datos y publicar las apps siempre pide tu sí.",
                    fontSize = 12.sp, color = NxColors.Muted,
                )
            }
        }
    }
}

@Composable
private fun Linea(texto: String) {
    NxPanelShell { Text(texto, fontSize = 14.sp, color = NxColors.Muted) }
}

@Composable
private fun Aviso(texto: String, color: Long, accion: String? = null, onAccion: (() -> Unit)? = null) {
    NxPanelShell {
        NxStatusDot(texto, color = color, maxLines = 4)
        if (accion != null && onAccion != null) {
            OutlinedButton(onClick = onAccion, modifier = Modifier.heightIn(min = 44.dp)) { Text(accion) }
        }
    }
}

/** El reloj de jornada: cada punto es una cosa esperando, contra los plazos de aviso. */
@Composable
private fun Reloj(g: ControlRules.Grupo, horasAviso: Double, horasSuperior: Double) {
    val a = (horasAviso / ESCALA_RELOJ).coerceIn(0.0, 1.0).toFloat()
    val b = (horasSuperior / ESCALA_RELOJ).coerceIn(0.0, 1.0).toFloat()
    BoxWithConstraints(
        Modifier.fillMaxWidth().padding(vertical = 8.dp).semantics {
            contentDescription = "${g.titulo}: ${g.horas.joinToString(", ") { ControlRules.horasTexto(it) }} esperando."
        },
    ) {
        val ancho = maxWidth
        Row(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp))) {
            Box(Modifier.weight(maxOf(a, 0.001f)).fillMaxSize().background(NxUi.Border))
            Box(Modifier.weight(maxOf(b - a, 0.001f)).fillMaxSize().background(NxColors.WarningSoft))
            Box(Modifier.weight(maxOf(1f - b, 0.001f)).fillMaxSize().background(NxColors.DangerSoft))
        }
        g.horas.forEach { h ->
            val pct = (h / ESCALA_RELOJ).coerceIn(0.0, 1.0).toFloat()
            Box(
                Modifier.offset(x = ancho * pct - 6.dp, y = (-2).dp).size(12.dp).clip(CircleShape).background(NxColors.Slate),
            )
        }
    }
    Row(Modifier.fillMaxWidth()) {
        Text("0", fontSize = 11.sp, color = NxColors.Muted, modifier = Modifier.weight(1f))
        Text("${horasAviso.toInt()} h · ${horasSuperior.toInt()} h · ${ESCALA_RELOJ.toInt()} h", fontSize = 11.sp, color = NxColors.Muted)
    }
}
