import SwiftUI

/// «Control de la semana»: la gente con sus faltas y horas; al tocar a alguien se corrigen sus días, sus descuentos y su pago. Al
/// final, cerrar o reabrir. Una sola hoja que cambia de paso. Espejo de `ControlSemanaHoja.kt`.
struct ControlSemanaView: View {
    typealias Reglas = ControlSemanaReglas

    private enum Paso: Equatable {
        case dia(String), descuento, ajuste, nota, reabrir
    }

    let lunes: String
    var personaInicial: Int?
    let onCambio: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var datos: ControlSemana?
    @State private var errorCarga: String?
    @State private var intento = 0
    @State private var persona: Int?
    @State private var paso: Paso?
    @State private var ocupado = false
    @State private var error: String?
    @State private var aviso: String?
    @State private var cerrando = false
    // Los formularios cortos: se limpian al abrirlos.
    @State private var texto = ""
    @State private var importe = ""
    @State private var signo = 0

    init(lunes: String, personaInicial: Int? = nil, onCambio: @escaping () -> Void) {
        self.lunes = lunes
        self.personaInicial = personaInicial
        self.onCambio = onCambio
        _persona = State(initialValue: personaInicial)
    }

    private var fila: FilaControl? {
        guard let persona else { return nil }
        return datos?.filas?.first { $0.userId == persona }
    }

    var body: some View {
        contenido
            .task(id: intento) { await cargar() }
            .confirmationDialog("¿Cerrar la semana?", isPresented: $cerrando, titleVisibility: .visible) {
                Button("Sí, cerrar") { cerrar() }
                Button("Todavía no", role: .cancel) {}
            } message: {
                Text(Reglas.textoCierre(datos?.filas ?? []))
            }
    }

    @ViewBuilder
    private var contenido: some View {
        if datos != nil, paso == .reabrir {
            hojaReabrir
        } else if let datos, let fila, let id = fila.userId {
            switch paso {
            case .dia(let fecha)?: hojaDia(fila, id: id, fecha: fecha)
            case .descuento?: hojaDescuento(fila, id: id)
            case .ajuste?: hojaAjuste(fila, id: id)
            case .nota?: hojaNota(fila, id: id)
            default: hojaPersona(fila, id: id, c: datos)
            }
        } else {
            hojaEquipo
        }
    }

    // MARK: El equipo

    private var hojaEquipo: some View {
        NxSheet(
            title: "Control de la semana",
            cancelLabel: "Cerrar",
            size: .completa,
            dismissDisabled: ocupado,
            onCancel: { dismiss() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                nota(HorariosReglas.tituloSemana(lunes))
                if let errorCarga {
                    NxErrorBlock(message: errorCarga, onRetry: {
                        self.errorCarga = nil
                        intento += 1
                    })
                } else if let datos {
                    equipo(datos)
                } else {
                    NxSkeletonList(itemCount: 6, itemHeight: 56)
                }
            }
        }
    }

