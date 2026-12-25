import SwiftUI

// Incidencias, medidas y cargos por pérdida del personal (24-12-2026): `/erp/hr/{incidencias,medidas,cargos-perdida}` en el
// iPhone. Android `RegistrosPersonal.kt`.

/// Lo que una hoja está guardando y por qué no se pudo; lo escrito se queda para reintentar.
@MainActor
final class EnvioPersonal: ObservableObject {
    @Published private(set) var ocupado = false
    @Published var error: String?

    func enviar(_ falla: String, _ bloque: @escaping @MainActor () async throws -> Void) {
        guard !ocupado else { return }
        ocupado = true
        error = nil
        Task {
            do {
                try await bloque()
                NxHaptics.exito()
            } catch {
                self.error = error.toUserMessage(fallback: falla)
            }
            ocupado = false
        }
    }
}

private func tono(_ estado: String?) -> NxTone {
    switch estado {
    case "APLICADA", "APROBADO", "EN_COBRO", "FIRMADA": return .success
    case "CANCELADA", "ANULADA", "RECHAZADO": return .danger
    case "PENDIENTE_DIRECCION", "NOTIFICADA": return .warning
    default: return .neutral
    }
}

private func nombre(_ p: EmpleadoRef?) -> String { p?.nombre?.trimmingCharacters(in: .whitespaces).nilSiVacio ?? "Persona" }

private func dia(_ iso: String?) -> String { iso?.nilSiVacio.map { NxFormat.fechaLegible(String($0.prefix(10))) } ?? "" }

private func pesos(_ monto: String?) -> String { Dinero.pesos(Dinero.parsearCentavos(monto ?? "") ?? 0) }

/// La lista de un registro de personal: cargando, vacía, con error o lista.
private struct Registro<T, Contenido: View>: View {
    let clave: String
    let falla: String
    let vacio: String
    let pista: String
    let cargar: () async throws -> [T]
    @ViewBuilder let contenido: ([T]) -> Contenido

    @State private var lista: [T]?
    @State private var error: String?

    var body: some View {
        Group {
            if let error {
                NxErrorBlock(message: error, onRetry: { Task { await leer() } })
            } else if let lista {
                if lista.isEmpty {
                    NxEmptyState(title: vacio, subtitle: pista, systemImage: CoreExtraModule.usuarios.systemImage)
                } else {
                    contenido(lista)
                }
            } else {
                NxSkeletonList(itemCount: 4, itemHeight: 64)
            }
        }
        .task(id: clave) {
            lista = nil
            await leer()
        }
    }

    private func leer() async {
        error = nil
        do {
            let nueva = try await cargar()
            if !Task.isCancelled { lista = nueva }
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: falla) }
        }
    }
}

struct ElegirEmpleado: View {
    @Binding var persona: EmpleadoRef?

    @State private var personas: [EmpleadoRef]?
    @State private var error: String?
    @State private var eligiendo = false

    var body: some View {
        // Se lee aquí y no dentro de la hoja: abierta antes de que llegue la lista, se quedaba en los renglones grises.
        let opciones = personas?.map { OpcionDestino(id: $0.id, nombre: nombre($0)) }
        VStack(alignment: .leading, spacing: 8) {
            NxFormGroup {
                NxFormRow("Persona", detalle: persona.map { nombre($0) } ?? "Elige a la persona", onClick: { eligiendo = true }) {
                    Image(systemName: "chevron.right").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                }
            }
            if let error { NxErrorBlock(message: error, onRetry: { Task { await cargar() } }) }
        }
        .task { if personas == nil { await cargar() } }
        .sheet(isPresented: $eligiendo) {
            HojaElegirDestino(
                titulo: "Persona",
                opciones: opciones,
                textoVacio: "No hay personas activas."
            ) { op in
                persona = personas?.first { $0.id == op.id }
                eligiendo = false
            }
        }
    }

    private func cargar() async {
        error = nil
        do { personas = try await PersonalRepository.personal() } catch { self.error = error.toUserMessage(fallback: "No se pudo cargar al personal") }
    }
}

private struct ElegirTipo: View {
    var etiqueta = "Tipo"
    let lista: [PersonalRules.Opcion]
    @Binding var elegido: String

    var body: some View {
        ElegirEnMenu(etiqueta: etiqueta, valor: PersonalRules.etiqueta(lista, elegido), vacio: "Elige el tipo") {
            ForEach(lista, id: \.clave) { o in Button(o.nombre) { elegido = o.clave } }
        }
    }
}

private struct Dato: View {
    let etiqueta: String
    let valor: String?

    init(_ etiqueta: String, _ valor: String?) {
        self.etiqueta = etiqueta
        self.valor = valor?.trimmingCharacters(in: .whitespacesAndNewlines).nilSiVacio
    }

