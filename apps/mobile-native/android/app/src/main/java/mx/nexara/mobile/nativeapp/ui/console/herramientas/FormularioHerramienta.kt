package mx.nexara.mobile.nativeapp.ui.console.herramientas

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.tools.HerramientasRepository
import mx.nexara.mobile.nativeapp.ui.console.asignar.ActividadFija
import mx.nexara.mobile.nativeapp.ui.console.asignar.AsignarRules
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoAQuien
import mx.nexara.mobile.nativeapp.ui.console.asignar.CamposTrabajo
import mx.nexara.mobile.nativeapp.ui.console.asignar.ElegirPiezas
import mx.nexara.mobile.nativeapp.ui.console.asignar.PiezaElegible
import mx.nexara.mobile.nativeapp.ui.console.asignar.TipoDePieza
import mx.nexara.mobile.nativeapp.ui.console.asignar.rememberTrabajo
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.intentar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoFecha
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/** Pedir prestada una herramienta y esperar respuesta. Con [pieza] (desde el inventario) ya viene elegida. */
@Composable
internal fun HojaPedirHerramienta(pieza: KitPiezaDto? = null, onListo: (String) -> Unit, onCerrar: () -> Unit) =
    FormularioHerramienta(asigna = false, fija = null, pieza = pieza, onListo = onListo, onCerrar = onCerrar)

private fun elegible(p: KitPiezaDto): PiezaElegible? = p.id?.let {
    PiezaElegible(
        id = it,
        nombre = HerramientasRules.tituloPieza(p),
        detalle = HerramientasRules.renglonesPieza(p).joinToString(" · ").ifEmpty { null },
        foto = p.panoramicPhotoUrl,
        bloqueo = HerramientasRules.bloqueoDe(p),
    )
}

/** Asignarla sin que la pidan: queda aprobada y apartada, con su código. Con [actividad] se abre desde ese trabajo y ya trae a su responsable. */
@Composable
internal fun HojaAsignarHerramienta(actividad: ActividadFija? = null, onListo: (String) -> Unit, onCerrar: () -> Unit) =
    FormularioHerramienta(asigna = true, fija = actividad, onListo = onListo, onCerrar = onCerrar)

/**
 * Un solo formulario para los dos caminos (Adam, 25-12-2026): asignar agrega «A quién» y deja llevar varias con un solo código.
 * Web: `FormularioHerramienta.tsx`; espejo iOS: `FormularioHerramienta.swift`.
 */
@Composable
private fun FormularioHerramienta(
    asigna: Boolean,
    fija: ActividadFija?,
    pieza: KitPiezaDto? = null,
    onListo: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { HerramientasRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val hoy = remember { NxReloj.hoyEn(HerramientasRules.ZONA) }
    val t = rememberTrabajo(asigna, fija)
    var piezas by remember { mutableStateOf<List<PiezaElegible>>(listOfNotNull(pieza?.let(::elegible))) }
    var sale by remember { mutableStateOf(HerramientasRules.diaUtil(fija?.fecha, hoy).toString()) }
    var regresa by remember { mutableStateOf(sale) }
    var tocoFechas by remember { mutableStateOf(false) }
    var motivo by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val pideMotivo = HerramientasRules.pideMotivo(asigna, conActividad = t.actividad != null)
    val diaSale = HerramientasRules.fecha(sale)
    val diaRegresa = HerramientasRules.fecha(regresa)
    val falta = t.faltaQuien
        ?: "Elige la herramienta.".takeIf { piezas.isEmpty() }
        ?: t.falta
        ?: HerramientasRules.faltaDeUso(diaSale, diaRegresa, pideMotivo, motivo)

    fun enviar() {
        val desde = diaSale
        val hasta = diaRegresa
        val primera = piezas.firstOrNull()
        if (enviando || falta != null || desde == null || hasta == null || primera == null) return
        val aviso = if (asigna) {
            HerramientasRules.avisoAsignada(piezas.size, primera.nombre, t.quien?.persona?.let(AsignarRules::nombreDe) ?: "esa persona")
        } else {
            HerramientasRules.AVISO_PRESTAMO_PEDIDO
        }
        alcance.intentar(
            fallo = if (asigna) "No se pudo asignar la herramienta" else "No se pudo enviar la solicitud",
            alEmpezar = { enviando = true; error = null },
            alFallar = { texto, _ -> enviando = false; error = texto },
            alTerminar = { onListo(aviso) },
        ) {
            val actividadId = t.actividad?.id
            if (asigna) {
                repo.asignar(t.quien?.personaId ?: 0L, piezas.map { it.id }, desde, hasta, motivo, actividadId, t.destino)
            } else {
                repo.pedirPrestamo(primera.id, desde, hasta, motivo, actividadId, t.destino)
            }
        }
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = if (asigna) "Asignar herramienta" else "Pedir herramienta",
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
            tipo = TipoDePieza.HERRAMIENTA,
            elegidas = piezas,
            maximo = if (asigna) HerramientasRules.MAX_AL_ASIGNAR else 1,
            habilitado = !enviando,
            buscar = { q -> repo.buscarInventario(q).mapNotNull(::elegible) },
            onCambio = { piezas = it },
        )
        CamposTrabajo(t, habilitado = !enviando) { dia ->
            // El día de la actividad propone las fechas, mientras nadie las haya tocado.
            if (!tocoFechas) {
                sale = HerramientasRules.diaUtil(dia, hoy).toString()
                regresa = sale
            }
        }
        NxCampoFecha(
            if (asigna) "La recoge" else "La recojo",
            sale,
            {
                tocoFechas = true
                sale = it
                if (regresa < it) regresa = it
            },
            habilitado = !enviando,
            desde = hoy,
        )
        NxCampoFecha(
            if (asigna) "La devuelve" else "La devuelvo",
            regresa,
            {
                tocoFechas = true
                regresa = it
            },
            habilitado = !enviando,
            desde = diaSale ?: hoy,
        )
        NxFormTextField(
            value = motivo,
            onValueChange = { motivo = it.take(500) },
            label = if (pideMotivo) "Qué vas a hacer con ella" else "Nota (opcional)",
            singleLine = false,
            minLines = 2,
            readOnly = enviando,
            imeAction = ImeAction.Done,
        )
    }
}
