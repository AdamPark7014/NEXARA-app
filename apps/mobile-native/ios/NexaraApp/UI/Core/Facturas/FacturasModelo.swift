import SwiftUI

/// La lista de facturas. Las cifras las suma el servidor sobre todas; los filtros y la búsqueda trabajan sobre las cargadas.
@MainActor
final class FacturasModelo: ObservableObject {
    @Published private(set) var facturas: [Factura]?
    @Published private(set) var resumen: FacturasResumen?
    /// Cuántas hay en total; con más de una página se ofrece «Cargar más».
    @Published private(set) var total = 0
    @Published private(set) var cargandoMas = false
    /// Primera carga fallida: no hay nada que enseñar.
    @Published private(set) var error: String?
    /// Falló al refrescar (o al cargar más) con la lista todavía en pantalla.
    @Published var aviso: String?
    @Published private(set) var conexion: FacturasConexion?
    @Published private(set) var revisando = false
    @Published var filtro = FacturasReglas.Filtro.todas
    @Published var consulta = ""

    private var pagina = 1
    private let repo = FacturasRepository.shared

    var hayMas: Bool { (facturas?.count ?? 0) < total }

    func cargar() async {
        error = nil
        aviso = nil
        let cifras = Task { try? await repo.resumen() }
        let timbrado = Task { try? await repo.conexion() }
        do {
            let r = try await repo.lista()
            let datos = r.data ?? []
            facturas = datos
            total = r.meta?.total ?? datos.count
            pagina = 1
        } catch is CancellationError {
            return
        } catch {
            let mensaje = error.mensajeDeFactura("No se pudieron cargar las facturas")
            if facturas == nil { self.error = mensaje } else { aviso = mensaje }
        }
        if let cifras = await cifras.value { resumen = cifras }
        // Un fallo al preguntar por el timbrado no estorba: no se dice nada.
        if let timbrado = await timbrado.value { conexion = timbrado }
    }

    func cargarMas() {
        guard !cargandoMas, hayMas else { return }
        cargandoMas = true
        aviso = nil
        Task {
            defer { cargandoMas = false }
            do {
                let r = try await repo.lista(pagina: pagina + 1)
                let lote = r.data ?? []
                // Si entró una factura nueva entre página y página, una fila puede venir repetida.
                let tengo = Set((facturas ?? []).compactMap { $0.id })
                let juntas = (facturas ?? []) + lote.filter { f in f.id.map { !tengo.contains($0) } ?? true }
                facturas = juntas
                pagina += 1
                total = lote.isEmpty ? juntas.count : (r.meta?.total ?? total)
            } catch {
                aviso = error.mensajeDeFactura("No se pudieron cargar más facturas")
            }
        }
    }

    func revisarTimbrado() { pedirTimbrado { try await FacturasRepository.shared.conexion(forzar: true) } }

    func crearSeries() { pedirTimbrado { try await FacturasRepository.shared.crearSeries() } }

    private func pedirTimbrado(_ pedir: @escaping () async throws -> FacturasConexion) {
        guard !revisando else { return }
        revisando = true
        Task {
            defer { revisando = false }
            do {
                conexion = try await pedir()
            } catch {
                aviso = error.mensajeDeFactura("No se pudo revisar el servicio de timbrado")
            }
        }
    }
}

/// Lo que está abierto encima de la ficha.
enum HojaDeFactura: Identifiable {
    case timbrar, pagar, acreditar, eliminar, eximir
    /// Con pago, su complemento; sin él, la factura.
    case enviar(FacturaPago?)
    case cancelar(FacturaPago?)
    case pago(FacturaPago)
    case xml(DocumentoDeFactura)

    var id: String {
        switch self {
        case .timbrar: return "timbrar"
        case .pagar: return "pagar"
        case .acreditar: return "acreditar"
        case .eliminar: return "eliminar"
        case .eximir: return "eximir"
        case .enviar(let p): return "enviar-\(p?.id ?? 0)"
        case .cancelar(let p): return "cancelar-\(p?.id ?? 0)"
        case .pago(let p): return "pago-\(p.id ?? 0)"
        case .xml(let d): return "xml-\(d.id)"
        }
    }
}

