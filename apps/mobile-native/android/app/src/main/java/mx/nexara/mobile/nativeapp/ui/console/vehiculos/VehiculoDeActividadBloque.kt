package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.UsoDeActividadDto
import mx.nexara.mobile.nativeapp.data.vehicles.CapturaGuiadaRepository
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Reglas del bloque «Vehículo» de la actividad (`GET vehicles/por-actividad/:id`). Espejo de
 * `apps/web/components/vehiculos/VehiculoDeActividad.tsx`. La API decide qué ve cada rol (los montos solo
 * dirección y la gestora): aquí no se recalcula nada, solo se dice con palabras. Sin Android: JVM.
 */
object VehiculoDeActividadRules {

    /** Sin unidad no hay bloque: una actividad que no usó vehículo no pinta nada. */
    fun hayQueMostrar(usos: List<UsoDeActividadDto>?): Boolean = !usos.isNullOrEmpty()

    fun sigueFuera(u: UsoDeActividadDto): Boolean = CapturaGuiadaRules.unidadSigueFuera(u.estatus, u.salida != null, u.devolucion != null)

    /** «En uso» (como la web), «Devuelta» o el estatus tal cual si todavía no salió. */
    fun estadoTexto(u: UsoDeActividadDto): String = when {
        sigueFuera(u) -> "En uso"
        u.devolucion != null -> "Devuelta"
        else -> u.estatus?.takeIf { it.isNotBlank() } ?: "Sin salida"
    }

    fun estadoTono(u: UsoDeActividadDto): NxTone = when {
        sigueFuera(u) -> NxTone.Warning
        u.devolucion != null -> NxTone.Success
        else -> NxTone.Neutral
    }

    fun unidadTexto(u: UsoDeActividadDto): String = u.unidad?.nombre?.takeIf { it.isNotBlank() } ?: "Unidad"

    fun placasTexto(u: UsoDeActividadDto): String? = u.unidad?.placas?.takeIf { it.isNotBlank() }

    /** Quien responde por la unidad: el encargado y, si no hay, quien la pidió. */
    fun respondeTexto(u: UsoDeActividadDto): String =
        u.encargado?.nombre?.takeIf { it.isNotBlank() } ?: u.solicitante?.nombre?.takeIf { it.isNotBlank() } ?: "—"

    /** «4 dic 09:30 · 48,215 km»; «—» si no hay hora. */
    fun momentoTexto(en: String?, km: Int?): String {
        val hora = RevisionVehiculosRules.fechaCorta(en) ?: return "—"
        return listOfNotNull(hora, CapturaGuiadaRules.kmTexto(km)).joinToString(" · ")
    }

    fun salidaTexto(u: UsoDeActividadDto): String = momentoTexto(u.salida?.en, u.salida?.km)

    /** El regreso hecho o, si falta, el previsto («Previsto 4 dic 18:00»). */
    fun regresoTexto(u: UsoDeActividadDto): String {
        if (u.devolucion != null) return momentoTexto(u.devolucion.en, u.devolucion.km)
        val previsto = RevisionVehiculosRules.fechaCorta(u.regresoPrevisto)
        return if (previsto != null) "Previsto $previsto" else "—"
    }

    /** «120 km de 130 km esperados»; sin km recorridos, «—». */
    fun recorridoTexto(u: UsoDeActividadDto): String {
        val recorridos = CapturaGuiadaRules.kmTexto(u.kmRecorridos) ?: return "—"
        val esperados = CapturaGuiadaRules.kmTexto(u.kmEsperados)
        return if (esperados != null) "$recorridos de $esperados esperados" else recorridos
    }

    /** El costo del viaje solo llega a quien puede verlo; `null` = no se enseña. */
    fun costoViajeTexto(u: UsoDeActividadDto): String? = u.costoViaje?.takeIf { it.isFinite() && it >= 0.0 }?.let { Dinero.pesos(Math.round(it * 100)) }

    fun avisosKm(u: UsoDeActividadDto): List<String> = u.alertasKm.orEmpty().mapNotNull { it.mensaje?.trim()?.takeIf { m -> m.isNotEmpty() } }

