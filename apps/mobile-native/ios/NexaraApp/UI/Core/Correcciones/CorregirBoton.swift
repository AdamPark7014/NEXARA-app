import SwiftUI
import UIKit

/// «Corregir»: el mismo botón y la misma hoja en cada módulo. Enseña lo que esta persona puede deshacer de este registro, o
/// pedir que le deshagan, y en qué van sus peticiones. Sin nada que corregir no se pinta.
struct CorregirBoton: View {
    let modulo: ModuloCorreccion
    let registro: String
    /// Cambia cuando cambia el registro (su estado, por ejemplo) y vuelve a preguntar qué se puede.
    var version: String = ""
    /// Para elegir de qué día es (jornada y comida); `registro` es el que sale primero.
    var dias: [CorregirReglas.Dia] = []
    /// En listas: el botón sale siempre y solo pregunta al abrirse, para no pedir una vez por renglón.
    var alAbrir: Bool = false
    var etiqueta: String = "Corregir"
    /// Como último renglón de una lista agrupada (Asistencia), con su línea divisoria, en vez de botón suelto.
    var comoFila: Bool = false
    let onHecho: () -> Void

    @State private var datos: Correcciones?
    @State private var abierta = false
    @State private var listo: String?
    @State private var recarga = 0

    private var perezoso: Bool { alAbrir || !dias.isEmpty }

    private func abrir() {
        listo = nil
        abierta = true
    }

    var body: some View {
        // `VStack` y no `Group`: vacío, un `Group` no corre su `.task` y el botón nunca aparecería.
        VStack(alignment: .leading, spacing: 0) {
            if perezoso || abierta || CorregirReglas.hayAlgo(datos) {
                if comoFila {
                    NxAgrupadaDivisor()
                    Button { abrir() } label: {
                        NxFilaMaqueta(.dibujo("actividades"), titulo: etiqueta, subtitulo: "Si algo quedó mal registrado")
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("corregir-\(modulo.rawValue)")
                } else {
                    Button { abrir() } label: {
                        Label(etiqueta, systemImage: "arrow.uturn.backward")
                    }
                    .buttonStyle(NxTextButtonStyle())
                    .accessibilityIdentifier("corregir-\(modulo.rawValue)")
                }
            }
            if let listo {
                Text(listo)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.successText)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 12)
                    .padding(.bottom, 8)
            }
        }
        .task(id: "\(registro)|\(version)|\(recarga)") {
            guard !perezoso else { return }
            datos = try? await CorreccionesRepository.shared.ver(modulo, registro: registro)
        }
        .sheet(isPresented: $abierta) {
            CorregirHoja(
                modulo: modulo,
                registro: registro,
                dias: dias,
                titulo: etiqueta,
                iniciales: perezoso ? nil : datos,
                onHecho: { mensaje in
                    listo = mensaje
                    UIAccessibility.post(notification: .announcement, argument: mensaje)
                    recarga += 1
                    onHecho()
                },
                onRetirada: { recarga += 1 }
            )
        }
    }
}

/// La hoja: primero qué corregir (si hay más de una cosa) y después la hora o la fecha y qué pasó.
private struct CorregirHoja: View {
    let modulo: ModuloCorreccion
    let registro: String
    let dias: [CorregirReglas.Dia]
    let titulo: String
    let onHecho: (String) -> Void
    let onRetirada: () -> Void

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var red = NetworkMonitor.shared
    @State private var datos: Correcciones?
    @State private var dia: String
    @State private var elegida: OpcionCorreccion?
    @State private var borrador = CorregirReglas.Borrador()
    @State private var error: String?
    @State private var ocupado = false

