package mx.nexara.mobile.nativeapp.ui.console.historial

import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla

/**
 * Todo lo que la pantalla del Historial necesita para dibujarse. El texto de la nota vive
 * aquí y no en la pantalla: si se gira el teléfono o falla el envío, no se pierde.
 */
data class HistorialUi(
    /** Hay una lectura en vuelo. */
    val cargando: Boolean = true,
    /** Ya se leyó bien al menos una vez: de aquí en adelante hay algo que enseñar aunque falle una recarga. */
    val cargado: Boolean = false,
    val entradas: List<EntradaHistorial> = emptyList(),
    val puedeComentar: Boolean = false,
    val fallo: FalloHistorial? = null,
    val filtro: FiltroHistorial = FiltroHistorial.TODOS,
    val nota: String = "",
    val enviando: Boolean = false,
    val falloNota: FalloHistorial? = null,
    /** Sube cada vez que una nota queda arriba: la pantalla sube la lista a la entrada nueva. */
    val notasAgregadas: Int = 0,
)

/**
 * Los cambios de estado, como funciones puras: lo que hace el ViewModel es llamarlas, y aquí
 * se prueban sin Android.
 */
object HistorialEstado {

    // ── Lectura ─────────────────────────────────────────────────────────────

    /**
     * @param limpiarFallo un reintento a mano borra el aviso anterior; una recarga automática
     *   (por un cambio en vivo) lo deja hasta saber cómo salió.
     */
    fun empezarCarga(ui: HistorialUi, limpiarFallo: Boolean = true): HistorialUi =
        ui.copy(cargando = true, fallo = if (limpiarFallo) null else ui.fallo)

    fun cargaLista(ui: HistorialUi, historial: Historial): HistorialUi = ui.copy(
        cargando = false,
        cargado = true,
        entradas = HistorialRules.ordenar(historial.entradas),
        puedeComentar = historial.puedeComentar,
        fallo = null,
    )

    fun cargaFallida(ui: HistorialUi, fallo: FalloHistorial): HistorialUi =
        ui.copy(cargando = false, fallo = fallo)

    /** Una recarga automática que falla con datos en pantalla no asusta a nadie: se queda lo que había. */
    fun cargaFallidaEnSilencio(ui: HistorialUi): HistorialUi = ui.copy(cargando = false)

    fun elegirFiltro(ui: HistorialUi, filtro: FiltroHistorial): HistorialUi = ui.copy(filtro = filtro)

    /**
     * Qué se dibuja. Reutiliza la regla de las listas de la app (cargando / error / vacío /
     * contenido, que se excluyen entre sí) y le suma lo propio: un fallo que bloquea (sin
     * permiso, sesión vencida) manda sobre lo que ya hubiera en pantalla.
     */
    fun pantalla(ui: HistorialUi): NxEstadoPantalla {
        if (ui.fallo?.bloquea == true) return NxEstadoPantalla.ERROR
        return nxEstadoPantalla(
            cargando = ui.cargando && !ui.cargado,
            error = if (ui.cargado) null else ui.fallo?.let { HistorialFallos.mensaje(it) },
            hayDatos = ui.cargado && ui.entradas.isNotEmpty(),
        )
    }

    /** ¿Se enseña el aviso «Lo que ya habías visto sigue aquí»? Solo con datos y un fallo que no bloquea. */
    fun avisoDeRecarga(ui: HistorialUi): FalloHistorial? =
        ui.fallo?.takeIf { ui.cargado && !it.bloquea }

    // ── Nota ────────────────────────────────────────────────────────────────

    fun escribir(ui: HistorialUi, texto: String): HistorialUi = ui.copy(nota = texto, falloNota = null)

    /**
     * Con la nota en blanco, pasada de tamaño o ya enviándose, el botón no hace nada. Tampoco
     * si la API acaba de decir que aquí no se puede comentar (hasta que se edite el texto).
     */
    fun puedeEnviar(ui: HistorialUi): Boolean =
        ui.puedeComentar &&
            !ui.enviando &&
            ui.falloNota?.tipo != TipoFallo.SIN_PERMISO &&
            HistorialRules.validarNota(ui.nota) == null

    fun empezarEnvio(ui: HistorialUi): HistorialUi = ui.copy(enviando = true, falloNota = null)

    /** La nota quedó arriba: se vacía el campo y la entrada nueva entra en su sitio. */
    fun envioLogrado(ui: HistorialUi, entrada: EntradaHistorial): HistorialUi = ui.copy(
        enviando = false,
        cargando = false,
        nota = "",
        falloNota = null,
        entradas = HistorialRules.conNueva(ui.entradas, entrada),
        filtro = verLaNueva(ui.filtro),
        notasAgregadas = ui.notasAgregadas + 1,
    )

    /** La nota se guardó pero la API no devolvió una entrada usable: se vacía el campo y se vuelve a leer la lista. */
    fun envioLogradoSinEntrada(ui: HistorialUi): HistorialUi =
        ui.copy(
            enviando = false,
            nota = "",
            falloNota = null,
            filtro = verLaNueva(ui.filtro),
            notasAgregadas = ui.notasAgregadas + 1,
        )

    /** La nota ya estaba arriba (un envío anterior sí había llegado): se toma la lista fresca y se vacía el campo. */
    fun envioYaRegistrado(ui: HistorialUi, historial: Historial): HistorialUi =
        cargaLista(ui, historial).copy(
            enviando = false,
            nota = "",
            falloNota = null,
            filtro = verLaNueva(ui.filtro),
            notasAgregadas = ui.notasAgregadas + 1,
        )

    /** Con «Cambios» puesto la nota recién agregada quedaría escondida: se pasa a «Todo». */
    private fun verLaNueva(filtro: FiltroHistorial): FiltroHistorial =
        if (filtro == FiltroHistorial.CAMBIOS) FiltroHistorial.TODOS else filtro

    /** El texto se queda tal cual, con el motivo debajo: nada se borra ni se esconde. */
    fun envioFallido(ui: HistorialUi, fallo: FalloHistorial): HistorialUi =
        ui.copy(enviando = false, falloNota = fallo)
}