    fun danosPorRevisar(u: UsoDeActividadDto): Int = u.danos?.propuestos ?: 0

    fun danosConfirmados(u: UsoDeActividadDto): Int = u.danos?.confirmados ?: 0

    fun danosPorRevisarTexto(n: Int): String = if (n == 1) "1 daño por revisar" else "$n daños por revisar"

    fun danosConfirmadosTexto(n: Int): String = if (n == 1) "1 confirmado" else "$n confirmados"

    /** «2 incidencias · $3,500.00» (el monto solo si la API lo manda). */
    fun incidenciasTexto(u: UsoDeActividadDto): String? {
        val n = u.incidencias?.size ?: 0
        if (n == 0) return null
        val base = if (n == 1) "1 incidencia" else "$n incidencias"
        val costo = u.costoIncidencias?.takeIf { it.isFinite() && it >= 0.0 }?.let { Dinero.pesos(Math.round(it * 100)) }
        return if (costo != null) "$base · $costo" else base
    }

    fun tieneDanosOIncidencias(u: UsoDeActividadDto): Boolean =
        danosPorRevisar(u) > 0 || danosConfirmados(u) > 0 || !u.incidencias.isNullOrEmpty()

    const val RECORDATORIO_FUERA = "La unidad sigue en uso. Al terminar, registra el regreso con sus fotos en Módulos › Vehículos."

    /** Lo que se lee con el botón «Registrar regreso» al lado: dice qué pide el regreso, sin mandar a navegar. */
    const val RECORDATORIO_FUERA_CON_BOTON = "La unidad sigue en uso. Al terminar, registra el regreso con sus fotos."

    /**
     * ¿Se ofrece «Registrar regreso»? La unidad sigue fuera y quien mira responde por ella (encargado o, si no hay, solicitante):
     * es a quien la API le pide el regreso. A los demás (la gestora, dirección) se les deja solo el aviso.
     */
    fun puedeRegistrarRegreso(u: UsoDeActividadDto, miId: Long?): Boolean {
        if (miId == null || !sigueFuera(u)) return false
        val responde = u.encargado?.id ?: u.solicitante?.id
        return responde != null && responde == miId
    }
}

/**
 * El bloque «Vehículo» dentro del detalle de una actividad. Se pide solo y se esconde solo: sin unidad (o sin
 * permiso, o sin señal) no pinta nada ni deja un hueco. [refreshKey] relee tras una recarga de la actividad.
 */
@Composable
fun VehiculoDeActividadBloque(
    activityId: Long,
    refreshKey: Any? = null,
    modifier: Modifier = Modifier,
    /** «Registrar regreso» (abre el checklist de regreso); null = el rol no abre Vehículos y queda solo el aviso. */
    onRegistrarRegreso: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val repo = remember(context) { CapturaGuiadaRepository(context.applicationContext) }
    val esGestor = remember(context) {
        AuthRepository(context).loadSession()?.let { RevisionVehiculosRules.puedeRevisar(it.isSuperAdmin, it.permissions) } == true
    }
    val usos by produceState<List<UsoDeActividadDto>>(initialValue = emptyList(), activityId, refreshKey) {
        value = runCatching { repo.porActividad(activityId).usos.orEmpty() }.getOrDefault(emptyList())
    }
    val miId = remember(context) { AuthRepository(context).loadSession()?.id }
    VehiculoDeActividadContenido(usos = usos, esGestor = esGestor, modifier = modifier, miId = miId, onRegistrarRegreso = onRegistrarRegreso)
}