    init(
        modulo: ModuloCorreccion,
        registro: String,
        dias: [CorregirReglas.Dia],
        titulo: String,
        iniciales: Correcciones?,
        onHecho: @escaping (String) -> Void,
        onRetirada: @escaping () -> Void
    ) {
        self.modulo = modulo
        self.registro = registro
        self.dias = dias
        self.titulo = titulo
        self.onHecho = onHecho
        self.onRetirada = onRetirada
        let directa = CorregirReglas.directa(iniciales)
        _datos = State(initialValue: iniciales)
        _dia = State(initialValue: registro)
        _elegida = State(initialValue: directa)
        _borrador = State(initialValue: directa.map { CorregirReglas.borrador($0) } ?? CorregirReglas.Borrador())
    }

    private var enLinea: Bool { red.isOnline || DemoMode.isActive }

    private var falta: String? {
        guard let elegida else { return nil }
        if !enLinea { return CorregirReglas.sinConexion }
        return CorregirReglas.falta(elegida, borrador, minimo: CorregirReglas.minimo(datos))
    }

    var body: some View {
        Group {
            if let elegida {
                formulario(elegida)
            } else {
                lista
            }
        }
        .task(id: dia) { await cargar() }
    }

    // MARK: Qué corregir

    private var lista: some View {
        NxSheet(
            title: datos?.titulo ?? titulo,
            cancelLabel: "Cerrar",
            size: .alta,
            dismissDisabled: ocupado,
            onCancel: { dismiss() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if !dias.isEmpty {
                    NxFilterBar {
                        ForEach(dias) { opcion in
                            NxFilterPill(label: opcion.etiqueta, selected: opcion.valor == dia) {
                                guard !ocupado, opcion.valor != dia else { return }
                                datos = nil
                                error = nil
                                dia = opcion.valor
                            }
                        }
                    }
                    .nxSangradoHorizontal()
                }
                if let error { textoDeError(error) }
                if datos == nil {
                    if error == nil {
                        NxSkeletonList(itemCount: 2)
                    } else {
                        NxTextButton("Reintentar") { Task { await cargar() } }
                    }
                } else {
                    let peticiones = CorregirReglas.solicitudes(datos)
                    let opciones = CorregirReglas.opciones(datos)
                    ForEach(peticiones, id: \.self) { tarjeta($0) }
                    if !opciones.isEmpty {
                        NxFormGroup {
                            ForEach(Array(opciones.enumerated()), id: \.offset) { indice, opcion in
                                if indice > 0 { NxInsetDivider() }
                                fila(opcion)
                            }
                        }
                    } else if peticiones.isEmpty {
                        Text(CorregirReglas.nada)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private func fila(_ opcion: OpcionCorreccion) -> some View {
        Button {
            error = nil
            borrador = CorregirReglas.borrador(opcion)
            elegida = opcion
        } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(opcion.titulo ?? "")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                    Text(CorregirReglas.detalle(opcion))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
            .frame(minHeight: 60)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(ocupado)
    }

    private func tarjeta(_ solicitud: SolicitudCorreccion) -> some View {
        let pendiente = solicitud.estado == "pendiente"
        return NxFormGroup {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(solicitud.titulo ?? "")
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                        if let texto = solicitud.respuesta?.nilSiVacio ?? solicitud.motivo?.nilSiVacio {
                            Text(texto)
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.fg2)
                        }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    NxStatusChip(text: pendiente ? "En espera" : "No se aprobó", tone: pendiente ? .warning : .danger)
                        .fixedSize()
                }
                if pendiente, let id = solicitud.id {
                    Button("Retirar petición") { retirar(id) }
                        .buttonStyle(NxTextButtonStyle(tint: NxColors.dangerText))
                        .disabled(ocupado)
                        .padding(.leading, -12)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    // MARK: El formulario

    private func formulario(_ opcion: OpcionCorreccion) -> some View {
        NxSheet(
            title: opcion.titulo ?? "Corregir",
            actionLabel: opcion.boton ?? "Corregir",
            actionEnabled: falta == nil && !ocupado,
            actionLoading: ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: ocupado,
            onCancel: { dismiss() },
            onAction: { enviar(opcion) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let detalle = opcion.detalle?.nilSiVacio { nota(detalle) }
                if CorregirReglas.sePide(opcion) {
                    nota("Se lo pedimos a \(CorregirReglas.aQuien(opcion)). Te avisamos en cuanto responda.")
                }
                ForEach(opcion.campos ?? [], id: \.self) { campo in
                    if let clave = campo.clave { filaDeCampo(campo, clave: clave) }
                }
                if opcion.pideMotivo == true {
                    CampoDelineado(
                        etiqueta: "Qué pasó",
                        texto: $borrador.motivo,
                        ayuda: "Por ejemplo: la cerré sin querer.",
                        multilinea: true,
                        minLineas: 3,
                        habilitado: !ocupado,
                        maxLargo: CorregirReglas.motivoMaximo
                    )
                }
                if let error { textoDeError(error) }
            }
        }
        .onChange(of: borrador) { _, _ in error = nil }
    }

    private func filaDeCampo(_ campo: CampoCorreccion, clave: String) -> some View {
        let esHora = campo.tipo == "hora"
        let etiqueta = campo.etiqueta?.nilSiVacio ?? (esHora ? "Hora" : "Día")
        let puesto = borrador.campos[clave] ?? ""
        let actual = esHora ? CorregirReglas.fecha(deHora: puesto, ahora: NxClock.now) : AttendanceClock.date(fromDay: puesto)
        let guardar: (Date) -> Void = {
            borrador.campos[clave] = esHora ? CorregirReglas.hora($0) : AttendanceClock.dayString($0)
        }
        return NxFormGroup {
            NxFormRow(etiqueta, trailing: {
                if let actual {
                    DatePicker(
                        etiqueta,
                        selection: Binding(get: { actual }, set: guardar),
                        displayedComponents: esHora ? .hourAndMinute : .date
                    )
                    .labelsHidden()
                    .tint(NxColors.brand)
                    .environment(\.timeZone, AttendanceClock.zone)
                    .environment(\.calendar, AttendanceClock.calendar)
                    .environment(\.locale, Locale(identifier: "es_MX"))
                    .disabled(ocupado)
                } else {
                    // Sin dato no se enseña la hora de ahora como si ya estuviera elegida.
                    NxTextButton("Elegir") { guardar(NxClock.now) }
                }
            })
        }
    }

    private func nota(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func textoDeError(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.dangerText)
            .fixedSize(horizontal: false, vertical: true)
    }

    // MARK: Red

    @MainActor
    private func cargar() async {
        let pedido = dia
        do {
            let nuevos = try await CorreccionesRepository.shared.ver(modulo, registro: pedido)
            guard pedido == dia, !Task.isCancelled else { return }
            datos = nuevos
            if elegida == nil { error = nil }
        } catch {
            guard pedido == dia, !Task.isCancelled, elegida == nil else { return }
            datos = nil
            self.error = error.toUserMessage(fallback: "No se pudo ver qué se puede corregir")
        }
    }

    private func enviar(_ opcion: OpcionCorreccion) {
        // Doble toque: la hoja ya está enviando.
        guard !ocupado, falta == nil else { return }
        let cuerpo = CorregirReglas.cuerpo(opcion, borrador)
        let destino = dia
        ocupado = true
        error = nil
        Task { @MainActor in
            do {
                let mensaje = try await CorreccionesRepository.shared.corregir(modulo, registro: destino, cuerpo: cuerpo)
                ocupado = false
                onHecho(mensaje)
                dismiss()
            } catch {
                ocupado = false
                self.error = error.toUserMessage(fallback: "No se pudo corregir")
            }
        }
    }

    private func retirar(_ id: Int) {
        guard !ocupado else { return }
        ocupado = true
        error = nil
        Task { @MainActor in
            do {
                try await CorreccionesRepository.shared.cancelar(id)
                ocupado = false
                await cargar()
                onRetirada()
            } catch {
                ocupado = false
                self.error = error.toUserMessage(fallback: "No se pudo retirar tu petición")
            }
        }
    }
}
