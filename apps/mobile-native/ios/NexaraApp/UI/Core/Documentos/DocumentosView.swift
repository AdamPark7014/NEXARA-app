import PDFKit
import SwiftUI

// Documentos (reestructura 12.3; web `/erp/documentos`, `lib/documentos-api.ts`): cartas, oficios, informes y
// constancias con la portada de las cotizaciones. En el teléfono: la lista, la hoja para leer, su PDF, escribir o corregir
// un borrador, emitirlo y hacer otro igual. La API decide quién entra y qué puede hacer cada quien (`acceso`).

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
    var puesto: String?
    var proyectoId: Int?
    var clienteFinalId: Int?
    var servicioClienteId: Int?
    var servicioTicketId: Int?
    /// Solo en la ficha.
    var acceso: AccesoDocumento?

    private enum CodingKeys: String, CodingKey {
        case id, folio, tipo, titulo, destinatario, estado, destino, updatedAt, emitidoAt, proyecto, clienteFinal,
             servicio, autor, cuerpo, atencion, servicioClienteId, servicioTicketId, acceso
    }

    private struct Ref: Decodable {
        let id: Int?
        let puesto: String?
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
        let suProyecto = try? c.decodeIfPresent(Ref.self, forKey: .proyecto)
        proyecto = suProyecto?.title
        proyectoId = suProyecto?.id
        let suCliente = try? c.decodeIfPresent(Ref.self, forKey: .clienteFinal)
        clienteFinal = suCliente?.nombre
        clienteFinalId = suCliente?.id
        servicio = try? c.decodeIfPresent(String.self, forKey: .servicio)
        let suAutor = try? c.decodeIfPresent(Ref.self, forKey: .autor)
        autor = suAutor?.nombre
        puesto = suAutor?.puesto
        servicioClienteId = try? c.decodeIfPresent(Int.self, forKey: .servicioClienteId)
        servicioTicketId = try? c.decodeIfPresent(Int.self, forKey: .servicioTicketId)
        acceso = try? c.decodeIfPresent(AccesoDocumento.self, forKey: .acceso)
        cuerpo = try? c.decodeIfPresent(String.self, forKey: .cuerpo)
        atencion = try? c.decodeIfPresent(String.self, forKey: .atencion)
    }

    var emitido: Bool { estado == "EMITIDO" }
}

/// Lo que la API le deja hacer con este documento a quien lo abre: de aquí salen los botones.
struct AccesoDocumento: Decodable, Equatable, Hashable {
    var editar: Bool?
    var emitir: Bool?
    var eliminar: Bool?
    var corregir: Bool?
}

struct ResumenDocumentos: Decodable, Equatable {
    var todos: Int?
    var mios: Int?
    var destinos: [String: Int]?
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
        ("PROYECTO", "Proyecto"), ("SERVICIO", "Servicio"), ("OPERATIVO", "Cliente final"), ("INTERNO", "Interno"),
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

    /// Pestañas de la lista. «Míos» también trae lo que Nexi le dejó ahí a esta persona.
    enum Cuales: String, CaseIterable {
        case todos, mios
        case proyecto = "PROYECTO"
        case servicio = "SERVICIO"
        case operativo = "OPERATIVO"
        case interno = "INTERNO"

        var etiqueta: String {
            switch self {
            case .todos: return "Todos"
            case .mios: return "Míos"
            case .proyecto: return "Proyectos"
            case .servicio: return "Servicios"
            case .operativo: return "Clientes finales"
            case .interno: return "Internos"
            }
        }

        var destino: String? { self == .todos || self == .mios ? nil : rawValue }
    }

    static func conteo(_ c: Cuales, _ r: ResumenDocumentos?) -> Int? {
        switch c {
        case .todos: return r?.todos
        case .mios: return r?.mios
        default: return r?.destinos?[c.rawValue]
        }
    }

    /// «12 documentos»: la cuenta va en el encabezado de la lista, no en las pestañas. Sin dato no se inventa un cero.
    static func encabezado(_ c: Cuales, _ r: ResumenDocumentos?) -> String? {
        guard let n = conteo(c, r), n > 0 else { return nil }
        return n == 1 ? "1 documento" : "\(n) documentos"
    }

    /// Cuántos se piden de entrada; «Ver más antiguos» agrega `otros`.
    static let deUnJalon = 100
    static let otros = 200

    static let alEmitir = "Lleva la fecha de hoy y ya no se edita. Si después hay que cambiar algo, haces otro a partir de este."

