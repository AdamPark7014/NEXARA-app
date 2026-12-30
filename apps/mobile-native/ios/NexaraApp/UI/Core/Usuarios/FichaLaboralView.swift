import SwiftUI

// Expediente laboral de una persona (24-12-2026): `/erp/hr/:id` en el iPhone. Android `FichaLaboral.kt`.

private func fecha(_ iso: String?) -> String? { iso?.nilSiVacio.map { NxFormat.fechaLegible(String($0.prefix(10))) } }

/// Sus datos, el sueldo, sus documentos y su historia. Lo abren RH y dirección desde la ficha de la cuenta.
struct HojaExpediente: View {
    let userId: Int
    let nombre: String
    /// Desde Nómina, «Capturar sueldo»: en cuanto carga se abre la captura del sueldo, sin buscarla.
    var capturarSueldo = false
    @State private var yaSeOfrecio = false

    private enum Abierta: Identifiable {
        case datos, cambio, contrato, nuevo
        case documento(DocumentoLaboral)

        var id: String {
            switch self {
            case .datos: return "datos"
            case .cambio: return "cambio"
            case .contrato: return "contrato"
            case .nuevo: return "nuevo"
            case .documento(let d): return "documento-\(d.id)"
            }
        }
    }

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var ficha: FichaLaboral?
    @State private var error: String?
    @State private var aviso: String?
    @State private var abierta: Abierta?
    @State private var porCancelar: CambioLaboral?
    @State private var cancelando = false

    private var edita: Bool { ficha?.permisosVista?.puedeEditar == true }

