import SwiftUI

// «Mantenimiento y papeles» para quien lleva las unidades: el próximo servicio, registrar uno, los papeles con su vencimiento
// y los datos de la unidad, con su precio. Borrar y leer el manual se quedan en la web. Espejo: `MantenimientoDeUnidad.kt`.

private func dia(_ iso: String?) -> String { iso?.nilSiVacio.map { NxFormat.fechaLegible(String($0.prefix(10))) } ?? "" }

/// Primero la unidad; de ahí, su hoja.
struct HojaMantenimiento: View {
    let filas: [FilaVehiculo]
    let onCambio: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var elegida: FilaVehiculo?

    var body: some View {
        NxSheet(title: "Mantenimiento y papeles", cancelLabel: "Cerrar", size: .completa, onCancel: { dismiss() }) {
            NxAgrupada(titulo: "Elige la unidad") {
                ForEach(Array(filas.enumerated()), id: \.element.id) { i, v in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: v.nombre?.nilSiVacio ?? "Vehículo",
                        subtitulo: v.placas?.nilSiVacio ?? "Sin placas",
                        chevron: true,
                        onClick: { elegida = v }
                    )
                    .conAviso(v.papel?.texto)
                }
            }
        }
        .sheet(item: $elegida) { v in HojaDeLaUnidad(vehiculoId: v.id, onCambio: onCambio) }
    }
}

struct HojaDeLaUnidad: View {
    let vehiculoId: Int
    let onCambio: (String) -> Void

    private enum Hoja: Identifiable {
        case servicio, papel, datos
        case vencimiento(DocumentoDeVehiculo)
        case archivo(String, String)

        var id: String {
            switch self {
            case .servicio: return "servicio"
            case .papel: return "papel"
            case .datos: return "datos"
            case .vencimiento(let d): return "vence-\(d.id)"
            case .archivo(let url, _): return url
            }
        }
    }

    private static let serviciosALaVista = 5

    @Environment(\.dismiss) private var dismiss
    @State private var ficha: MantenimientoDeUnidad?
    @State private var error: String?
    @State private var hoja: Hoja?
    @State private var todos = false

