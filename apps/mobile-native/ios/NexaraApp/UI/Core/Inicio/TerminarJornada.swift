import SwiftUI

/// Salir de la jornada no es salir de la actividad (Adam, 01-11-2026): «se confunden y marcan salida
/// en asistencia en lugar de salida de su actividad». Mockup aprobado, Programa Velocidad Core Ola 3.
/// Espejo de `TerminarJornada.kt`, con los mismos textos.
enum TerminarJornadaRules {
    /// La propia persona deshace su salida dentro de este tiempo; después, su jefe con motivo.
    static let ventanaDeshacer: TimeInterval = 10 * 60

    /// Por su nombre (nadie se sabe los folios); sin título, el folio.
    private static func nombres(_ lista: [ActividadEnRiesgo]?) -> [String] {
        (lista ?? []).compactMap { a in
            let titulo = a.titulo.trimmingCharacters(in: .whitespacesAndNewlines)
            if !titulo.isEmpty {
                return "«\(titulo.count > 48 ? titulo.prefix(47).trimmingCharacters(in: .whitespaces) + "…" : titulo)»"
            }
            let folio = a.folio.trimmingCharacters(in: .whitespacesAndNewlines)
            return folio.isEmpty ? nil : folio
        }
    }

    private static func claves(_ lista: [ActividadEnRiesgo]?) -> Set<String> {
        Set((lista ?? []).map { "\($0.id)|\($0.folio)" })
    }

    /// Lo que se cierra, antes de cerrarlo: «Entraste 08:52 · llevas 6 h 12 min». Sin entrada legible no se inventa.
    static func textoDelDia(_ entrada: Date?, ahora: Date) -> String? {
        guard let entrada else { return nil }
        let llevas = NxFormat.duracion(segundos: max(0, ahora.timeIntervalSince(entrada)))
        return "Entraste \(AttendanceClock.shortTime(entrada)) · llevas \(llevas)"
    }

    /// «Si sigues: se detiene el reloj de «Revisar el NVR» y queda «No cumplida» porque vence hoy…».
    static func textoSiSigues(_ riesgo: RiesgoSalida?) -> String? {
        let corriendo = nombres(riesgo?.corriendo)
        let porCerrar = nombres(riesgo?.porCerrar)
        if corriendo.isEmpty && porCerrar.isEmpty { return nil }
        func lista(_ folios: [String]) -> String {
            folios.count < 2 ? folios.joined() : folios.dropLast().joined(separator: ", ") + " y " + (folios.last ?? "")
        }
        var partes: [String] = []
        if corriendo.count == 1 { partes.append("se detiene el reloj de \(corriendo[0])") }
        if corriendo.count > 1 { partes.append("se detienen los relojes de \(lista(corriendo))") }
        let mismas = claves(riesgo?.corriendo) == claves(riesgo?.porCerrar)
        if !porCerrar.isEmpty {
            if mismas && porCerrar.count == 1 {
                partes.append("queda «No cumplida» porque vence hoy y no la has entregado")
            } else if mismas {
                partes.append("quedan «No cumplida» porque vencen hoy y no las has entregado")
            } else if porCerrar.count == 1 {
                partes.append("\(porCerrar[0]) queda «No cumplida» porque vence hoy y no la has entregado")
            } else {
                partes.append("\(lista(porCerrar)) quedan «No cumplida» porque vencen hoy y no las has entregado")
            }
        }
        return "Si sigues: " + partes.joined(separator: mismas ? " y " : "; además, ") + "."
    }

    /// Lo que vence hoy sin empezar no se «termina»: se abre.
    static func etiquetaTerminar(_ riesgo: RiesgoSalida?) -> String {
        (riesgo?.corriendo ?? []).isEmpty ? "Ver la actividad" : "Terminar la actividad"
    }

    static func subtitulo(_ riesgo: RiesgoSalida?) -> String {
        guard textoSiSigues(riesgo) != nil else { return "Es tu salida del día." }
        return (riesgo?.corriendo ?? []).isEmpty
            ? "Es tu salida del día. Te queda trabajo de hoy sin entregar."
            : claves(riesgo?.corriendo).union(claves(riesgo?.porCerrar)).count > 1
                ? "Es tu salida del día. Tus actividades siguen abiertas."
                : "Es tu salida del día. Tu actividad sigue abierta."
    }

    /// A cuál lleva «Terminar la actividad»: la que corre o, si ninguna, la que vence.
    static func actividadParaTerminar(_ riesgo: RiesgoSalida?) -> Int? {
        let todas = (riesgo?.corriendo ?? []) + (riesgo?.porCerrar ?? [])
        return todas.first { $0.id > 0 }?.id
    }

    /// Minutos que quedan para deshacerla (al menos 1), o nil si ya no se puede.
    static func minutosParaDeshacer(_ salidaIso: String?, ahora: Date) -> Int? {
        guard let salida = AttendanceClock.parse(salidaIso) else { return nil }
        // Contra el reloj de la app: quien llama pasa el del `TimelineView` (el del teléfono); en el demo manda el fijo.
        // La hora de la salida es la del servidor: con el reloj del teléfono atrasado queda «en el futuro» y el botón no salía nunca.
        let pasados = max(0, NxClock.resolve(ahora).timeIntervalSince(salida))
        if pasados > ventanaDeshacer { return nil }
        return max(1, Int(((ventanaDeshacer - pasados) / 60).rounded(.up)))
    }