    var body: some View {
        NxSheet(title: "Expediente", cancelLabel: "Cerrar", size: .alta, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: 16) {
                Text(nombre).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                if let error { NxErrorBlock(message: error, onRetry: { Task { await cargar() } }) }
                ErrorEnHoja(texto: envio.error)
                if let aviso { Text(aviso).font(NxType.bodySmall).foregroundStyle(NxColors.muted) }
                if let ficha {
                    contenido(ficha)
                } else if error == nil {
                    NxSkeletonList(itemCount: 6, itemHeight: 56)
                }
            }
        }
        .task { if ficha == nil { await cargar() } }
        .sheet(item: $abierta) { hoja in
            switch hoja {
            case .datos: HojaDatosPersonales(userId: userId, sensibles: ficha?.sensibles, onHecho: listo)
            case .cambio: HojaCambioLaboral(userId: userId, onHecho: listo)
            case .contrato: HojaContrato(userId: userId, laborales: ficha?.laborales, onHecho: listo)
            case .nuevo: HojaDocumentoNuevo(userId: userId, onHecho: listo)
            case .documento(let d): HojaDocumentoAbierto(documento: d, edita: edita, onHecho: listo)
            }
        }
        .confirmationDialog("¿Cancelar este cambio?", isPresented: $cancelando, titleVisibility: .visible, presenting: porCancelar) { c in
            Button("Cancelar el cambio", role: .destructive) {
                envio.enviar("No se pudo cancelar el cambio") {
                    try await PersonalRepository.cancelarCambio(c.id)
                    listo("Cambio cancelado.")
                }
            }
            Button("Volver", role: .cancel) {}
        } message: { c in
            Text("\(FichaLaboralRules.resumen(c.tipo, c.payload)). Dirección ya no lo verá y puedes capturarlo de nuevo.")
        }
    }

    @ViewBuilder
    private func contenido(_ f: FichaLaboral) -> some View {
        renglones(titulo: "Datos laborales", pie: nil, laborales(f.laborales))
        if edita { boton("Editar contrato e ingreso") { abierta = .contrato } }
        if f.permisosVista?.sensibles == true {
            renglones(titulo: "Datos personales", pie: "Solo los ven Recursos Humanos y dirección.", FichaLaboralRules.renglones(f.sensibles))
        }
        pendientes(f.solicitudesPendientes ?? [])
        if edita {
            boton("Editar datos personales") { abierta = .datos }
            boton("Cambiar sueldo, puesto o jefe") { abierta = .cambio }
        }
        documentos(f.documentos ?? [])
        if edita { boton("Agregar documento") { abierta = .nuevo } }
        historia(f.timeline ?? [])
    }

    private func laborales(_ l: DatosLaborales?) -> [(etiqueta: String, valor: String)] {
        let filas: [(String, String?)] = [
            ("Puesto", l?.puesto),
            ("Área", l?.area),
            ("Jefe directo", l?.manager?.nombre),
            ("Contrato", l?.tipoContrato),
            ("Situación", l?.estadoRRHH),
            ("Ingreso", fecha(l?.fechaIngreso)),
            ("Fin de contrato", fecha(l?.contratoVenceAt)),
        ]
        return filas.map { (etiqueta: $0.0, valor: $0.1?.nilSiVacio ?? "Sin registrar") }
    }

    private func renglones(titulo: String, pie: String?, _ filas: [(etiqueta: String, valor: String)]) -> some View {
        NxAgrupada(titulo: titulo, pie: pie) {
            ForEach(Array(filas.enumerated()), id: \.offset) { i, fila in
                if i > 0 { NxAgrupadaDivisor() }
                NxFila(titulo: fila.valor, subtitulo: fila.etiqueta)
            }
        }
    }

    @ViewBuilder
    private func pendientes(_ lista: [CambioLaboral]) -> some View {
        if !lista.isEmpty {
            NxAgrupada(titulo: "Espera a dirección") {
                ForEach(Array(lista.enumerated()), id: \.element.id) { i, c in
                    let suyo = edita && FichaLaboralRules.cambiosPosibles.contains { $0.clave == c.tipo }
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: FichaLaboralRules.resumen(c.tipo, c.payload),
                        subtitulo: suyo ? "Toca para cancelarlo" : nil,
                        onClick: suyo ? { pedirCancelar(c) } : nil,
                        trailing: { NxStatusChip(text: "Pendiente", tone: .warning) }
                    )
                }
            }
        }
    }

    private func documentos(_ lista: [DocumentoLaboral]) -> some View {
        NxAgrupada(titulo: "Documentos") {
            if lista.isEmpty { NxFila(titulo: "Sin documentos") }
            ForEach(Array(lista.enumerated()), id: \.element.id) { i, d in
                if i > 0 { NxAgrupadaDivisor() }
                NxFila(
                    titulo: FichaLaboralRules.documento(d.tipo),
                    subtitulo: fecha(d.expiresAt).map { "Vence el \($0)" },
                    chevron: true,
                    onClick: { abierta = .documento(d) }
                )
            }
        }
    }

    @ViewBuilder
    private func historia(_ lista: [EventoLaboral]) -> some View {
        if !lista.isEmpty {
            NxAgrupada(titulo: "Historia") {
                ForEach(Array(lista.enumerated()), id: \.element.id) { i, e in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: FichaLaboralRules.evento(e.tipo, e.detalle),
                        subtitulo: [fecha(e.createdAt), e.actor?.nombre].compactMap { $0 }.joined(separator: " · ")
                    )
                }
            }
        }
    }

    private func boton(_ texto: String, _ accion: @escaping () -> Void) -> some View {
        NxSecondaryButton(texto, enabled: !envio.ocupado, fullWidth: true, tint: NxColors.brandText, action: accion)
    }

    private func pedirCancelar(_ c: CambioLaboral) {
        porCancelar = c
        cancelando = true
    }

    private func listo(_ texto: String) {
        abierta = nil
        aviso = texto
        Task { await cargar() }
    }

    private func cargar() async {
        error = nil
        do { ficha = try await PersonalRepository.ficha(userId) } catch { self.error = error.toUserMessage(fallback: "No se pudo cargar el expediente") }
        if capturarSueldo, !yaSeOfrecio, edita {
            yaSeOfrecio = true
            abierta = .cambio
        }
    }
}

private struct HojaDatosPersonales: View {
    let userId: Int
    let onHecho: (String) -> Void
    private let antes: [String: String]

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var datos: [String: String]

    init(userId: Int, sensibles: [String: JSONValue]?, onHecho: @escaping (String) -> Void) {
        self.userId = userId
        self.onHecho = onHecho
        let iniciales = FichaLaboralRules.iniciales(sensibles)
        antes = iniciales
        _datos = State(initialValue: iniciales)
    }

    private var cambios: [String: String] { FichaLaboralRules.cambios(antes: antes, ahora: datos) }

