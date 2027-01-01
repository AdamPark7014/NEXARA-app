package mx.nexara.mobile.nativeapp.ui.console.material

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.PedidoMaterialBody
import mx.nexara.mobile.nativeapp.data.api.RenglonPedidoBody
import mx.nexara.mobile.nativeapp.data.material.MaterialRepository
import mx.nexara.mobile.nativeapp.ui.console.asignar.ActividadFija
import mx.nexara.mobile.nativeapp.ui.console.asignar.AsignarRules
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoAQuien
import mx.nexara.mobile.nativeapp.ui.console.asignar.CamposTrabajo
import mx.nexara.mobile.nativeapp.ui.console.asignar.ElegirPiezas
import mx.nexara.mobile.nativeapp.ui.console.asignar.PiezaElegible
import mx.nexara.mobile.nativeapp.ui.console.asignar.TipoDePieza
import mx.nexara.mobile.nativeapp.ui.console.asignar.rememberTrabajo
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.intentar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoFecha
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/** Cuánto, con su unidad a la vista y, si algo no cuadra, por qué. */
@Composable
internal fun CampoCantidad(unidad: String, valor: String, habilitado: Boolean, problema: String? = null, onCambio: (String) -> Unit) {
    Column(Modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            NxFormTextField(
                value = valor,
                onValueChange = { onCambio(it.take(9)) },
                label = "Cantidad",
                modifier = Modifier.width(132.dp),
                readOnly = !habilitado,
                keyboardType = if (MaterialRules.admiteFraccion(unidad)) KeyboardType.Decimal else KeyboardType.Number,
                imeAction = ImeAction.Done,
            )
            Text(unidad, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
        }
        problema?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    }
}

/** Con [pieza] se abre desde la ficha de un producto, ya elegido. */
@Composable
internal fun HojaPedirMaterial(onListo: (String) -> Unit, onCerrar: () -> Unit, pieza: PiezaElegible? = null) =
    FormularioMaterial(asigna = false, fija = null, onListo = onListo, onCerrar = onCerrar, pieza = pieza)

/** Queda apartado en el momento. Con [actividad] se abre desde ese trabajo y ya trae a su responsable. */
@Composable
internal fun HojaAsignarMaterial(actividad: ActividadFija? = null, onListo: (String) -> Unit, onCerrar: () -> Unit) =
    FormularioMaterial(asigna = true, fija = actividad, onListo = onListo, onCerrar = onCerrar)

/**
 * Pedir material o asignarlo ya apartado, con el mismo formulario. Pedir más de lo que hay se puede, porque quien aprueba decide cuánto
 * surte; asignar no, porque se aparta en el momento. Web: `FormularioMaterial.tsx`; espejo iOS: `FormularioMaterial.swift`.
 */
