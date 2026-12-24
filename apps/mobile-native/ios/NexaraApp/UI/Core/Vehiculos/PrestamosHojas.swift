import PhotosUI
import SwiftUI

/// Las hojas de un préstamo de vehículo. Espejo: `PrestamosHojas.kt`.

/// Una fecha con hora en una fila, en 24 horas (el locale `es_ES` las da así).
private struct FilaFechaHora: View {
    let titulo: String
    @Binding var valor: Date
    let habilitado: Bool

    var body: some View {
        DatePicker(titulo, selection: $valor)
            .font(NxType.bodyMedium)
            .tint(NxColors.brand)
            .environment(\.locale, Locale(identifier: "es_ES"))
            .padding(.horizontal, NxSpacing.screenH)
            .frame(minHeight: 52)
            .disabled(!habilitado)
    }
}

private struct AvisoEnHoja: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.warningText)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Para qué es la unidad, con lo que se elige de proyectos y clientes. Lo usan pedir y prestar.
private struct ParaQue {
    var destino: DestinoGasto? = .proyecto
    var eleccion: OpcionDestino?

    var elegido: DestinoElegido? {
        DestinoGastoRules.elegido(
            destino,
            proyectoId: destino == .proyecto ? eleccion?.id : nil,
            clienteId: destino == .servicio ? eleccion?.id : nil,
            foraneo: false
        )
    }

    var falta: String? {
        guard elegido == nil else { return nil }
        return destino == .servicio ? "Elige el cliente de servicio." : "Elige el proyecto."
    }
}

private struct SeccionParaQue: View {
    @Binding var para: ParaQue
    let opciones: OpcionesDestino?
    let habilitado: Bool

    var body: some View {
        SeccionDestinoGasto(
            destino: $para.destino,
            eleccion: $para.eleccion,
            foraneo: .constant(false),
            opciones: opciones,
            habilitado: habilitado,
            conForaneo: false,
            titulo: "¿Para qué es?"
        )
    }
}

// MARK: - Pedir

/// Pedir un vehículo: cuál, para qué y cuándo. Se puede apartar para mañana uno que hoy anda afuera, y la actividad es opcional: quien no
/// tiene actividades (ventas, diseño, administración) también pide.
struct HojaPedirVehiculo: View {
    typealias Reglas = PrestamosReglas

    let flotilla: [VehiculoPedible]
    let actividades: [MyActivityItem]
    let onListo: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var vehiculoId: Int?
    @State private var para = ParaQue()
    @State private var opciones: OpcionesDestino?
    @State private var sale = PrestamosReglas.salidaSugerida(ahora: NxClock.now)
    @State private var regresa = PrestamosReglas.regresoSugerido(ahora: NxClock.now)
    @State private var actividad: Int?
    @State private var nota = ""
    @State private var enviando = false
    @State private var error: String?

    /// `inicial`: la unidad que ya se eligió en la lista.
    init(flotilla: [VehiculoPedible], actividades: [MyActivityItem], inicial: Int?, onListo: @escaping () -> Void) {
        self.flotilla = PrestamosReglas.ordenar(flotilla)
        self.actividades = actividades
        self.onListo = onListo
        _vehiculoId = State(initialValue: inicial)
    }

    private var vehiculo: VehiculoPedible? { flotilla.first { $0.id == vehiculoId } }

    private var falta: String? {
        if flotilla.isEmpty { return "Aún no hay vehículos dados de alta." }
        if vehiculo == nil { return "Elige el vehículo." }
        return para.falta ?? Reglas.fallaDePeriodo(sale: sale, regresa: regresa, ahora: NxClock.now)
    }

