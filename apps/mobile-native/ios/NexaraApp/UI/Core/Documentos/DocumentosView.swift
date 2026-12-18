import PDFKit
import SwiftUI

// Documentos (reestructura 12.3; web `/erp/documentos`, `lib/documentos-api.ts`): cartas, oficios, informes y
// constancias con la portada de las cotizaciones. En el teléfono: la lista, su PDF, un alta sencilla y emitir. La API
// decide quién entra (el mismo público que cotiza) y valida todo; aquí solo se guía.

// MARK: - Modelo

struct DocumentoFila: Decodable, Identifiable, Equatable, Hashable {
    let id: Int
    var folio = ""
    var tipo = "OTRO"
    var titulo = ""
    var destinatario: String?
    var estado = "BORRADOR"
    var destino = "INTERNO"
    var updatedAt: String?
    var emitidoAt: String?
    var proyecto: String?
    var clienteFinal: String?
    var servicio: String?
    var autor: String?
    var cuerpo: String?
    var atencion: String?

    private enum CodingKeys: String, CodingKey {
        case id, folio, tipo, titulo, destinatario, estado, destino, updatedAt, emitidoAt, proyecto, clienteFinal,
             servicio, autor, cuerpo, atencion
    }

    private struct Ref: Decodable {
        let title: String?
        let nombre: String?
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        folio = (try? c.decodeIfPresent(String.self, forKey: .folio)) ?? ""
        tipo = (try? c.decodeIfPresent(String.self, forKey: .tipo)) ?? "OTRO"
        titulo = (try? c.decodeIfPresent(String.self, forKey: .titulo)) ?? ""
        destinatario = try? c.decodeIfPresent(String.self, forKey: .destinatario)
        estado = (try? c.decodeIfPresent(String.self, forKey: .estado)) ?? "BORRADOR"
        destino = (try? c.decodeIfPresent(String.self, forKey: .destino)) ?? "INTERNO"
        updatedAt = try? c.decodeIfPresent(String.self, forKey: .updatedAt)
        emitidoAt = try? c.decodeIfPresent(String.self, forKey: .emitidoAt)
        proyecto = (try? c.decodeIfPresent(Ref.self, forKey: .proyecto))?.title
        clienteFinal = (try? c.decodeIfPresent(Ref.self, forKey: .clienteFinal))?.nombre
        servicio = try? c.decodeIfPresent(String.self, forKey: .servicio)
        autor = (try? c.decodeIfPresent(Ref.self, forKey: .autor))?.nombre
        cuerpo = try? c.decodeIfPresent(String.self, forKey: .cuerpo)
        atencion = try? c.decodeIfPresent(String.self, forKey: .atencion)
    }

    var emitido: Bool { estado == "EMITIDO" }
}

struct DocumentoDatos: Encodable, Equatable {
    var tipo = "CARTA"
    var titulo = ""
    var destinatario = ""
    var atencion = ""
    var cuerpo = ""
    var destino = "INTERNO"
    var proyectoId: Int?
    var servicioClienteId: Int?
    var servicioTicketId: Int?
    var clienteFinalId: Int?
}

enum DocumentosRules {
    static let tipos: [(clave: String, nombre: String)] = [
        ("CARTA", "Carta"), ("OFICIO", "Oficio"), ("INFORME", "Informe técnico"),
        ("CONSTANCIA", "Constancia"), ("CONTRATO", "Contrato"), ("OTRO", "Otro"),
    ]
    static let destinos: [(clave: String, nombre: String)] = [
        ("INTERNO", "Interno"), ("PROYECTO", "Proyecto"), ("SERVICIO", "Servicio"), ("OPERATIVO", "Cliente final"),
    ]

    static func nombreTipo(_ t: String) -> String { tipos.first { $0.clave == t }?.nombre ?? "Documento" }

    /// A qué va ligado, en una frase corta.
    static func liga(_ f: DocumentoFila) -> String {
        switch f.destino {
        case "PROYECTO": return f.proyecto ?? "Proyecto"
        case "OPERATIVO": return f.clienteFinal ?? "Cliente final"
        case "SERVICIO": return f.servicio ?? "Cliente de servicio"
        default: return "Interno"
        }
    }

    /// Lo que falta para guardar, en palabras (igual que `faltaParaGuardar` de la web).
    static func falta(_ d: DocumentoDatos) -> String? {
        if d.titulo.trimmingCharacters(in: .whitespacesAndNewlines).count < 4 { return "Escribe el asunto" }
        if d.destino == "PROYECTO" && d.proyectoId == nil { return "Elige el proyecto" }
        if d.destino == "SERVICIO" && d.servicioClienteId == nil { return "Elige el cliente de servicio" }
        if d.destino == "OPERATIVO" && d.clienteFinalId == nil { return "Elige el cliente final" }
        if d.cuerpo.trimmingCharacters(in: .whitespacesAndNewlines).count < 10 { return "Escribe el contenido" }
        return nil
    }