    var body: some View {
        NxSheet(title: ficha?.vehiculo?.nombre?.nilSiVacio ?? "Vehículo", cancelLabel: "Cerrar", size: .completa, onCancel: { dismiss() }) {
            if let ficha {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    if let error { NxErrorBlock(message: error, onRetry: { Task { await cargar() } }) }
                    Text(ficha.vehiculo?.placas?.nilSiVacio ?? "Sin placas").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                    servicios(ficha)
                    NxSecondaryButton("Registrar servicio") { hoja = .servicio }
                    papeles(ficha.documentos ?? [])
                    NxSecondaryButton("Agregar documento") { hoja = .papel }
                    NxSecondaryButton("Datos de la unidad") { hoja = .datos }
                }
            } else if let error {
                NxErrorState(message: error, retry: { Task { await cargar() } })
            } else {
                NxSkeletonList(itemCount: 5)
            }
        }
        .task { await cargar() }
        .sheet(item: $hoja, content: contenido)
    }

    private func servicios(_ ficha: MantenimientoDeUnidad) -> some View {
        let lista = ficha.servicios ?? []
        let visibles = todos ? lista : Array(lista.prefix(Self.serviciosALaVista))
        return NxAgrupada(titulo: "Servicios") {
            NxFila(titulo: "Próximo servicio", subtitulo: FlotillaRules.textoServicio(ficha.proximoServicio))
            NxAgrupadaDivisor()
            NxFila(titulo: "Kilometraje", subtitulo: ficha.odometro?.km.map { FlotillaRules.km($0) } ?? "Sin registrar")
            ForEach(Array(visibles.enumerated()), id: \.offset) { _, s in
                NxAgrupadaDivisor()
                filaDeServicio(s)
            }
            if visibles.count < lista.count {
                NxAgrupadaDivisor()
                NxFila(titulo: "Ver \(lista.count - visibles.count) más", onClick: { todos = true })
            }
        }
    }

    private func filaDeServicio(_ s: ServicioFicha) -> some View {
        let url = s.comprobanteUrl?.nilSiVacio
        let abrir: (() -> Void)? = url.map { u in { hoja = .archivo(u, "Comprobante del servicio") } }
        return NxFila(titulo: s.concepto?.nilSiVacio ?? "Servicio", subtitulo: detalle(s), chevron: url != nil, onClick: abrir)
    }

    private func detalle(_ s: ServicioFicha) -> String {
        var partes: [String] = []
        if let fecha = dia(s.fecha).nilSiVacio { partes.append(fecha) }
        if let km = s.odometro { partes.append(FlotillaRules.km(km)) }
        if let taller = s.proveedor?.nilSiVacio { partes.append(taller) }
        if let costo = s.costo, costo > 0 { partes.append(FlotillaRules.pesos(costo)) }
        if s.comprobanteUrl?.nilSiVacio != nil { partes.append("Con comprobante") }
        return partes.joined(separator: " · ")
    }

    private func papeles(_ lista: [DocumentoDeVehiculo]) -> some View {
        NxAgrupada(titulo: "Papeles") {
            if lista.isEmpty { NxFila(titulo: "Sin papeles", subtitulo: "Con su vencimiento, el aviso llega antes.") }
            ForEach(Array(lista.enumerated()), id: \.element.id) { i, d in
                if i > 0 { NxAgrupadaDivisor() }
                NxFila(
                    titulo: MantenimientoReglas.nombreDePapel(d.tipo, d.nombre),
                    subtitulo: MantenimientoReglas.vencimiento(d.estado, dia: dia(d.venceEl)),
                    chevron: true,
                    onClick: { abrir(d) }
                ) {
                    if d.estado == "VENCIDO" {
                        NxStatusChip(text: "Vencido", tone: .danger).fixedSize()
                    } else if d.estado == "PRONTO" {
                        NxStatusChip(text: "Por vencer", tone: .warning).fixedSize()
                    }
                }
            }
        }
    }

    /// El manual no vence: se abre directo.
    private func abrir(_ d: DocumentoDeVehiculo) {
        if d.tipo == "MANUAL", let url = d.url?.nilSiVacio {
            hoja = .archivo(url, MantenimientoReglas.nombreDePapel(d.tipo, d.nombre))
        } else {
            hoja = .vencimiento(d)
        }
    }

    @ViewBuilder
    private func contenido(_ hoja: Hoja) -> some View {
        switch hoja {
        case .servicio:
            if let ficha { HojaServicio(vehiculoId: vehiculoId, ficha: ficha) { listo($0, "Servicio registrado.") } }
        case .papel:
            HojaPapel(vehiculoId: vehiculoId) { listo($0, "Documento guardado.") }
        case .datos:
            if let ficha { HojaDatos(vehiculoId: vehiculoId, ficha: ficha) { listo($0, "Datos guardados.") } }
        case .vencimiento(let d):
            HojaVencimiento(vehiculoId: vehiculoId, documento: d) { listo($0, "Vencimiento corregido.") }
        case .archivo(let url, let titulo):
            VisorDeComprobantes(archivos: [url], titulo: titulo)
        }
    }

    private func listo(_ nueva: MantenimientoDeUnidad, _ aviso: String) {
        ficha = nueva
        onCambio(aviso)
    }

    private func cargar() async {
        error = nil
        do {
            ficha = try await VehiculosRepository.shared.mantenimiento(vehicleId: vehiculoId)
        } catch is CancellationError {
            return
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir la unidad")
        }
    }
}

private struct HojaServicio: View {
    let vehiculoId: Int
    let ficha: MantenimientoDeUnidad
    let onListo: (MantenimientoDeUnidad) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var fecha = ProyectoDetalleRules.hoyISO()
    @State private var odometro: String
    @State private var marcados: Set<Int> = []
    @State private var escrito = ""
    @State private var taller = ""
    @State private var costo = ""
    @State private var comprobante: ComprobanteAdjunto?

    init(vehiculoId: Int, ficha: MantenimientoDeUnidad, onListo: @escaping (MantenimientoDeUnidad) -> Void) {
        self.vehiculoId = vehiculoId
        self.ficha = ficha
        self.onListo = onListo
        _odometro = State(initialValue: ficha.odometro?.km.map { String(Int($0)) } ?? "")
    }

    private var programa: [ConceptoDePrograma] { ficha.programa ?? [] }
    private var concepto: String { MantenimientoReglas.concepto(escrito, programa: programa, marcados: marcados) }
    private var falta: String? { MantenimientoReglas.faltaServicio(concepto: concepto, fecha: fecha, odometro: odometro) }

