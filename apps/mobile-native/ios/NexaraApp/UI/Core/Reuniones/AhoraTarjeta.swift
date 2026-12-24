import SwiftUI

/// Lo que se le puede hacer a una reunión que está pasando.
struct AccionesAhora {
    var timbrar: (AhoraReunion, FaltanteReunion) -> Void
    var admitir: (AhoraReunion, EsperandoReunion, Bool) -> Void
    var entrar: (Int) -> Void
    var abrir: (Int) -> Void
    var copiar: (String) -> Void
}

/// Lo que está pasando: quién está dentro, a quién falta (y timbrarle), quién espera en la sala y por dónde entrar. Gemela de
/// `AhoraTarjeta.kt`.
struct AhoraTarjeta: View {
    let a: AhoraReunion
    let instante: Date
    /// A quién se le timbra (`t12`) o a quién se deja pasar (`e4`).
    let ocupado: String?
    let enOtraLlamada: Bool
    let acciones: AccionesAhora

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Text("Ahora").font(NxType.labelLarge).foregroundStyle(NxColors.muted)
                Spacer(minLength: 0)
                ChipDeReunion(insignia: ReunionesTablero.insigniaAhora(a, ahora: instante))
            }
            HStack(alignment: .center, spacing: 12) {
                SelloReunion(medio: a.medio, lado: 44)
                VStack(alignment: .leading, spacing: 2) {
                    Text(a.titulo?.nilSiVacio ?? "Reunión")
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    let linea = ReunionesTablero.lineaAhora(a)
                    if !linea.isEmpty {
                        Text(linea).font(NxType.bodyMedium).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            HStack(alignment: .center, spacing: 10) {
                CarasReunion(personas: a.dentro ?? [])
                Text(ReunionesTablero.quienesAhora(a))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            timbres
            ForEach(Array((a.esperando ?? []).enumerated()), id: \.offset) { _, e in enLaSala(e) }
            liga
            entrada
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("reunion-ahora")
    }

    @ViewBuilder
    private var timbres: some View {
        let faltan = a.faltan ?? []
        if a.puede?.timbrar == true, !faltan.isEmpty {
            CoreFlowLayout(spacing: 8) {
                ForEach(Array(faltan.enumerated()), id: \.offset) { _, p in
                    BotonCompactoDeReunion(
                        titulo: ReunionesTablero.textoTimbrar(p, faltan: faltan.count),
                        icono: "bell.badge",
                        cargando: ocupado != nil && ocupado == p.id.map { "t\($0)" }
                    ) { acciones.timbrar(a, p) }
                        .disabled(p.sonando == true || ocupado != nil)
                }
            }
        }
    }

    /// Alguien de fuera que espera a que lo dejen pasar.
    private func enLaSala(_ e: EsperandoReunion) -> some View {
        let nombre = e.nombre?.nilSiVacio ?? "Alguien"
        let de = e.empresa?.nilSiVacio.map { ", de \($0)," } ?? ""
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 10) {
                NxAvatar(nombre: nombre, size: 32, estilo: .persona)
                Text("\(nombre)\(de) espera en la sala")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(minHeight: NxMetrics.minTap)
            if a.puede?.admitir == true {
                HStack(spacing: 8) {
                    NxSecondaryButton("No", enabled: ocupado == nil, fullWidth: true, tint: NxColors.fg2) { acciones.admitir(a, e, false) }
                    NxPrimaryButton("Admitir", loading: ocupado != nil && ocupado == e.participanteId.map { "e\($0)" }, enabled: ocupado == nil) {
                        acciones.admitir(a, e, true)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var liga: some View {
        if let codigo = a.salaCodigo?.nilSiVacio, let enlace = ReunionesAccionesRules.enlaceDeSala(codigo) {
            VStack(alignment: .leading, spacing: 0) {
                Text(LigaDeReunion.salaWeb + codigo).font(NxType.bodyMedium).foregroundStyle(NxColors.fg).textSelection(.enabled)
                Text("Liga para los de fuera. Vale solo hoy.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                HStack(spacing: 24) {
                    BotonDeTextoReunion(titulo: "Copiar", icono: "doc.on.doc") { acciones.copiar(enlace) }
                    CompartirLiga(enlace: enlace) { EtiquetaDeTextoReunion(titulo: "Compartir", icono: "square.and.arrow.up") }
                }
            }
        }
    }

    @ViewBuilder
    private var entrada: some View {
        if a.puede?.entrar == true, a.yoDentro != true {
            VStack(spacing: 4) {
                NxPrimaryButton(
                    enOtraLlamada ? "Estás en otra llamada" : "Entrar a la reunión",
                    systemImage: "video",
                    enabled: !enOtraLlamada
                ) { acciones.entrar(a.id) }
                    .accessibilityIdentifier("reunion-entrar")
                NxTextButton("Ver sus datos") { acciones.abrir(a.id) }
                    .frame(maxWidth: .infinity)
            }
        } else {
            NxSecondaryButton(a.yoDentro == true ? "Ver la reunión en la que estás" : "Ver la reunión", fullWidth: true) { acciones.abrir(a.id) }
        }
    }
}