    var body: some View {
        NxSheet(
            title: "Pedir vehículo",
            actionLabel: "Enviar solicitud",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: enviar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: error)
                ElegirEnMenu(
                    etiqueta: "Vehículo", valor: vehiculo.map { Reglas.opcion($0, ahora: NxClock.now) }, vacio: "Elige el vehículo"
                ) {
                    ForEach(flotilla) { v in Button(Reglas.opcion(v, ahora: NxClock.now)) { vehiculoId = v.id } }
                }
                SeccionParaQue(para: $para, opciones: opciones, habilitado: !enviando)
                NxFormGroup(header: "¿Cuándo?") {
                    FilaFechaHora(titulo: "Sale", valor: $sale, habilitado: !enviando)
                    NxInsetDivider()
                    FilaFechaHora(titulo: "Regresa", valor: $regresa, habilitado: !enviando)
                }
                if let aviso = Reglas.aviso(vehiculo, sale: sale, ahora: NxClock.now) { AvisoEnHoja(texto: aviso) }
                if !actividades.isEmpty {
                    ElegirEnMenu(
                        etiqueta: "Actividad (opcional)",
                        valor: actividades.first { $0.id == actividad }.map(Self.nombre),
                        vacio: "Sin actividad"
                    ) {
                        if actividad != nil { Button("Sin actividad") { actividad = nil } }
                        ForEach(actividades) { a in Button(Self.nombre(a)) { actividad = a.id } }
                    }
                    if actividad != nil { NotaDeVentas(texto: "El kilometraje se carga a ese trabajo.") }
                }
                CampoDelineado(etiqueta: "Nota (opcional)", texto: $nota, habilitado: !enviando, maxLargo: Reglas.maxNota)
            }
        }
        .task { opciones = await ViaticosRepository.shared.opcionesDestino() }
    }

    private static func nombre(_ a: MyActivityItem) -> String {
        let texto = [a.titulo, a.anNumber].compactMap { $0?.nilSiVacio }.joined(separator: " · ")
        return texto.isEmpty ? "Actividad \(a.id)" : texto
    }

    private func enviar() {
        guard !enviando, falta == nil, let vehiculo, let destino = para.elegido else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await VehiculosRepository.shared.solicitar(
                    destino: destino,
                    vehicleId: vehiculo.id,
                    motivoUso: nota,
                    fechaInicioSolicitada: sale,
                    fechaFinSolicitada: regresa,
                    actividadId: actividad
                )
                onListo()
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo enviar la solicitud")
            }
            enviando = false
        }
    }
}

// MARK: - Más tiempo

/// Mover el regreso. Quien lo trae (`gestiona` = false) lo pide y espera respuesta; quien gestiona lo extiende aquí mismo. Si otra persona
/// ya la apartó, el servidor contesta con quién y se decide a propósito.
struct HojaMasTiempo: View {
    typealias Reglas = PrestamosReglas

    let prestamoId: Int
    let nombre: String
    let hasta: String?
    let gestiona: Bool
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    private let atajos: [(texto: String, valor: Date)]
    @State private var nueva: Date
    @State private var nota = ""
    /// Lo que contestó el servidor cuando otra persona ya la tiene apartada.
    @State private var choque: String?
    @State private var enviando = false
    @State private var error: String?

    /// `pedido`: lo que ya pidió quien lo trae, para partir de ahí.
    init(prestamoId: Int, nombre: String, hasta: String?, pedido: String?, gestiona: Bool, onListo: @escaping (String) -> Void) {
        self.prestamoId = prestamoId
        self.nombre = nombre
        self.hasta = hasta
        self.gestiona = gestiona
        self.onListo = onListo
        let opciones = PrestamosReglas.atajos(hasta: hasta, ahora: NxClock.now)
        atajos = opciones
        _nueva = State(initialValue: PrestamosReglas.instante(pedido) ?? opciones.first?.valor ?? NxClock.now)
    }

    private var falla: String? { Reglas.fallaDeExtension(nueva, hasta: hasta, ahora: NxClock.now) }

    private var accion: String {
        if choque != nil { return "Extender de todos modos" }
        return gestiona ? "Extender" : "Pedir"
    }

