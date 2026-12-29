import SwiftUI

// MARK: - «Tu salida» (Asistencia «Obra», 20-12-2026)
//
// La hoja que se abre antes de cerrar la jornada: el mapa con tu punto y su precisión, la entrada, la hora de ahora (la
// salida) y lo trabajado, y debajo lo de siempre: qué se detiene si sigues («Si sigues: se detiene el reloj de AN-0156.») con
// «Terminar la actividad» y, en la barra de la hoja, «Cerrar jornada». Es el mismo camino que `.terminarJornadaHoja`
// (el de Inicio, que no se toca): `vm.riesgoSalida()` y las mismas reglas de `TerminarJornadaRules`; la salida se registra con
// el flujo de siempre (`onConfirmar`: permiso, foto y confirmación).

private struct AsistenciaTuSalidaContenido: View {
    @ObservedObject var vm: AttendanceVM
    @ObservedObject var posicion: AsistenciaPosicionModelo
    let riesgo: RiesgoSalida?
    let cargando: Bool
    let onCerrarIgual: (() -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            mapa
            cajas
            TerminarJornadaContenido(riesgo: riesgo, cargando: cargando, onCerrarIgual: onCerrarIgual)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var mapa: some View {
        let estado = AsistenciaPremiumReglas.estadoUbicacion(
            permiso: posicion.permiso,
            hayPunto: posicion.punto != nil,
            metros: posicion.precisionM
        )
        let precision = AsistenciaPremiumReglas.precisionTexto(posicion.precisionM)
        return ZStack {
            AsistenciaMapaPropio(punto: posicion.punto, alto: 112)
            AsistenciaCapaDeChips {
                AsistenciaFilaChips {
                    AsistenciaChipTexto(texto: estado.texto, tono: estado.tono)
                }
            } abajo: {
                AsistenciaFilaChips {
                    if let precision {
                        AsistenciaChipTexto(texto: precision, systemImage: AsisIcono.gps)
                    }
                }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
                .allowsHitTesting(false)
        )
    }

    /// Entrada · Salida (ahora) · Trabajadas. Si no caben las tres en una fila, una debajo de otra.
    private var cajas: some View {
        let entrada = AttendanceClock.parse(vm.inicioIso)
        let ahora = NxClock.now
        let trabajados = AsistenciaPremiumReglas.trabajadosSegundos(entrada: entrada, salida: nil, ahora: ahora)
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                caja("Entrada", entrada.map { AttendanceClock.shortTime($0) } ?? "—")
                caja("Salida", AttendanceClock.shortTime(ahora))
                caja("Trabajadas", entrada == nil ? "—" : AsistenciaPremiumReglas.horasTexto(trabajados) + " h")
            }
            VStack(spacing: 8) {
                caja("Entrada", entrada.map { AttendanceClock.shortTime($0) } ?? "—")
                caja("Salida", AttendanceClock.shortTime(ahora))
                caja("Trabajadas", entrada == nil ? "—" : AsistenciaPremiumReglas.horasTexto(trabajados) + " h")
            }
        }
    }

    private func caja(_ titulo: String, _ valor: String) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(titulo)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(1)
            Text(valor)
                .font(NxV2Type.cuerpoFuerte)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Lee qué se detiene y lo dice antes de abrir la cámara. Si no se puede leer (sin señal), se puede salir igual: lo capturado
/// sin conexión no se frena. Hoja única (`NxSheet`): título centrado, «Cancelar» arriba a la izquierda y «Cerrar jornada»
/// arriba a la derecha.
private struct AsistenciaTuSalidaHoja: View {
    @ObservedObject var vm: AttendanceVM
    let onTerminarActividad: ((Int) -> Void)?
    let onConfirmar: () -> Void
    let onCerrar: () -> Void

    @StateObject private var posicion = AsistenciaPosicionModelo()
    @State private var riesgo: RiesgoSalida?
    @State private var cargando = true
    @Environment(\.scenePhase) private var scenePhase

    private var terminarActividad: (() -> Void)? {
        guard TerminarJornadaRules.textoSiSigues(riesgo) != nil,
              let id = TerminarJornadaRules.actividadParaTerminar(riesgo), let abrir = onTerminarActividad else {
            return nil
        }
        return { abrir(id) }
    }

    var body: some View {
        NxSheet(
            title: "Tu salida",
            actionLabel: terminarActividad == nil ? "Cerrar jornada" : TerminarJornadaRules.etiquetaTerminar(riesgo),
            actionEnabled: !cargando,
            disabledReason: "Revisando qué se detiene…",
            size: .ajustada,
            onCancel: onCerrar,
            onAction: terminarActividad ?? onConfirmar
        ) {
            AsistenciaTuSalidaContenido(
                vm: vm,
                posicion: posicion,
                riesgo: riesgo,
                cargando: cargando,
                onCerrarIgual: terminarActividad == nil ? nil : onConfirmar
            )
        }
        .task {
            riesgo = await vm.riesgoSalida()
            cargando = false
        }
        .task { await posicion.seguir() }
        // Al volver a la app (tras dar el permiso en Ajustes) el chip no espera al siguiente tic.
        .onChange(of: scenePhase) { _, fase in
            if fase == .active { posicion.leerGuardada() }
        }
    }
}

/// Presenta la hoja y deja lo que se eligió para cuando ya se cerró: abrir la cámara (o el detalle de la actividad) en el
/// mismo instante en que se cierra una hoja no la presenta.
private struct AsistenciaTuSalidaModificador: ViewModifier {
    @Binding var isPresented: Bool
    @ObservedObject var vm: AttendanceVM
    let onTerminarActividad: ((Int) -> Void)?
    let onConfirmar: () -> Void

    @State private var despues: (() -> Void)?

    func body(content: Content) -> some View {
        content.sheet(isPresented: $isPresented, onDismiss: {
            let accion = despues
            despues = nil
            accion?()
        }) {
            AsistenciaTuSalidaHoja(
                vm: vm,
                onTerminarActividad: { id in
                    despues = {
                        if let abrir = onTerminarActividad { abrir(id) }
                    }
                    isPresented = false
                },
                onConfirmar: {
                    despues = onConfirmar
                    isPresented = false
                },
                onCerrar: { isPresented = false }
            )
        }
    }
}

extension View {
    /// La hoja «Tu salida» de Asistencia. `onConfirmar` sigue el camino de siempre: permiso y cámara.
    @MainActor
    func asistenciaTuSalidaHoja(
        isPresented: Binding<Bool>,
        vm: AttendanceVM,
        onTerminarActividad: ((Int) -> Void)?,
        onConfirmar: @escaping () -> Void
    ) -> some View {
        modifier(AsistenciaTuSalidaModificador(
            isPresented: isPresented,
            vm: vm,
            onTerminarActividad: onTerminarActividad,
            onConfirmar: onConfirmar
        ))
    }
}