    enum TipoBloque: String { case titulo, parrafo, vineta }

    struct Bloque: Equatable {
        let tipo: TipoBloque
        let texto: String
    }

    /// Cómo se lee lo escrito, igual que el PDF: «## » es apartado, «- » viñeta y lo demás, párrafos.
    static func bloques(_ cuerpo: String?) -> [Bloque] {
        var salida: [Bloque] = []
        var parrafo: [String] = []
        func cerrar() {
            if !parrafo.isEmpty {
                let palabras = parrafo.joined(separator: " ").split(whereSeparator: \.isWhitespace)
                salida.append(Bloque(tipo: .parrafo, texto: palabras.joined(separator: " ")))
            }
            parrafo = []
        }
        for crudo in (cuerpo ?? "").components(separatedBy: .newlines) {
            let linea = crudo.trimmingCharacters(in: .whitespaces)
            let gatos = linea.prefix { $0 == "#" }.count
            if linea.isEmpty {
                cerrar()
            } else if (1...3).contains(gatos), let texto = trasElSigno(linea, gatos) {
                cerrar()
                salida.append(Bloque(tipo: .titulo, texto: texto))
            } else if let signo = linea.first, "-•*".contains(signo), let texto = trasElSigno(linea, 1) {
                cerrar()
                salida.append(Bloque(tipo: .vineta, texto: texto))
            } else {
                parrafo.append(linea)
            }
        }
        cerrar()
        return salida
    }

    /// Lo que va después del signo; `nil` si no lleva espacio o no dice nada («-5 grados» no es viñeta).
    private static func trasElSigno(_ linea: String, _ largo: Int) -> String? {
        let resto = linea.dropFirst(largo)
        guard resto.first?.isWhitespace == true else { return nil }
        let texto = resto.trimmingCharacters(in: .whitespaces)
        return texto.isEmpty ? nil : texto
    }

    /// La ficha del servidor, lista para el editor (también para «Hacer otro igual»).
    static func desde(_ f: DocumentoFila) -> DocumentoDatos {
        DocumentoDatos(
            tipo: f.tipo, titulo: f.titulo, destinatario: f.destinatario ?? "", atencion: f.atencion ?? "", cuerpo: f.cuerpo ?? "",
            destino: f.destino, proyectoId: f.proyectoId, servicioClienteId: f.servicioClienteId,
            servicioTicketId: f.servicioTicketId, clienteFinalId: f.clienteFinalId
        )
    }

    /// Lo dice la API; con un servidor anterior, un borrador se puede y la API contesta si no.
    static func puedeEditar(_ f: DocumentoFila) -> Bool { f.acceso?.editar ?? !f.emitido }

