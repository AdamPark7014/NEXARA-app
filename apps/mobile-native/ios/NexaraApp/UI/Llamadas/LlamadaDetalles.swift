import SwiftUI

/// «Detalles» de la llamada, lo mismo que la columna derecha de la web: quién pide entrar, lo que el cliente le dijo a
/// la IA, quién está y las notas de la minuta mientras hablan. En el teléfono va en una hoja para no tapar a la gente.
struct LlamadaDetalles: View {
    let yoId: Int64
    /// Participante cuya entrada se está contestando (los dos botones quedan quietos mientras tanto).
    let admitiendo: Int64?
    let alAdmitir: (LlamadaParticipanteDto, Bool) -> Void
    let cerrar: () -> Void
    @ObservedObject private var centro = LlamadasCentro.shared

    var body: some View {
        NavigationStack {
            ScrollView {
                if let l = centro.llamada {
                    VStack(alignment: .leading, spacing: 22) {
                        ForEach(LlamadaMinuta.esperando(l), id: \.idEstable) { p in
                            LlamadaEspera(p: p, ocupado: admitiendo != nil) { alAdmitir(p, $0) }
                        }
                        dichoALaIA(l)
                        enLaLlamada(l)
                        if centro.minuta { notasEnVivo }
                        HStack(spacing: 8) {
                            Image(systemName: "lock.fill").font(.system(size: 12))
                            Text(LlamadaTextos.privacidad(minuta: centro.minuta)).font(NxFont.fijo(size: 12.5))
                        }
                        .foregroundStyle(LlamadaTono.tenue2)
                        .accessibilityElement(children: .combine)
                    }
                    .padding(20)
                }
            }
            .background(LlamadaTono.tarjeta)
            .navigationTitle("Detalles")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo", action: cerrar) } }
        }
        .preferredColorScheme(.dark)
        .tint(LlamadaTono.texto)
    }

    @ViewBuilder
    private func dichoALaIA(_ l: LlamadaDto) -> some View {
        let dicho = (l.recepcion ?? []).filter { $0.texto?.nilSiVacio != nil }.suffix(6)
        if l.origen == "CLIENTE", !dicho.isEmpty {
            bloque("Lo que dijo a la IA", presencia: .reposo, quieta: true) {
                ForEach(Array(dicho.enumerated()), id: \.offset) { _, t in
                    renglon(t.rol == "cliente" ? "Cliente" : "IA", t.texto ?? "")
                }
            }
        }
    }

    private func enLaLlamada(_ l: LlamadaDto) -> some View {
        let gente = (l.participantes ?? []).filter { $0.estado == "DENTRO" || $0.estado == "SONANDO" }
        return bloque("En la llamada", derecha: "\(gente.count)") {
            ForEach(gente, id: \.idEstable) { p in persona(p) }
        }
    }

    private var notasEnVivo: some View {
        bloque("Notas en vivo", derecha: "cada 30 s", presencia: centro.notas.isEmpty ? .reposo : .atento) {
            if centro.notas.isEmpty {
                Text("Las notas aparecen aquí mientras hablan. La minuta sale al colgar.")
                    .font(NxFont.fijo(size: 14))
                    .foregroundStyle(LlamadaTono.tenue)
            }
            ForEach(centro.notas, id: \.self) { renglon(nil, $0) }
        }
    }

    private func bloque<C: View>(
        _ titulo: String, derecha: String? = nil, presencia: ChatEstadoPresencia? = nil, quieta: Bool = false,
        @ViewBuilder contenido: () -> C
    ) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                if let presencia { PresenciaAsistente(estado: presencia, talla: 22, quieta: quieta) }
                LlamadaEtiqueta(texto: titulo).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                if let derecha {
                    Text(derecha).font(NxFont.fijo(size: 12.5)).monospacedDigit().foregroundStyle(LlamadaTono.tenue2)
                }
            }
            contenido()
        }
    }

    private func renglon(_ quien: String?, _ texto: String) -> some View {
        (Text(quien.map { "\($0)  " } ?? "").fontWeight(.semibold).foregroundColor(LlamadaTono.texto)
            + Text(texto).foregroundColor(quien == nil ? LlamadaTono.texto : LlamadaTono.tenue))
            .font(NxFont.fijo(size: 14))
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12)
            .padding(.vertical, 9)
            .background(LlamadaTono.cuadro, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func persona(_ p: LlamadaParticipanteDto) -> some View {
        let dentro = p.estado == "DENTRO"
        let tinta = dentro ? LlamadaTono.hablaTexto : LlamadaTono.ocupado
        return HStack(spacing: 12) {
            LlamadaAvatar(nombre: p.nombre ?? "", tam: 38, foto: p.foto)
            VStack(alignment: .leading, spacing: 2) {
                Text(p.userId == yoId ? "\(p.nombre ?? "") (tú)" : p.nombre ?? "")
                    .font(NxFont.fijo(size: 15, weight: .medium)).foregroundStyle(LlamadaTono.texto).lineLimit(1)
                if let detalle = LlamadaTextos.detalleParticipante(p) {
                    Text(detalle).font(NxFont.fijo(size: 13)).foregroundStyle(LlamadaTono.tenue).lineLimit(1)
                }
            }
            Spacer(minLength: 8)
            Text(dentro ? "Dentro" : "Sonando")
                .font(NxFont.fijo(size: 12, weight: .semibold))
                .foregroundStyle(tinta)
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .background(tinta.opacity(0.14), in: Capsule())
        }
        .accessibilityElement(children: .combine)
    }
}

/// «NEXARA toma la minuta»: se avisa a todos que la llamada se graba, grabe este teléfono o el de otra persona.
struct LlamadaChipMinuta: View {
    let grabando: Bool

    var body: some View {
        HStack(spacing: 6) {
            PresenciaAsistente(estado: grabando ? .atento : .reposo, talla: 20)
            Text(grabando ? "NEXARA toma la minuta" : "Con minuta")
                .font(NxFont.fijo(size: 12.5, weight: .medium))
                .foregroundStyle(LlamadaTono.texto)
                .lineLimit(1)
        }
        .padding(.leading, 5)
        .padding(.trailing, 11)
        .padding(.vertical, 4)
        .background(LlamadaTono.tarjeta, in: Capsule())
        .overlay(Capsule().stroke(LlamadaTono.linea2))
        .fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Esta llamada se graba para su minuta")
    }
}

/// Un invitado del enlace pide entrar: se ve sobre la llamada, sin tener que abrir los detalles.
struct LlamadaEspera: View {
    let p: LlamadaParticipanteDto
    let ocupado: Bool
    let alAdmitir: (Bool) -> Void

    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                LlamadaAvatar(nombre: p.nombre ?? "", tam: 36, foto: p.foto)
                (Text(p.nombre?.nilSiVacio ?? "Invitado").fontWeight(.semibold).foregroundColor(LlamadaTono.texto)
                    + Text(" \(LlamadaMinuta.pideEntrar(p))").foregroundColor(LlamadaTono.tenue))
                    .font(NxFont.fijo(size: 14))
                    .lineLimit(3)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            HStack(spacing: 10) {
                LlamadaPastilla(texto: "Rechazar", ancha: true, habilitada: !ocupado) { alAdmitir(false) }
                LlamadaPastilla(texto: "Admitir", clara: true, ancha: true, habilitada: !ocupado) { alAdmitir(true) }
            }
        }
        .padding(14)
        .background(LlamadaTono.cuadro, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(LlamadaTono.linea2))
        .accessibilityIdentifier("llamada-espera")
    }
}