    @ViewBuilder
    private func equipo(_ c: ControlSemana) -> some View {
        let filas = c.filas ?? []
        if filas.isEmpty {
            nota("No hay personas con nómina en esta semana.")
        } else {
            nota(Reglas.estado(c))
            if personaInicial != nil { nota("Esa persona no está en la nómina de esta semana.", color: NxColors.warningText) }
            if let aviso { nota(aviso, color: NxColors.fg) }
            ErrorEnHoja(texto: error)
            NxFormGroup {
                ForEach(Array(filas.enumerated()), id: \.offset) { indice, f in
                    if indice > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: f.nombre ?? "Sin nombre",
                        subtitulo: Reglas.resumenPersona(f),
                        chevron: true,
                        onClick: { abrir(f) }
                    )
                }
            }
            .disabled(ocupado)
            if c.permisos?.cerrar == true, !Reglas.cerrada(c) {
                NxSecondaryButton("Cerrar la semana", loading: ocupado, enabled: !ocupado, fullWidth: true) { cerrando = true }
            }
            if c.permisos?.reabrir == true, Reglas.cerrada(c) {
                NxSecondaryButton("Reabrir la semana", enabled: !ocupado, fullWidth: true) { ir(.reabrir) }
            }
        }
    }

    // MARK: Una persona

    private func hojaPersona(_ f: FilaControl, id: Int, c: ControlSemana) -> some View {
        let editar = c.permisos?.editar == true
        return NxSheet(
            title: f.nombre ?? "Sin nombre",
            cancelLabel: "Atrás",
            size: .completa,
            swipeDisabled: true,
            onCancel: volverAlEquipo
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                nota(Reglas.resumenPersona(f))
                if !editar {
                    nota(Reglas.cerrada(c)
                        ? "La semana está cerrada: para corregir hay que reabrirla."
                        : "Solo consulta: corregir es de dirección y RH.")
                }
                if let aviso { nota(aviso, color: NxColors.fg) }
                ErrorEnHoja(texto: error)
                dias(f, editar: editar)
                if c.permisos?.verMontos == true { descuentos(f, id: id, editar: editar) }
                notaDeSemana(f, editar: editar)
                ForEach(Array((f.avisos ?? []).enumerated()), id: \.offset) { _, texto in nota(texto) }
            }
            .disabled(ocupado)
        }
    }

    @ViewBuilder
    private func dias(_ f: FilaControl, editar: Bool) -> some View {
        let lista = f.dias ?? []
        if !lista.isEmpty {
            NxFormGroup(header: "Días") {
                ForEach(Array(lista.enumerated()), id: \.offset) { indice, d in
                    if indice > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: HorariosReglas.diaConMayuscula(d.fecha),
                        subtitulo: Reglas.detalleDia(d),
                        chevron: editar,
                        onClick: editar ? { ir(.dia(d.fecha ?? "")) } : nil,
                        leading: { EmptyView() },
                        trailing: {
                            Text(d.lugar ?? "Sin dato")
                                .font(NxType.bodyMedium)
                                .foregroundStyle(d.lugar == "Falta" ? NxColors.warningText : NxColors.fg)
                        }
                    )
                }
            }
        }
    }

    @ViewBuilder
    private func descuentos(_ f: FilaControl, id: Int, editar: Bool) -> some View {
        let lista = f.descuentos ?? []
        NxFormGroup(header: "Descuentos") {
            if lista.isEmpty { NxFila(titulo: "Sin descuentos esta semana") }
            ForEach(Array(lista.enumerated()), id: \.offset) { indice, d in
                if indice > 0 { NxInsetDivider() }
                NxFila(
                    titulo: d.concepto ?? "",
                    subtitulo: "\(HorariosReglas.pesos(d.monto)) · \(Reglas.detalleDescuento(d))",
                    leading: { EmptyView() },
                    trailing: {
                        if editar, d.sugerido != true || d.aceptado == true, let descuento = d.id {
                            NxTextButton("Quitar", tint: NxColors.dangerText) { quitar(descuento) }
                        }
                    }
                )
            }
        }
        if editar {
            let sugeridos = Reglas.porAceptar(f)
            if !sugeridos.isEmpty {
                let total = Dinero.pesos(sugeridos.reduce(0) { $0 + Reglas.centavos($1.monto) })
                NxSecondaryButton("Aceptar los sugeridos (\(total))", loading: ocupado, enabled: !ocupado, fullWidth: true) { aceptar(id) }
            }
            NxTextButton("Agregar descuento") { ir(.descuento) }
            NxFormGroup(header: "Pago") {
                NxFila(
                    titulo: "Ajustar lo que se le paga",
                    subtitulo: "Sumar o restar, con su motivo",
                    chevron: true,
                    onClick: { ir(.ajuste) }
                )
            }
        }
    }

    @ViewBuilder
    private func notaDeSemana(_ f: FilaControl, editar: Bool) -> some View {
        let actual = f.notaFila ?? ""
        if editar || !actual.isEmpty {
            NxFormGroup(header: "Nota") {
                NxFila(
                    titulo: actual.isEmpty ? "Agregar una nota de la semana" : actual,
                    chevron: editar,
                    onClick: editar ? { ir(.nota, texto: actual) } : nil
                )
            }
        }
    }

    // MARK: Pasos

    /// Tocar un lugar lo guarda; no hay botón aparte.
    private func hojaDia(_ f: FilaControl, id: Int, fecha: String) -> some View {
        let d = f.dias?.first { $0.fecha == fecha } ?? DiaControl(fecha: fecha)
        return NxSheet(
            title: HorariosReglas.diaConMayuscula(fecha),
            cancelLabel: "Atrás",
            size: .completa,
            swipeDisabled: true,
            onCancel: volver
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                nota(Reglas.detalleDia(d))
                ErrorEnHoja(texto: error)
                NxFormGroup(header: "¿Qué fue ese día?") {
                    NxChoiceList(
                        opciones: Reglas.lugares.map { NxOpcion(id: $0, titulo: $0) },
                        seleccion: d.lugar,
                        habilitado: !ocupado
                    ) { lugar in
                        if lugar != d.lugar { cambiarDia(id, fecha: fecha, lugar: lugar) }
                    }
                }
                if d.lugarOrigen == "manual" {
                    NxTextButton("Volver a lo que calcula el sistema") { cambiarDia(id, fecha: fecha, lugar: nil) }
                }
                if ocupado { nota("Guardando…") }
            }
            .disabled(ocupado)
        }
    }

    private func hojaDescuento(_ f: FilaControl, id: Int) -> some View {
        let falta = Reglas.faltaDescuento(concepto: texto, importe: importe)
        return formulario("Agregar descuento", quien: f.nombre, accion: "Agregar", falta: falta, guardar: {
            guard let centavos = Dinero.parsearCentavos(importe) else { return }
            let concepto = Reglas.limpio(texto)
            hacer("No se pudo agregar el descuento") {
                try await ControlSemanaRepository.agregarDescuento(lunes, userId: id, concepto: concepto, centavos: centavos)
                return nil
            }
        }) {
            CampoDelineado(etiqueta: "Concepto (préstamo, uniforme…)", texto: $texto, habilitado: !ocupado, maxLargo: 120)
            CampoImporte(titulo: "¿Cuánto?", crudo: $importe, ayuda: nil, error: nil, habilitado: !ocupado)
        }
    }

    private func hojaAjuste(_ f: FilaControl, id: Int) -> some View {
        let falta = Reglas.faltaAjuste(importe: importe, motivo: texto)
        return formulario("Ajustar pago", quien: f.nombre, accion: "Guardar", falta: falta, guardar: {
            guard let centavos = Dinero.parsearCentavos(importe) else { return }
            let motivo = Reglas.limpio(texto)
            let conSigno = signo == 1 ? -centavos : centavos
            hacer("No se pudo ajustar el pago") {
                try await ControlSemanaRepository.ajustarPago(lunes, userId: id, centavos: conSigno, motivo: motivo)
                return "Ajuste guardado."
            }
        }) {
            NxSegmented(options: ["Sumar", "Restar"], selection: $signo)
            CampoImporte(titulo: "¿Cuánto?", crudo: $importe, ayuda: nil, error: nil, habilitado: !ocupado)
            CampoDelineado(etiqueta: "Motivo", texto: $texto, habilitado: !ocupado, maxLargo: 500)
            nota("Queda en «Cómo se calculó» con tu nombre. Para deshacerlo, haz otro ajuste al revés.")
        }
    }

    private func hojaNota(_ f: FilaControl, id: Int) -> some View {
        let falta = Reglas.limpio(texto) == Reglas.limpio(f.notaFila ?? "") ? "Todavía no cambias nada" : nil
        return formulario("Nota de la semana", quien: f.nombre, accion: "Guardar", falta: falta, guardar: {
            let nueva = Reglas.limpio(texto)
            hacer("No se pudo guardar la nota") {
                try await ControlSemanaRepository.guardarNota(lunes, userId: id, nota: nueva)
                return nil
            }
        }) {
            CampoDelineado(etiqueta: "Nota", texto: $texto, multilinea: true, minLineas: 3, habilitado: !ocupado, maxLargo: 500)
        }
    }

    private var hojaReabrir: some View {
        formulario("Reabrir la semana", quien: nil, accion: "Reabrir", falta: Reglas.faltaReabrir(texto), guardar: {
            let motivo = Reglas.limpio(texto)
            hacer("No se pudo reabrir la semana") {
                let avisos = try await ControlSemanaRepository.reabrir(lunes, motivo: motivo)
                return avisos.isEmpty ? "Semana reabierta: ya se puede corregir." : avisos.joined(separator: " ")
            }
        }) {
            nota("Los pagos que ya se hicieron no se tocan.")
            CampoDelineado(etiqueta: "Motivo", texto: $texto, multilinea: true, minLineas: 3, habilitado: !ocupado, maxLargo: 300)
        }
    }

    private func formulario<Campos: View>(
        _ titulo: String, quien: String?, accion: String, falta: String?, guardar: @escaping () -> Void, @ViewBuilder campos: () -> Campos
    ) -> some View {
        NxSheet(
            title: titulo,
            cancelLabel: "Atrás",
            actionLabel: accion,
            actionEnabled: falta == nil && !ocupado,
            actionLoading: ocupado,
            disabledReason: falta,
            size: .completa,
            swipeDisabled: true,
            onCancel: volver,
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let quien { nota(quien) }
                campos()
                ErrorEnHoja(texto: error)
            }
        }
    }

    private func nota(_ texto: String, color: Color = NxColors.muted) -> some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(color)
            .fixedSize(horizontal: false, vertical: true)
    }

    // MARK: Acciones

    private func abrir(_ f: FilaControl) {
        error = nil
        aviso = nil
        persona = f.userId
    }

    private func ir(_ destino: Paso, texto inicial: String = "") {
        guard !ocupado else { return }
        error = nil
        texto = inicial
        importe = ""
        signo = 0
        paso = destino
    }

    private func volver() {
        guard !ocupado else { return }
        error = nil
        paso = nil
    }

    private func volverAlEquipo() {
        guard !ocupado else { return }
        error = nil
        aviso = nil
        if personaInicial != nil { dismiss() } else { persona = nil }
    }

    private func cambiarDia(_ id: Int, fecha: String, lugar: String?) {
        hacer("No se pudo cambiar el día") {
            try await ControlSemanaRepository.cambiarDia(lunes, userId: id, fecha: fecha, lugar: lugar)
            return nil
        }
    }

    private func aceptar(_ id: Int) {
        hacer("No se pudieron aceptar los descuentos") {
            try await ControlSemanaRepository.aceptarSugeridos(lunes, userId: id)
            return nil
        }
    }

    private func quitar(_ descuento: String) {
        hacer("No se pudo quitar el descuento") {
            try await ControlSemanaRepository.quitarDescuento(descuento)
            return nil
        }
    }

    private func cerrar() {
        hacer("No se pudo cerrar la semana") {
            Reglas.resultadoCierre(try await ControlSemanaRepository.cerrar(lunes))
        }
    }

    /// Guarda y vuelve a leer: lo que se ve siempre es lo que dejó el servidor.
    private func hacer(_ falla: String, _ accion: @escaping () async throws -> String?) {
        guard !ocupado else { return }
        ocupado = true
        error = nil
        aviso = nil
        Task { @MainActor in
            do {
                aviso = try await accion()
                paso = nil
                onCambio()
                intento += 1
            } catch {
                self.error = error.toUserMessage(fallback: falla)
            }
            ocupado = false
        }
    }

    @MainActor
    private func cargar() async {
        do {
            let leidos = try await ControlSemanaRepository.semana(lunes)
            guard !Task.isCancelled else { return }
            datos = leidos
            errorCarga = nil
        } catch {
            if Task.isCancelled { return }
            // Con dinero no se deja lo viejo a la vista.
            datos = nil
            errorCarga = error.toUserMessage(fallback: "No se pudo leer la semana")
        }
    }
}