    /// Lo que se puede hacer con él y por qué, en una frase.
    static func pista(_ f: DocumentoFila, fecha: String) -> String {
        if f.emitido { return "Lo emitió \(f.autor ?? "su autor") el \(fecha). Ya no se edita." }
        if puedeEditar(f) { return "Mientras es borrador se puede editar. Emitir le pone la fecha y lo cierra." }
        return "Es un borrador de \(f.autor ?? "otra persona"): solo quien lo hizo o Dirección lo cambia."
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

    private static func filtros(_ estado: String?, _ buscar: String) -> [String: String] {
        var q: [String: String] = [:]
        if let estado { q["estado"] = estado }
        let b = buscar.trimmingCharacters(in: .whitespacesAndNewlines)
        if !b.isEmpty { q["buscar"] = b }
        return q
    }

    /// Los contadores son un extra: si fallan, la lista se ve igual.
    static func resumen(estado: String?, buscar: String) async -> ResumenDocumentos? {
        guard let data = try? await ApiClient.shared.get("documentos/resumen", query: filtros(estado, buscar)) else { return nil }
        return try? JSONDecoder().decode(ResumenDocumentos.self, from: data)
    }

    static func listar(_ cuales: DocumentosRules.Cuales, estado: String?, buscar: String, limite: Int) async throws -> [DocumentoFila] {
        var q = filtros(estado, buscar)
        q["limite"] = String(limite)
        if cuales == .mios { q["mios"] = "1" }
        if let destino = cuales.destino { q["destino"] = destino }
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

    static func guardar(_ id: Int, _ d: DocumentoDatos) async throws {
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.patchJSON("documentos/\(id)", body: DocumentosRules.limpio(d))
    }

    /// El PDF tal como saldría, sin guardar.
    static func vistaPrevia(_ d: DocumentoDatos) async throws -> Data {
        try await CoreRepository.requireOnline()
        return try await ApiClient.shared.postJSON("documentos/vista-previa", body: DocumentosRules.limpio(d))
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
    @State private var cuales = DocumentosRules.Cuales.todos
    @State private var limite = DocumentosRules.deUnJalon
    @State private var resumen: ResumenDocumentos?
    @State private var buscar = ""
    @State private var nuevo = false
    @State private var abierto: DocumentoFila?

    private var pastillasDeQuien: [PastillaDeConsulta] {
        DocumentosRules.Cuales.allCases.map { c in
            PastillaDeConsulta(etiqueta: c.etiqueta, seleccionada: c == cuales) {
                cuales = c
                limite = DocumentosRules.deUnJalon
            }
        }
    }

    private var pastillasDeEstado: [PastillaDeConsulta] {
        [("BORRADOR", "Borradores"), ("EMITIDO", "Emitidos")].map { clave, nombre in
            PastillaDeConsulta(etiqueta: nombre, seleccionada: filtro == clave) { filtro = filtro == clave ? nil : clave }
        }
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // Una sola fila, igual que en Android: de quién son y su estado (tocar el elegido lo quita); la búsqueda, en la lupa.
                NxEncabezadoDeModulo(
                    pastillas: pastillasDeQuien + pastillasDeEstado,
                    consulta: $buscar,
                    placeholder: "Buscar por folio, asunto o destinatario"
                )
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
                            title: hayFiltro ? "Nada con estos filtros" : "Sin documentos",
                            subtitle: hayFiltro ? "Prueba con otro filtro o búsqueda." : "Una carta, un oficio o un informe sale con la misma portada que las cotizaciones.",
                            systemImage: "doc.richtext",
                            actionLabel: hayFiltro ? nil : "Nuevo documento",
                            onAction: hayFiltro ? nil : { nuevo = true }
                        )
                    } else {
                        if let titulo = DocumentosRules.encabezado(cuales, resumen) {
                            NxSectionHeader(title: titulo)
                        }
                        VStack(spacing: 0) {
                            ForEach(Array(lista.enumerated()), id: \.element.id) { i, d in
                                if i > 0 { NxAgrupadaDivisor() }
                                Button { abierto = d } label: { fila(d) }
                                    .buttonStyle(.plain)
                                    .nxRenglonAbierto(d.id)
                            }
                        }
                        .nxCard(padding: 0)
                        if lista.count >= limite {
                            NxSecondaryButton("Ver más antiguos", fullWidth: true) { limite += DocumentosRules.otros }
                        }
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
        }
        .background(NxFondoProfundo().ignoresSafeArea())
        .nxAddButton("Nuevo documento") { nuevo = true }
        .task(id: "\(cuales.rawValue)|\(filtro ?? "")|\(buscar)|\(limite)") {
            if !buscar.isEmpty { try? await Task.sleep(nanoseconds: 350_000_000) }
            await cargar()
        }
        .nxRecargable { await cargar() }
        .nxAbrirPrimero(estado.datos?.first?.id) { _ in abierto = estado.datos?.first }
        .nxDetalle(
            item: $abierto, id: { $0.id }, activo: estado.datos?.isEmpty != true,
            vacio: "Elige un documento", "Aquí lo lees sin perder la lista."
        ) { d in
            DocumentoDetalleView(id: d.id) { Task { await cargar() } }
                .id(d.id)
        }
        .sheet(isPresented: $nuevo) {
            EditorDocumentoSheet { id in
                nuevo = false
                Task {
                    await cargar()
                    if let d = estado.datos?.first(where: { $0.id == id }) { abierto = d }
                }
            }
        }
    }

    private var hayFiltro: Bool {
        cuales != .todos || filtro != nil || !buscar.trimmingCharacters(in: .whitespaces).isEmpty
    }

    private func fila(_ d: DocumentoFila) -> some View {
        HStack(alignment: .top, spacing: 12) {
            NxIconoTintado(clave: "documentos")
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
        let cuantos = Task { await DocumentosRepository.resumen(estado: filtro, buscar: buscar) }
        do {
            estado.exito(try await DocumentosRepository.listar(cuales, estado: filtro, buscar: buscar, limite: limite))
        } catch {
            estado.fallo(error.toUserMessage(fallback: "No se pudieron cargar los documentos"))
        }
        if let cuantos = await cuantos.value { resumen = cuantos }
    }
}

// MARK: - Detalle

struct PdfAbierto: Identifiable, Hashable {
    let id = UUID()
    let titulo: String
    let data: Data
}

struct DocumentoDetalleView: View {
    var onCambio: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @State private var id: Int
    @State private var escribiendo: Escribiendo?
    @State private var estado = CoreExtrasEstado<DocumentoFila>()
    @State private var trabajando = false
    @State private var error: String?
    @State private var pdf: PdfAbierto?
    @State private var confirmarEmitir = false
    @State private var confirmarBorrar = false

    init(id: Int, onCambio: @escaping () -> Void = {}) {
        _id = State(initialValue: id)
        self.onCambio = onCambio
    }

    /// Editar este borrador o hacer otro a partir de él.
    private struct Escribiendo: Identifiable {
        let documento: DocumentoFila
        let otroIgual: Bool
        var id: String { "\(documento.id)-\(otroIgual)" }
    }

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
        .background(NxFondoProfundo().ignoresSafeArea())
        .navigationTitle(estado.datos?.folio.nilSiVacio ?? "Documento")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: id) { await cargar() }
        .sheet(item: $escribiendo) { e in
            EditorDocumentoSheet(de: e.documento, otroIgual: e.otroIgual) { guardado in
                escribiendo = nil
                onCambio()
                if guardado == id { Task { await cargar() } } else { id = guardado }
            }
        }
        .navigationDestination(item: $pdf) { p in
            PDFViewerScreen(title: p.titulo, data: p.data)
                .nxBrandNavBar(title: p.titulo, showsBell: false)
        }
        .confirmationDialog("¿Emitir el documento?", isPresented: $confirmarEmitir, titleVisibility: .visible) {
            Button("Emitir") { Task { await emitir() } }
        } message: {
            Text(DocumentosRules.alEmitir)
        }
        .confirmationDialog("¿Borrar el borrador?", isPresented: $confirmarBorrar, titleVisibility: .visible) {
            Button("Borrar", role: .destructive) { Task { await borrar() } }
        } message: {
            Text("Se quita de la lista de todos.")
        }
    }

