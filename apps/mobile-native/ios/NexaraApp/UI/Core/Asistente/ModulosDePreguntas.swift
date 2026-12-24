import SwiftUI

/// Lo que le falta a la IA, una pregunta a la vez: se toca, se escribe otra cosa o se salta si es opcional. Espejo de
/// `ModulosDePreguntas.tsx` (web) y `ModulosDePreguntas.kt` (Android).
struct ModulosDePreguntas: View {
    let preguntas: [AsistentePregunta]
    /// De qué tarjetas es cada pregunta, si no es de todas.
    let deQuien: (AsistentePregunta) -> String?
    let habilitado: Bool
    /// El primer valor vacío: se saltó todo lo opcional.
    let alMandar: (String, [String]) -> Void

    @State private var respuestas: ModulosIaRules.Respuestas = [:]
    @State private var paso = 0
    /// Pregunta en la que se abrió «Otra respuesta».
    @State private var otra: String?
    @FocusState private var escribiendo: Bool

    private var n: Int { min(paso, max(0, preguntas.count - 1)) }
    private var varias: Bool { preguntas.count > 1 }

    var body: some View {
        if preguntas.indices.contains(n) {
            modulo(preguntas[n])
        }
    }

    private func modulo(_ q: AsistentePregunta) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text(varias ? "Me faltan \(preguntas.count) datos" : "Me falta un dato")
                        .font(NxType.labelMedium)
                        .accessibilityAddTraits(.isHeader)
                    Spacer()
                    if varias { Text("\(n + 1) de \(preguntas.count)").font(NxType.bodySmall) }
                }
                .foregroundStyle(NxColors.fg2)
                if varias { pasos }
                VStack(alignment: .leading, spacing: 4) {
                    Text(q.corta ?? q.texto)
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    if let quien = deQuien(q) {
                        Text("Para: \(quien)").font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                    }
                }
                .padding(.top, varias ? 0 : 6)
                .accessibilityElement(children: .combine)
            }
            switch ModulosIaRules.entrada(de: q) {
            case .opciones: opciones(q)
            case .numero: cantidad(q)
            case .texto: campo(q, varios: true)
            }
            pie(q)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .disabled(!habilitado)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("asistente-modulos")
    }

    // MARK: Piezas

    /// Un tramo por pregunta: verde contestada, apagado saltada; se toca para volver a ella.
    private var pasos: some View {
        HStack(spacing: 4) {
            ForEach(Array(preguntas.enumerated()), id: \.element.id) { i, x in
                let contestada = ModulosIaRules.estaContestada(x, respuestas)
                Button { irA(i) } label: {
                    Capsule()
                        .fill(contestada ? NxColors.success : (i == n ? NxColors.brand : NxColors.borderStrong))
                        .frame(height: i == n ? 6 : 4)
                        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(ModulosIaRules.titulo(de: x)), \(contestada ? "contestada" : (respuestas[x.id] == .saltada ? "saltada" : "pendiente"))")
                .accessibilityAddTraits(i == n ? .isSelected : [])
            }
        }
    }

    private func opciones(_ q: AsistentePregunta) -> some View {
        let dicha = escrita(q)
        return VStack(spacing: 8) {
            ForEach(q.opciones, id: \.self) { o in
                opcion(o, icono: dicha == o ? "checkmark" : nil, elegida: dicha == o) { elegir(o, en: q) }
            }
            if escribeOtra(q) {
                campo(q, varios: false)
            } else {
                opcion("Otra respuesta", icono: "pencil", elegida: false) {
                    otra = q.id
                    escribiendo = true
                }
            }
        }
    }

    private func opcion(_ texto: String, icono: String?, elegida: Bool, accion: @escaping () -> Void) -> some View {
        let forma = RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
        return Button(action: accion) {
            HStack(spacing: 12) {
                Text(texto)
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let icono {
                    Image(systemName: icono)
                        .foregroundStyle(elegida ? NxColors.brandText : NxColors.muted)
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(minHeight: 48)
            .background(elegida ? NxColors.brandSoft : NxColors.card, in: forma)
            .overlay(forma.strokeBorder(elegida ? NxColors.brand : NxColors.border, lineWidth: 1))
            .contentShape(forma)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(elegida ? .isSelected : [])
    }

    private func campo(_ q: AsistentePregunta, varios: Bool) -> some View {
        let forma = RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
        let texto = Binding<String>(
            get: {
                let dicha = escrita(q)
                return q.opciones.contains(dicha) ? "" : dicha
            },
            set: { poner(String($0.prefix(varios ? 500 : 300)), en: q) }
        )
        return TextField(q.ejemplo.map { "Ej. \($0)" } ?? "Escribe tu respuesta", text: texto, axis: varios ? .vertical : .horizontal)
            .lineLimit(varios ? 2...5 : 1...1)
            .font(NxType.bodyLarge)
            .foregroundStyle(NxColors.fg)
            .focused($escribiendo)
            .submitLabel(varios ? .return : .next)
            .onSubmit { if !varios { seguir(q) } }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .frame(minHeight: 48)
            .overlay(forma.strokeBorder(escribiendo ? NxColors.brand : NxColors.borderStrong, lineWidth: 1))
            .accessibilityLabel(varios ? ModulosIaRules.titulo(de: q) : "Otra respuesta: \(ModulosIaRules.titulo(de: q))")
    }

    /// Cuántos: con − y +, con los números más usados o escribiéndolo.
    private func cantidad(_ q: AsistentePregunta) -> some View {
        let dicha = escrita(q)
        let valor = Int(dicha) ?? 0
        let texto = Binding<String>(get: { escrita(q) }, set: { poner(ModulosIaRules.cantidadEscrita($0), en: q) })
        return VStack(spacing: 10) {
            HStack(spacing: 10) {
                redondo("minus", "Uno menos", activo: valor > 1) { poner(String(valor - 1), en: q) }
                TextField("0", text: texto)
                    .font(NxType.headlineSmall)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.center)
                    .keyboardType(.numberPad)
                    .focused($escribiendo)
                    .frame(width: 110, height: 52)
                    .overlay(
                        RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                            .strokeBorder(escribiendo ? NxColors.brand : NxColors.borderStrong, lineWidth: 1)
                    )
                    .accessibilityLabel(ModulosIaRules.titulo(de: q))
                redondo("plus", "Uno más", activo: valor < 9999) { poner(String(valor + 1), en: q) }
            }
            HStack(spacing: 6) {
                ForEach(ModulosIaRules.cantidades, id: \.self) { c in
                    NxFiltroChipM3(label: String(c), selected: valor == c) { poner(String(c), en: q) }
                }
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func redondo(_ icono: String, _ etiqueta: String, activo: Bool, accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            Image(systemName: icono)
                .font(NxType.titleMedium)
                .foregroundStyle(activo ? NxColors.fg : NxColors.muted)
                .frame(width: 52, height: 52)
                .background(NxColors.sunken, in: Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .disabled(!activo)
        .accessibilityLabel(etiqueta)
    }

    private func pie(_ q: AsistentePregunta) -> some View {
        let contestada = ModulosIaRules.estaContestada(q, respuestas)
        let alFinal = ModulosIaRules.esFinal(preguntas, actual: n, respuestas)
        return HStack(spacing: 8) {
            if varias && n > 0 { NxTextButton("Atrás") { irA(n - 1) } }
            Spacer(minLength: 0)
            if !q.obligatoria && !contestada { NxTextButton("Saltar") { saltar(q) } }
            if alFinal || contestada || ModulosIaRules.entrada(de: q) != .opciones || escribeOtra(q) {
                NxPrimaryButton(
                    !varias ? "Enviar respuesta" : (alFinal ? "Enviar respuestas" : "Siguiente"),
                    enabled: habilitado && (alFinal || contestada),
                    fullWidth: false
                ) { seguir(q) }
                    .accessibilityIdentifier("asistente-modulos-seguir")
            }
        }
    }

    // MARK: Contestar

    /// Tal como está escrita, con sus espacios: si no, no se podría teclear uno.
    private func escrita(_ q: AsistentePregunta) -> String {
        guard case .dicha(let texto)? = respuestas[q.id] else { return "" }
        return texto
    }

    private func escribeOtra(_ q: AsistentePregunta) -> Bool {
        let dicha = escrita(q)
        return ModulosIaRules.entrada(de: q) == .opciones && (otra == q.id || (!dicha.isEmpty && !q.opciones.contains(dicha)))
    }

    private func poner(_ valor: String, en q: AsistentePregunta) {
        respuestas[q.id] = .dicha(valor)
    }

    private func irA(_ i: Int) {
        escribiendo = false
        paso = i
    }

    private func mandar() {
        escribiendo = false
        alMandar(ModulosIaRules.componer(preguntas, respuestas), ModulosIaRules.omitidas(preguntas, respuestas))
    }

    private func elegir(_ opcion: String, en q: AsistentePregunta) {
        NxHaptics.tick()
        otra = nil
        poner(opcion, en: q)
        // Una sola pregunta se contesta con un toque.
        if varias { irA(ModulosIaRules.siguiente(preguntas, desde: n, respuestas)) } else { mandar() }
    }

    private func saltar(_ q: AsistentePregunta) {
        otra = nil
        respuestas[q.id] = .saltada
        if ModulosIaRules.quedaPendiente(preguntas, respuestas) {
            irA(ModulosIaRules.siguiente(preguntas, desde: n, respuestas))
        } else {
            mandar()
        }
    }

    private func seguir(_ q: AsistentePregunta) {
        guard habilitado else { return }
        if ModulosIaRules.esFinal(preguntas, actual: n, respuestas) {
            mandar()
        } else if ModulosIaRules.estaContestada(q, respuestas) {
            irA(ModulosIaRules.siguiente(preguntas, desde: n, respuestas))
        }
    }
}
