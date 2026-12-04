package mx.nexara.mobile.nativeapp.ui.console.control

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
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
    val ahora = generado ?: Instant.now()
    val tres = ControlRules.tres(r, ahora)
    val rojo = ControlRules.botonRojo(r)
    LazyColumn(
        contentPadding = PaddingValues(
            start = NxMedidas.MargenLateral,
            end = NxMedidas.MargenLateral,
            top = NxMedidas.MargenLateral,
            bottom = 88.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        modifier = Modifier.fillMaxSize(),
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    "Lo que espera tu decisión y lo que Nexara vigila por ti.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Fg2,
                )
                Text(
                    ControlRules.actualizadoTexto(generado, Instant.now()),
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                )
            }
        }
        if (aviso != null) item { Aviso(aviso, NARANJA, accion = "Entendido", onAccion = onDescartarAviso) }
        if (rojo) item {
            Aviso("Nexara está en pausa: las funciones automáticas nuevas están apagadas. Se reanudan desde la web.", NARANJA)
        }
        item {
            // Etiquetas cortas, hasta dos renglones y sin cortar: «Datos por corregir», no «¿Qué encontró?».
            NxMetricStrip(
                items = listOf(
                    NxMetric(
                        clave = "encontro",
                        etiqueta = "Datos por corregir",
                        valor = tres.encontro?.cifra ?: "—",
                        pista = tres.encontro?.detalle ?: "No se pudo leer",
                        color = if (tres.encontro?.alerta == true) ROJO else null,
                    ),
                    NxMetric(
                        clave = "hizo",
                        etiqueta = "Hecho solo",
                        valor = tres.hizo?.cifra ?: "—",
                        pista = tres.hizo?.detalle ?: "No se pudo leer",
                    ),
                    NxMetric(
                        clave = "espera",
                        etiqueta = "Esperan tu decisión",
                        valor = tres.espera?.cifra ?: "—",
                        pista = tres.espera?.detalle ?: "No se pudo leer",
                        color = if (tres.espera?.alerta == true) NARANJA else null,
                    ),
                ),
            )
        }

        // Lo que espera decisión va primero en el teléfono (como en la web a lo angosto).
        item { NxSectionTitle("Esperan tu decisión") }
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
                if (a.grupos.isEmpty()) item { Linea("Nada está detenido esperando una firma.") }
                items(a.grupos, key = { "g-" + it.fuente }) { g ->
                    val plazo = ControlRules.plazo(g.masVieja, a.horasAviso, a.horasSuperior)
                    NxCard(
                        modifier = Modifier.semantics {
                            contentDescription = "${g.titulo}. ${g.nota}. ${plazo.texto}."
                        },
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(g.titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                            Text(g.nota, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
                            // Una palabra y un color solo cuando urge: nada de escalera con marcador negro.
                            NxStatusDot(
                                text = plazo.texto,
                                color = when (plazo.nivel) {
                                    ControlRules.NivelPlazo.VENCIDO -> ROJO
                                    ControlRules.NivelPlazo.AVISO -> NARANJA
                                    ControlRules.NivelPlazo.EN_TIEMPO -> null
                                },
                                maxLines = 2,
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
        }

        when (val b = ControlRules.bloque(r.hallazgos)) {
            is ControlRules.Bloque.Caido -> {
                item { NxSectionTitle("Datos por corregir") }
                item { NxErrorBlock(b.error) }
            }
            is ControlRules.Bloque.Listo -> {
                val h = ControlRules.hallazgos(b.datos, ahora)
                item {
                    NxSectionTitle(
                        title = nxTituloConRecuento("Datos por corregir", h.filas.size.takeIf { it > 0 }),
                        subtitle = "Lo que el vigilante de datos encontró mal.",
                    )
                }
                if (h.filas.isEmpty()) item {
                    Linea(
                        if (b.datos.modo == "apagado") "El vigilante de datos está apagado: nadie revisa los datos."
                        else "Se revisaron ${h.reglas} puntos y no se encontró nada por corregir.",
                    )
                }
                items(h.filas, key = { "h-" + it.id }) { f ->
                    NxCard(
                        modifier = Modifier.semantics {
                            contentDescription = "${if (f.importante) "Importante. " else ""}${f.titulo}. ${f.registros} registros. ${f.hace}"
                        },
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                NxStatusChip(
                                    if (f.importante) "Importante" else "Por revisar",
                                    if (f.importante) NxTone.Danger else NxTone.Neutral,
                                )
                                Text(f.area, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                            }
                            Text(f.titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                            Text(
                                "${f.registros} ${if (f.registros == "1") "registro" else "registros"} · ${f.desde} · ${f.hace}",
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Muted,
                            )
                        }
                    }
                }
            }
        }

        item {
            NxCard {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        "La salud del servidor, las funciones automáticas y las reglas en prueba se ven y se cambian en la web.",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Fg2,
                    )
                    MoreBotonContorno(onClick = onAbrirWeb, modifier = Modifier.fillMaxWidth()) {
                        Text("Abrir en la web")
                    }
                    Text(
                        "Nexara nunca cambia sola pagos, nómina, minutos trabajados ni facturas, y nunca manda mensajes a clientes. " +
                            "Crear tablas, borrar datos y publicar las apps siempre pide tu sí.",
                        style = MaterialTheme.typography.labelSmall,
                        color = NxColors.Muted,
                    )
                }
            }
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