    var body: some View {
        NxSheet(
            title: "Datos personales",
            actionLabel: "Guardar",
            actionEnabled: !cambios.isEmpty,
            actionLoading: envio.ocupado,
            disabledReason: cambios.isEmpty ? "Cambia algún dato" : nil,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                ForEach(FichaLaboralRules.datos) { campo($0) }
                Text("La CLABE lleva 18 dígitos y el banco se detecta solo.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
        }
    }

    @ViewBuilder
    private func campo(_ c: FichaLaboralRules.Campo) -> some View {
        if c.teclado == .fecha {
            NxFechaCampo(label: c.etiqueta, value: valor(c.clave), hasta: Date())
        } else {
            CampoDelineado(etiqueta: c.etiqueta, texto: valor(c.clave), teclado: teclado(c.teclado), mayusculas: c.mayusculas, maxLargo: c.largo)
        }
    }

    private func valor(_ clave: String) -> Binding<String> {
        Binding(get: { datos[clave] ?? "" }, set: { datos[clave] = $0 })
    }

    private func teclado(_ t: FichaLaboralRules.Teclado) -> UIKeyboardType {
        switch t {
        case .numero: return .numberPad
        case .telefono: return .phonePad
        case .correo: return .emailAddress
        case .texto, .fecha: return .default
        }
    }

    private func guardar() {
        let mandar = cambios
        envio.enviar("No se pudieron guardar los datos") {
            try await PersonalRepository.guardarDatos(userId, mandar)
            onHecho("Datos guardados.")
        }
    }
}

/// Dirección aprueba el sueldo, el puesto y el jefe; si lo captura dirección, se aplica al momento.
private struct HojaCambioLaboral: View {
    let userId: Int
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var tipo = FichaLaboralRules.sueldo
    @State private var valor = ""
    @State private var comentario = ""
    @State private var jefe: EmpleadoRef?

    private var mandar: String { tipo == FichaLaboralRules.jefe ? jefe.map { String($0.id) } ?? "" : valor }

    private var falta: String? {
        if tipo == FichaLaboralRules.jefe, jefe?.id == userId { return "Nadie puede ser su propio jefe" }
        return FichaLaboralRules.faltaCambio(tipo, mandar)
    }

    var body: some View {
        NxSheet(
            title: "Cambiar sueldo, puesto o jefe",
            actionLabel: "Enviar",
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: enviar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Text("Dirección lo aprueba. Mientras tanto sigue lo que ya tenía.").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                ErrorEnHoja(texto: envio.error)
                ElegirEnMenu(etiqueta: "Qué cambia", valor: PersonalRules.etiqueta(FichaLaboralRules.cambiosPosibles, tipo), vacio: "Elige") {
                    ForEach(FichaLaboralRules.cambiosPosibles, id: \.clave) { c in
                        Button(c.nombre) {
                            tipo = c.clave
                            valor = ""
                        }
                    }
                }
                if tipo == FichaLaboralRules.jefe {
                    ElegirEmpleado(persona: $jefe)
                } else if tipo == FichaLaboralRules.puesto {
                    CampoDelineado(etiqueta: "Puesto nuevo", texto: $valor)
                } else {
                    CampoDelineado(etiqueta: "Sueldo semanal nuevo", texto: $valor, teclado: .decimalPad)
                }
                CampoDelineado(etiqueta: "Comentario (opcional)", texto: $comentario, multilinea: true, minLineas: 2)
            }
        }
    }

    private func enviar() {
        let cuerpo = CambioLaboralBody(
            userId: userId,
            tipo: tipo,
            valor: FichaLaboralRules.valorDeCambio(tipo, mandar),
            comentario: comentario.trimmingCharacters(in: .whitespacesAndNewlines).nilSiVacio
        )
        envio.enviar("No se pudo enviar el cambio") {
            let r = try await PersonalRepository.pedirCambio(cuerpo)
            onHecho(r.estado == "APROBADA" ? "Cambio aplicado." : "Enviado a dirección.")
        }
    }
}

private struct HojaContrato: View {
    let userId: Int
    let onHecho: (String) -> Void
    private let finAntes: String

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var contrato: String
    @State private var situacion: String
    @State private var ingreso: String
    @State private var fin: String

    init(userId: Int, laborales: DatosLaborales?, onHecho: @escaping (String) -> Void) {
        self.userId = userId
        self.onHecho = onHecho
        let vence = String((laborales?.contratoVenceAt ?? "").prefix(10))
        finAntes = vence
        _contrato = State(initialValue: laborales?.tipoContrato?.nilSiVacio ?? FichaLaboralRules.contratos[0])
        _situacion = State(initialValue: laborales?.estadoRRHH?.nilSiVacio ?? FichaLaboralRules.situaciones[0])
        _ingreso = State(initialValue: String((laborales?.fechaIngreso ?? "").prefix(10)))
        _fin = State(initialValue: vence)
    }