    /// Sin señal todavía no se registró: decir «registrada» hacía creer que ya estaba.
    static func mensajeChecada(_ type: String, queued: Bool, message: String) -> String {
        if queued {
            return type == "salida"
                ? "Sin señal: tu salida se enviará en cuanto vuelva la red"
                : "Sin señal: tu entrada se enviará en cuanto vuelva la red"
        }
        if !message.isEmpty { return message }
        return type == "entrada" ? "Entrada registrada" : "Salida registrada"
    }

    static func mensajeDeshecha(_ regresadas: [String?]) -> String {
        let folios = regresadas.compactMap { $0 }
        if folios.isEmpty { return "Tu jornada sigue abierta" }
        if folios.count == 1 { return "Tu jornada sigue abierta y \(folios[0]) ya no queda «No cumplida»" }
        return "Tu jornada sigue abierta y \(folios.joined(separator: ", ")) ya no quedan «No cumplida»"
    }
}

/// Lo de dentro de la hoja, sin estado propio. «Tomar foto» y «Cancelar» van en la barra de la hoja
/// (`NxSheet`); aquí solo el texto, el aviso de lo que se detiene y, si aplica, cerrar aun con la actividad abierta
/// como segunda opción (terminar la actividad es la acción de la barra).
struct TerminarJornadaContenido: View {
    let riesgo: RiesgoSalida?
    let cargando: Bool
    /// «Entraste 08:52 · llevas 6 h 12 min». En Asistencia no va: ahí están las tres cajas.
    var delDia: String?
    /// Con una actividad abierta el botón grande es terminarla; cerrar así queda como segunda opción.
    let onCerrarIgual: (() -> Void)?

    var body: some View {
        let nota = TerminarJornadaRules.textoSiSigues(riesgo)
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if let delDia {
                Text(delDia)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Text(TerminarJornadaRules.subtitulo(riesgo))
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
            if cargando {
                ProgressView()
                    .controlSize(.small)
                    .tint(NxColors.brand)
                    .frame(maxWidth: .infinity)
                    .padding(4)
            }
            if let nota {
                Text(nota)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(NxSpacing.m)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            }
            if nota != nil, let onCerrarIgual {
                // Dos salidas claras: terminarla (la acción de la hoja) o irse dejándola abierta.
                NxSecondaryButton("Salir sin terminarla", fullWidth: true, tint: NxColors.dangerText, action: onCerrarIgual)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Lee qué se detiene y lo dice antes de abrir la cámara. Si no se puede leer (sin señal), se puede
/// salir igual: lo capturado sin conexión no se frena. Hoja única (`NxSheet`): título centrado, «Cancelar» arriba a
/// la izquierda y «Tomar foto» arriba a la derecha.
private struct TerminarJornadaHoja: View {
    @ObservedObject var vm: AttendanceVM
    let onTerminarActividad: ((Int) -> Void)?
    let onConfirmar: () -> Void
    let onCerrar: () -> Void

    @State private var riesgo: RiesgoSalida?
    @State private var cargando = true

    private var terminarActividad: (() -> Void)? {
        guard TerminarJornadaRules.textoSiSigues(riesgo) != nil,
              let id = TerminarJornadaRules.actividadParaTerminar(riesgo), let abrir = onTerminarActividad else {
            return nil
        }
        return { abrir(id) }
    }

    var body: some View {
        NxSheet(
            // El botón dice lo que sigue: la foto. «Cerrar jornada» era un tercer nombre para «Terminar jornada».
            title: "Tu salida",
            actionLabel: terminarActividad == nil ? "Tomar foto" : TerminarJornadaRules.etiquetaTerminar(riesgo),
            actionEnabled: !cargando,
            disabledReason: "Revisando qué se detiene…",
            size: .ajustada,
            onCancel: onCerrar,
            onAction: terminarActividad ?? onConfirmar
        ) {
            TerminarJornadaContenido(
                riesgo: riesgo,
                cargando: cargando,
                delDia: TerminarJornadaRules.textoDelDia(AttendanceClock.parse(vm.inicioIso), ahora: NxClock.now),
                onCerrarIgual: terminarActividad == nil ? nil : onConfirmar
            )
        }
        .task {
            riesgo = await vm.riesgoSalida()
            cargando = false
        }
    }
}

/// Presenta la hoja y deja lo que se eligió para cuando ya se cerró: abrir la cámara (o el detalle de
/// la actividad) en el mismo instante en que se cierra una hoja no la presenta.
private struct TerminarJornadaHojaModifier: ViewModifier {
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
            TerminarJornadaHoja(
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
    /// La hoja «¿Cerrar tu jornada?». `onConfirmar` sigue el camino de siempre: permiso y cámara.
    @MainActor
    func terminarJornadaHoja(
        isPresented: Binding<Bool>,
        vm: AttendanceVM,
        onTerminarActividad: ((Int) -> Void)?,
        onConfirmar: @escaping () -> Void
    ) -> some View {
        modifier(TerminarJornadaHojaModifier(
            isPresented: isPresented,
            vm: vm,
            onTerminarActividad: onTerminarActividad,
            onConfirmar: onConfirmar
        ))
    }
}
