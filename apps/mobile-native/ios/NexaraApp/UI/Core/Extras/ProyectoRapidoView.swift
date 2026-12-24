import SwiftUI

/// «¿No está el proyecto? Créalo aquí», dentro de «Nueva actividad»: nombre y cliente, y queda elegido (`OpsActivityForm` de la web).
/// Quien no los crea (`puedeCrearProyecto`) o no ve el padrón no tiene el botón: se le dice a quién pedírselo. Espejo de `ProyectoRapidoHoja.kt`.
struct ProyectoRapido: View {
    typealias Reglas = NuevoProyectoReglas

    let onCreado: (CoreProjectOption) -> Void

    @State private var clientes: [Reglas.Cliente]?
    @State private var errorClientes: String?
    @State private var sinPadron = false
    @State private var abierta = false

    var body: some View {
        Group {
            if sinPadron {
                Text("¿No está el proyecto? Pídele a tu encargado que lo dé de alta.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            } else {
                Button("¿No está el proyecto? Créalo aquí") { abierta = true }
                    .accessibilityIdentifier("crear-proyecto-rapido")
            }
        }
        .task { await cargar() }
        .sheet(isPresented: $abierta) {
            ProyectoRapidoHoja(
                clientes: $clientes,
                errorClientes: errorClientes,
                onReintentar: { Task { await cargar() } },
                onCreado: onCreado
            )
        }
    }

    private func cargar() async {
        errorClientes = nil
        guard await NuevoProyectoRepository.puedeCrear() else {
            sinPadron = true
            return
        }
        do {
            clientes = try await NuevoProyectoRepository.clientes()
        } catch let ApiError.http(code, _) where code == 403 {
            sinPadron = true
        } catch {
            errorClientes = error.toUserMessage(fallback: "No se pudieron cargar los clientes")
        }
    }
}

private struct ProyectoRapidoHoja: View {
    typealias Reglas = NuevoProyectoReglas

    @Binding var clientes: [Reglas.Cliente]?
    let errorClientes: String?
    let onReintentar: () -> Void
    let onCreado: (CoreProjectOption) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var titulo = ""
    @State private var cliente: Reglas.Cliente?
    @State private var eligiendo = false
    @State private var guardando = false
    @State private var error: String?

    var body: some View {
        if eligiendo {
            ElegirClienteDeProyecto(
                clientes: clientes,
                error: errorClientes,
                onReintentar: onReintentar,
                onElegir: elegir,
                onVolver: { eligiendo = false }
            )
        } else {
            formulario
        }
    }

    private var formulario: some View {
        let falta = Reglas.faltaRapido(titulo: titulo, cliente: cliente)
        return NxSheet(
            title: "Nuevo proyecto",
            actionLabel: "Crear y usar",
            actionEnabled: falta == nil && !guardando,
            actionLoading: guardando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: { dismiss() },
            onAction: crear
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CampoDelineado(etiqueta: "Nombre del proyecto", texto: $titulo, maxLargo: 200)
                NxFormGroup(footer: "Fechas, alcance y equipo se completan después en Proyectos.") {
                    NxFila(
                        titulo: cliente?.nombre ?? "Elige el cliente",
                        subtitulo: cliente == nil ? "Del padrón de proyectos, o dalo de alta" : "Cliente",
                        chevron: true,
                        onClick: { if !guardando { eligiendo = true } }
                    )
                }
                ErrorEnHoja(texto: error)
            }
        }
    }

    private func elegir(_ c: Reglas.Cliente) {
        if !(clientes ?? []).contains(where: { $0.id == c.id }) { clientes = (clientes ?? []) + [c] }
        cliente = c
        eligiendo = false
    }

    private func crear() {
        guard !guardando, let cliente else { return }
        guardando = true
        error = nil
        Task {
            do {
                let creado = try await NuevoProyectoRepository.altaRapida(titulo: titulo, cliente: cliente)
                dismiss()
                onCreado(creado)
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo crear el proyecto")
            }
            guardando = false
        }
    }
}