    var body: some View {
        NxSheet(
            title: "Contrato e ingreso",
            actionLabel: "Guardar",
            actionLoading: envio.ocupado,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                elegir("Contrato", FichaLaboralRules.contratos, $contrato)
                elegir("Situación", FichaLaboralRules.situaciones, $situacion)
                NxFechaCampo(label: "Fecha de ingreso", value: $ingreso)
                NxFechaCampo(label: "Fin de contrato", value: $fin)
                Text("Deja vacío el fin de contrato si es por tiempo indeterminado.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
        }
    }

    private func elegir(_ etiqueta: String, _ opciones: [String], _ elegida: Binding<String>) -> some View {
        ElegirEnMenu(etiqueta: etiqueta, valor: elegida.wrappedValue, vacio: "Elige") {
            ForEach(opciones, id: \.self) { o in Button(o) { elegida.wrappedValue = o } }
        }
    }

    private func guardar() {
        let cuerpo = ContratoBody(tipoContrato: contrato, estadoRRHH: situacion, fechaIngreso: ingreso.nilSiVacio)
        envio.enviar("No se pudo guardar") {
            try await PersonalRepository.guardarContrato(userId, cuerpo)
            if fin != finAntes { try await PersonalRepository.guardarFinDeContrato(userId, fin) }
            onHecho("Datos guardados.")
        }
    }
}

private struct HojaDocumentoNuevo: View {
    let userId: Int
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var tipo = "INE"
    @State private var vence = ""
    @State private var archivo: ComprobanteAdjunto?

    private var falta: String? { archivo == nil ? "Agrega la foto o el PDF" : nil }

    var body: some View {
        NxSheet(
            title: "Agregar documento",
            actionLabel: "Guardar",
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                ElegirEnMenu(etiqueta: "Documento", valor: FichaLaboralRules.documento(tipo), vacio: "Elige") {
                    ForEach(FichaLaboralRules.documentos, id: \.clave) { d in Button(d.nombre) { tipo = d.clave } }
                }
                CampoDeArchivo(titulo: "Foto o PDF", pista: "Encuadra el documento completo y que se lea.", archivo: $archivo, habilitado: !envio.ocupado)
                NxFechaCampo(label: "Vence (opcional)", value: $vence)
            }
        }
    }

    private func guardar() {
        guard let archivo else { return }
        envio.enviar("No se pudo guardar el documento") {
            let url = try await PersonalRepository.subir(archivo, firmado: false)
            try await PersonalRepository.agregarDocumento(DocumentoLaboralBody(userId: userId, tipo: tipo, archivoUrl: url, expiresAt: vence.nilSiVacio))
            onHecho("Documento guardado.")
        }
    }
}

private struct HojaDocumentoAbierto: View {
    let documento: DocumentoLaboral
    let edita: Bool
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var viendo = false
    @State private var quitar = false

    private var nombre: String { FichaLaboralRules.documento(documento.tipo) }

    var body: some View {
        NxSheet(
            title: nombre,
            cancelLabel: "Cerrar",
            actionLoading: envio.ocupado,
            destructiveLabel: edita ? "Quitar" : nil,
            onDestructive: { quitar = true },
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                if let vence = fecha(documento.expiresAt) {
                    Text("Vence el \(vence)").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                }
                if let url = documento.archivoUrl?.nilSiVacio {
                    MiniaturaDeComprobante(url: url, descripcion: nombre) { viendo = true }
                } else {
                    Text("Archivo no disponible").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                }
            }
        }
        .sheet(isPresented: $viendo) { VisorDeComprobantes(archivos: [documento.archivoUrl ?? ""], titulo: nombre) }
        .confirmationDialog("¿Quitar \(nombre)?", isPresented: $quitar, titleVisibility: .visible) {
            Button("Quitar", role: .destructive) {
                envio.enviar("No se pudo quitar el documento") {
                    try await PersonalRepository.quitarDocumento(documento.id)
                    onHecho("Documento quitado.")
                }
            }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Sale del expediente. Queda anotado quién lo quitó.")
        }
    }
}