    var body: some View {
        if let valor {
            VStack(alignment: .leading, spacing: 2) {
                Text(etiqueta).font(NxType.labelMedium).foregroundStyle(NxColors.muted)
                Text(valor).font(NxType.bodyMedium).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

private struct Aviso: View {
    let texto: String?

    var body: some View {
        if let texto { Text(texto).font(NxType.bodySmall).foregroundStyle(NxColors.muted) }
    }
}

/// Un archivo guardado: la foto o el PDF, que se abren completos.
private struct ArchivoGuardado: View {
    let titulo: String
    let url: String
    @State private var abierto = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titulo).font(NxType.labelMedium).foregroundStyle(NxColors.muted)
            MiniaturaDeComprobante(url: url, descripcion: titulo) { abierto = true }
        }
        .sheet(isPresented: $abierto) { VisorDeComprobantes(archivos: [url], titulo: titulo) }
    }
}

/// La foto o el PDF de una evidencia, o la hoja con la firma, con la cámara de la app.
struct CampoDeArchivo: View {
    let titulo: String
    let pista: String
    @Binding var archivo: ComprobanteAdjunto?
    let habilitado: Bool
    var quitar = "Quitar comprobante"
    @State private var camara = false

    var body: some View {
        ComprobanteCampo(titulo: titulo, pista: pista, adjunto: $archivo, habilitado: habilitado, quitar: quitar, onTomarFoto: { camara = true })
            .fullScreenCover(isPresented: $camara) {
                GeoPhotoCaptureView(
                    title: titulo,
                    confirmLabel: "Usar esta foto",
                    requireLocation: false,
                    onConfirm: { foto in
                        archivo = ComprobanteReglas.desde(foto: foto)
                        camara = false
                        return nil
                    },
                    onCancel: { camara = false }
                )
            }
    }
}

private let pistaHojaFirmada = "Tómale foto a la hoja con la firma: se guarda en PDF."

// MARK: - Incidencias

/// Faltas, permisos, descuentos y extras de la semana: lo que alimenta la prenómina.
struct IncidenciasPersonalView: View {
    let puedeEscribir: Bool
    let puedeAplicar: Bool

    @State private var semana = HorariosReglas.lunes(NxHoraMexico.hoy())
    @State private var recarga = 0
    @State private var nueva = false
    @State private var abierta: IncidenciaPersonal?
    @State private var aplicar = false
    @State private var aviso: String?
    @StateObject private var envio = EnvioPersonal()

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NxPeriodNavigator(
                titulo: HorariosReglas.tituloSemana(semana),
                onAtras: { semana = HorariosReglas.sumar(semana, -7) },
                onAdelante: { semana = HorariosReglas.sumar(semana, 7) }
            )
            if puedeEscribir { NxPrimaryButton("Registrar incidencia", systemImage: "plus") { nueva = true } }
            Aviso(texto: aviso)
            ErrorEnHoja(texto: envio.error)
            Registro(
                clave: "\(semana)-\(recarga)",
                falla: "No se pudieron cargar las incidencias",
                vacio: "Sin incidencias en esta semana",
                pista: puedeEscribir ? "Lo que registres aquí llega a la prenómina." : "",
                cargar: { [semana] in try await PersonalRepository.incidencias(semana: semana) }
            ) { lista in
                VStack(alignment: .leading, spacing: 16) {
                    NxAgrupada {
                        ForEach(Array(lista.enumerated()), id: \.element.id) { i, r in
                            if i > 0 { NxAgrupadaDivisor() }
                            NxFila(titulo: nombre(r.user), subtitulo: renglon(r), onClick: { abierta = r }) {
                                NxStatusChip(text: PersonalRules.estado(r.estado), tone: tono(r.estado)).fixedSize()
                            }
                        }
                    }
                    let totales = PersonalRules.totales(lista)
                    if !totales.isEmpty {
                        NxAgrupada(titulo: "Totales por persona") {
                            ForEach(Array(totales.enumerated()), id: \.offset) { i, t in
                                if i > 0 { NxAgrupadaDivisor() }
                                NxFila(titulo: t.nombre, subtitulo: t.cuenta)
                            }
                        }
                    }
                    if puedeAplicar {
                        NxSecondaryButton("Pasar a prenómina", loading: envio.ocupado, fullWidth: true) { aplicar = true }
                    }
                }
            }
        }
        .sheet(isPresented: $nueva) {
            HojaIncidencia(semana: semana) {
                nueva = false
                listo("Incidencia registrada.")
            }
        }
        .sheet(item: $abierta) { r in
            HojaIncidenciaAbierta(incidencia: r, puedeEscribir: puedeEscribir) {
                abierta = nil
                listo($0)
            }
        }
        .confirmationDialog("¿Pasar la semana a prenómina?", isPresented: $aplicar, titleVisibility: .visible) {
            Button("Pasar a prenómina") { pasar() }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Los descuentos, préstamos y faltas injustificadas con monto se descuentan en el pago. Después ya no se pueden editar aquí.")
        }
    }

    private func renglon(_ r: IncidenciaPersonal) -> String {
        [PersonalRules.etiqueta(PersonalRules.incidencias, r.tipo), dia(r.fecha), r.concepto ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private func listo(_ texto: String) {
        aviso = texto
        recarga += 1
    }

    private func pasar() {
        let cual = semana
        envio.enviar("No se pudo pasar a prenómina") {
            let n = try await PersonalRepository.aplicarSemana(cual)
            listo(n == 0 ? "No había nada con monto por pasar." : n == 1 ? "Pasó 1 incidencia a prenómina." : "Pasaron \(n) incidencias a prenómina.")
        }
    }
}

private struct CantidadYMonto: View {
    @Binding var cantidad: String
    @Binding var monto: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            CampoDelineado(etiqueta: "Días u horas", texto: $cantidad, teclado: .decimalPad)
            CampoDelineado(etiqueta: "Monto", texto: $monto, teclado: .decimalPad)
        }
    }
}