/// La gente de la semana puesta en la propia pantalla (RH no ve dinero): quien faltó va primero y un toque abre sus días.
struct EquipoDeLaSemana: View {
    let lunes: String
    let vuelta: Int
    let onAbrir: (Int) -> Void

    @State private var datos: ControlSemana?
    @State private var error: String?
    @State private var intento = 0

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if let error {
                NxErrorBlock(message: error, onRetry: { self.error = nil; intento += 1 })
            } else if let datos {
                let grupos = ControlSemanaReglas.porFaltas(datos.filas ?? [])
                if grupos.conFalta.isEmpty, grupos.sinFalta.isEmpty {
                    Text("No hay personas con nómina en esta semana.")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                } else {
                    Text(ControlSemanaReglas.resumenEquipo(datos.filas ?? []))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                if !grupos.conFalta.isEmpty { grupo("Con faltas · \(grupos.conFalta.count)", grupos.conFalta) }
                if !grupos.sinFalta.isEmpty { grupo("Sin faltas · \(grupos.sinFalta.count)", grupos.sinFalta) }
            } else {
                NxSkeletonList(itemCount: 6, itemHeight: 56)
            }
        }
        .task(id: "\(vuelta)-\(intento)") {
            do {
                let leidos = try await ControlSemanaRepository.semana(lunes)
                guard !Task.isCancelled else { return }
                datos = leidos
                error = nil
            } catch {
                guard !Task.isCancelled else { return }
                datos = nil
                self.error = error.toUserMessage(fallback: "No se pudo leer la semana")
            }
        }
    }

    private func grupo(_ titulo: String, _ filas: [FilaControl]) -> some View {
        NxFormGroup(header: titulo) {
            ForEach(Array(filas.enumerated()), id: \.offset) { indice, f in
                if indice > 0 { NxInsetDivider() }
                NxFila(
                    titulo: f.nombre ?? "Sin nombre",
                    subtitulo: ControlSemanaReglas.resumenPersona(f),
                    chevron: true,
                    onClick: { if let id = f.userId { onAbrir(id) } }
                )
            }
        }
    }
}
