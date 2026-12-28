import SwiftUI

// Lo demás de la reunión: de qué es, por dónde se entra, quiénes, la agenda y el resumen que ve el cliente. Gemelo de
// `DatosReunion.kt`.

/// Lo que se hace desde los datos de la reunión.
struct AccionesDatos {
    var pasarLista: () -> Void
    var invitados: () -> Void
    var entrar: () -> Void
    var alternarVideollamada: () -> Void
    var copiar: (String) -> Void
    var invitarCliente: () -> Void
    var revisarResumen: () -> Void
    /// Se corrigió su cierre: se vuelve a leer.
    var corregida: () -> Void
}

/// De una por venir es lo que importa y se ve abierto; de una que ya pasó, se abre si hace falta.
struct DatosReunion: View {
    let r: ReunionDetalle
    @ObservedObject var modelo: ReunionDetalleModelo
    let porVenir: Bool
    let acciones: AccionesDatos

    @State private var abiertos = false

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if !porVenir {
                NxAgrupada { CabezaPlegable(titulo: "Datos de la reunión", abierto: $abiertos) }
                    .accessibilityIdentifier("reunion-datos")
            }
            if porVenir || abiertos { datos }
        }
    }

    @ViewBuilder
    private var datos: some View {
        NotaDeReunion(
            texto: [r.tipo.flatMap { ReunionesRules.tipo[$0] }, ReunionesRules.deQueEsDetalle(r.deQueEs), r.facilitador?.nombre?.nilSiVacio.map { "la conduce \($0)" }]
                .compactMap { $0 }
                .joined(separator: " · ")
        )
        if r.deQueEs?.destino == "PROYECTO", let id = r.deQueEs?.id, NxFicha.proyecto(id).seAbre {
            NxAbreFicha(ficha: .proyecto(id)) { abre in
                NxAgrupada { NxFila(titulo: "Ver el proyecto", subtitulo: r.deQueEs?.nombre, chevron: abre) }
            }
        }
        if r.estado == "PROGRAMADA", r.medio != "LLAMADA" { VideollamadaDeReunion(r: r, modelo: modelo, acciones: acciones) }
        QuienesEnReunion(r: r, conduce: modelo.conduce, onPasarLista: acciones.pasarLista)
        deFuera
        if let agenda = r.agenda?.trimmingCharacters(in: .whitespacesAndNewlines).nilSiVacio, r.medio != "LLAMADA" {
            NxAgrupada(titulo: "Agenda") {
                Text(agenda)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(NxSpacing.screenH)
            }
        }
        if r.estado == "REALIZADA" {
            if let resumen = modelo.resumen {
                ResumenClienteBloque(resumen: resumen, carril: modelo.resumenCarril, onRevisar: acciones.revisarResumen)
            }
            // Se cerró por error: la reabre quien la conduce o Dirección; los demás lo piden.
            CorregirBoton(modulo: .reunion, registro: String(r.id), version: r.estado ?? "", onHecho: acciones.corregida)
        }
    }

    @ViewBuilder
    private var deFuera: some View {
        let lista = (r.invitadosExternos ?? []).filter { $0.nombre?.nilSiVacio != nil }
        let cambia = modelo.conduce && r.estado != "CANCELADA"
        if !lista.isEmpty || cambia {
            VStack(alignment: .leading, spacing: 4) {
                if !lista.isEmpty {
                    NxAgrupada(titulo: "De fuera") {
                        ForEach(Array(lista.enumerated()), id: \.offset) { i, inv in
                            if i > 0 { NxAgrupadaDivisor() }
                            let quien = [inv.empresa, inv.puesto].compactMap { $0?.nilSiVacio }.joined(separator: " · ")
                            FilaDePersona(nombre: inv.nombre ?? "", foto: nil, detalle: quien.nilSiVacio)
                        }
                    }
                }
                if cambia {
                    BotonDeTextoReunion(titulo: lista.isEmpty ? "Agregar invitados de fuera" : "Cambiar invitados de fuera", icono: "person.badge.plus", action: acciones.invitados)
                        .padding(.leading, 4)
                        .accessibilityIdentifier("reunion-invitados")
                }
            }
        }
    }
}

struct FilaDePersona: View {
    let nombre: String
    let foto: String?
    var detalle: String?