    private var regresoDeHoy: String {
        Reglas.instante(hasta).map { Reglas.momento($0, ahora: NxClock.now) } ?? "sin fecha acordada"
    }

    var body: some View {
        NxSheet(
            title: gestiona ? "Extender préstamo" : "Pedir más tiempo",
            actionLabel: accion,
            actionEnabled: falla == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falla,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text("\(nombre) se devuelve \(regresoDeHoy)")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                ErrorEnHoja(texto: choque ?? error)
                OpcionesEnChips(opciones: atajos.map { (valor: $0.valor, texto: $0.texto) }, elegida: nueva, onElegir: { nueva = $0 })
                NxFormGroup {
                    FilaFechaHora(titulo: "Nuevo regreso", valor: $nueva, habilitado: !enviando)
                }
                CampoDelineado(
                    etiqueta: gestiona ? "Nota para quien lo trae (opcional)" : "Por qué (opcional)",
                    texto: $nota,
                    habilitado: !enviando,
                    maxLargo: Reglas.maxNota
                )
            }
        }
        .onChange(of: nueva) { choque = nil }
    }

    private func guardar() {
        guard !enviando, falla == nil else { return }
        let aunqueChoque = choque != nil
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                if gestiona {
                    try await VehiculosRepository.shared.extender(prestamoId: prestamoId, hasta: nueva, nota: nota, aunqueChoque: aunqueChoque)
                    onListo("\(nombre) se devuelve \(Reglas.momento(nueva, ahora: NxClock.now)). Ya se le avisó.")
                } else {
                    try await VehiculosRepository.shared.pedirExtension(prestamoId: prestamoId, hasta: nueva, motivo: nota)
                    onListo("Enviado. Te avisamos cuando contesten.")
                }
                dismiss()
            } catch {
                let texto = error.toUserMessage(fallback: "No se pudo guardar")
                if gestiona, case ApiError.http(409, _) = error { choque = texto } else { self.error = texto }
            }
            enviando = false
        }
    }
}

// MARK: - Con motivo

/// Una confirmación con motivo opcional: soltar la unidad, cancelar un préstamo o contestar que no se extiende.
struct HojaConNotaOpcional: View {
    let titulo: String
    let texto: String
    let accion: String
    let fallo: String
    let onAccion: (String) async throws -> Void
    let onListo: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var nota = ""
    @State private var enviando = false
    @State private var error: String?

    var body: some View {
        NxSheet(
            title: titulo,
            cancelLabel: "Volver",
            actionLabel: accion,
            actionEnabled: !enviando,
            actionLoading: enviando,
            size: .ajustada,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: confirmar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(texto)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                CampoDelineado(
                    etiqueta: "Por qué (opcional)",
                    texto: $nota,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !enviando,
                    maxLargo: PrestamosReglas.maxNota
                )
                ErrorEnHoja(texto: error)
            }
        }
    }

    private func confirmar() {
        guard !enviando else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await onAccion(nota)
                onListo()
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: fallo)
            }
            enviando = false
        }
    }
}

// MARK: - Reportar

/// Reportar un golpe, una falla o una multa, con fotos. Queda en Revisión.
struct HojaReportarVehiculo: View {
    typealias Reglas = PrestamosReglas

    let vehiculoId: Int
    let nombre: String
    let onListo: () -> Void

    private struct Foto: Identifiable {
        let id = UUID()
        let jpeg: Data
        let imagen: UIImage
    }

    @Environment(\.dismiss) private var dismiss
    @State private var tipo = PrestamosReglas.tiposDeReporte[0]
    @State private var descripcion = ""
    @State private var fotos: [Foto] = []
    @State private var galeria: [PhotosPickerItem] = []
    @State private var camara = false
    @State private var enviando = false
    @State private var error: String?

    private var listo: Bool { Reglas.reporteListo(descripcion) }