    var body: some View {
        NxSheet(
            title: "Registrar servicio",
            actionLabel: "Guardar servicio",
            actionEnabled: falta == nil && !envio.ocupado,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: envio.error)
                if !programa.isEmpty { queSeLeHizo }
                CampoDelineado(
                    etiqueta: programa.isEmpty ? "Qué se le hizo" : "Otra cosa (opcional)",
                    texto: $escrito, multilinea: true, minLineas: 1, habilitado: !envio.ocupado, maxLargo: 200
                )
                NxFechaCampo(label: "Fecha", value: $fecha, permitirLimpiar: false)
                CampoDelineado(etiqueta: "Kilometraje (opcional)", texto: $odometro, teclado: .numberPad, habilitado: !envio.ocupado)
                if ficha.acceso?.veCostos == true {
                    CampoImporte(titulo: "Costo (opcional)", crudo: $costo, habilitado: !envio.ocupado)
                }
                CampoDelineado(etiqueta: "Taller (opcional)", texto: $taller, habilitado: !envio.ocupado, maxLargo: 120)
                CampoDeArchivo(
                    titulo: "Comprobante (opcional)", pista: "Una foto o el PDF.", archivo: $comprobante, habilitado: !envio.ocupado
                )
            }
        }
    }

    private var queSeLeHizo: some View {
        NxFormGroup(header: "Qué se le hizo") {
            ForEach(Array(programa.enumerated()), id: \.element.id) { i, p in
                if i > 0 { NxInsetDivider() }
                CasillaDeReunion(texto: p.concepto ?? "", marcada: marcados.contains(p.id)) { marcar in
                    if marcar { marcados.insert(p.id) } else { marcados.remove(p.id) }
                }
                .disabled(envio.ocupado)
            }
        }
    }

    private func guardar() {
        guard falta == nil else { return }
        let pesos = Dinero.parsearCentavos(costo).map { String(Double($0) / 100) }
        let campos = MantenimientoReglas.camposDeServicio(
            fecha: fecha, concepto: concepto, odometro: odometro, costo: pesos, taller: taller, marcados: marcados
        )
        envio.enviar("No se pudo guardar el servicio") {
            onListo(try await VehiculosRepository.shared.registrarServicio(vehicleId: vehiculoId, campos: campos, comprobante: comprobante))
            dismiss()
        }
    }
}

private struct HojaPapel: View {
    let vehiculoId: Int
    let onListo: (MantenimientoDeUnidad) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var tipo = "POLIZA"
    @State private var nombre = ""
    @State private var venceEl = ""
    @State private var archivo: ComprobanteAdjunto?

    private var falta: String? { MantenimientoReglas.faltaPapel(tipo: tipo, nombre: nombre, hayArchivo: archivo != nil) }

    var body: some View {
        NxSheet(
            title: "Agregar documento",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !envio.ocupado,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: envio.error)
                ElegirEnMenu(etiqueta: "Documento", valor: MantenimientoReglas.nombreDePapel(tipo, nil), vacio: "Elige cuál es") {
                    ForEach(MantenimientoReglas.papeles, id: \.clave) { p in Button(p.nombre) { tipo = p.clave } }
                }
                if tipo == "OTRO" {
                    CampoDelineado(etiqueta: "Qué documento es", texto: $nombre, habilitado: !envio.ocupado, maxLargo: 160)
                }
                NxFechaCampo(label: "Vence (opcional)", value: $venceEl)
                CampoDeArchivo(
                    titulo: "Foto o PDF", pista: "La hoja completa y que se lea la vigencia.", archivo: $archivo, habilitado: !envio.ocupado
                )
            }
        }
    }

    private func guardar() {
        guard falta == nil, let archivo else { return }
        let campos = MantenimientoReglas.camposDePapel(tipo: tipo, nombre: nombre, venceEl: venceEl)
        envio.enviar("No se pudo subir el documento") {
            onListo(try await VehiculosRepository.shared.agregarDocumento(vehicleId: vehiculoId, campos: campos, archivo: archivo))
            dismiss()
        }
    }
}

private struct HojaVencimiento: View {
    let vehiculoId: Int
    let documento: DocumentoDeVehiculo
    let onListo: (MantenimientoDeUnidad) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var venceEl: String
    @State private var viendo = false

    init(vehiculoId: Int, documento: DocumentoDeVehiculo, onListo: @escaping (MantenimientoDeUnidad) -> Void) {
        self.vehiculoId = vehiculoId
        self.documento = documento
        self.onListo = onListo
        _venceEl = State(initialValue: String((documento.venceEl ?? "").prefix(10)))
    }

    private var titulo: String { MantenimientoReglas.nombreDePapel(documento.tipo, documento.nombre) }
    private var cambio: Bool { venceEl != String((documento.venceEl ?? "").prefix(10)) }