    var body: some View {
        HStack(spacing: 12) {
            NxAvatar(nombre: nombre, url: foto, size: 32, estilo: .persona)
            VStack(alignment: .leading, spacing: 1) {
                Text(nombre).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg)
                if let detalle { Text(detalle).font(NxV2Type.secundario).foregroundStyle(NxColors.muted) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 8)
        .frame(minHeight: 52)
        .accessibilityElement(children: .combine)
    }
}

private struct QuienesEnReunion: View {
    let r: ReunionDetalle
    let conduce: Bool
    let onPasarLista: () -> Void

    /// Los primeros que se ven; los demás, a un toque.
    private static let maximo = 6
    @State private var todos = false

    var body: some View {
        let gente = (r.asistentes ?? []).filter { $0.user != nil }
        let realizada = r.estado == "REALIZADA"
        // Sin lista pasada no se sabe quién faltó: no se dice.
        let hayLista = realizada && gente.contains { $0.asistio == true }
        let visibles = todos || gente.count <= Self.maximo ? gente : Array(gente.prefix(Self.maximo - 1))
        VStack(alignment: .leading, spacing: 4) {
            NxAgrupada(titulo: r.estado == "PROGRAMADA" ? "Convocados" : "Estuvieron") {
                if gente.isEmpty {
                    Text(
                        conduce && r.estado != "CANCELADA"
                            ? "Nadie todavía. Agrégalos en «Editar la reunión» para que la vean y les llegue la minuta."
                            : "Nadie todavía."
                    )
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(NxSpacing.screenH)
                }
                ForEach(Array(visibles.enumerated()), id: \.offset) { i, a in
                    if i > 0 { NxAgrupadaDivisor() }
                    FilaDePersona(nombre: a.user?.nombre ?? "", foto: a.user?.avatarUrl, detalle: hayLista && a.asistio != true ? "No estuvo" : nil)
                }
            }
            if visibles.count < gente.count { NxTextButton("Ver a las \(gente.count) personas") { todos = true } }
            if conduce, realizada { NxTextButton("Pasar lista", action: onPasarLista).accessibilityIdentifier("reunion-pasar-lista") }
        }
    }
}

/// Entrar, el enlace para los de fuera y el cliente. Decide el servidor quién la enciende y quién entra.
private struct VideollamadaDeReunion: View {
    let r: ReunionDetalle
    @ObservedObject var modelo: ReunionDetalleModelo
    let acciones: AccionesDatos

    var body: some View {
        let activa = r.videollamada == true
        let cambia = modelo.videollamadasActivas && (r.acceso?.videollamada ?? modelo.conduce)
        let enlace = activa ? ReunionesAccionesRules.enlaceDeSala(r.salaCodigo) : nil
        if activa || cambia || !modelo.clientes.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                if activa, r.acceso?.entrar != false {
                    NxPrimaryButton("Entrar a la videollamada", systemImage: "video.fill", action: acciones.entrar)
                        .accessibilityIdentifier("reunion-entrar")
                }
                if cambia || enlace != nil { laLiga(activa: activa, cambia: cambia, enlace: enlace) }
                if !modelo.clientes.isEmpty {
                    NxSecondaryButton("Invitar cliente", systemImage: "person.badge.plus", enabled: modelo.ocupado == nil, fullWidth: true, action: acciones.invitarCliente)
                        .accessibilityIdentifier("reunion-invitar-cliente")
                }
                if let invitacion = modelo.invitacion { NotaDeReunion(texto: invitacion) }
            }
        }
    }

    private func laLiga(activa: Bool, cambia: Bool, enlace: String?) -> some View {
        NxAgrupada(titulo: "Videollamada", pie: enlace == nil ? nil : "El enlace vale solo el día de la reunión. Los de fuera esperan a que alguien de dentro los deje pasar.") {
            if cambia {
                InterruptorDeReunion("A la hora, que les suene a todos en la app", encendido: activa) { _ in acciones.alternarVideollamada() }
                    .disabled(modelo.ocupado != nil)
            }
            if let enlace {
                if cambia { NxAgrupadaDivisor() }
                VStack(alignment: .leading, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Enlace para invitados de fuera").font(NxType.labelMedium).foregroundStyle(NxColors.muted)
                        Text(enlace).font(NxType.bodyMedium).foregroundStyle(NxColors.fg).textSelection(.enabled)
                    }
                    HStack(spacing: 8) {
                        NxSecondaryButton("Copiar", systemImage: "doc.on.doc", fullWidth: true) { acciones.copiar(enlace) }
                        CompartirLiga(enlace: enlace) {
                            Label("Compartir", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(NxSecondaryButtonStyle())
                    }
                }
                .padding(NxSpacing.screenH)
            }
        }
    }
}
