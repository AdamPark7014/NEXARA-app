import SwiftUI

/// Algo del almacén que se puede elegir. `bloqueo` dice por qué no; `unidad` y `disponible` solo los lleva el material.
struct PiezaElegible: Identifiable, Hashable {
    let id: Int
    let nombre: String
    var detalle: String?
    var foto: String?
    var bloqueo: String?
    var unidad = "pz"
    var disponible = 0.0
}

enum TipoDePieza {
    case herramienta, material

    var titulo: String { self == .herramienta ? "Herramienta" : "Material" }
    var elegir: String { self == .herramienta ? "Elige la herramienta" : "Elige el material" }
    var agregar: String { self == .herramienta ? "Agregar otra" : "Agregar otro" }
    var buscar: String { self == .herramienta ? "Nombre, modelo o serie" : "Nombre o código" }
    var icono: String { self == .herramienta ? "wrench.and.screwdriver" : "shippingbox" }
    var ayuda: String {
        self == .herramienta
            ? "Escribe el nombre, el modelo o la serie. Solo salen las que están libres."
            : "Escribe al menos dos letras del nombre o el código."
    }
}

struct FotoDePieza: View {
    let url: String?
    let tipo: TipoDePieza

    var body: some View {
        ZStack {
            NxTone.neutral.bg
            if let url = url?.nilSiVacio {
                AuthenticatedImage(url: url)
            } else {
                Image(systemName: tipo.icono)
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.muted)
            }
        }
        .frame(width: 40, height: 40)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .accessibilityHidden(true)
    }
}

/// Lo elegido del almacén y la fila para agregar más. Lo usan herramienta y material, al pedir y al asignar. Web: `ElegirPiezas.tsx`;
/// espejo Android: `ElegirPiezas.kt`.
struct ElegirPiezas<Extra: View>: View {
    let tipo: TipoDePieza
    @Binding var elegidas: [PiezaElegible]
    let maximo: Int
    let habilitado: Bool
    /// Enseña lo que hay antes de escribir.
    var alAbrir = false
    let buscar: (String) async throws -> [PiezaElegible]
    /// Lo que lleva cada elegida debajo de su nombre, por ejemplo la cantidad.
    @ViewBuilder let extra: (PiezaElegible) -> Extra

    @State private var eligiendo = false

    var body: some View {
        NxFormGroup(header: tipo.titulo) {
            ForEach(Array(elegidas.enumerated()), id: \.element.id) { i, p in
                if i > 0 { NxInsetDivider() }
                VStack(alignment: .leading, spacing: 0) {
                    NxFila(
                        titulo: p.nombre,
                        subtitulo: p.detalle,
                        leading: { FotoDePieza(url: p.foto, tipo: tipo) },
                        trailing: { quitar(p) }
                    )
                    extra(p)
                }
            }
            if elegidas.count < maximo {
                if elegidas.isEmpty {
                    NxFila(titulo: tipo.elegir, chevron: habilitado, onClick: abrir).comoInvitacion(true)
                } else {
                    NxInsetDivider()
                    NxFila(
                        titulo: tipo.agregar,
                        tituloColor: NxColors.brandText,
                        onClick: abrir,
                        leading: {
                            Image(systemName: "plus")
                                .font(.system(size: 17, weight: .semibold))
                                .foregroundStyle(NxColors.brandText)
                                .frame(width: 40, height: 40)
                                .accessibilityHidden(true)
                        },
                        trailing: { EmptyView() }
                    )
                }
            }
        }
        .sheet(isPresented: $eligiendo) {
            HojaElegirPiezas(tipo: tipo, elegidas: $elegidas, maximo: maximo, alAbrir: alAbrir, buscar: buscar)
        }
    }

    private var abrir: (() -> Void)? { habilitado ? { eligiendo = true } : nil }

    private func quitar(_ p: PiezaElegible) -> some View {
        Button {
            elegidas.removeAll { $0.id == p.id }
        } label: {
            Image(systemName: "xmark")
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!habilitado)
        .accessibilityLabel("Quitar \(p.nombre)")
    }
}