    var body: some View {
        NxSheet(
            title: "Reportar problema",
            actionLabel: "Enviar reporte",
            actionEnabled: listo && !enviando,
            actionLoading: enviando,
            disabledReason: listo ? nil : "Cuenta qué pasó.",
            size: .completa,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: enviar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(nombre).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                ErrorEnHoja(texto: error)
                OpcionesEnChips(
                    opciones: Reglas.tiposDeReporte.map { (valor: $0, texto: $0.etiqueta) }, elegida: tipo, onElegir: { tipo = $0 }
                )
                CampoDelineado(
                    etiqueta: "Qué pasó", texto: $descripcion, multilinea: true, minLineas: 3, habilitado: !enviando, maxLargo: 1000
                )
                if descripcion.nilSiVacio == nil { NotaDeVentas(texto: tipo.ejemplo) }
                if !fotos.isEmpty { misFotos }
                if fotos.count < Reglas.maxFotos { agregarFotos }
            }
        }
        .onChange(of: galeria) { leerGaleria() }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Foto del problema",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                subtitulo: "Una de cerca y una donde se vea todo el lado.",
                onConfirm: { capturada in
                    camara = false
                    agregar(capturada.image)
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    private var misFotos: some View {
        VStack(alignment: .leading, spacing: 8) {
            CoreFlowLayout(spacing: 8) {
                ForEach(Array(fotos.enumerated()), id: \.element.id) { i, foto in
                    Button {
                        fotos.removeAll { $0.id == foto.id }
                    } label: {
                        Image(uiImage: foto.imagen)
                            .resizable()
                            .scaledToFill()
                            .frame(width: 72, height: 72)
                            .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(enviando)
                    .accessibilityLabel("Foto \(i + 1)")
                    .accessibilityHint("Toca para quitarla")
                }
            }
            NotaDeVentas(texto: "Toca una foto para quitarla.")
        }
    }

    private var agregarFotos: some View {
        VStack(alignment: .leading, spacing: 4) {
            CoreFlowLayout(spacing: 8) {
                Button { camara = true } label: { Label("Tomar foto", systemImage: "camera") }
                    .buttonStyle(NxTextButtonStyle())
                PhotosPicker(selection: $galeria, maxSelectionCount: Reglas.maxFotos - fotos.count, matching: .images) {
                    Label("Elegir de la galería", systemImage: "photo.on.rectangle")
                }
                .buttonStyle(NxTextButtonStyle())
            }
            .disabled(enviando)
            NotaDeVentas(texto: "Hasta \(Reglas.maxFotos) fotos: una de cerca y una donde se vea todo el lado.")
        }
    }

    private func agregar(_ imagen: UIImage) {
        guard fotos.count < Reglas.maxFotos else { return }
        guard let jpeg = CorePhotoProcessing.jpeg(from: imagen), let chica = UIImage(data: jpeg) else {
            error = "No se pudo leer la foto"
            return
        }
        fotos.append(Foto(jpeg: jpeg, imagen: chica))
    }

    private func leerGaleria() {
        let elegidas = galeria
        guard !elegidas.isEmpty else { return }
        galeria = []
        error = nil
        Task { @MainActor in
            for item in elegidas {
                if let data = try? await item.loadTransferable(type: Data.self), let imagen = UIImage(data: data) {
                    agregar(imagen)
                } else {
                    error = "No se pudo leer la foto"
                }
            }
        }
    }

    private func enviar() {
        guard listo, !enviando else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await VehiculosRepository.shared.reportar(
                    vehicleId: vehiculoId, tipo: tipo.clave, descripcion: descripcion, fotos: fotos.map(\.jpeg)
                )
                onListo()
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo mandar el reporte. Lo que escribiste sigue aquí.")
            }
            enviando = false
        }
    }
}

// MARK: - Prestar

