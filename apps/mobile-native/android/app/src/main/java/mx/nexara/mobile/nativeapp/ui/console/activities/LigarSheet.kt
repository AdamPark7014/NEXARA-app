package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.LigarOpcionesDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.LigarRules.Destino
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

/**
 * «¿De qué es esta actividad?» (Adam, 17-12-2026), como `LigarActividad.tsx` de la web: proyecto, cliente de
 * servicio, cliente comercial o interna (oficina), y si es de campo o administrativa. Sirve igual para traslados.
 * Nada se guarda hasta «Guardar»; la API valida quién puede y que lo elegido exista.
 */
@Composable
fun LigarSheet(
    repo: CoreActivitiesRepository,
    activityId: Long,
    titulo: String?,
    onCerrar: () -> Unit,
    onListo: () -> Unit,
) {
    var opciones by remember(activityId) { mutableStateOf<LigarOpcionesDto?>(null) }
    var errorCarga by remember(activityId) { mutableStateOf<String?>(null) }
    var estado by remember(activityId) { mutableStateOf(LigarEstado()) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(activityId) {
        runCatching { repo.opcionesParaLigar(activityId) }
            .onSuccess { o -> opciones = o; estado = LigarEstado.de(o) }
            .onFailure { errorCarga = it.toUserMessage("No pudimos cargar los proyectos y clientes.") }
    }
    val o = opciones
    val falta = LigarRules.falta(estado.destino, estado.elegido[estado.destino])
    NxSheet(
        onDismiss = onCerrar,
        titulo = "¿De qué es esta actividad?",
        subtitulo = titulo,
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Guardar",
        accionHabilitada = o != null && falta == null && !guardando,
        accionCargando = guardando,
        onAccion = {
            if (o == null || falta != null) return@NxSheet
            guardando = true
            error = null
            scope.launch {
                runCatching { repo.ligar(activityId, estado.pedido(o.soloAdministrativa == true)) }
                    .onSuccess { onListo() }
                    .onFailure { error = it.toUserMessage("No se pudo guardar. Intenta de nuevo.") }
                guardando = false
            }
        },
    ) {
        when {
            o == null && errorCarga != null -> NxErrorBlock(errorCarga!!)
            o == null -> NxSkeletonList(itemCount = 3)
            else -> LigarContenido(o, estado, onEstado = { estado = it }, falta = falta, error = error)
        }
    }
}

/** Lo que la persona va eligiendo. `elegido` recuerda lo de cada destino al cambiar entre pestañas, como la web. */
data class LigarEstado(
    val destino: Destino = Destino.INTERNO,
    val elegido: Map<Destino, Long?> = emptyMap(),
    val clase: String = LigarRules.ADMINISTRATIVA,
    val buscar: String = "",
) {
    fun pedido(soloAdministrativa: Boolean) = LigarRules.pedido(destino, elegido[destino], clase, soloAdministrativa)

    companion object {
        fun de(o: LigarOpcionesDto) = LigarEstado(
            destino = Destino.de(o.actual?.destino).let { d -> if (d in LigarRules.destinos(o)) d else Destino.PROYECTO },
            elegido = LigarRules.elegidosIniciales(o),
            clase = o.actual?.clase ?: LigarRules.ADMINISTRATIVA,
        )
    }
}

/** El cuerpo de la hoja, aparte para las capturas en la JVM. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ColumnScope.LigarContenido(
    o: LigarOpcionesDto,
    estado: LigarEstado,
    onEstado: (LigarEstado) -> Unit,
    falta: String?,
    error: String?,
) {
    val solo = o.soloAdministrativa == true
    Column(
        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            LigarRules.destinos(o).forEach { d ->
                NxFilterPill(
                    label = d.nombre,
                    count = null,
                    selected = estado.destino == d,
                    onClick = { onEstado(estado.copy(destino = d, buscar = "")) },
                )
            }
        }
        Text(estado.destino.frase, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)

        if (estado.destino != Destino.INTERNO) {
            NxSearchField(
                value = estado.buscar,
                onValueChange = { onEstado(estado.copy(buscar = it)) },
                placeholder = if (estado.destino == Destino.PROYECTO) "Buscar proyecto o cliente" else "Buscar cliente",
            )
            val lista = LigarRules.opciones(o, estado.destino, estado.buscar)
            if (lista.isEmpty()) {
                Text(LigarRules.vacio(estado.destino, estado.buscar.isNotBlank()), style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            } else {
                Column(
                    Modifier.fillMaxWidth().border(1.dp, NxColors.Border, NxShapes.Card),
                ) {
                    lista.forEach { op ->
                        val marcado = estado.elegido[estado.destino] == op.id
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .heightIn(min = NxMedidas.Tactil)
                                .semantics { selected = marcado }
                                .clickable(role = Role.RadioButton) {
                                    onEstado(estado.copy(elegido = estado.elegido + (estado.destino to op.id)))
                                }
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(20.dp)
                                    .border(if (marcado) 6.dp else 1.5.dp, if (marcado) NxColors.Slate else NxColors.BorderStrong, CircleShape),
                            )
                            Column(Modifier.weight(1f)) {
                                Text(op.nombre, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = NxColors.Slate, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                op.detalle?.let { Text(it, fontSize = 13.sp, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                            }
                        }
                    }
                }
            }
        }

        Text("Tipo de trabajo", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        val campoPosible = LigarRules.admiteCampo(estado.destino, solo)
        val claseElegida = LigarRules.claseFinal(estado.destino, estado.clase, solo)
        NxSegmented(
            options = listOf("De campo", "Administrativa"),
            selectedIndex = if (claseElegida == LigarRules.CAMPO) 0 else 1,
            onSelect = { i ->
                if (i == 0 && !campoPosible) return@NxSegmented
                onEstado(estado.copy(clase = if (i == 0) LigarRules.CAMPO else LigarRules.ADMINISTRATIVA))
            },
        )
        LigarRules.notaDeCampo(estado.destino, solo)?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        falta?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText) }
        error?.let { NxErrorBlock(it) }
    }
}