extension ElegirPiezas where Extra == EmptyView {
    init(
        tipo: TipoDePieza,
        elegidas: Binding<[PiezaElegible]>,
        maximo: Int,
        habilitado: Bool,
        buscar: @escaping (String) async throws -> [PiezaElegible]
    ) {
        self.init(tipo: tipo, elegidas: elegidas, maximo: maximo, habilitado: habilitado, buscar: buscar, extra: { _ in EmptyView() })
    }
}

/// Con una sola, tocarla la elige y cierra; con varias se van palomeando y «Listo» regresa al formulario.
private struct HojaElegirPiezas: View {
    let tipo: TipoDePieza
    @Binding var elegidas: [PiezaElegible]
    let maximo: Int
    let alAbrir: Bool
    let buscar: (String) async throws -> [PiezaElegible]

    @Environment(\.dismiss) private var dismiss
    @State private var consulta = ""
    /// `nil` mientras se busca.
    @State private var halladas: [PiezaElegible]?
    @State private var error: String?
    @State private var intento = 0

    private var q: String { consulta.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var busca: Bool { q.count >= 2 || (alAbrir && q.isEmpty) }
    private var varias: Bool { maximo > 1 }

    var body: some View {
        NxSheet(
            title: tipo.elegir,
            actionLabel: varias ? "Listo" : nil,
            size: .completa,
            onCancel: { dismiss() },
            onAction: varias ? { dismiss() } : nil
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSearchField(text: $consulta, placeholder: tipo.buscar)
                resultado
            }
        }
        .task(id: "\(q)#\(intento)") { await cargar() }
    }

    @ViewBuilder
    private var resultado: some View {
        if let error {
            NxErrorBlock(message: error, onRetry: { intento += 1 })
        } else if !busca {
            aviso(tipo.ayuda)
        } else if let halladas {
            if halladas.isEmpty {
                aviso(q.isEmpty ? "El almacén aún no tiene existencias." : "No hay nada disponible con «\(q)».")
            } else {
                NxFormGroup {
                    ForEach(Array(halladas.enumerated()), id: \.element.id) { i, p in
                        if i > 0 { NxInsetDivider() }
                        fila(p)
                    }
                }
            }
        } else {
            NxSkeletonList(itemCount: 4, itemHeight: 56)
        }
    }

    private func fila(_ p: PiezaElegible) -> some View {
        let puesta = elegidas.contains { $0.id == p.id }
        let sePuede = puesta || (p.bloqueo == nil && elegidas.count < maximo)
        return NxFila(
            titulo: p.nombre,
            subtitulo: p.detalle,
            onClick: sePuede ? { alternar(p, puesta: puesta) } : nil,
            leading: { FotoDePieza(url: p.foto, tipo: tipo) },
            trailing: {
                if puesta {
                    Image(systemName: "checkmark")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .accessibilityLabel("Elegida")
                } else if let bloqueo = p.bloqueo {
                    Text(bloqueo).font(NxType.bodySmall).foregroundStyle(NxColors.warningText)
                }
            }
        )
    }

    private func alternar(_ p: PiezaElegible, puesta: Bool) {
        if puesta { elegidas.removeAll { $0.id == p.id } } else { elegidas.append(p) }
        if !varias { dismiss() }
    }

    private func aviso(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.muted)
            .padding(.vertical, 12)
            .fixedSize(horizontal: false, vertical: true)
    }

    /// Una petición por tecla es una pantalla parpadeando: se busca al dejar de escribir.
    @MainActor
    private func cargar() async {
        error = nil
        halladas = nil
        guard busca else { return }
        if !q.isEmpty { try? await Task.sleep(nanoseconds: 300_000_000) }
        guard !Task.isCancelled else { return }
        do {
            let lista = try await buscar(q)
            if !Task.isCancelled { halladas = lista }
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudo buscar. Inténtalo de nuevo.") }
        }
    }
}
