package mx.nexara.mobile.nativeapp.ui.console.historial

import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla
import java.time.Instant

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

    // ── Notas escritas sin señal (la cola sin conexión de la app) ───────────
    /** Quién escribe: rotula sus notas por enviar. `null` = no se pudo leer la sesión. */
    val yoId: Long? = null,
    val yoNombre: String? = null,
    /** Hay conexión según la app. Sin ella no tiene caso ofrecer «Enviar ahora». */
    val enLinea: Boolean = true,
    /** Guardadas en el teléfono, esperando señal. */
    val pendientes: List<NotaPendiente> = emptyList(),
    /** Salieron de la cola (se mandaron o se desecharon): falta leer el historial para saber cuál de las dos. */
    val porConfirmar: List<NotaPendiente> = emptyList(),
    /** La cola dejó de intentarlas y no llegaron: el texto se conserva para que la persona decida. */
    val perdidas: List<NotaPendiente> = emptyList(),
    /** «Enviar ahora» está en curso. */
    val reenviando: Boolean = false,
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
        // Una nota propia guardada en el teléfono es algo que enseñar aunque el servidor no conteste.
        val notasPropias = hayNotasLocales(ui)
        return nxEstadoPantalla(
            cargando = ui.cargando && !ui.cargado && !notasPropias,
            error = if (ui.cargado || notasPropias) null else ui.fallo?.let { HistorialFallos.mensaje(it) },
            hayDatos = (ui.cargado && ui.entradas.isNotEmpty()) || notasPropias,
        )
    }

    /**
     * ¿Se enseña el aviso «Lo que ya habías visto sigue aquí»? Solo con algo que enseñar (lo leído
     * antes o notas propias guardadas) y un fallo que no bloquea.
     */
    fun avisoDeRecarga(ui: HistorialUi): FalloHistorial? =
        ui.fallo?.takeIf { (ui.cargado || hayNotasLocales(ui)) && !it.bloquea }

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

    // ── Sin señal: la nota queda en la cola del teléfono ────────────────────

    /** ¿Hay una nota propia, guardada o por confirmar, que enseñar? */
    fun hayNotasLocales(ui: HistorialUi): Boolean =
        ui.pendientes.isNotEmpty() || ui.porConfirmar.isNotEmpty() || ui.perdidas.isNotEmpty()

    /**
     * La nota quedó guardada en el teléfono (no se perdió ni llegó aún): se vacía el campo y la
     * nota por enviar sube a la vista. No hay entrada nueva en el servidor, por eso no se toca la lista.
     */
    fun envioEnCola(ui: HistorialUi): HistorialUi = ui.copy(
        enviando = false,
        nota = "",
        falloNota = null,
        filtro = verLaNueva(ui.filtro),
        notasAgregadas = ui.notasAgregadas + 1,
    )

    /**
     * Doble toque sin señal: si esa misma nota ya espera en la cola, no se guarda otra igual. El
     * servidor las juntaría de todos modos (misma nota en 30 s), pero así la lista no enseña dos.
     */
    fun yaEstaEnCola(ui: HistorialUi, texto: String): Boolean {
        val buscado = HistorialRules.notaParaEnviar(texto)
        return buscado.isNotEmpty() && ui.pendientes.any { it.texto.trim() == buscado }
    }

    /**
     * La cola cambió (se guardó una nota, se reintentó una, salió una). Las que ya no están no se
     * dan por enviadas: pasan a [HistorialUi.porConfirmar] hasta leer el historial.
     */
    fun colaCambio(ui: HistorialUi, enCola: List<NotaPendiente>): HistorialUi {
        val ids = enCola.mapTo(HashSet()) { it.id }
        val salieron = ui.pendientes.filter { it.id !in ids }
        return ui.copy(
            pendientes = enCola,
            porConfirmar = (ui.porConfirmar + salieron).distinctBy { it.id }.filter { it.id !in ids },
        )
    }

    /** ¿Alguna nota de la pantalla ya no está en la cola? Entonces toca volver a leer el historial. */
    fun salieronDeLaCola(ui: HistorialUi, enCola: List<NotaPendiente>): Boolean =
        ui.pendientes.any { p -> enCola.none { it.id == p.id } }

    /**
     * Con el historial recién leído (la lectura empezó **después** de que la nota salió de la cola)
     * se sabe qué pasó con cada nota por confirmar: si está, llegó; si no, la cola la desechó
     * (permiso negado, el registro ya no existe, demasiados intentos) y se avisa con su texto.
     *
     * Sin saber quién soy no se puede asegurar nada: se queda por confirmar.
     */
    fun confirmarEntregas(ui: HistorialUi, entradas: List<EntradaHistorial>, miId: Long?): HistorialUi {
        if (ui.porConfirmar.isEmpty() || miId == null) return ui
        val noLlegaron = ui.porConfirmar.filterNot {
            HistorialRules.yaEnviada(entradas, it.texto, miId, Instant.ofEpochMilli(it.creadaMs))
        }
        return ui.copy(
            porConfirmar = emptyList(),
            perdidas = (ui.perdidas + noLlegaron).distinctBy { it.id },
        )
    }

    /** Las notas por enviar que se dibujan (con «confirmando» las que ya salieron de la cola), de la más vieja a la más nueva. */
    fun notasPorEnviar(ui: HistorialUi): List<Pair<NotaPendiente, Boolean>> {
        if (ui.filtro == FiltroHistorial.CAMBIOS) return emptyList()
        val enCola = HistorialCola.sinLasYaVistas(ui.pendientes, ui.entradas, ui.yoId).map { it to false }
        val enCamino = HistorialCola.sinLasYaVistas(ui.porConfirmar, ui.entradas, ui.yoId).map { it to true }
        return (enCola + enCamino).sortedBy { it.first.creadaMs }
    }

    /** «Volver a escribirla»: el texto regresa al campo (detrás de lo que ya hubiera escrito) y la tarjeta se va. */
    fun recuperarPerdida(ui: HistorialUi, id: String): HistorialUi {
        val nota = ui.perdidas.firstOrNull { it.id == id } ?: return ui
        val unida = if (ui.nota.isBlank()) nota.texto else ui.nota.trimEnd() + "\n" + nota.texto
        return ui.copy(perdidas = ui.perdidas.filterNot { it.id == id }, nota = unida, falloNota = null)
    }

    /** «Descartar»: la persona decide dejarla ir. */
    fun descartarPerdida(ui: HistorialUi, id: String): HistorialUi =
        ui.copy(perdidas = ui.perdidas.filterNot { it.id == id })

    fun conLinea(ui: HistorialUi, enLinea: Boolean): HistorialUi = ui.copy(enLinea = enLinea)

    fun reenviando(ui: HistorialUi, valor: Boolean): HistorialUi = ui.copy(reenviando = valor)
}