/// Prestar sin que lo pidan: a quién, para qué y hasta cuándo. Sale aprobado; la persona registra la salida con sus fotos.
struct HojaPrestarVehiculo: View {
    typealias Reglas = PrestamosReglas

    let filas: [FilaVehiculo]
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    private let libres: [FilaVehiculo]
    @State private var vehiculoId: Int?
    @State private var persona: OpcionDestino?
    @State private var eligiendo = false
    @State private var para = ParaQue()
    @State private var opciones: OpcionesDestino?
    @State private var hasta = PrestamosReglas.regresoSugerido(ahora: NxClock.now)
    @State private var nota = ""
    @State private var enviando = false
    @State private var error: String?

    init(filas: [FilaVehiculo], onListo: @escaping (String) -> Void) {
        self.filas = filas
        self.onListo = onListo
        let disponibles = PrestamosReglas.prestables(filas)
        libres = disponibles
        _vehiculoId = State(initialValue: disponibles.count == 1 ? disponibles[0].id : nil)
    }

    private var vehiculo: FilaVehiculo? { libres.first { $0.id == vehiculoId } }

    private var falta: String? {
        if vehiculo == nil { return "Elige el vehículo." }
        if persona == nil { return "Elige a la persona." }
        return para.falta ?? Reglas.fallaDeExtension(hasta, hasta: nil, ahora: NxClock.now)
    }

    var body: some View {
        NxSheet(
            title: "Prestar vehículo",
            actionLabel: "Prestar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: enviar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: error)
                ElegirEnMenu(etiqueta: "Vehículo", valor: vehiculo.map(Self.opcion), vacio: "Elige el vehículo") {
                    ForEach(libres) { v in Button(Self.opcion(v)) { vehiculoId = v.id } }
                }
                if let revision = vehiculo?.revision {
                    AvisoEnHoja(texto: "Está en revisión\(revision.motivo?.nilSiVacio.map { ": \($0)" } ?? ""). Préstalo solo si ya se puede manejar.")
                }
                NxFormGroup {
                    NxFila(
                        titulo: persona?.nombre ?? "Elige a la persona",
                        subtitulo: "A quién",
                        chevron: true,
                        onClick: { if !enviando { eligiendo = true } }
                    )
                }
                if let otra = Reglas.yaTrae(filas, vehiculoId: vehiculoId, personaId: persona?.id) {
                    NotaDeVentas(texto: "\(persona?.nombre ?? "") ya trae \(otra).")
                }
                SeccionParaQue(para: $para, opciones: opciones, habilitado: !enviando)
                NxFormGroup {
                    FilaFechaHora(titulo: "Hasta cuándo", valor: $hasta, habilitado: !enviando)
                }
                CampoDelineado(etiqueta: "Nota (opcional)", texto: $nota, habilitado: !enviando, maxLargo: Reglas.maxNota)
            }
        }
        .task { opciones = await ViaticosRepository.shared.opcionesDestino() }
        .sheet(isPresented: $eligiendo) {
            HojaElegirDestino(
                titulo: "¿A quién?",
                opciones: opciones?.personas,
                textoVacio: "No se pudo cargar a las personas. Cierra y vuelve a intentar."
            ) { elegida in
                persona = elegida
                eligiendo = false
            }
        }
    }

    private static func opcion(_ v: FilaVehiculo) -> String {
        [Reglas.nombre(v), Reglas.placas(v), v.revision == nil ? nil : "en revisión"].compactMap { $0 }.joined(separator: " · ")
    }

    private func enviar() {
        guard !enviando, falta == nil, let vehiculo, let persona, let destino = para.elegido else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await VehiculosRepository.shared.prestar(
                    vehicleId: vehiculo.id, usuarioId: persona.id, destino: destino, hasta: hasta, nota: nota
                )
                onListo("\(Reglas.nombre(vehiculo)) queda para \(persona.nombre). Al salir registra las fotos.")
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo prestar el vehículo")
            }
            enviando = false
        }
    }
}
