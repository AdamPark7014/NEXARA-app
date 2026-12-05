package mx.nexara.mobile.nativeapp.ui.console.control

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.ui.console.CoreMenu
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetricStrip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusDot
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTituloConRecuento
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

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
            // Tres cifras con una etiqueta de UN renglón cada una: así las cifras quedan a la misma altura.
            NxMetricStrip(
                items = listOf(
                    NxMetric(
                        clave = "espera",
                        etiqueta = "Por aprobar",
                        valor = tres.espera?.cifra ?: "—",
                        pista = tres.espera?.detalle ?: "No se pudo leer",
                        color = if (tres.espera?.alerta == true) NARANJA else null,
                    ),
                    NxMetric(
                        clave = "encontro",
                        etiqueta = "Por corregir",
                        valor = tres.encontro?.cifra ?: "—",
                        pista = tres.encontro?.detalle ?: "No se pudo leer",
                        color = if (tres.encontro?.alerta == true) NARANJA else null,
                    ),
                    NxMetric(
                        clave = "hizo",
                        etiqueta = "Automáticas",
                        valor = tres.hizo?.cifra ?: "—",
                        pista = tres.hizo?.detalle ?: "No se pudo leer",
                    ),
                ),
            )
        }

        // Lo que espera tu aprobación va primero en el teléfono (como en la web a lo angosto).
        item { NxSectionTitle("Esperan tu aprobación") }
        when (val b = ControlRules.bloque(r.escalacion)) {
            is ControlRules.Bloque.Caido -> item { NxErrorBlock(b.error) }
            is ControlRules.Bloque.Listo -> {
                val a = ControlRules.atoradas(b.datos)
                item {
                    Text(
                        ControlRules.explicacionAvisos(a),
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
                if (a.grupos.isEmpty()) item { Linea("Nada está detenido esperando una aprobación.") }
                items(a.grupos, key = { "g-" + it.fuente }) { g ->
                    val plazo = ControlRules.plazo(g.masVieja, a.horasAviso, a.horasSuperior)
                    // Una sola acción por fila: tocarla abre el detalle en la web (la flecha lo dice).
                    FilaDeControl(
                        descripcion = "${g.titulo}. ${g.nota}. ${plazo.texto}.",
                        onClick = onAbrirWeb,
                    ) {
                        Text(g.titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                        Text(g.nota, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
                        // El estado siempre con palabra y chip: «Pasó el plazo de 24 h», no un punto de color.
                        NxStatusChip(
                            plazo.texto,
                            when (plazo.nivel) {
                                ControlRules.NivelPlazo.VENCIDO -> NxTone.Danger
                                ControlRules.NivelPlazo.AVISO -> NxTone.Warning
                                ControlRules.NivelPlazo.EN_TIEMPO -> NxTone.Neutral
                            },
                        )
                        if (g.soloSeCuenta) {
                            Text(
                                "Solo se cuenta: de pagos y nómina no se avisa a nadie.",
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Muted,
                            )
                        }
                    }
                }
            }
        }

        when (val b = ControlRules.bloque(r.hallazgos)) {
            is ControlRules.Bloque.Caido -> {
                item { NxSectionTitle("Por corregir") }
                item { NxErrorBlock(b.error) }
            }
            is ControlRules.Bloque.Listo -> {
                val h = ControlRules.hallazgos(b.datos, ahora)
                item {
                    NxSectionTitle(
                        title = nxTituloConRecuento("Por corregir", h.filas.size.takeIf { it > 0 }),
                        subtitle = "Datos que Nexara encontró mal.",
                    )
                }
                if (h.filas.isEmpty()) item {
                    Linea(
                        if (b.datos.modo == "apagado") "La revisión automática de datos está apagada: nadie los revisa."
                        else "Se revisaron ${h.reglas} puntos y no se encontró nada por corregir.",
                    )
                }
                items(h.filas, key = { "h-" + it.id }) { f ->
                    val cuanto = "${f.registros} ${if (f.registros == "1") "registro" else "registros"}"
                    val detalle = listOf(cuanto, f.desde, f.hace).filter { it.isNotBlank() }.joinToString(" · ")
                    FilaDeControl(
                        descripcion = "${if (f.importante) "Importante. " else ""}${f.area}. ${f.titulo}. $detalle",
                        onClick = onAbrirWeb,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            // «Importante» es ámbar (hay que ir a verlo); el rojo queda para la alarma.
                            NxStatusChip(
                                if (f.importante) "Importante" else "Por revisar",
                                if (f.importante) NxTone.Warning else NxTone.Neutral,
                            )
                            Text(f.area, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                        }
                        Text(f.titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 4)
                        Text(detalle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                }
            }
        }

        item {
            NxCard {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        "El estado del servidor y las funciones automáticas se ven y se cambian en la web.",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Fg2,
                    )
                    MoreBotonContorno(onClick = onAbrirWeb, modifier = Modifier.fillMaxWidth()) {
                        Text("Abrir en la web")
                    }
                    Text(
                        "Nexara nunca cambia sola pagos, nómina, horas trabajadas ni facturas, y nunca escribe a clientes. " +
                            "Borrar datos y publicar las apps siempre pide tu aprobación.",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
        }
    }
}

/** Una fila de este centro: tarjeta tocable con el contenido a la izquierda y la flecha de «abrir» a la derecha. */
@Composable
private fun FilaDeControl(
    descripcion: String,
    onClick: () -> Unit,
    contenido: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    NxCard(
        onClick = onClick,
        modifier = Modifier.semantics { contentDescription = descripcion },
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp), content = contenido)
            Icon(
                Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = null,
                tint = NxColors.Muted,
                modifier = Modifier.size(22.dp),
            )
        }
    }
}

@Composable
private fun Linea(texto: String) {
    NxCard { Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2) }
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