    /// Solo la liga de su destino viaja.
    static func limpio(_ d: DocumentoDatos) -> DocumentoDatos {
        var x = d
        if d.destino != "PROYECTO" { x.proyectoId = nil }
        if d.destino != "SERVICIO" { x.servicioClienteId = nil; x.servicioTicketId = nil }
        if d.destino != "OPERATIVO" { x.clienteFinalId = nil }
        return x
    }
}

enum DocumentosRepository {
    private struct Vacio: Encodable {}

    static func listar(estado: String?, buscar: String) async throws -> [DocumentoFila] {
        var q: [String: String] = [:]
        if let estado { q["estado"] = estado }
        let b = buscar.trimmingCharacters(in: .whitespacesAndNewlines)
        if !b.isEmpty { q["buscar"] = b }
        let data = try await ApiClient.shared.get("documentos", query: q)
        return try JSONDecoder().decode([DocumentoFila].self, from: data)
    }

    static func ficha(_ id: Int) async throws -> DocumentoFila {
        try JSONDecoder().decode(DocumentoFila.self, from: try await ApiClient.shared.get("documentos/\(id)"))
    }

    static func pdf(_ id: Int) async throws -> Data {
        try await ApiClient.shared.getBinary("documentos/\(id)/pdf")
    }

    static func crear(_ d: DocumentoDatos) async throws -> Int {
        try await CoreRepository.requireOnline()
        struct R: Decodable { let id: Int }
        let data = try await ApiClient.shared.postJSON("documentos", body: DocumentosRules.limpio(d))
        return try JSONDecoder().decode(R.self, from: data).id
    }

    static func emitir(_ id: Int) async throws {
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.postJSON("documentos/\(id)/emitir", body: Vacio())
    }

    static func eliminar(_ id: Int) async throws {
        try await CoreRepository.requireOnline()
        try await ApiClient.shared.delete("documentos/\(id)")
    }
}

// MARK: - Lista

struct DocumentosView: View {
    @State private var estado = CoreExtrasEstado<[DocumentoFila]>()
    @State private var filtro: String? = nil
    @State private var buscar = ""
    @State private var nuevo = false
    @State private var abierto: DocumentoFila?

    private let filtros: [(clave: String?, nombre: String)] = [(nil, "Todos"), ("BORRADOR", "Borradores"), ("EMITIDO", "Emitidos")]

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSegmented(options: filtros.map(\.nombre), selectedIndex: filtros.firstIndex { $0.clave == filtro } ?? 0) { i in
                    filtro = filtros[i].clave
                }
                NxSearchField(text: $buscar, placeholder: "Buscar por folio, asunto o destinatario")
                if let aviso = estado.avisoDesactualizado {
                    MoreAvisoDesactualizado(mensaje: aviso) { estado.avisoDesactualizado = nil }
                }
                if estado.mostrandoEsqueleto {
                    NxSkeletonList(itemCount: 5, itemHeight: 72)
                } else if let error = estado.error {
                    NxErrorBlock(message: error) { Task { await cargar() } }
                } else if let lista = estado.datos {
                    if lista.isEmpty {
                        NxEmptyState(
                            title: buscar.isEmpty ? "Sin documentos" : "Nada coincide",
                            subtitle: buscar.isEmpty ? "Cartas, oficios e informes salen aquí con su PDF." : "Prueba con otro folio o asunto.",
                            systemImage: "doc.richtext",
                            actionLabel: buscar.isEmpty ? "Nuevo documento" : nil,
                            accionPrimaria: true,
                            onAction: buscar.isEmpty ? { nuevo = true } : nil
                        )
                    } else {
                        VStack(spacing: 0) {
                            ForEach(Array(lista.enumerated()), id: \.element.id) { i, d in
                                if i > 0 { NxAgrupadaDivisor() }
                                Button { abierto = d } label: { fila(d) }
                                    .buttonStyle(.plain)
                            }
                        }
                        .nxCard(padding: 0)
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
        }
        .background(NxColors.surface)
        .nxAddButton("Nuevo documento") { nuevo = true }
        .task(id: "\(filtro ?? "")|\(buscar)") {
            if !buscar.isEmpty { try? await Task.sleep(nanoseconds: 350_000_000) }
            await cargar()
        }
        .refreshable { await cargar() }
        .navigationDestination(item: $abierto) { d in
            DocumentoDetalleView(id: d.id) { Task { await cargar() } }
        }
        .sheet(isPresented: $nuevo) {
            NuevoDocumentoSheet { id in
                nuevo = false
                Task {
                    await cargar()
                    if let d = estado.datos?.first(where: { $0.id == id }) { abierto = d }
                }
            }
        }
    }