    var body: some View {
        NxSheet(
            title: titulo,
            actionLabel: "Guardar vencimiento",
            actionEnabled: cambio && !envio.ocupado,
            actionLoading: envio.ocupado,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: envio.error)
                if documento.url?.nilSiVacio != nil { NxSecondaryButton("Ver documento") { viendo = true } }
                NxFechaCampo(label: "Vence (opcional)", value: $venceEl)
                Text("Si ya se renovó, agrega el documento nuevo con su fecha.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
        }
        .sheet(isPresented: $viendo) { VisorDeComprobantes(archivos: [documento.url ?? ""], titulo: titulo) }
    }

    private func guardar() {
        envio.enviar("No se pudo corregir el vencimiento") {
            onListo(try await VehiculosRepository.shared.corregirVencimiento(
                vehicleId: vehiculoId, documentoId: documento.id, venceEl: venceEl
            ))
            dismiss()
        }
    }
}

/// Los datos de la unidad y, para quien ve costos, su precio: con eso la API saca cuánto cuesta cada kilómetro.
private struct HojaDatos: View {
    typealias Reglas = FichaDeUnidadReglas

    let vehiculoId: Int
    let ficha: MantenimientoDeUnidad
    let onListo: (MantenimientoDeUnidad) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var valores: [FichaDeUnidadReglas.Campo: String]
    @State private var precio: String
    @State private var conPrograma: Bool

    init(vehiculoId: Int, ficha: MantenimientoDeUnidad, onListo: @escaping (MantenimientoDeUnidad) -> Void) {
        self.vehiculoId = vehiculoId
        self.ficha = ficha
        self.onListo = onListo
        _valores = State(initialValue: FichaDeUnidadReglas.valores(ficha))
        _precio = State(initialValue: FichaDeUnidadReglas.numero(ficha.costos?.ficha?.valor))
        _conPrograma = State(initialValue: ficha.programa?.isEmpty ?? true)
    }

    private var sinPrograma: Bool { ficha.programa?.isEmpty ?? true }
    private var cambios: [String: FichaDeUnidadReglas.Valor] { Reglas.cambios(antes: Reglas.valores(ficha), ahora: valores) }
    private var centavos: Int? { Dinero.parsearCentavos(precio).flatMap { $0 > 0 ? $0 : nil } }
    private var nuevoPrecio: Double? {
        guard precio != Reglas.numero(ficha.costos?.ficha?.valor), let centavos else { return nil }
        return Double(centavos) / 100
    }
    private var falta: String? {
        if let falta = Reglas.falta(valores) { return falta }
        return precio.nilSiVacio != nil && centavos == nil ? "Precio de compra: revisa la cifra." : nil
    }
    private var hayCambios: Bool { !cambios.isEmpty || nuevoPrecio != nil || (sinPrograma && conPrograma) }

    var body: some View {
        NxSheet(
            title: "Datos de la unidad",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && hayCambios && !envio.ocupado,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: envio.error)
                ForEach(Reglas.identidad, id: \.self) { campo($0) }
                ElegirEnMenu(etiqueta: "Combustible", valor: valores[.combustible] ?? "", vacio: "Elige cuál usa") {
                    ForEach(Reglas.combustibles, id: \.self) { c in Button(c) { valores[.combustible] = c } }
                }
                ForEach(Reglas.uso, id: \.self) { campo($0) }
                if ficha.acceso?.veCostos == true {
                    CampoImporte(
                        titulo: "Precio de compra",
                        crudo: $precio,
                        ayuda: "Con esto se calcula cuánto cuesta cada kilómetro.",
                        habilitado: !envio.ocupado
                    )
                }
                if sinPrograma {
                    CasillaDeReunion(texto: "Usar el programa de mantenimiento de la empresa", marcada: conPrograma) { conPrograma = $0 }
                        .disabled(envio.ocupado)
                }
            }
        }
    }

    private func campo(_ c: FichaDeUnidadReglas.Campo) -> some View {
        let teclado: UIKeyboardType = c.tipo == .texto ? .default : (c.tipo == .entero ? .numberPad : .decimalPad)
        let texto = Binding(get: { valores[c] ?? "" }, set: { valores[c] = $0 })
        return CampoDelineado(etiqueta: c.etiqueta, texto: texto, teclado: teclado, habilitado: !envio.ocupado)
    }

    private func guardar() {
        guard falta == nil else { return }
        envio.enviar("No se pudieron guardar los datos") {
            onListo(try await VehiculosRepository.shared.guardarFicha(
                vehicleId: vehiculoId,
                cambios: cambios,
                precio: nuevoPrecio,
                conPrograma: sinPrograma && conPrograma,
                version: ficha.vehiculo?.updatedAt
            ))
            dismiss()
        }
    }
}