struct HojaIncidencia: View {
    let semana: String
    /// El servidor tiene el tablero: se puede dejar por decidir.
    let conDecidir: Bool
    let onHecho: () -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var persona: EmpleadoRef?
    @State private var fecha: String
    @State private var tipo = "RETARDO"
    @State private var concepto = ""
    @State private var cantidad = ""
    @State private var monto = ""
    @State private var porDecidir = true

    init(semana: String, conDecidir: Bool = false, onHecho: @escaping () -> Void) {
        self.semana = semana
        self.conDecidir = conDecidir
        self.onHecho = onHecho
        _fecha = State(initialValue: PersonalRules.diaInicial(semana: semana, hoy: NxHoraMexico.hoy()))
    }

    private var falta: String? { PersonalRules.faltaIncidencia(persona: persona?.id, concepto: concepto, monto: monto, cantidad: cantidad) }

    var body: some View {
        NxSheet(
            title: "Registrar incidencia",
            actionLabel: "Registrar",
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: registrar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                ElegirEmpleado(persona: $persona)
                ElegirTipo(lista: PersonalRules.incidencias, elegido: $tipo)
                NxFechaCampo(label: "Fecha", value: $fecha, permitirLimpiar: false)
                CampoDelineado(etiqueta: "Concepto", texto: $concepto, maxLargo: 200)
                CantidadYMonto(cantidad: $cantidad, monto: $monto)
                if conDecidir, IncidenciasRhReglas.seDecide(tipo) {
                    Toggle("Dejarla por decidir", isOn: $porDecidir).font(NxType.bodyLarge).tint(NxColors.brand)
                    Aviso(texto: "Primero se lee qué pasó y luego se decide. Apagado, cuenta desde ya.")
                }
                Aviso(texto: "Cuenta para la semana del \(HorariosReglas.tituloSemana(semana)). Los días y el monto, solo si aplican.")
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    private func registrar() {
        guard falta == nil, let persona else { return }
        let cuerpo = IncidenciaPersonalBody(
            userId: persona.id,
            fecha: fecha,
            tipo: tipo,
            concepto: concepto.trimmingCharacters(in: .whitespacesAndNewlines),
            cantidad: PersonalRules.numero(cantidad),
            monto: PersonalRules.numero(monto),
            semanaNomina: semana,
            porDecidir: conDecidir && IncidenciasRhReglas.seDecide(tipo) ? porDecidir : nil
        )
        envio.enviar("No se pudo registrar") {
            try await PersonalRepository.crearIncidencia(cuerpo)
            onHecho()
        }
    }
}

/// Corregir el concepto o el monto, o cancelarla: solo mientras no haya pasado a prenómina.
private struct HojaIncidenciaAbierta: View {
    let incidencia: IncidenciaPersonal
    let onHecho: (String) -> Void
    private let editable: Bool

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var concepto: String
    @State private var cantidad: String
    @State private var monto: String
    @State private var cancelar = false

    init(incidencia: IncidenciaPersonal, puedeEscribir: Bool, onHecho: @escaping (String) -> Void) {
        self.incidencia = incidencia
        self.onHecho = onHecho
        editable = puedeEscribir && incidencia.estado == "REGISTRADA"
        _concepto = State(initialValue: incidencia.concepto ?? "")
        _cantidad = State(initialValue: incidencia.cantidad ?? "")
        _monto = State(initialValue: incidencia.monto ?? "")
    }

    private var falta: String? { PersonalRules.faltaIncidencia(persona: incidencia.userId, concepto: concepto, monto: monto, cantidad: cantidad) }

    var body: some View {
        NxSheet(
            title: nombre(incidencia.user),
            cancelLabel: "Cerrar",
            actionLabel: editable ? "Guardar" : nil,
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: editable ? falta : nil,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: editable ? { guardar() } : nil
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Aviso(texto: "\(PersonalRules.etiqueta(PersonalRules.incidencias, incidencia.tipo)) · \(dia(incidencia.fecha))")
                ErrorEnHoja(texto: envio.error)
                if editable {
                    CampoDelineado(etiqueta: "Concepto", texto: $concepto, maxLargo: 200)
                    CantidadYMonto(cantidad: $cantidad, monto: $monto)
                    NxSecondaryButton("Cancelar la incidencia", enabled: !envio.ocupado, fullWidth: true, tint: NxColors.dangerText) { cancelar = true }
                } else {
                    NxStatusChip(text: PersonalRules.estado(incidencia.estado), tone: tono(incidencia.estado)).fixedSize()
                    Dato("Concepto", incidencia.concepto)
                    Dato("Días u horas", incidencia.cantidad)
                    Dato("Monto", incidencia.monto.map { pesos($0) })
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .confirmationDialog("¿Cancelar la incidencia?", isPresented: $cancelar, titleVisibility: .visible) {
            Button("Cancelar la incidencia", role: .destructive) {
                envio.enviar("No se pudo cancelar") {
                    try await PersonalRepository.cambiarIncidencia(incidencia.id, IncidenciaCambioBody(estado: "CANCELADA"))
                    onHecho("Incidencia cancelada.")
                }
            }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Deja de contar para la prenómina. Queda en la lista como cancelada.")
        }
    }

    private func guardar() {
        let cuerpo = IncidenciaCambioBody(
            concepto: concepto.trimmingCharacters(in: .whitespacesAndNewlines),
            cantidad: PersonalRules.numero(cantidad) ?? "",
            monto: PersonalRules.numero(monto) ?? ""
        )
        envio.enviar("No se pudo guardar") {
            try await PersonalRepository.cambiarIncidencia(incidencia.id, cuerpo)
            onHecho("Incidencia corregida.")
        }
    }
}

// MARK: - Medidas

/// Amonestaciones, actas y suspensiones. Las multas al trabajador no existen aquí (art. 107 LFT).
struct MedidasPersonalView: View {
    @State private var recarga = 0
    @State private var nueva = false
    @State private var abierta: MedidaPersonal?
    @State private var aviso: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NxPrimaryButton("Registrar medida", systemImage: "plus") { nueva = true }
            Aviso(texto: aviso)
            Registro(
                clave: "\(recarga)",
                falla: "No se pudieron cargar las medidas",
                vacio: "Sin medidas registradas",
                pista: "Amonestaciones, actas y suspensiones quedan en el expediente de la persona.",
                cargar: { try await PersonalRepository.medidas() }
            ) { lista in
                NxAgrupada {
                    ForEach(Array(lista.enumerated()), id: \.element.id) { i, m in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxFila(
                            titulo: nombre(m.user),
                            subtitulo: "\(PersonalRules.etiqueta(PersonalRules.medidas, m.tipo)) · \(dia(m.createdAt))",
                            onClick: { abierta = m }
                        ) {
                            NxStatusChip(text: PersonalRules.estado(m.estado), tone: tono(m.estado)).fixedSize()
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $nueva) { HojaMedida(onHecho: listo) }
        .sheet(item: $abierta) { HojaMedidaAbierta(medida: $0, onHecho: listo) }
    }

    private func listo(_ texto: String) {
        nueva = false
        abierta = nil
        aviso = texto
        recarga += 1
    }
}

private func dias(_ n: Int) -> String { n == 1 ? "1 día" : "\(n) días" }

private struct HojaMedida: View {
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var persona: EmpleadoRef?
    @State private var tipo = "AMONESTACION_VERBAL"
    @State private var hechos = ""
    @State private var testigos = ""
    @State private var descargo = ""
    @State private var suspension = 1

    private var falta: String? { PersonalRules.faltaMedida(persona: persona?.id, hechos: hechos) }
    private var acta: Bool { tipo == "ACTA_ADMINISTRATIVA" }

    var body: some View {
        NxSheet(
            title: "Registrar medida",
            actionLabel: "Registrar",
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: registrar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                ElegirEmpleado(persona: $persona)
                ElegirTipo(lista: PersonalRules.medidas, elegido: $tipo)
                if tipo == "SUSPENSION" {
                    ElegirEnMenu(etiqueta: "Días de suspensión", valor: dias(suspension), vacio: "Elige") {
                        ForEach(1..<9, id: \.self) { n in Button(dias(n)) { suspension = n } }
                    }
                }
                CampoDelineado(etiqueta: "Qué pasó, cuándo y dónde", texto: $hechos, multilinea: true, minLineas: 4)
                if acta {
                    CampoDelineado(etiqueta: "Testigos", texto: $testigos, multilinea: true, minLineas: 2)
                    CampoDelineado(etiqueta: "Lo que dice la persona", texto: $descargo, multilinea: true, minLineas: 2)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    private func registrar() {
        guard falta == nil, let persona else { return }
        let cuerpo = MedidaPersonalBody(
            userId: persona.id,
            tipo: tipo,
            hechos: hechos.trimmingCharacters(in: .whitespacesAndNewlines),
            testigos: acta ? testigos.trimmingCharacters(in: .whitespacesAndNewlines) : nil,
            descargo: acta ? descargo.trimmingCharacters(in: .whitespacesAndNewlines) : nil,
            diasSuspension: tipo == "SUSPENSION" ? suspension : nil
        )
        envio.enviar("No se pudo registrar") {
            let creada = try await PersonalRepository.crearMedida(cuerpo)
            onHecho(creada.avisoReglamento?.nilSiVacio ?? "Medida registrada en borrador.")
        }
    }
}

private struct HojaMedidaAbierta: View {
    let medida: MedidaPersonal
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var hoja: ComprobanteAdjunto?
    @State private var anular = false

    private var paso: PersonalRules.Paso? {
        PersonalRules.siguiente(estado: medida.estado, tipo: medida.tipo, avisoReglamento: medida.avisoReglamento)
    }
    private var pideHoja: Bool { paso?.pideHoja == true }
    private var falta: String? { pideHoja && hoja == nil ? "Agrega la hoja con la firma" : nil }

    var body: some View {
        NxSheet(
            title: nombre(medida.user),
            cancelLabel: "Cerrar",
            actionLabel: pideHoja ? "Guardar la hoja firmada" : paso?.etiqueta,
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: paso == nil ? nil : { avanzar() }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Aviso(texto: "\(PersonalRules.etiqueta(PersonalRules.medidas, medida.tipo)) · \(dia(medida.createdAt))")
                ErrorEnHoja(texto: envio.error)
                NxStatusChip(text: PersonalRules.estado(medida.estado), tone: tono(medida.estado)).fixedSize()
                Dato("Hechos", medida.hechos)
                Dato("Testigos", medida.testigos)
                Dato("Lo que dice la persona", medida.descargo)
                Dato("Suspensión", medida.diasSuspension.map { dias($0) })
                ErrorEnHoja(texto: medida.avisoReglamento?.nilSiVacio)
                if let url = medida.pdfUrl?.nilSiVacio { ArchivoGuardado(titulo: "Hoja firmada", url: url) }
                if pideHoja { CampoDeArchivo(titulo: "Hoja firmada", pista: pistaHojaFirmada, archivo: $hoja, habilitado: !envio.ocupado) }
                if PersonalRules.puedeAnularse(medida.estado) {
                    NxSecondaryButton("Anular", enabled: !envio.ocupado, fullWidth: true, tint: NxColors.dangerText) { anular = true }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .confirmationDialog("¿Anular la medida?", isPresented: $anular, titleVisibility: .visible) {
            Button("Anular", role: .destructive) {
                envio.enviar("No se pudo anular") {
                    try await PersonalRepository.moverMedida(medida.id, estado: "ANULADA")
                    onHecho("Medida anulada.")
                }
            }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Deja de contar, pero queda en el historial como anulada. No se puede volver a activar.")
        }
    }

    private func avanzar() {
        guard let paso, falta == nil else { return }
        let archivo = pideHoja ? hoja : nil
        envio.enviar("No se pudo actualizar la medida") {
            var url: String?
            if let archivo { url = try await PersonalRepository.subir(archivo, firmado: true) }
            try await PersonalRepository.moverMedida(medida.id, estado: paso.estado, pdfUrl: url)
            onHecho("Medida actualizada: \(PersonalRules.estado(paso.estado).lowercased()).")
        }
    }
}

// MARK: - Evaluaciones

/// Calificación, fortalezas, áreas de mejora y metas de cada persona. Android `EvaluacionesPersonal`.
struct EvaluacionesPersonalView: View {
    @State private var recarga = 0
    @State private var nueva = false
    @State private var abierta: EvaluacionPersonal?
    @State private var aviso: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NxPrimaryButton("Nueva evaluación", systemImage: "plus") { nueva = true }
            Aviso(texto: aviso)
            Registro(
                clave: "\(recarga)",
                falla: "No se pudieron cargar las evaluaciones",
                vacio: "Sin evaluaciones",
                pista: "Registra la primera evaluación de desempeño.",
                cargar: { try await PersonalRepository.evaluaciones() }
            ) { lista in
                NxAgrupada {
                    ForEach(Array(lista.enumerated()), id: \.element.id) { i, e in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxFila(titulo: nombre(e.user), subtitulo: detalle(e), onClick: { abierta = e }) {
                            NxStatusChip(text: EvaluacionReglas.estado(e.status), tone: tonoEvaluacion(e.status)).fixedSize()
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $nueva) { HojaEvaluacion(evaluacion: nil, onHecho: listo) }
        .sheet(item: $abierta) { e in
            if e.status == "DRAFT" {
                HojaEvaluacion(evaluacion: e, onHecho: listo)
            } else {
                HojaEvaluacionEnviada(evaluacion: e, onHecho: listo)
            }
        }
    }

    private func detalle(_ e: EvaluacionPersonal) -> String {
        [EvaluacionReglas.calificacion(e.overallRating), PersonalRules.etiqueta(EvaluacionReglas.periodos, e.period), dia(e.reviewDate).nilSiVacio]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    private func listo(_ texto: String) {
        nueva = false
        abierta = nil
        aviso = texto
        recarga += 1
    }
}

private func tonoEvaluacion(_ estado: String?) -> NxTone {
    switch estado {
    case "ACKNOWLEDGED": return .success
    case "SUBMITTED": return .warning
    default: return .neutral
    }
}

/// Nueva, o el borrador para seguir escribiéndolo y enviarlo.
private struct HojaEvaluacion: View {
    let evaluacion: EvaluacionPersonal?
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var persona: EmpleadoRef?
    @State private var f: EvaluacionReglas.Formulario
    private let antes: EvaluacionReglas.Formulario

    init(evaluacion: EvaluacionPersonal?, onHecho: @escaping (String) -> Void) {
        self.evaluacion = evaluacion
        self.onHecho = onHecho
        let inicial = evaluacion.map(EvaluacionReglas.desde) ?? EvaluacionReglas.Formulario(fecha: ProyectoDetalleRules.hoyISO())
        antes = inicial
        _f = State(initialValue: inicial)
        _persona = State(initialValue: evaluacion?.user)
    }

    private var falta: String? { EvaluacionReglas.falta(persona: persona?.id, f) }
    private var cambio: Bool { evaluacion == nil || f != antes }

    var body: some View {
        NxSheet(
            title: evaluacion == nil ? "Nueva evaluación" : nombre(evaluacion?.user),
            actionLabel: evaluacion == nil ? "Guardar borrador" : "Guardar",
            actionEnabled: falta == nil && cambio,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                if evaluacion == nil { ElegirEmpleado(persona: $persona) }
                ElegirEnMenu(etiqueta: "Calificación", valor: EvaluacionReglas.calificacion(f.calificacion), vacio: "Del 1 al 5") {
                    ForEach(EvaluacionReglas.calificaciones, id: \.self) { c in
                        Button(EvaluacionReglas.calificacion(c) ?? "") { f.calificacion = c }
                    }
                }
                ElegirTipo(etiqueta: "Periodo", lista: EvaluacionReglas.periodos, elegido: $f.periodo)
                NxFechaCampo(label: "Fecha", value: $f.fecha, permitirLimpiar: false)
                CampoDelineado(etiqueta: "Fortalezas", texto: $f.fortalezas, multilinea: true, minLineas: 2)
                CampoDelineado(etiqueta: "Áreas de mejora", texto: $f.mejora, multilinea: true, minLineas: 2)
                CampoDelineado(etiqueta: "Metas", texto: $f.metas, multilinea: true, minLineas: 2)
                CampoDelineado(etiqueta: "Comentarios", texto: $f.comentarios, multilinea: true, minLineas: 2)
                if evaluacion != nil {
                    NxSecondaryButton(
                        f == antes ? "Enviar evaluación" : "Guardar y enviar", enabled: falta == nil && !envio.ocupado, fullWidth: true
                    ) { mandar() }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    private func guardar() {
        guard falta == nil else { return }
        let escrito = f
        envio.enviar("No se pudo guardar la evaluación") {
            if let evaluacion {
                try await PersonalRepository.corregirEvaluacion(evaluacion.id, EvaluacionReglas.cuerpo(persona: nil, escrito))
                onHecho("Evaluación corregida.")
            } else {
                try await PersonalRepository.crearEvaluacion(EvaluacionReglas.cuerpo(persona: persona?.id, escrito))
                onHecho("Evaluación guardada en borrador. Ábrela para enviarla.")
            }
        }
    }

    private func mandar() {
        guard falta == nil, let evaluacion else { return }
        let escrito = f
        envio.enviar("No se pudo enviar la evaluación") {
            if escrito != antes {
                try await PersonalRepository.corregirEvaluacion(evaluacion.id, EvaluacionReglas.cuerpo(persona: nil, escrito))
            }
            try await PersonalRepository.avanzarEvaluacion(evaluacion.id, paso: "submit")
            onHecho("Evaluación enviada.")
        }
    }
}

private struct HojaEvaluacionEnviada: View {
    let evaluacion: EvaluacionPersonal
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()

    private var porConfirmar: Bool { evaluacion.status == "SUBMITTED" }

    var body: some View {
        NxSheet(
            title: nombre(evaluacion.user),
            cancelLabel: "Cerrar",
            actionLabel: porConfirmar ? "Confirmar recibido" : nil,
            actionEnabled: porConfirmar,
            actionLoading: envio.ocupado,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: porConfirmar ? { confirmar() } : nil
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Aviso(texto: "\(PersonalRules.etiqueta(EvaluacionReglas.periodos, evaluacion.period)) · \(dia(evaluacion.reviewDate))")
                ErrorEnHoja(texto: envio.error)
                NxStatusChip(text: EvaluacionReglas.estado(evaluacion.status), tone: tonoEvaluacion(evaluacion.status)).fixedSize()
                Dato("Calificación", EvaluacionReglas.calificacion(evaluacion.overallRating))
                Dato("Evaluó", evaluacion.reviewer?.nombre)
                Dato("Fortalezas", evaluacion.strengths)
                Dato("Áreas de mejora", evaluacion.areasOfImprovement)
                Dato("Metas", evaluacion.goals)
                Dato("Comentarios", evaluacion.comments)
                if porConfirmar {
                    NxSecondaryButton("Regresar a borrador", enabled: !envio.ocupado, fullWidth: true) { regresar() }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    private func confirmar() {
        envio.enviar("No se pudo confirmar la evaluación") {
            try await PersonalRepository.avanzarEvaluacion(evaluacion.id, paso: "acknowledge")
            onHecho("Evaluación recibida.")
        }
    }

    private func regresar() {
        envio.enviar("No se pudo regresar a borrador") {
            try await PersonalRepository.corregirEvaluacion(evaluacion.id, EvaluacionPersonalBody(status: "DRAFT"))
            onHecho("La evaluación volvió a borrador: ya se puede corregir.")
        }
    }
}

// MARK: - Cargos por pérdida

/// La deuda por una pérdida o daño (art. 110 LFT): borrador, hoja firmada, dirección decide y se cobra por semana.
struct CargosPersonalView: View {
    let decide: Bool

    @State private var recarga = 0
    @State private var nuevo = false
    @State private var abierto: CargoPerdida?
    @State private var aviso: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NxPrimaryButton("Registrar cargo", systemImage: "plus") { nuevo = true }
            Aviso(texto: aviso)
            Registro(
                clave: "\(recarga)",
                falla: "No se pudieron cargar los cargos",
                vacio: "Sin cargos por pérdida",
                pista: "Cuando algo se pierde o se daña, se registra aquí con su evidencia.",
                cargar: { try await PersonalRepository.cargos() }
            ) { lista in
                NxAgrupada {
                    ForEach(Array(lista.enumerated()), id: \.element.id) { i, c in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxFila(titulo: nombre(c.user), subtitulo: "\(pesos(c.montoTotal)) · \(dia(c.createdAt))", onClick: { abierto = c }) {
                            NxStatusChip(text: PersonalRules.estado(c.estado), tone: tono(c.estado)).fixedSize()
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $nuevo) { HojaCargo(onHecho: listo) }
        .sheet(item: $abierto) { HojaCargoAbierto(cargo: $0, decide: decide, onHecho: listo) }
    }

    private func listo(_ texto: String) {
        nuevo = false
        abierto = nil
        aviso = texto
        recarga += 1
    }
}

private struct HojaCargo: View {
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var persona: EmpleadoRef?
    @State private var monto = ""
    @State private var hechos = ""
    @State private var descargo = ""
    @State private var actividad: OpcionDestino?
    @State private var actividades: [OpcionDestino]?
    @State private var eligiendo = false
    @State private var evidencia: ComprobanteAdjunto?

    private var centavos: Int? { Dinero.parsearCentavos(monto) }
    private var falta: String? {
        PersonalRules.faltaCargo(persona: persona?.id, centavos: centavos, hechos: hechos, actividad: actividad?.id, descargo: descargo, hayEvidencia: evidencia != nil)
    }

    var body: some View {
        NxSheet(
            title: "Registrar cargo",
            actionLabel: "Registrar",
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: registrar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                ElegirEmpleado(persona: $persona)
                CampoImporte(titulo: "Monto de la pérdida", crudo: $monto)
                CampoDelineado(etiqueta: "Qué se perdió o dañó y cómo", texto: $hechos, multilinea: true, minLineas: 3)
                NxFormGroup {
                    NxFormRow("Actividad donde ocurrió", detalle: actividad?.nombre ?? "Elige la actividad", onClick: { eligiendo = true }) {
                        Image(systemName: "chevron.right").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    }
                }
                CampoDelineado(etiqueta: "Lo que dice la persona", texto: $descargo, multilinea: true, minLineas: 2)
                CampoDeArchivo(titulo: "Evidencia", pista: "Que se vea el daño o lo que falta.", archivo: $evidencia, habilitado: !envio.ocupado)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .task(id: eligiendo) {
            // Si falló la señal, se vuelve a pedir al abrir la lista.
            if (actividades ?? []).isEmpty { actividades = await ViaticosRepository.shared.actividadesParaAsignar() }
        }
        .sheet(isPresented: $eligiendo) {
            HojaElegirDestino(titulo: "Actividad", opciones: actividades, textoVacio: "No se encontraron actividades. Revisa tu señal y vuelve a abrir.") {
                actividad = $0
                eligiendo = false
            }
        }
    }

    private func registrar() {
        guard falta == nil, let persona, let actividad, let centavos, let evidencia else { return }
        envio.enviar("No se pudo registrar") {
            let url = try await PersonalRepository.subir(evidencia, firmado: false)
            try await PersonalRepository.crearCargo(CargoPerdidaBody(
                userId: persona.id,
                montoTotal: Double(centavos) / 100,
                hechos: hechos.trimmingCharacters(in: .whitespacesAndNewlines),
                actividadId: actividad.id,
                descargo: descargo.trimmingCharacters(in: .whitespacesAndNewlines),
                evidenciaUrl: url
            ))
            onHecho("Cargo en borrador. Sigue la hoja firmada por la persona.")
        }
    }
}

/// «Revisar» un cargo desde Aprobaciones: lo busca, enseña lo que pasó y la hoja firmada, y ahí mismo se decide.
struct HojaCargoPorDecidir: View {
    let id: Int
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var cargo: CargoPerdida?
    @State private var error: String?

    var body: some View {
        if let cargo {
            HojaCargoAbierto(cargo: cargo, decide: true, onHecho: onHecho)
        } else {
            NxSheet(title: "Cargo por pérdida", cancelLabel: "Cerrar", size: .alta, onCancel: { dismiss() }) {
                VStack(alignment: .leading, spacing: 12) {
                    if let error {
                        NxErrorBlock(message: error) { Task { await cargar() } }
                    } else {
                        NxSkeletonList(itemCount: 3, itemHeight: 64)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
            }
            .task { await cargar() }
        }
    }

    private func cargar() async {
        error = nil
        do {
            let hallado = try await PersonalRepository.cargos().first { $0.id == id }
            if let hallado { cargo = hallado } else { error = "Este cargo ya no está. Actualiza la lista." }
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir el cargo")
        }
    }
}

private struct HojaCargoAbierto: View {
    let cargo: CargoPerdida
    let decide: Bool
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var hoja: ComprobanteAdjunto?
    @State private var rechazar = false
    @State private var motivo = ""

    private var borrador: Bool { cargo.estado == "BORRADOR" }
    private var porDecidir: Bool { decide && cargo.estado == "PENDIENTE_DIRECCION" }
    private var firmado: String? { cargo.conformidadPdfUrl?.nilSiVacio }
    private var falta: String? { borrador && firmado == nil && hoja == nil ? "Agrega la hoja con la firma" : nil }

    private var cobro: String? {
        guard let cuotas = cargo.planCuotasJson?.cuotas, !cuotas.isEmpty else { return nil }
        if cuotas.count == 1 { return "1 semana" }
        return "\(cuotas.count) semanas, hasta \(Dinero.pesos(Dinero.deApi(cuotas.compactMap { $0.monto }.max()))) por semana"
    }

    var body: some View {
        NxSheet(
            title: nombre(cargo.user),
            cancelLabel: "Cerrar",
            actionLabel: borrador ? "Enviar a dirección" : porDecidir ? "Aprobar" : nil,
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: borrador ? { enviar() } : porDecidir ? { aprobar() } : nil
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                HStack {
                    Text(pesos(cargo.montoTotal)).font(NxType.titleLarge).foregroundStyle(NxColors.fg)
                    Spacer()
                    NxStatusChip(text: PersonalRules.estado(cargo.estado), tone: tono(cargo.estado)).fixedSize()
                }
                Dato("Qué pasó", cargo.hechos)
                Dato("Lo que dice la persona", cargo.descargo)
                Dato("Motivo del rechazo", cargo.motivoRechazo)
                Dato("Se cobraría en", cobro)
                if let url = cargo.evidenciaUrl?.nilSiVacio { ArchivoGuardado(titulo: "Evidencia", url: url) }
                if let firmado { ArchivoGuardado(titulo: "Hoja firmada", url: firmado) }
                if borrador { CampoDeArchivo(titulo: "Hoja firmada", pista: pistaHojaFirmada, archivo: $hoja, habilitado: !envio.ocupado) }
                if porDecidir {
                    NxSecondaryButton("Rechazar", enabled: !envio.ocupado, fullWidth: true, tint: NxColors.dangerText) { rechazar = true }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .alert("Rechazar el cargo", isPresented: $rechazar) {
            TextField("Motivo", text: $motivo)
            Button("Rechazar", role: .destructive) { rechazarCargo() }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Escribe el motivo: lo ve Recursos Humanos.")
        }
    }

    private func enviar() {
        let archivo = hoja
        envio.enviar("No se pudo enviar") {
            if let archivo {
                try await PersonalRepository.conformidad(cargo.id, pdfUrl: try await PersonalRepository.subir(archivo, firmado: true))
            }
            try await PersonalRepository.enviarCargo(cargo.id)
            onHecho("Enviado a dirección.")
        }
    }

    private func aprobar() {
        envio.enviar("No se pudo aprobar") {
            try await PersonalRepository.decidirCargo(cargo.id, accion: "aprobar")
            onHecho("Cargo aprobado.")
        }
    }

    private func rechazarCargo() {
        let texto = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !texto.isEmpty else {
            envio.error = "Escribe el motivo para rechazarlo."
            return
        }
        envio.enviar("No se pudo rechazar") {
            try await PersonalRepository.decidirCargo(cargo.id, accion: "rechazar", motivo: texto)
            onHecho("Cargo rechazado.")
        }
    }
}