    private func fila(_ d: DocumentoFila) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: d.emitido ? "doc.richtext.fill" : "doc.badge.ellipsis")
                .font(.system(size: 18, weight: .medium))
                .foregroundStyle(NxColors.fg)
                .frame(width: 36, height: 36)
                .background(NxColors.seleccion, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(d.titulo.isEmpty ? "Sin asunto" : d.titulo)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                Text([d.folio.nilSiVacio, DocumentosRules.nombreTipo(d.tipo), DocumentosRules.liga(d)].compactMap { $0 }.joined(separator: " · "))
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            NxStatusChip(text: d.emitido ? "Emitido" : "Borrador", tone: d.emitido ? .success : .neutral)
        }
        .padding(14)
        .contentShape(Rectangle())
    }

    private func cargar() async {
        estado.empezar()
        do {
            estado.exito(try await DocumentosRepository.listar(estado: filtro, buscar: buscar))
        } catch {
            estado.fallo(error.toUserMessage(fallback: "No se pudieron cargar los documentos"))
        }
    }
}

// MARK: - Detalle

private struct PdfAbierto: Identifiable, Hashable {
    let id = UUID()
    let titulo: String
    let data: Data
}

struct DocumentoDetalleView: View {
    let id: Int
    var onCambio: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @State private var estado = CoreExtrasEstado<DocumentoFila>()
    @State private var trabajando = false
    @State private var error: String?
    @State private var pdf: PdfAbierto?
    @State private var confirmarEmitir = false
    @State private var confirmarBorrar = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if estado.mostrandoEsqueleto {
                    NxSkeletonList(itemCount: 3, itemHeight: 80)
                } else if let e = estado.error {
                    NxErrorBlock(message: e) { Task { await cargar() } }
                } else if let d = estado.datos {
                    contenido(d)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
        }
        .background(NxColors.surface)
        .navigationTitle(estado.datos?.folio.nilSiVacio ?? "Documento")
        .navigationBarTitleDisplayMode(.inline)
        .task { await cargar() }
        .navigationDestination(item: $pdf) { p in
            PDFViewerScreen(title: p.titulo, data: p.data)
                .nxBrandNavBar(title: p.titulo, showsBell: false)
        }
        .confirmationDialog("¿Emitir el documento?", isPresented: $confirmarEmitir, titleVisibility: .visible) {
            Button("Emitir") { Task { await emitir() } }
        } message: {
            Text("Se le da folio y ya no se puede editar.")
        }
        .confirmationDialog("¿Borrar el borrador?", isPresented: $confirmarBorrar, titleVisibility: .visible) {
            Button("Borrar", role: .destructive) { Task { await borrar() } }
        }
    }

    @ViewBuilder
    private func contenido(_ d: DocumentoFila) -> some View {
        HStack {
            NxStatusChip(text: d.emitido ? "Emitido" : "Borrador", tone: d.emitido ? .success : .neutral)
            Text(DocumentosRules.nombreTipo(d.tipo)).font(NxV2Type.nota).foregroundStyle(NxColors.fg2)
        }
        Text(d.titulo).font(NxV2Type.titulo).foregroundStyle(NxColors.fg)
        NxAgrupada(titulo: "Datos") {
            filaDato("Para", d.destinatario?.nilSiVacio ?? "—")
            if let at = d.atencion?.nilSiVacio { NxAgrupadaDivisor(); filaDato("Atención", at) }
            NxAgrupadaDivisor()
            filaDato("De qué es", DocumentosRules.liga(d))
            if let autor = d.autor { NxAgrupadaDivisor(); filaDato("Lo hizo", autor) }
        }
        if let cuerpo = d.cuerpo?.nilSiVacio {
            NxAgrupada(titulo: "Contenido") {
                Text(cuerpo)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
            }
        }
        if let error { NxErrorBlock(message: error) }
        NxPrimaryButton("Ver PDF", systemImage: "doc.richtext", loading: trabajando, enabled: !trabajando) {
            Task { await abrirPdf(d) }
        }
        if !d.emitido {
            NxSecondaryButton("Emitir", systemImage: "checkmark.seal", fullWidth: true) { confirmarEmitir = true }
                .disabled(trabajando)
            Button("Borrar borrador", role: .destructive) { confirmarBorrar = true }
                .font(NxV2Type.secundarioFuerte)
                .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                .disabled(trabajando)
            Text("Para editar el contenido largo, ábrelo en la web.")
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
        }
    }

    private func filaDato(_ t: String, _ v: String) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(t).font(NxV2Type.secundario).foregroundStyle(NxColors.fg2)
            Spacer(minLength: 12)
            Text(v).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg).multilineTextAlignment(.trailing)
        }
        .padding(.horizontal, 16)
        .frame(minHeight: NxMetrics.minTap)
    }

    private func cargar() async {
        estado.empezar()
        do {
            estado.exito(try await DocumentosRepository.ficha(id))
        } catch {
            estado.fallo(error.toUserMessage(fallback: "No se pudo abrir el documento"))
        }
    }

    private func abrirPdf(_ d: DocumentoFila) async {
        trabajando = true
        error = nil
        defer { trabajando = false }
        do {
            let bytes = try await DocumentosRepository.pdf(id)
            guard !bytes.isEmpty, PDFDocument(data: bytes) != nil else {
                error = "El archivo que mandó el servidor no es un PDF."
                return
            }
            pdf = PdfAbierto(titulo: d.folio.nilSiVacio ?? "Documento \(id)", data: bytes)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir el PDF")
        }
    }

    private func emitir() async {
        trabajando = true
        error = nil
        defer { trabajando = false }
        do {
            try await DocumentosRepository.emitir(id)
            NxHaptics.exito()
            onCambio()
            await cargar()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo emitir")
        }
    }

    private func borrar() async {
        trabajando = true
        error = nil
        defer { trabajando = false }
        do {
            try await DocumentosRepository.eliminar(id)
            onCambio()
            dismiss()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo borrar")
        }
    }
}

