package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.layout.Arrangement
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.HerramientaRequisitoDto
import mx.nexara.mobile.nativeapp.data.api.HerramientasChecklistDto
import mx.nexara.mobile.nativeapp.data.api.isForbidden
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.console.HerramientasDeActividadRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import retrofit2.HttpException
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton

/**
 * «Herramientas a ocupar» del detalle de la OT.
 *
 * Regla del dueño: antes de atender la instalación o el servicio se palomea el
 * checklist. Mientras quede un renglón sin palomear, `iniciar` contesta 400 con el
 * texto de [HerramientasChecklistRules.mensajePendiente].
 *
 * No se pinta nada cuando la OT no pide herramientas, salvo a quien puede definirlas
 * ([puedeDefinir]). Quien no la tiene asignada la lee por `activities/:id/herramientas`.
 */
@Composable
fun HerramientasChecklistSection(
    activityId: Long,
    modifier: Modifier = Modifier,
    /** Cambia para volver a pedir el checklist (p. ej. al recargar el detalle). */
    refreshKey: Int = 0,
    /** Mueve actividades: puede palomear aunque no sea suya. */
    puedeGestionar: Boolean = false,
    /** Además, la actividad sigue abierta: puede cambiar la lista. */
    puedeDefinir: Boolean = false,
    onAviso: (String) -> Unit = {},
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val gestion = remember(context) { HerramientasDeActividadRepository(context) }
    val scope = rememberCoroutineScope()

    var checklist by remember(activityId) { mutableStateOf<HerramientasChecklistDto?>(null) }
    var ajena by remember(activityId) { mutableStateOf(false) }
    var editando by remember(activityId) { mutableStateOf(false) }
    var cargando by remember(activityId) { mutableStateOf(true) }
    var error by remember(activityId) { mutableStateOf<String?>(null) }
    var oculta by remember(activityId) { mutableStateOf(false) }
    var guardandoId by remember(activityId) { mutableStateOf<Long?>(null) }
    var recarga by remember(activityId) { mutableIntStateOf(0) }

    LaunchedEffect(activityId, refreshKey, recarga) {
        cargando = true
        error = null
        try {
            checklist = try {
                val mia = withContext(Dispatchers.IO) { repo.herramientasChecklist(activityId) }
                ajena = false
                mia
            } catch (e: HttpException) {
                // No la tengo asignada: la veo como la ve quien la gestiona.
                if (e.code() != 403) throw e
                val deOtro = gestion.lista(activityId)
                ajena = true
                deOtro
            }
            oculta = false
        } catch (e: Exception) {
            // Sin permiso o sin checklist: no es un error, simplemente no va.
            if (e.isForbidden() || (e as? HttpException)?.code() == 404) {
                oculta = true
            } else {
                error = e.toUserMessage("No se pudo cargar el checklist de herramientas")
            }
        } finally {
            cargando = false
        }
    }

    if (oculta) return
    val lista = checklist?.requisitos
    if (!puedeDefinir && !cargando && error == null && lista.isNullOrEmpty()) return
    // Sin saber aún si hay lista, no se reserva una tarjeta que casi siempre desaparecería.
    if (puedeDefinir && cargando && checklist == null) return

    val abierta = checklist
    if (editando && abierta != null) {
        HojaHerramientas(
            activityId = activityId,
            actual = abierta,
            onGuardado = { guardada, aviso ->
                checklist = guardada
                editando = false
                onAviso(aviso)
            },
            onCerrar = { editando = false },
        )
    }

    NxPanelShell(modifier = modifier) {
        NxSectionHeader("Herramientas a ocupar")
        when {
            cargando && lista == null -> NxLoadingBlock("Cargando checklist…")
            error != null -> NxErrorBlock(error!!, onRetry = { recarga++ })
            lista.isNullOrEmpty() -> {
                Text("Nadie ha dicho qué hay que llevar.", fontSize = 13.sp, color = NxColors.Muted)
                Spacer(Modifier.height(8.dp))
                NxSecondaryButton(text = "Definir herramientas", onClick = { editando = true })
            }
            else -> {
                val items = lista.orEmpty()
                val faltan = HerramientasChecklistRules.pendientes(items)
                Spacer(Modifier.height(6.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        HerramientasChecklistRules.progresoTexto(items),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (faltan.isEmpty()) {
                            nxTinta(CoreActivityRules.VERDE)
                        } else {
                            nxTinta(CoreActivityRules.NARANJA)
                        },
                    )
                    if (faltan.isEmpty()) {
                        ToneChip("Listo para iniciar", CoreActivityRules.VERDE)
                    }
                }
                Spacer(Modifier.height(8.dp))
                items.forEach { req ->
                    HerramientaRequisitoRow(
                        req = req,
                        guardando = guardandoId == req.id,
                        puedePalomear = !ajena || puedeGestionar,
                        onPalomear = { ok ->
                            val id = req.id ?: return@HerramientaRequisitoRow
                            scope.launch {
                                guardandoId = id
                                error = null
                                try {
                                    checklist = withContext(Dispatchers.IO) {
                                        if (ajena) gestion.palomear(activityId, id, ok) else repo.palomearHerramienta(activityId, id, ok)
                                    }
                                } catch (e: Exception) {
                                    error = e.toUserMessage("No se pudo guardar el palomeo")
                                } finally {
                                    guardandoId = null
                                }
                            }
                        },
                    )
                }
                if (puedeDefinir) {
                    Spacer(Modifier.height(8.dp))
                    NxSecondaryButton(text = "Editar herramientas", onClick = { editando = true }, enabled = guardandoId == null)
                }
            }
        }
    }
}