/// Un PDF o XML ya bajado, para verlo, guardarlo o compartirlo con su nombre.
struct DocumentoDeFactura: Identifiable, Hashable {
    let id = UUID()
    let titulo: String
    let data: Data

    static func == (a: DocumentoDeFactura, b: DocumentoDeFactura) -> Bool { a.id == b.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

/// A dónde se va desde la ficha.
enum DestinoDeFactura: Hashable {
    case otra(Int)
    case pdf(DocumentoDeFactura)
}

/// Una factura. Un fallo al refrescar no borra lo que ya se veía.
@MainActor
final class FacturaModelo: ObservableObject {
    let id: Int
    @Published private(set) var factura: Factura?
    @Published private(set) var error: String?
    @Published var avisoRefresco: String?
    @Published private(set) var conexion: FacturasConexion?
    /// Hay algo en curso: ningún otro botón manda nada (doble toque).
    @Published private(set) var ocupado = false
    /// Se lee dentro de la hoja abierta, o arriba de la ficha si no hay hoja.
    @Published var errorAccion: String?
    @Published var hecho: String?
    @Published private(set) var bajando = false
    @Published private(set) var estatusSat: String?
    @Published private(set) var cuentas: [FacturaCuenta] = []
    @Published private(set) var eliminada = false
    /// Sube con cada cambio: la lista se relee.
    @Published private(set) var cambios = 0
    @Published var hoja: HojaDeFactura?
    @Published var destino: DestinoDeFactura?

    /// A dónde ir cuando la acción cierre su hoja.
    private var alCerrar: DestinoDeFactura?
    private let repo = FacturasRepository.shared

    init(id: Int) { self.id = id }

    func cargar() async {
        error = nil
        avisoRefresco = nil
        do {
            factura = try await repo.detalle(id)
        } catch is CancellationError {
            return
        } catch {
            let mensaje = error.mensajeDeFactura("No se pudo abrir la factura")
            if factura == nil { self.error = mensaje } else { avisoRefresco = mensaje }
        }
        if conexion == nil { conexion = try? await repo.conexion() }
    }

    func abrir(_ nueva: HojaDeFactura) {
        errorAccion = nil
        hoja = nueva
    }

    func cerrar() {
        guard !ocupado else { return }
        errorAccion = nil
        hoja = nil
    }

    /// El estado lo decide el servidor: se relee siempre, también si falló (pudo quedar a medias).
    private func accion(
        _ fallo: String, releer: Bool = true, cierra: Bool = true, _ bloque: @escaping @MainActor (FacturasRepository) async throws -> String
    ) {
        guard !ocupado else { return }
        ocupado = true
        errorAccion = nil
        Task {
            do {
                hecho = try await bloque(repo)
                ocupado = false
                NxHaptics.exito()
                if releer { cambios += 1 }
                if cierra { cerrar() }
                if let alCerrar {
                    destino = alCerrar
                    self.alCerrar = nil
                }
            } catch {
                ocupado = false
                errorAccion = error.mensajeDeFactura(fallo)
            }
            if releer { await cargar() }
        }
    }

    func timbrar() {
        accion("No se pudo timbrar") { [id] in try await $0.timbrar(id); return "Factura timbrada" }
    }

    func eliminar() {
        accion("No se pudo eliminar", releer: false) { [weak self, id] repo in
            try await repo.eliminar(id)
            self?.cambios += 1
            self?.eliminada = true
            return "Borrador eliminado"
        }
    }

    func pagar(_ cuerpo: FacturaPagoCuerpo) {
        accion("No se pudo registrar el pago") { [id] in FacturasReglas.avisoDePago(try await $0.pagar(id, cuerpo)) }
    }

    /// La hoja del pago se queda abierta: ahí mismo aparecen el PDF y el XML del complemento.
    func timbrarComplemento(_ pagoId: Int) {
        accion("No se pudo timbrar el complemento", cierra: false) { try await $0.timbrarComplemento(pagoId); return "Complemento timbrado" }
    }

    func cancelar(pagoId: Int?, motivo: String, sustituto: String) {
        let cuerpo = FacturaCancelarCuerpo(cancelReason: motivo, substitutionUuid: motivo == "01" ? FacturasReglas.limpio(sustituto) : nil)
        accion(pagoId == nil ? "No se pudo cancelar la factura" : "No se pudo cancelar el complemento") { [id] repo in
            if let pagoId {
                try await repo.cancelarComplemento(pagoId, cuerpo)
                return "Complemento cancelado. El pago sigue registrado."
            }
            let r = try await repo.cancelar(id, cuerpo)
            return r.cancelacionPendiente == true ? "Solicitud enviada: falta que el cliente la acepte." : "Factura cancelada ante el SAT"
        }
    }

    func revisarCancelacion() {
        accion("No se pudo revisar la cancelación") { [id] in FacturasReglas.avisoDeCancelacion(try await $0.revisarCancelacion(id).resultado) }
    }

    func enviar(pagoId: Int?, correo: String, copias: String, mensaje: String) {
        let para = FacturasReglas.limpio(correo) ?? ""
        let cuerpo = FacturaEnviarCuerpo(email: para, cc: FacturasReglas.correos(copias), mensaje: FacturasReglas.limpio(mensaje))
        accion("No se pudo enviar") { [id] repo in
            let r = try await repo.enviar(id, pagoId: pagoId, cuerpo)
            return "Enviada a \(r.enviadaA ?? para)"
        }
    }

    /// `importe` nil = toda la factura. Al terminar abre la nota recién creada.
    func acreditar(importe: Double?, motivo: String) {
        let cuerpo = FacturaNotaCuerpo(amount: importe, reason: FacturasReglas.limpio(motivo))
        accion("No se pudo crear la nota de crédito") { [weak self, id] repo in
            let r = try await repo.notaDeCredito(id, cuerpo)
            self?.alCerrar = r.id.map { DestinoDeFactura.otra($0) }
            return "Nota de crédito \(r.invoiceNumber ?? "") creada en borrador"
        }
    }

    func consultarSat() {
        accion("No se pudo consultar el estado en el SAT", releer: false) { [weak self, id] repo in
            let r = try await repo.estatusSat(id)
            let texto = [r.estado, r.esCancelable].compactMap { FacturasReglas.limpio($0) }.joined(separator: " · ")
            let dicho = texto.isEmpty ? "Sin respuesta" : texto
            self?.estatusSat = dicho
            return "SAT: \(dicho)"
        }
    }

    func cotejar() {
        accion("No se pudo reevaluar el cotejo") { [id] in try await $0.cotejar(id); return "Cotejo con la orden de compra recalculado" }
    }

    func eximirCotejo() {
        accion("No se pudo eximir el cotejo") { [id] in try await $0.eximirCotejo(id); return "Cotejo eximido: ya puedes registrar el pago" }
    }

    func cargarCuentas() async {
        if cuentas.isEmpty { cuentas = await repo.cuentas() }
    }

    /// `tipo` es `pdf` o `xml`; con `pagoId`, el del complemento.
    func bajar(_ tipo: String, pagoId: Int? = nil) {
        guard !bajando else { return }
        bajando = true
        errorAccion = nil
        Task {
            defer { bajando = false }
            do {
                let data = try await repo.documento(id, pagoId: pagoId, tipo: tipo)
                let folio = factura.map(FacturasReglas.folio) ?? "factura"
                let doc = DocumentoDeFactura(titulo: pagoId.map { "complemento-\(folio)-\($0)" } ?? folio, data: data)
                if tipo == "pdf" {
                    hoja = nil
                    destino = .pdf(doc)
                } else {
                    hoja = .xml(doc)
                }
            } catch {
                errorAccion = error.mensajeDeFactura("No se pudo descargar el \(tipo.uppercased())")
            }
        }
    }
}

/// Una factura nueva, o un borrador que se corrige.
@MainActor
final class NuevaFacturaModelo: ObservableObject {
    typealias R = FacturasReglas

    let editarId: Int?
    @Published var borrador: R.Borrador {
        didSet {
            guard borrador != oldValue else { return }
            error = nil
            if borrador.rfc != oldValue.rfc { rfcMalo = nil }
        }
    }
    @Published private(set) var inicial: R.Borrador
    /// Editando: `true` hasta que llega el borrador del servidor.
    @Published private(set) var cargando: Bool
    @Published private(set) var errorCarga: String?
    @Published private(set) var emisor: FacturaEmisor?
    @Published private(set) var clientes: [FacturaCliente]?
    @Published private(set) var proveedores: [FacturaProveedor]?
    @Published private(set) var errorLista: String?
    /// Por qué el RFC no es válido, si el servidor lo dijo.
    @Published private(set) var rfcMalo: String?
    @Published private(set) var guardando = false
    @Published private(set) var error: String?

    private let repo = FacturasRepository.shared
    private var arrancado = false

    var hayCambios: Bool { !cargando && borrador != inicial }

    init(editarId: Int?) {
        self.editarId = editarId
        cargando = editarId != nil
        let hoy = NxHoraMexico.hoy()
        var b = R.Borrador()
        b.emision = hoy
        b.vencimiento = HorariosReglas.sumar(hoy, 30)
        borrador = b
        inicial = b
    }

    func arrancar() async {
        guard !arrancado else { return }
        arrancado = true
        if editarId != nil { await abrirBorrador() }
        emisor = try? await repo.emisor()
    }

    func abrirBorrador() async {
        guard let editarId else { return }
        cargando = true
        errorCarga = nil
        do {
            let b = R.borrador(de: try await repo.detalle(editarId))
            borrador = b
            inicial = b
            cargando = false
        } catch {
            errorCarga = error.mensajeDeFactura("No se pudo abrir el borrador")
        }
    }

    func cambiarLado(ingreso: Bool) {
        guard ingreso != borrador.ingreso else { return }
        var b = borrador
        b.ingreso = ingreso
        b.contraparteId = nil
        b.nombre = ""
        b.rfc = ""
        borrador = b
    }

    func elegir(_ c: FacturaCliente) {
        var b = borrador
        b.contraparteId = c.id
        b.nombre = R.limpio(c.legalName) ?? c.name ?? ""
        b.rfc = R.limpio(c.taxId) ?? b.rfc
        b.cp = R.limpio(c.fiscalZipCode) ?? b.cp
        b.regimen = R.sinPrefijo(c.fiscalRegime, "R") ?? b.regimen
        borrador = b
    }

    func elegir(_ p: FacturaProveedor) {
        var b = borrador
        b.contraparteId = p.id
        b.nombre = p.name ?? ""
        b.rfc = R.limpio(p.rfc) ?? b.rfc
        borrador = b
    }

    var conceptoNuevo: R.Concepto { R.Concepto(clave: (borrador.conceptos.map { $0.clave }.max() ?? 0) + 1) }

    func guardarConcepto(_ c: R.Concepto) {
        if let i = borrador.conceptos.firstIndex(where: { $0.clave == c.clave }) {
            borrador.conceptos[i] = c
        } else {
            borrador.conceptos.append(c)
        }
    }

    func quitarConcepto(_ clave: Int) { borrador.conceptos.removeAll { $0.clave == clave } }

    func cargarContrapartes(forzar: Bool = false) async {
        let ingreso = borrador.ingreso
        let yaEstan = ingreso ? clientes != nil : proveedores != nil
        guard forzar || !yaEstan else { return }
        errorLista = nil
        do {
            if ingreso { clientes = try await repo.clientes() } else { proveedores = try await repo.proveedores() }
        } catch is CancellationError {
            return
        } catch {
            errorLista = error.mensajeDeFactura(ingreso ? "No se pudieron cargar los clientes" : "No se pudieron cargar los proveedores")
        }
    }

    /// Al dejar de escribir. Si no contesta, no estorba: el servidor lo vuelve a revisar antes de timbrar.
    func validarRfc() async {
        guard let rfc = R.limpio(borrador.rfc)?.uppercased(), let r = try? await repo.validarRfc(rfc) else { return }
        guard R.limpio(borrador.rfc)?.uppercased() == rfc else { return }
        rfcMalo = r.valid == false ? (r.reason ?? "RFC inválido") : nil
    }

    func guardar(_ alGuardar: @escaping (Int) -> Void) {
        guard !guardando, R.falta(borrador) == nil else { return }
        guardando = true
        error = nil
        let cuerpo = R.cuerpo(borrador, nueva: editarId == nil)
        Task {
            defer { guardando = false }
            do {
                let r = try await repo.guardar(editarId, cuerpo)
                inicial = borrador
                NxHaptics.exito()
                alGuardar(r.id ?? editarId ?? 0)
            } catch {
                self.error = error.mensajeDeFactura("No se pudo guardar")
            }
        }
    }
}