    @ViewBuilder
    private func contenido(_ d: DocumentoFila) -> some View {
        let editable = DocumentosRules.puedeEditar(d)
        let emite = d.acceso?.emitir ?? editable
        HojaDocumento(d: d)
        if let id = d.proyectoId, NxFicha.proyecto(id).seAbre {
            NxAbreFicha(ficha: .proyecto(id)) { abre in
                NxAgrupada { NxFila(titulo: "Ver el proyecto", subtitulo: d.proyecto, chevron: abre) }
            }
        }
        Text(DocumentosRules.pista(d, fecha: HojaDocumento.fecha(d)))
            .font(NxV2Type.nota)
            .foregroundStyle(NxColors.fg2)
            .fixedSize(horizontal: false, vertical: true)
        if let error { NxErrorBlock(message: error) }
        if emite {
            NxPrimaryButton("Emitir", systemImage: "checkmark.seal", loading: trabajando, enabled: !trabajando) { confirmarEmitir = true }
        } else {
            NxPrimaryButton("Ver PDF", systemImage: "doc.richtext", loading: trabajando, enabled: !trabajando) { Task { await abrirPdf(d) } }
        }
        HStack(spacing: NxSpacing.s) {
            if editable {
                NxSecondaryButton("Editar", enabled: !trabajando, fullWidth: true) { escribiendo = Escribiendo(documento: d, otroIgual: false) }
            }
            if emite {
                NxSecondaryButton("PDF", enabled: !trabajando, fullWidth: true) { Task { await abrirPdf(d) } }
            }
            NxSecondaryButton("Otro igual", enabled: !trabajando, fullWidth: true) { escribiendo = Escribiendo(documento: d, otroIgual: true) }
        }
        NxAgrupada(titulo: "Datos") {
            filaDato("Tipo", DocumentosRules.nombreTipo(d.tipo))
            NxAgrupadaDivisor()
            filaDato("De qué es", DocumentosRules.liga(d))
        }
        if d.acceso?.corregir == true {
            CorregirBoton(modulo: .documento, registro: String(d.id), version: d.estado) {
                onCambio()
                Task { await cargar() }
            }
        }
        if d.acceso?.eliminar ?? editable {
            Button("Borrar el borrador", role: .destructive) { confirmarBorrar = true }
                .font(NxV2Type.secundarioFuerte)
                .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                .disabled(trabajando)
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
