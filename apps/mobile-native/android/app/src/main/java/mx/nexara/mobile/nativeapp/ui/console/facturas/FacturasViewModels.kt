package mx.nexara.mobile.nativeapp.ui.console.facturas

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.FacturaCancelarBody
import mx.nexara.mobile.nativeapp.data.api.FacturaClienteDto
import mx.nexara.mobile.nativeapp.data.api.FacturaCuentaDto
import mx.nexara.mobile.nativeapp.data.api.FacturaDto
import mx.nexara.mobile.nativeapp.data.api.FacturaEmisorDto
import mx.nexara.mobile.nativeapp.data.api.FacturaEnviarBody
import mx.nexara.mobile.nativeapp.data.api.FacturaNotaBody
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoBody
import mx.nexara.mobile.nativeapp.data.api.FacturaProveedorDto
import mx.nexara.mobile.nativeapp.data.api.FacturasConexionDto
import mx.nexara.mobile.nativeapp.data.api.FacturasResumenDto
import mx.nexara.mobile.nativeapp.data.console.FacturasRepository
import mx.nexara.mobile.nativeapp.data.console.mensajeDeFactura
import mx.nexara.mobile.nativeapp.ui.common.guardarEnCache
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.facturas.FacturasRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.facturas.FacturasRules.Concepto

/** El servicio de timbrado: lo comparten la lista y la ficha. Un fallo al preguntar no estorba (queda en `null`). */
data class TimbradoUiState(val conexion: FacturasConexionDto? = null, val revisando: Boolean = false)

data class FacturasUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val facturas: List<FacturaDto>? = null,
    val resumen: FacturasResumenDto? = null,
    /** Cuántas hay en total; con más de una página se ofrece «Cargar más». */
    val total: Int = 0,
    val pagina: Int = 1,
    val cargandoMas: Boolean = false,
    /** Primera carga fallida: no hay nada que enseñar. */
    val error: String? = null,
    /** Falló al refrescar (o al cargar más) con la lista todavía en pantalla. */
    val aviso: String? = null,
    val filtro: FacturasRules.Filtro = FacturasRules.Filtro.TODAS,
    val consulta: String = "",
    val timbrado: TimbradoUiState = TimbradoUiState(),
) {
    val hayMas: Boolean get() = (facturas?.size ?: 0) < total
}

class FacturasViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = FacturasRepository(app.applicationContext)
    private val _state = MutableStateFlow(FacturasUiState())
    val state: StateFlow<FacturasUiState> = _state
    private var arrancado = false

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar(refresco = false)
        revisarTimbrado(forzar = false)
    }

    fun refrescar() {
        cargar(refresco = true)
        revisarTimbrado(forzar = false)
    }

    fun reintentar() = cargar(refresco = _state.value.facturas != null)
    fun descartarAviso() = _state.update { it.copy(aviso = null) }
    fun filtrar(filtro: FacturasRules.Filtro) = _state.update { it.copy(filtro = filtro) }
    fun buscar(texto: String) = _state.update { it.copy(consulta = texto) }

    private fun cargar(refresco: Boolean) {
        _state.update { if (refresco) it.copy(refrescando = true, aviso = null) else it.copy(cargando = true, error = null, aviso = null) }
        viewModelScope.launch {
            try {
                val cifras = async { runCatching { repo.resumen() }.getOrNull() }
                val pagina = repo.lista(1)
                val datos = pagina.data.orEmpty()
                val resumen = cifras.await()
                _state.update {
                    it.copy(
                        cargando = false, refrescando = false, error = null, facturas = datos, pagina = 1,
                        total = pagina.meta?.total ?: datos.size, resumen = resumen ?: it.resumen,
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val mensaje = e.mensajeDeFactura("No se pudieron cargar las facturas")
                _state.update {
                    if (it.facturas != null) it.copy(cargando = false, refrescando = false, aviso = mensaje)
                    else it.copy(cargando = false, refrescando = false, error = mensaje)
                }
            }
        }
    }

    fun cargarMas() {
        val s = _state.value
        if (s.cargandoMas || s.refrescando || !s.hayMas) return
        _state.update { it.copy(cargandoMas = true, aviso = null) }
        viewModelScope.launch {
            try {
                val r = repo.lista(s.pagina + 1)
                _state.update {
                    // Si entró una factura nueva entre página y página, una fila puede venir repetida.
                    val juntas = (it.facturas.orEmpty() + r.data.orEmpty()).distinctBy { f -> f.id }
                    it.copy(cargandoMas = false, facturas = juntas, pagina = s.pagina + 1, total = if (r.data.isNullOrEmpty()) juntas.size else r.meta?.total ?: it.total)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(cargandoMas = false, aviso = e.mensajeDeFactura("No se pudieron cargar más facturas")) }
            }
        }
    }

    fun revisarTimbrado(forzar: Boolean) = pedirTimbrado(forzar) { repo.conexion(forzar) }

    fun crearSeries() = pedirTimbrado(avisar = true) { repo.crearSeries() }

    private fun pedirTimbrado(avisar: Boolean, pedir: suspend () -> FacturasConexionDto) {
        if (_state.value.timbrado.revisando) return
        _state.update { it.copy(timbrado = it.timbrado.copy(revisando = avisar)) }
        viewModelScope.launch {
            try {
                val c = pedir()
                _state.update { it.copy(timbrado = TimbradoUiState(c)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update {
                    it.copy(
                        timbrado = it.timbrado.copy(revisando = false),
                        aviso = if (avisar) e.mensajeDeFactura("No se pudo revisar el servicio de timbrado") else it.aviso,
                    )
                }
            }
        }
    }
}

/** Un PDF o XML ya bajado, para el visor de la app (guardar, compartir, abrir con). */
data class DocumentoDeFactura(val archivo: File, val titulo: String, val mime: String)

data class FacturaDetalleUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val factura: FacturaDto? = null,
    val error: String? = null,
    val avisoRefresco: String? = null,
    val conexion: FacturasConexionDto? = null,
    /** Hay algo en curso: ningún otro botón manda nada (doble toque). */
    val ocupado: Boolean = false,
    /** Se lee dentro de la hoja abierta, o arriba de la ficha si no hay hoja. */
    val errorAccion: String? = null,
    val hecho: String? = null,
    val bajando: Boolean = false,
    val documento: DocumentoDeFactura? = null,
    val estatusSat: String? = null,
    val cuentas: List<FacturaCuentaDto> = emptyList(),
)

class FacturaDetalleViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = FacturasRepository(app.applicationContext)
    private val _state = MutableStateFlow(FacturaDetalleUiState())
    val state: StateFlow<FacturaDetalleUiState> = _state
    private var id = 0L

    fun cargar(facturaId: Long, refresco: Boolean = false) {
        id = facturaId
        _state.update { if (refresco) it.copy(refrescando = true, avisoRefresco = null) else it.copy(cargando = true, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val f = repo.detalle(facturaId)
                _state.update { it.copy(cargando = false, refrescando = false, factura = f, error = null) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val mensaje = e.mensajeDeFactura("No se pudo abrir la factura")
                _state.update {
                    if (it.factura != null) it.copy(cargando = false, refrescando = false, avisoRefresco = mensaje)
                    else it.copy(cargando = false, refrescando = false, error = mensaje)
                }
            }
        }
        if (_state.value.conexion == null) {
            viewModelScope.launch { runCatching { repo.conexion() }.getOrNull()?.let { c -> _state.update { it.copy(conexion = c) } } }
        }
    }

    fun refrescar() {
        if (id > 0L) cargar(id, refresco = true)
    }

    fun descartarAviso() = _state.update { it.copy(avisoRefresco = null) }
    fun limpiarError() = _state.update { it.copy(errorAccion = null) }
    fun limpiarHecho() = _state.update { it.copy(hecho = null) }
    fun cerrarDocumento() = _state.update { it.copy(documento = null) }

    /** El estado lo decide el servidor: se relee siempre, también si falló (pudo quedar a medias). */
    private fun accion(fallo: String, onListo: () -> Unit = {}, releer: Boolean = true, bloque: suspend () -> String) {
        if (id <= 0L || _state.value.ocupado) return
        _state.update { it.copy(ocupado = true, errorAccion = null) }
        viewModelScope.launch {
            try {
                val hecho = bloque()
                _state.update { it.copy(ocupado = false, hecho = hecho) }
                onListo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(ocupado = false, errorAccion = e.mensajeDeFactura(fallo)) }
            }
            if (releer) cargar(id, refresco = true)
        }
    }

    fun timbrar(onListo: () -> Unit) = accion("No se pudo timbrar", onListo) { repo.timbrar(id); "Factura timbrada" }

    fun eliminar(onListo: () -> Unit) = accion("No se pudo eliminar", onListo, releer = false) { repo.eliminar(id); "Borrador eliminado" }

    fun pagar(cuerpo: FacturaPagoBody, onListo: () -> Unit) = accion("No se pudo registrar el pago", onListo) { FacturasRules.avisoDePago(repo.pagar(id, cuerpo)) }

    fun timbrarComplemento(pagoId: Long) = accion("No se pudo timbrar el complemento") { repo.timbrarComplemento(pagoId); "Complemento timbrado" }

    fun cancelar(pagoId: Long?, motivo: String, sustituto: String, onListo: () -> Unit) =
        accion(if (pagoId == null) "No se pudo cancelar la factura" else "No se pudo cancelar el complemento", onListo) {
            val cuerpo = FacturaCancelarBody(motivo, sustituto.trim().takeIf { motivo == "01" })
            if (pagoId != null) {
                repo.cancelarComplemento(pagoId, cuerpo)
                "Complemento cancelado. El pago sigue registrado."
            } else if (repo.cancelar(id, cuerpo).cancelacionPendiente == true) {
                "Solicitud enviada: falta que el cliente la acepte."
            } else {
                "Factura cancelada ante el SAT"
            }
        }

    fun revisarCancelacion() = accion("No se pudo revisar la cancelación") { FacturasRules.avisoDeCancelacion(repo.revisarCancelacion(id).resultado) }

    fun enviar(pagoId: Long?, correo: String, copias: String, mensaje: String, onListo: () -> Unit) = accion("No se pudo enviar", onListo) {
        val r = repo.enviar(id, pagoId, FacturaEnviarBody(correo.trim(), FacturasRules.correos(copias), mensaje.trim().ifEmpty { null }))
        "Enviada a ${r.enviadaA ?: correo.trim()}"
    }

    fun acreditar(importe: Double?, motivo: String, onCreada: (Long) -> Unit) {
        var nueva: Long? = null
        accion("No se pudo crear la nota de crédito", onListo = { nueva?.let(onCreada) }) {
            val r = repo.notaDeCredito(id, FacturaNotaBody(importe, motivo.trim().ifEmpty { null }))
            nueva = r.id
            "Nota de crédito ${r.invoiceNumber.orEmpty()} creada en borrador"
        }
    }

    fun consultarSat() = accion("No se pudo consultar el estado en el SAT", releer = false) {
        val r = repo.estatusSat(id)
        val texto = listOfNotNull(r.estado, r.esCancelable).joinToString(" · ").ifEmpty { "Sin respuesta" }
        _state.update { it.copy(estatusSat = texto) }
        "SAT: $texto"
    }

    fun cotejar() = accion("No se pudo reevaluar el cotejo") { repo.cotejar(id); "Cotejo con la orden de compra recalculado" }

    fun eximirCotejo(onListo: () -> Unit) = accion("No se pudo eximir el cotejo", onListo) { repo.eximirCotejo(id); "Cotejo eximido: ya puedes registrar el pago" }

    fun cargarCuentas() {
        if (_state.value.cuentas.isNotEmpty()) return
        viewModelScope.launch { val c = repo.cuentas(); _state.update { it.copy(cuentas = c) } }
    }

    /** [tipo] es `pdf` o `xml`; con [pagoId], el del complemento. */
    fun abrir(tipo: String, pagoId: Long? = null) {
        if (id <= 0L || _state.value.bajando) return
        _state.update { it.copy(bajando = true, errorAccion = null) }
        viewModelScope.launch {
            try {
                val bytes = repo.documento(id, pagoId, tipo)
                val folio = _state.value.factura?.let(FacturasRules::folio) ?: "factura"
                val base = if (pagoId == null) folio else "complemento-$folio-$pagoId"
                val archivo = withContext(Dispatchers.IO) { guardarEnCache(getApplication(), "$base.$tipo", bytes, tipo) }
                val mime = if (tipo == "pdf") "application/pdf" else "application/xml"
                _state.update { it.copy(bajando = false, documento = DocumentoDeFactura(archivo, "$base.$tipo", mime)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(bajando = false, errorAccion = e.mensajeDeFactura("No se pudo descargar el ${tipo.uppercase()}")) }
            }
        }
    }
}

data class NuevaFacturaUiState(
    val borrador: Borrador = Borrador(),
    val inicial: Borrador = Borrador(),
    /** Editando: `true` hasta que llega el borrador del servidor. */
    val cargando: Boolean = false,
    val errorCarga: String? = null,
    val emisor: FacturaEmisorDto? = null,
    val clientes: List<FacturaClienteDto>? = null,
    val proveedores: List<FacturaProveedorDto>? = null,
    val errorLista: String? = null,
    /** Del RFC: `null` sin revisar; si no, lo que dijo el servidor. */
    val rfc: String? = null,
    val rfcValido: Boolean = true,
    val guardando: Boolean = false,
    val error: String? = null,
) {
    val hayCambios: Boolean get() = borrador != inicial
}

class NuevaFacturaViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = FacturasRepository(app.applicationContext)
    private val _state = MutableStateFlow(NuevaFacturaUiState())
    val state: StateFlow<NuevaFacturaUiState> = _state
    private var editarId: Long? = null
    private var arrancado = false

    fun arrancar(facturaId: Long?) {
        if (arrancado) return
        arrancado = true
        editarId = facturaId
        if (facturaId == null) {
            val hoy = CoreActivityKinds.todayInMexico()
            val b = Borrador(emision = hoy, vencimiento = java.time.LocalDate.parse(hoy).plusDays(30).toString())
            _state.update { it.copy(borrador = b, inicial = b) }
        } else {
            abrirBorrador()
        }
        viewModelScope.launch { runCatching { repo.emisor() }.getOrNull()?.let { e -> _state.update { it.copy(emisor = e) } } }
    }

    fun abrirBorrador() {
        val facturaId = editarId ?: return
        _state.update { it.copy(cargando = true, errorCarga = null) }
        viewModelScope.launch {
            try {
                val b = FacturasRules.borradorDe(repo.detalle(facturaId))
                _state.update { it.copy(cargando = false, borrador = b, inicial = b) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(cargando = false, errorCarga = e.mensajeDeFactura("No se pudo abrir el borrador")) }
            }
        }
    }

    fun cambiar(cambio: (Borrador) -> Borrador) = _state.update {
        val nuevo = cambio(it.borrador)
        it.copy(borrador = nuevo, error = null, rfc = if (nuevo.rfc == it.borrador.rfc) it.rfc else null)
    }

    fun elegirCliente(c: FacturaClienteDto) = cambiar { b ->
        b.copy(
            contraparteId = c.id,
            nombre = c.legalName?.trim()?.ifEmpty { null } ?: c.name.orEmpty(),
            rfc = c.taxId?.trim()?.ifEmpty { null } ?: b.rfc,
            cp = c.fiscalZipCode?.trim()?.ifEmpty { null } ?: b.cp,
            regimen = c.fiscalRegime?.trim()?.removePrefix("R")?.ifEmpty { null } ?: b.regimen,
        )
    }

    fun elegirProveedor(p: FacturaProveedorDto) =
        cambiar { it.copy(contraparteId = p.id, nombre = p.name.orEmpty(), rfc = p.rfc?.trim()?.ifEmpty { null } ?: it.rfc) }

    fun guardarConcepto(c: Concepto) = cambiar { b ->
        if (b.conceptos.any { it.clave == c.clave }) b.copy(conceptos = b.conceptos.map { if (it.clave == c.clave) c else it })
        else b.copy(conceptos = b.conceptos + c)
    }

    fun quitarConcepto(clave: Long) = cambiar { b -> b.copy(conceptos = b.conceptos.filter { it.clave != clave }) }

    fun cargarContrapartes(forzar: Boolean = false) {
        val s = _state.value
        val ingreso = s.borrador.ingreso
        if (!forzar && (if (ingreso) s.clientes else s.proveedores) != null) return
        _state.update { it.copy(errorLista = null) }
        viewModelScope.launch {
            try {
                if (ingreso) { val l = repo.clientes(); _state.update { it.copy(clientes = l) } }
                else { val l = repo.proveedores(); _state.update { it.copy(proveedores = l) } }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(errorLista = e.mensajeDeFactura(if (ingreso) "No se pudieron cargar los clientes" else "No se pudieron cargar los proveedores")) }
            }
        }
    }

    /** Al salir del campo. Si no contesta, no estorba: el servidor lo vuelve a revisar antes de timbrar. */
    fun validarRfc() {
        val rfc = _state.value.borrador.rfc.trim().uppercase()
        if (rfc.isEmpty()) return
        viewModelScope.launch {
            val r = runCatching { repo.validarRfc(rfc) }.getOrNull() ?: return@launch
            _state.update {
                if (it.borrador.rfc.trim().uppercase() != rfc) it
                else it.copy(rfcValido = r.valid != false, rfc = if (r.valid != false) "RFC válido" else r.reason ?: "RFC inválido")
            }
        }
    }

    fun guardar(onGuardada: (Long) -> Unit) {
        val s = _state.value
        if (s.guardando || FacturasRules.falta(s.borrador) != null) return
        _state.update { it.copy(guardando = true, error = null) }
        viewModelScope.launch {
            try {
                val r = repo.guardar(editarId, FacturasRules.cuerpo(s.borrador, nueva = editarId == null))
                _state.update { it.copy(guardando = false, inicial = it.borrador) }
                onGuardada(r.id ?: editarId ?: 0L)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(guardando = false, error = e.mensajeDeFactura("No se pudo guardar")) }
            }
        }
    }
}