/** El contenido sin estado propio: se pinta igual en la app y en las capturas de la JVM. */
@Composable
internal fun VehiculoDeActividadContenido(
    usos: List<UsoDeActividadDto>,
    esGestor: Boolean,
    modifier: Modifier = Modifier,
    miId: Long? = null,
    onRegistrarRegreso: (() -> Unit)? = null,
) {
    if (!VehiculoDeActividadRules.hayQueMostrar(usos)) return
    val oscuro = NxTheme.colors.isDark
    val tinta = remember(oscuro) { mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.tintaDe(mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.VEHICULOS.key, oscuro) }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionTitle(title = "Vehículo", subtitle = "La unidad de esta actividad, de la salida al regreso.")
        usos.forEach { u ->
            NxGrupo {
                NxFila(
                    principal = VehiculoDeActividadRules.unidadTexto(u),
                    secundario = VehiculoDeActividadRules.placasTexto(u),
                    inicio = { NxMosaico(tinta, Icons.Outlined.DirectionsCar, lado = 40.dp) },
                    fin = { NxStatusChip(VehiculoDeActividadRules.estadoTexto(u), VehiculoDeActividadRules.estadoTono(u)) },
                    flecha = false,
                    separador = false,
                )
                HorizontalDivider(color = NxTheme.colors.borderSubtle, thickness = 0.5.dp, modifier = Modifier.padding(start = NxMedidas.MargenLateral))
                Column(Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 4.dp)) {
                    Dato("Responde", VehiculoDeActividadRules.respondeTexto(u))
                    Dato("Salida", VehiculoDeActividadRules.salidaTexto(u))
                    Dato("Regreso", VehiculoDeActividadRules.regresoTexto(u))
                    Dato("Recorrido", VehiculoDeActividadRules.recorridoTexto(u))
                    VehiculoDeActividadRules.costoViajeTexto(u)?.let { Dato("Costo del viaje", it) }
                }
                val avisos = VehiculoDeActividadRules.avisosKm(u)
                if (avisos.isNotEmpty()) {
                    Column(
                        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(bottom = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        avisos.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxTheme.colors.warningText) }
                    }
                }
                if (VehiculoDeActividadRules.tieneDanosOIncidencias(u)) {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(bottom = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val porRevisar = VehiculoDeActividadRules.danosPorRevisar(u)
                        val confirmados = VehiculoDeActividadRules.danosConfirmados(u)
                        if (porRevisar > 0) NxStatusChip(VehiculoDeActividadRules.danosPorRevisarTexto(porRevisar), NxTone.Warning)
                        if (confirmados > 0) NxStatusChip(VehiculoDeActividadRules.danosConfirmadosTexto(confirmados), NxTone.Danger)
                        VehiculoDeActividadRules.incidenciasTexto(u)?.let {
                            Text(it, style = MaterialTheme.typography.bodySmall, color = NxTheme.colors.muted)
                        }
                    }
                }
                if (VehiculoDeActividadRules.sigueFuera(u)) {
                    val conBoton = onRegistrarRegreso != null && VehiculoDeActividadRules.puedeRegistrarRegreso(u, miId)
                    Text(
                        if (conBoton) VehiculoDeActividadRules.RECORDATORIO_FUERA_CON_BOTON else VehiculoDeActividadRules.RECORDATORIO_FUERA,
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxTheme.colors.fg2,
                        modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral).padding(bottom = if (conBoton) 10.dp else 14.dp),
                    )
                    // El botón en vez de «ve a Módulos › Vehículos»: a quien responde por la unidad le lleva directo al checklist de regreso.
                    if (conBoton && onRegistrarRegreso != null) {
                        NxPrimaryButton(
                            text = "Registrar regreso",
                            onClick = onRegistrarRegreso,
                            icon = Icons.Outlined.DirectionsCar,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(bottom = 14.dp).heightIn(min = 56.dp),
                        )
                    }
                }
            }
        }
    }
}

/** Una pareja «dato · valor»: la etiqueta chica a la izquierda y el valor, alineado a la derecha, que puede crecer. */
@Composable
private fun Dato(etiqueta: String, valor: String) {
    val c = NxTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 40.dp)
            .semantics(mergeDescendants = true) { contentDescription = "$etiqueta: $valor" },
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(etiqueta, style = MaterialTheme.typography.bodyMedium, color = c.muted, modifier = Modifier.widthIn(min = 88.dp))
        Text(
            valor,
            style = MaterialTheme.typography.bodyLarge.copy(fontFeatureSettings = "tnum"),
            color = c.fg,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f),
        )
    }
}