/** «2» en vez de «2.0»; los decimales solo aparecen si los hay (metros de cable). */
internal fun cantidadTexto(cantidad: Double): String =
    if (cantidad % 1.0 == 0.0) cantidad.toLong().toString() else cantidad.toString()

/** Cantidad, serie y SKU, cada uno en su renglón. */
private fun datosDe(req: HerramientaRequisitoDto): List<String> = listOfNotNull(
    req.cantidad?.takeIf { it > 0 }?.let { "x${cantidadTexto(it)}" },
    req.herramienta?.serie?.takeIf { it.isNotBlank() }?.let { "Serie $it" },
    req.producto?.sku?.takeIf { it.isNotBlank() },
)

/** Un renglón: qué es, cómo está y las dos únicas respuestas posibles. */
@Composable
private fun HerramientaRequisitoRow(
    req: HerramientaRequisitoDto,
    guardando: Boolean,
    puedePalomear: Boolean,
    onPalomear: (Boolean) -> Unit,
) {
    val ok = req.check?.ok
    val estado = when (ok) {
        true -> "Lo traigo" to CoreActivityRules.VERDE
        false -> "Falta" to CoreActivityRules.ROJO
        else -> "Sin revisar" to CoreActivityRules.GRIS
    }
    val datos = datosDe(req)

    Column(
        Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Spacer(Modifier.height(4.dp))
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    req.descripcion?.takeIf { it.isNotBlank() } ?: "Renglón sin nombre",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.Slate,
                )
                datos.forEach { linea ->
                    Text(linea, fontSize = 12.sp, color = NxColors.Muted)
                }
            }
            ToneChip(estado.first, estado.second)
        }
        if (puedePalomear) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxPrimaryButton(
                text = "Lo traigo",
                onClick = { onPalomear(true) },
                enabled = !guardando && ok != true,
                modifier = Modifier,
            )
            NxSecondaryButton(
                text = "Falta",
                onClick = { onPalomear(false) },
                enabled = !guardando && ok != false,
                contentColor = NxColors.DangerText,
            )
        }
        req.check?.nota?.takeIf { it.isNotBlank() }?.let {
            Text(it, fontSize = 12.sp, color = NxColors.Muted)
        }
    }
}
