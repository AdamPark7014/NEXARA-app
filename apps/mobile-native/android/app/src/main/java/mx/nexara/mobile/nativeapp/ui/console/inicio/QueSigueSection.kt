package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ArrancadaDto
import mx.nexara.mobile.nativeapp.data.api.EnEsperaDto
import mx.nexara.mobile.nativeapp.data.api.PendienteDto
import mx.nexara.mobile.nativeapp.data.api.QueSigueDto
import mx.nexara.mobile.nativeapp.data.api.SugerenciaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.QueSigueRepository
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFlotante

/**
 * «¿Qué sigue?» y Mis pendientes (Velocidad Core, Ola 6): en Mi día, cuando no traes nada corriendo.
 * «Empezar» crea la actividad a tu nombre y arranca el reloj, sin escribir nada.
 */
@Composable
internal fun QueSigueSection(
    onOpenActivity: (Long) -> Unit,
    onOpenActividades: () -> Unit,
    /** Capataz 13-12: con «Lo que sigue hoy» arriba, las sugerencias repetían la idea; solo quedan los pendientes. */
    hayAgenda: Boolean = false,
    /** La actividad de la tarjeta grande: aquí no se repite. */
    actualId: Long? = null,
    /** Los módulos que abre: con ellos, lo que debe (vehículo por recoger, viático por comprobar) lleva su botón. */
    modulos: List<CoreExtraModule> = emptyList(),
    onAbrirModulo: (CoreExtraModule) -> Unit = {},
    /** Inicio de tableta: solo lo que ya es de la persona, sin ideas ni la lista de pendientes. */
    soloLoSuyo: Boolean = false,
    /** Lo suyo ya salió arriba: aquí solo quedan las ideas y la lista de pendientes. */
    sinLoSuyo: Boolean = false,
    /** Si pintó algo que ya debe: quien la llama no dice encima que está al día. */
    onHay: (Boolean) -> Unit = {},
    /** Lo que pidió y sigue sin autorizar. Sin esto, su renglón va aquí, bajo «Te toca»; con esto lo recibe quien la llama y lo coloca. */
    onEspera: ((EnEsperaDto?) -> Unit)? = null,
    /** Cambia cuando se decide algo arriba: lo que ya debe se vuelve a leer y no anuncia lo que ya resolvió. */
    recarga: Any? = null,
) {
    val context = LocalContext.current
    val repo = remember { QueSigueRepository(context.applicationContext) }
    val scope = rememberCoroutineScope()
    var datos by remember { mutableStateOf<QueSigueDto?>(null) }
    var pendientes by remember { mutableStateOf<List<PendienteDto>>(emptyList()) }
    var texto by remember { mutableStateOf("") }
    var ocupado by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    // El campo para anotar solo aparece al pedirlo: antes era un campo vacío fijo en Inicio.
    var anotando by remember { mutableStateOf(false) }

    suspend fun recargar() {
        datos = repo.queSigue()
        pendientes = repo.pendientes()
    }

    LaunchedEffect(recarga) {
        try {
            recargar()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // Sin red o con una API vieja, esta parte no estorba: el resto de Mi día sigue.
        }
    }

    fun correr(clave: String, porDefecto: String, accion: suspend () -> Unit) {
        scope.launch {
            ocupado = clave
            error = null
            try {
                accion()
                recargar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage(porDefecto)
                runCatching { recargar() }
            } finally {
                ocupado = null
            }
        }
    }

    fun arrancar(clave: String, accion: suspend () -> ArrancadaDto) {
        scope.launch {
            ocupado = clave
            error = null
            try {
                val r = accion()
                onOpenActivity(r.activityId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo empezar")
                runCatching { recargar() }
            } finally {
                ocupado = null
            }
        }
    }

    // Lo que pidió y nadie ha decidido: solo junto a lo suyo, y aunque no lleve actividades propias.
    val espera = datos?.enEspera?.takeIf { soloLoSuyo && it.filas.isNotEmpty() }
    LaunchedEffect(espera) { onEspera?.invoke(espera) }
    val esperaAqui = espera.takeIf { onEspera == null }
    val d = datos ?: return
    if (!d.aplica && esperaAqui == null) return
    val c = NxTheme.colors
    val shape = RoundedCornerShape(16.dp)
    val trabado = ocupado != null
    // Con agenda arriba solo queda lo que ya debe: las ideas para llenar el rato estorban.
    val sugerencias = if (!d.aplica) emptyList<SugerenciaDto>() else if (soloLoSuyo) d.sugerencias.filter { QueSigueRules.esTrabajoSuyo(it) && (actualId == null || QueSigueRules.actividadDe(it.href) != actualId) && (!hayAgenda || QueSigueRules.esSuya(it)) } else d.sugerencias.filter { (actualId == null || QueSigueRules.actividadDe(it.href) != actualId) && (!hayAgenda || QueSigueRules.esSuya(it)) }
        .filterNot { QueSigueRules.saleArriba(it) || (sinLoSuyo && QueSigueRules.esTrabajoSuyo(it)) }
    LaunchedEffect(sugerencias.isEmpty()) { onHay(sugerencias.isNotEmpty()) }
    if (soloLoSuyo && sugerencias.isEmpty() && esperaAqui == null) return

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (sugerencias.isNotEmpty()) Column(
            modifier = Modifier.fillMaxWidth().nxFlotante(shape).clip(shape).background(c.card).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(if (hayAgenda || soloLoSuyo) "Te toca" else "¿Qué sigue?", style = MaterialTheme.typography.titleMedium, color = c.fg)
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = c.danger) }
            sugerencias.forEach { s ->
                SugerenciaFila(
                    s = s,
                    enabled = !trabado,
                    onEmpezar = { arrancar(s.clave) { repo.empezar(s.clave) } },
                    onActividad = { QueSigueRules.actividadDe(s.href)?.let(onOpenActivity) },
                    onActividades = onOpenActividades,
                    modulos = modulos,
                    onModulo = { QueSigueRules.moduloDe(s.href, modulos)?.let(onAbrirModulo) },
                )
            }
            d.resumen?.takeIf { !hayAgenda && !soloLoSuyo }?.let { Text(it, fontSize = 13.sp, color = c.muted) }
        }

        esperaAqui?.let { EnEsperaFila(it, modulos, onAbrirModulo) }

        if (!soloLoSuyo) Column(
            modifier = Modifier.fillMaxWidth().nxFlotante(shape).clip(shape).background(c.card).padding(horizontal = 16.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Mis pendientes", style = MaterialTheme.typography.titleMedium, color = c.fg, modifier = Modifier.weight(1f))
                if (!anotando) TextButton(onClick = { anotando = true }) {
                    Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Anotar")
                }
            }
            if (sugerencias.isEmpty()) error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = c.danger) }
            if (anotando) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = texto,
                    onValueChange = { texto = it.take(QueSigueRules.LARGO_PENDIENTE) },
                    placeholder = { Text("Anota un pendiente…") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                TextButton(
                    enabled = !trabado && QueSigueRules.pendienteValido(texto),
                    onClick = {
                        val limpio = texto.trim()
                        correr("agregar", "No se pudo guardar tu pendiente") {
                            repo.agregar(limpio)
                            texto = ""
                            anotando = false
                        }
                    },
                ) { Text("Agregar") }
            }
            pendientes.forEach { p ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(
                        checked = false,
                        enabled = !trabado,
                        onCheckedChange = { correr("hecho:${p.id}", "No se pudo palomear") { repo.palomear(p.id) } },
                    )
                    Text(p.texto, fontSize = 15.sp, color = c.fg, modifier = Modifier.weight(1f))
                    NxBotonDeFila("Empezar", { arrancar("empezar:${p.id}") { repo.empezarPendiente(p.id) } }, habilitado = !trabado)
                    TextButton(
                        enabled = !trabado,
                        onClick = { correr("borrar:${p.id}", "No se pudo borrar") { repo.borrar(p.id) } },
                    ) { Text("Borrar", color = c.muted) }
                }
            }
        }
    }
}

@Composable
private fun SugerenciaFila(
    s: SugerenciaDto,
    enabled: Boolean,
    onEmpezar: () -> Unit,
    onActividad: () -> Unit,
    onActividades: () -> Unit,
    modulos: List<CoreExtraModule>,
    onModulo: () -> Unit,
) {
    val c = NxTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(s.titulo, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
            s.detalle?.let { Text(it, fontSize = 13.sp, color = c.muted) }
        }
        when (QueSigueRules.botonDe(s, modulos)) {
            QueSigueRules.Boton.EMPEZAR -> NxBotonDeFila("Empezar", onEmpezar, habilitado = enabled)
            QueSigueRules.Boton.ABRIR_ACTIVIDAD -> NxBotonDeFila("Abrir", onActividad, habilitado = enabled)
            QueSigueRules.Boton.ABRIR_ACTIVIDADES -> NxBotonDeFila("Abrir", onActividades, habilitado = enabled)
            QueSigueRules.Boton.ABRIR_MODULO -> NxBotonDeFila("Abrir", onModulo, habilitado = enabled)
            QueSigueRules.Boton.NINGUNO -> Unit
        }
    }
}