@Composable
private fun FormularioMaterial(asigna: Boolean, fija: ActividadFija?, onListo: (String) -> Unit, onCerrar: () -> Unit, pieza: PiezaElegible? = null) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { MaterialRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val hoy = remember { NxReloj.hoyEn(HerramientasRules.ZONA) }
    val t = rememberTrabajo(asigna, fija)
    var piezas by remember { mutableStateOf(listOfNotNull(pieza)) }
    val cantidades = remember { mutableStateMapOf<Long, String>() }
    var dia by remember { mutableStateOf(HerramientasRules.diaUtil(fija?.fecha, hoy).toString()) }
    var tocoDia by remember { mutableStateOf(false) }
    var nota by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun problema(p: PiezaElegible) = MaterialRules.problemaAlElegir(cantidades[p.id].orEmpty(), p.unidad, p.disponible, asigna)
    val mal = piezas.firstOrNull { problema(it) != null }
    val vacia = piezas.firstOrNull { cantidades[it.id].isNullOrBlank() }
    val falta = t.faltaQuien
        ?: "Elige el material.".takeIf { piezas.isEmpty() }
        ?: mal?.let { "${it.nombre}: ${problema(it).orEmpty().replaceFirstChar(Char::lowercase)}." }
        ?: vacia?.let { "Escribe cuánto de ${it.nombre}." }
        ?: t.falta
    val corta = if (asigna) null else piezas.firstOrNull { (MaterialRules.cantidad(cantidades[it.id].orEmpty(), it.unidad) ?: 0.0) > it.disponible }

    fun enviar() {
        if (enviando || falta != null) return
        val destino = t.destino
        val pedido = PedidoMaterialBody(
            items = piezas.map { RenglonPedidoBody(it.id, MaterialRules.cantidad(cantidades[it.id].orEmpty(), it.unidad) ?: 0.0) },
            usuarioId = t.quien?.personaId,
            actividadId = t.actividad?.id,
            destino = destino?.destino?.clave,
            proyectoId = destino?.proyectoId,
            servicioClienteId = destino?.servicioClienteId,
            paraCuando = HerramientasRules.fecha(dia)?.let(HerramientasRules::fechaParaApi),
            nota = nota.trim().ifEmpty { null },
        )
        val aviso = if (asigna) {
            "Material apartado para ${t.quien?.persona?.let(AsignarRules::nombreDe) ?: "esa persona"}. Ya le avisamos."
        } else {
            HerramientasRules.AVISO_PRESTAMO_PEDIDO
        }
        alcance.intentar(
            fallo = if (asigna) "No se pudo asignar el material" else "No se pudo enviar la solicitud",
            alEmpezar = { enviando = true; error = null },
            alFallar = { texto, _ -> enviando = false; error = texto },
            alTerminar = { onListo(aviso) },
        ) { if (asigna) repo.asignar(pedido) else repo.pedir(pedido) }
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = if (asigna) "Asignar material" else "Pedir material",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = if (asigna) "Asignar" else "Enviar solicitud",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = ::enviar,
    ) {
        (error ?: t.quien?.error)?.let { NxAvisoDeAccion(it) }
        t.quien?.let { CampoAQuien(it, habilitado = !enviando) }
        ElegirPiezas(
            tipo = TipoDePieza.MATERIAL,
            elegidas = piezas,
            maximo = MaterialRules.MAX_RENGLONES,
            habilitado = !enviando,
            alAbrir = true,
            buscar = { q ->
                repo.buscar(q).map { a ->
                    val unidad = a.unidad?.trim()?.ifEmpty { null } ?: "pz"
                    val libre = a.disponible ?: 0.0
                    PiezaElegible(
                        id = a.productId,
                        nombre = a.nombre?.trim()?.ifEmpty { null } ?: a.sku ?: "Artículo ${a.productId}",
                        detalle = if (libre > 0) "${MaterialRules.conUnidad(libre, unidad)} libres" else "Sin existencia libre",
                        foto = a.imagenUrl,
                        bloqueo = "Agotado".takeIf { asigna && libre <= 0 },
                        unidad = unidad,
                        disponible = libre,
                    )
                }
            },
            onCambio = { piezas = it },
            extra = { p ->
                CampoCantidad(p.unidad, cantidades[p.id].orEmpty(), habilitado = !enviando, problema = problema(p)) { cantidades[p.id] = it }
            },
        )
        corta?.let {
            Text(
                "De ${it.nombre} hay ${MaterialRules.conUnidad(it.disponible, it.unidad)}. Puedes pedirlo; quien aprueba decide cuánto se surte.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
        CamposTrabajo(t, habilitado = !enviando) { d -> if (!tocoDia) dia = HerramientasRules.diaUtil(d, hoy).toString() }
        NxCampoFecha(
            "Para cuándo",
            dia,
            {
                tocoDia = true
                dia = it
            },
            habilitado = !enviando,
            desde = hoy,
        )
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(500) },
            label = "Nota (opcional)",
            singleLine = false,
            minLines = 2,
            readOnly = enviando,
            imeAction = ImeAction.Done,
        )
    }
}
