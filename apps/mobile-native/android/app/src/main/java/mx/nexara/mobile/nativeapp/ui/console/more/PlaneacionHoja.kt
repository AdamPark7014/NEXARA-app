package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.GuardarRepartoRequest
import mx.nexara.mobile.nativeapp.data.api.ProyectoPlaneacionDto
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.ui.console.usuarios.recordarEnvio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Cantidades, gente y horas del proyecto; de ahí salen los días. Con plan guardado, abre el reparto por persona. */
@Composable
internal fun PlaneacionHoja(
    proyectoId: Long,
    plan: ProyectoPlaneacionDto,
    onCambio: (ProyectoPlaneacionDto) -> Unit,
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember { CoreExtrasRepository(contexto.applicationContext) }
    val envio = recordarEnvio()
    val inicial = remember(plan) { PlaneacionRules.formulario(plan) }
    var f by remember(plan) { mutableStateOf(inicial) }
    var problema by remember { mutableStateOf<String?>(null) }
    var preguntaSalir by remember { mutableStateOf(false) }
    var repartiendo by remember { mutableStateOf(false) }
    val sucio = f != inicial
    val poner = { nuevo: PlaneacionRules.Formulario ->
        f = nuevo
        problema = null
    }
    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })
    if (repartiendo) RepartoHoja(proyectoId, plan, repo, onCambio) { repartiendo = false }

    NxSheet(
        onDismiss = { if (!envio.ocupado) { if (sucio) preguntaSalir = true else onCerrar() } },
        protegida = sucio,
        titulo = "Planeación",
        subtitulo = PlaneacionRules.resumen(f),
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar planeación",
        accionHabilitada = sucio,
        accionCargando = envio.ocupado,
        onAccion = {
            problema = PlaneacionRules.problema(f)
            if (problema == null) {
                envio.enviar("No se pudo guardar la planeación. Lo que escribiste sigue aquí.") {
                    onCambio(repo.guardarPlaneacion(proyectoId, PlaneacionRules.cuerpo(f)))
                }
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            (problema ?: envio.error)?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            if (PlaneacionRules.sePuedeRepartir(plan)) {
                NxGrupo {
                    NxFila(
                        principal = "Repartir entre el equipo",
                        secundario = if (sucio) "Guarda primero la planeación" else "Cuánto le toca a cada persona",
                        onClick = if (sucio) null else ({ repartiendo = true }),
                        separador = false,
                    )
                }
            } else if (plan.tienePlan == true) {
                Text(
                    "Para repartir el plan, suma al equipo a quienes van a trabajar en campo.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxFormTextField(
                    value = f.personas,
                    onValueChange = { poner(f.copy(personas = it.take(3))) },
                    label = "Personas",
                    modifier = Modifier.weight(1f),
                    keyboardType = KeyboardType.Number,
                )
                NxFormTextField(
                    value = f.jornada,
                    onValueChange = { poner(f.copy(jornada = it.take(2))) },
                    label = "Horas por día",
                    modifier = Modifier.weight(1f),
                    keyboardType = KeyboardType.Number,
                )
            }
            NxSegmented(listOf("De día", "De noche"), if (f.deNoche) 1 else 0, { poner(f.copy(deNoche = it == 1)) })
            NxSegmented(listOf("Local", "Foráneo"), if (f.foraneo) 1 else 0, { poner(f.copy(foraneo = it == 1)) })
            Text(
                "Horas c/u es lo que tarda una persona en una pieza o en un metro.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            f.filas.forEach { x -> FilaDelPlan(x, onCambio = { poner(f.cambiar(it)) }, onQuitar = { poner(f.sinFila(x.clave)) }) }
            if (f.filas.size < PlaneacionRules.MAX_FILAS) {
                NxTextButton("Otro concepto", onClick = { poner(f.conOtraFila()) })
            }
        }
    }
}

@Composable
private fun FilaDelPlan(x: PlaneacionRules.Fila, onCambio: (PlaneacionRules.Fila) -> Unit, onQuitar: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxFormTextField(value = x.concepto, onValueChange = { onCambio(x.copy(concepto = it.take(80))) }, label = "Concepto")
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            NxFormTextField(
                value = x.cantidad,
                onValueChange = { onCambio(x.copy(cantidad = it.take(9))) },
                label = "Cantidad",
                modifier = Modifier.weight(1f),
                keyboardType = KeyboardType.Decimal,
            )
            NxFormTextField(
                value = x.horas,
                onValueChange = { onCambio(x.copy(horas = it.take(6))) },
                label = "Horas c/u",
                modifier = Modifier.weight(1f),
                keyboardType = KeyboardType.Decimal,
            )
            IconButton(onClick = onQuitar) {
                Icon(Icons.Default.Close, contentDescription = "Quitar concepto", tint = NxColors.Muted)
            }
        }
    }
}

/** Cuánto de cada concepto le toca a cada persona de campo. */
@Composable
private fun RepartoHoja(
    proyectoId: Long,
    plan: ProyectoPlaneacionDto,
    repo: CoreExtrasRepository,
    onCambio: (ProyectoPlaneacionDto) -> Unit,
    onCerrar: () -> Unit,
) {
    val envio = recordarEnvio()
    val inicial = remember(plan) { PlaneacionRules.celdas(plan) }
    var celdas by remember(plan) { mutableStateOf(inicial) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val sucio = celdas != inicial
    val problema = PlaneacionRules.problemaDelReparto(plan, celdas)
    val mandar = { cuerpo: GuardarRepartoRequest ->
        envio.enviar("No se pudo guardar el reparto. Lo que escribiste sigue aquí.") {
            onCambio(repo.guardarReparto(proyectoId, cuerpo))
            onCerrar()
        }
    }
    if (preguntaSalir) PreguntaSalir(onSalir = onCerrar, onSeguir = { preguntaSalir = false })

    NxSheet(
        onDismiss = { if (!envio.ocupado) { if (sucio) preguntaSalir = true else onCerrar() } },
        protegida = sucio,
        titulo = "Reparto por persona",
        subtitulo = plan.reparto?.let(ProyectoPlanRules::pieDelReparto),
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar reparto",
        accionHabilitada = sucio && problema == null,
        accionCargando = envio.ocupado,
        onAccion = { mandar(PlaneacionRules.cuerpoDelReparto(plan, celdas)) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            (problema ?: envio.error)?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            PlaneacionRules.porRepartir(plan, celdas).forEach {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.WarningText)
            }
            plan.reparto?.personas.orEmpty().forEach { p ->
                val id = p.userId ?: return@forEach
                val carga = PlaneacionRules.carga(plan, id, celdas)
                MoreTarjeta {
                    Text(p.nombre ?: "Persona", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    Text(carga.texto, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                    if (carga.pasaLaJornada) NxStatusChip("No cabe en su jornada", NxTone.Warning)
                    PlaneacionRules.conceptos(plan).forEach { c ->
                        val celda = PlaneacionRules.Celda(id, c)
                        NxFormTextField(
                            value = celdas[celda].orEmpty(),
                            onValueChange = { celdas = celdas + (celda to it.take(9)) },
                            label = c,
                            keyboardType = KeyboardType.Decimal,
                        )
                    }
                }
            }
            if (PlaneacionRules.ajustado(plan)) {
                NxTextButton(
                    "Volver al reparto parejo",
                    onClick = { mandar(GuardarRepartoRequest(parejo = true)) },
                    enabled = !envio.ocupado,
                )
            }
        }
    }
}
