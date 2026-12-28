import SwiftUI

/// Material del almacén: el personal ve lo suyo; quien opera el almacén, además, lo que espera respuesta, entrega o regreso. Cada
/// solicitud enseña solo el paso que sigue. Web: `Material.tsx`; espejo Android: `MaterialSeccion.kt`.
struct SeccionMaterial: View {
    typealias Reglas = MaterialReglas

    @ObservedObject var vm: MaterialViewModel
    /// Dirección no pide para sí: asigna.
    let pide: Bool
    let onPedir: () -> Void
    let onAsignar: () -> Void
    let onAccion: (MaterialReglas.Accion, SolicitudMaterial) -> Void

    var body: some View {
        let vistas = Reglas.vistas(opera: vm.opera, pide: pide)
        if let vista = vm.vista, vistas.count > 1 {
            NxEncabezadoDeModulo(
                pastillas: vistas.map { v in
                    PastillaDeConsulta(etiqueta: v.etiqueta, seleccionada: v == vista, onClick: { vm.cambiarVista(v) })
                },
                comoMenu: true
            )
        }
        if let error = vm.error {
            if vm.filas == nil {
                NxErrorBlock(message: error, onRetry: reintentar)
            } else {
                MoreAvisoDesactualizado(mensaje: error, onCerrar: reintentar)
            }
        }
        if let filas = vm.filas {
            if filas.isEmpty {
                vacio
            } else {
                NxAgrupadaLista(filas, enParejas: true) { x in
                    FilaDeMaterial(
                        x: x,
                        enLoMio: vm.vista == .mio,
                        miId: vm.miId,
                        opera: vm.opera,
                        ocupada: vm.ocupada == x.id,
                        onAccion: { onAccion($0, x) }
                    )
                }
            }
        } else if vm.error == nil {
            NxSkeletonList(itemCount: 3, itemHeight: 120)
        }
    }

    @ViewBuilder
    private var vacio: some View {
        let vista = vm.vista ?? .mio
        let textos = Reglas.vacio(vista)
        let accion: (() -> Void)? = vista != .mio ? onAsignar : pide ? onPedir : nil
        NxEmptyState(
            title: textos.titulo,
            subtitle: textos.texto,
            systemImage: "shippingbox",
            actionLabel: vista != .mio ? "Asignar material" : pide ? "Pedir material" : nil,
            onAction: accion
        )
    }

    private func reintentar() { Task { await vm.refrescar() } }
}

private struct FilaDeMaterial: View {
    typealias Reglas = MaterialReglas

    let x: SolicitudMaterial
    let enLoMio: Bool
    let miId: Int?
    let opera: Bool
    let ocupada: Bool
    let onAccion: (MaterialReglas.Accion) -> Void

    private var trabajo: String { Reglas.trabajo(x) }

    private var subtitulo: String? {
        let cuando = HerramientasReglas.fechaCorta(x.paraCuando).nilSiVacio.map { "para el \($0)" }
        return [enLoMio ? nil : trabajo, cuando].compactMap { $0 }.joined(separator: " · ").nilSiVacio
    }

    private var datos: [String] {
        [
            Reglas.quienAsigno(x, miId: miId),
            x.nota?.nilSiVacio,
            x.motivoRechazo?.nilSiVacio.map { "Motivo: \($0)" },
            x.comprobacionNota?.nilSiVacio,
        ].compactMap { $0 }
    }

    /// El paso que sigue queda a la derecha, donde alcanza el pulgar; negar va en texto.
    private var acciones: [MaterialReglas.Accion] {
        let todas = Reglas.acciones(x, miId: miId, opera: opera)
        return todas.filter(\.niega) + todas.filter { !$0.niega }
    }

    var body: some View {
        MoreTarjeta {
            encabezado
            if let id = x.actividad?.id, NxFicha.actividad(id).seAbre {
                NxRenglonFicha(etiqueta: "Actividad", valor: trabajo, ficha: .actividad(id))
            }
            ForEach(x.items ?? []) { r in
                HStack(spacing: 12) {
                    FotoDePieza(url: r.imagenUrl, tipo: .material)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Reglas.nombre(r))
                            .font(NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(2)
                        dato(Reglas.comoVa(r))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .accessibilityElement(children: .combine)
            }
            ForEach(datos, id: \.self) { dato($0) }
            fotos("Cómo salió", x.entregaFotos)
            fotos("Dónde quedó", x.comprobacionFotos)
            if let sigue = Reglas.queSigue(x, miId: miId, opera: opera) { dato(sigue) }
            if !acciones.isEmpty { botones }
        }
    }

    private var encabezado: some View {
        HStack(spacing: 12) {
            if !enLoMio {
                NxAvatar(nombre: Reglas.persona(x), url: x.usuario?.avatarUrl, size: 40, estilo: .persona).nxCaraAbre(x.usuario?.id)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(enLoMio ? trabajo : Reglas.persona(x))
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                if let subtitulo { dato(subtitulo) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let estatus = Reglas.estatus(x) { NxStatusChip(text: estatus.texto, tone: estatus.tono.nx) }
        }
        .accessibilityElement(children: .combine)
    }

    private var botones: some View {
        HStack(spacing: 8) {
            Spacer(minLength: 0)
            ForEach(acciones, id: \.self) { accion in
                if accion.niega {
                    Button(accion.verbo) { onAccion(accion) }
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.dangerText)
                        .buttonStyle(.plain)
                        .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                        .disabled(ocupada)
                } else {
                    NxBotonDeFila(titulo: accion.verbo, habilitado: !ocupada, accion: { onAccion(accion) })
                }
            }
        }
    }

    private func dato(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .lineLimit(3)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func fotos(_ titulo: String, _ urls: [String]?) -> some View {
        if let urls, !urls.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text(titulo).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                MiniaturasDeEvidencia(urls: urls, descripcion: titulo)
            }
        }
    }
}