// MARK: - Alta

struct NuevoDocumentoSheet: View {
    let onCreado: (Int) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var datos = DocumentoDatos()
    @State private var opciones = OpcionesDestino()
    @State private var guardando = false
    @State private var error: String?

    private var falta: String? { DocumentosRules.falta(datos) }

    var body: some View {
        NxSheet(
            title: "Nuevo documento",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !guardando,
            actionLoading: guardando,
            disabledReason: falta,
            size: .alta,
            onCancel: { dismiss() },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Picker("Tipo", selection: $datos.tipo) {
                    ForEach(DocumentosRules.tipos, id: \.clave) { Text($0.nombre).tag($0.clave) }
                }
                .pickerStyle(.menu)
                campo("Asunto", $datos.titulo, "Por ejemplo: Entrega de equipo instalado")
                campo("Para", $datos.destinatario, "Nombre o empresa")
                campo("Atención", $datos.atencion, "Opcional")
                VStack(alignment: .leading, spacing: 6) {
                    Text("De qué es").font(NxV2Type.secundarioFuerte).foregroundStyle(NxColors.fg)
                    Picker("De qué es", selection: $datos.destino) {
                        ForEach(DocumentosRules.destinos, id: \.clave) { Text($0.nombre).tag($0.clave) }
                    }
                    .pickerStyle(.segmented)
                    liga
                }
                VStack(alignment: .leading, spacing: 6) {
                    Text("Contenido").font(NxV2Type.secundarioFuerte).foregroundStyle(NxColors.fg)
                    TextEditor(text: $datos.cuerpo)
                        .frame(minHeight: 160)
                        .padding(8)
                        .scrollContentBackground(.hidden)
                        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
                        .accessibilityLabel("Contenido")
                }
                Text("Sale como borrador; lo emites desde su ficha.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                if let error { NxErrorBlock(message: error) }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .task { opciones = await CotizacionesRepository.shared.opcionesDestino() }
    }

    @ViewBuilder
    private var liga: some View {
        switch datos.destino {
        case "PROYECTO": selector("Proyecto", opciones.proyectos, $datos.proyectoId)
        case "SERVICIO": selector("Cliente de servicio", opciones.clientes, $datos.servicioClienteId)
        case "OPERATIVO": selector("Cliente final", opciones.clientesFinales, $datos.clienteFinalId)
        default:
            Text("No es de ningún cliente: queda como documento interno.")
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
        }
    }

    private func selector(_ titulo: String, _ lista: [OpcionDestino], _ sel: Binding<Int?>) -> some View {
        Picker(titulo, selection: sel) {
            Text("Elige…").tag(Int?.none)
            ForEach(lista) { Text($0.nombre).tag(Int?.some($0.id)) }
        }
        .pickerStyle(.menu)
    }

    private func campo(_ titulo: String, _ texto: Binding<String>, _ ayuda: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(titulo).font(NxV2Type.secundarioFuerte).foregroundStyle(NxColors.fg)
            TextField(ayuda, text: texto)
                .textFieldStyle(.plain)
                .padding(12)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
        }
    }

    private func guardar() async {
        guard falta == nil, !guardando else { return }
        guardando = true
        error = nil
        defer { guardando = false }
        do {
            let id = try await DocumentosRepository.crear(datos)
            NxHaptics.exito()
            onCreado(id)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo guardar el documento")
        }
    }
}
