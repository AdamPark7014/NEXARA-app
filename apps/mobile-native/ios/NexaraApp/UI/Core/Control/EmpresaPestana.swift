import SwiftUI

/// Los parámetros de la empresa, quién firma cada flujo y las llamadas. Cada renglón abre el control que le toca
/// (espejo de `EmpresaPestana.kt`).
struct EmpresaPestana: View {
    @ObservedObject var modelo: ControlModelo
    let r: ResumenControl

    private enum Hoja: Identifiable {
        case parametro(ReglasControlRules.Parametro)
        case firma(FlujoFirma)
        case area(ReglasControlRules.Area)

        var id: String {
            switch self {
            case .parametro(let p): return p.clave
            case .firma(let f): return "firma-\(f.flujo ?? "")"
            case .area(let a): return "area-\(a.clave)"
            }
        }
    }

    @State private var hoja: Hoja?

    private var filas: [ReglasControlRules.Parametro] {
        let reglas = Set((r.interruptores?.datos ?? []).filter { $0.tipo != "fija" }.compactMap(\.clave))
        return ReglasControlRules.parametros(modelo.parametros ?? [], reglas: reglas)
            + (modelo.llamadas?.config.map(ReglasControlRules.llamadas) ?? [])
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if modelo.parametros == nil {
                if let error = modelo.errorEmpresa {
                    NxErrorState(message: error, retry: { Task { await modelo.cargarEmpresa() } })
                } else {
                    NxSkeletonList(itemCount: 6)
                }
            } else {
                if modelo.errorEmpresa != nil || modelo.empresaIncompleta {
                    NxErrorBlock(message: modelo.errorEmpresa ?? "No se pudo leer todo. Falta quién firma o las llamadas. Jala hacia abajo para volver a intentar.")
                }
                quienFirma
                ForEach(ReglasControlRules.porGrupo(filas)) { g in
                    NxSeccionMaqueta(g.titulo) {
                        NxAgrupada(vidrio: true) {
                            ForEach(Array(g.filas.enumerated()), id: \.element.id) { i, p in
                                if i > 0 { NxAgrupadaDivisor() }
                                fila(p)
                            }
                        }
                    }
                }
                aQuienLeSuena
            }
        }
        .task { await modelo.abrirEmpresa() }
        .sheet(item: $hoja) { h in
            switch h {
            case .parametro(let p):
                HojaParametro(modelo: modelo, p: p, puede: p.activo && (!ReglasControlRules.esDeLlamadas(p.clave) || modelo.llamadas?.puedeEditar == true))
            case .firma(let f): HojaFirma(modelo: modelo, f: f)
            case .area(let a): HojaArea(modelo: modelo, a: a)
            }
        }
    }

    @ViewBuilder
    private var quienFirma: some View {
        if let firmas = modelo.firmas, !firmas.isEmpty {
            NxSeccionMaqueta("Quién firma") {
                NxAgrupada(pie: "Se firma en orden. Lo que ya iba en camino termina con la cadena con la que se pidió.", vidrio: true) {
                    ForEach(Array(firmas.enumerated()), id: \.offset) { i, f in
                        if i > 0 { NxAgrupadaDivisor() }
                        FilaQueAbre(titulo: f.etiqueta ?? "", detalle: ReglasControlRules.resumenFirma(f.pasos)) { abrir(.firma(f)) }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var aQuienLeSuena: some View {
        if modelo.llamadas?.config?.carriles != nil {
            NxSeccionMaqueta("A quién le suena") {
                NxAgrupada(pie: "Los de una tanda suenan juntos. Si nadie contesta, suena la siguiente.", vidrio: true) {
                    ForEach(Array(ReglasControlRules.areas.enumerated()), id: \.element.id) { i, a in
                        if i > 0 { NxAgrupadaDivisor() }
                        FilaQueAbre(titulo: a.titulo, detalle: ReglasControlRules.resumenTandas(modelo.llamadas, ReglasControlRules.tandas(modelo.llamadas?.config, area: a.clave) ?? [])) { abrir(.area(a)) }
                    }
                }
            }
        }
    }

    private func fila(_ p: ReglasControlRules.Parametro) -> some View {
        let valor = ReglasControlRules.visible(p)
        // Una lista de puestos no cabe a la derecha: va debajo del nombre.
        let larga = p.tipo == "lista"
        let detalle: String
        if larga {
            detalle = valor
        } else if !p.activo {
            detalle = "Aún fijo en el sistema"
        } else {
            detalle = p.ajustado ? "De fábrica: \(ReglasControlRules.visible(p, p.fabrica))" : ""
        }
        return FilaQueAbre(titulo: p.etiqueta, detalle: detalle, valor: larga ? nil : valor) { abrir(.parametro(p)) }
    }

    private func abrir(_ h: Hoja) {
        modelo.errorAlGuardar = nil
        hoja = h
    }
}

private struct HojaParametro: View {
    @ObservedObject var modelo: ControlModelo
    let p: ReglasControlRules.Parametro
    let puede: Bool

    @Environment(\.dismiss) private var cerrar
    @State private var valor: String

    init(modelo: ControlModelo, p: ReglasControlRules.Parametro, puede: Bool) {
        self.modelo = modelo
        self.p = p
        self.puede = puede
        _valor = State(initialValue: p.valor)
    }

    var body: some View {
        let falta = ReglasControlRules.falta(p, valor)
        NxSheet(
            title: p.etiqueta,
            cancelLabel: puede ? "Cancelar" : "Cerrar",
            actionLabel: puede ? "Guardar" : nil,
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            onCancel: { cerrar() },
            onAction: puede ? { guardar() } : nil
        ) {
            VStack(alignment: .leading, spacing: 16) {
                ErrorEnHoja(texto: modelo.errorAlGuardar)
                if !p.ayuda.isEmpty { TextoDeHoja(p.ayuda) }
                if puede {
                    control.disabled(modelo.guardando)
                    if !p.siNo, ReglasControlRules.limpio(p, valor) != p.fabrica {
                        NxSecondaryButton("Poner el de fábrica", enabled: !modelo.guardando) { valor = p.fabrica }
                    }
                } else {
                    MoreNotaDeAlcance(texto: "Vale \(ReglasControlRules.visible(p)). "
                        + (p.activo ? "Lo cambia dirección." : "Aún está fijo en el sistema y no se puede cambiar."))
                }
            }
        }
    }

    private func guardar() {
        let limpio = ReglasControlRules.limpio(p, valor)
        Task { if await modelo.guardarParametro(p, valor: limpio) { cerrar() } }
    }

    @ViewBuilder
    private var control: some View {
        if p.siNo {
            NxFormGroup {
                // Se toca en cualquier parte del renglón, como en Android.
                NxFormRow(valor == "0" ? "Apagado" : "Prendido", onClick: { valor = valor == "0" ? "1" : "0" }) {
                    Toggle(p.etiqueta, isOn: .constant(valor != "0"))
                        .labelsHidden()
                        .tint(NxColors.brand)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
            }
        } else if p.tipo == "hora" {
            NxHoraCampo(label: p.etiqueta, value: $valor)
        } else if p.tipo == "lista" {
            let elegidas = ReglasControlRules.elegidas(valor)
            CoreFlowLayout(spacing: 8) {
                ForEach(p.opciones) { o in
                    let si = elegidas.contains(o.id)
                    NxFilterPill(label: o.titulo, selected: si) {
                        valor = (si ? elegidas.filter { $0 != o.id } : elegidas + [o.id]).joined(separator: ", ")
                    }
                }
            }
        } else {
            CampoDelineado(
                etiqueta: p.etiqueta, texto: $valor, ayuda: ReglasControlRules.rango(p),
                teclado: p.tipo == "entero" ? .numberPad : .decimalPad, maxLargo: 12,
                prefijo: p.unidad == "$" ? "$" : nil, sufijo: p.unidad == "$" || p.unidad.isEmpty ? nil : p.unidad
            )
        }
    }
}

/// La cadena de un flujo: cada paso con su nombre, quién lo firma y, si aplica, desde qué monto.
private struct HojaFirma: View {
    @ObservedObject var modelo: ControlModelo
    let f: FlujoFirma

    @Environment(\.dismiss) private var cerrar
    @State private var pasos: [ReglasControlRules.Paso]
    private let inicial: [ReglasControlRules.Paso]

    init(modelo: ControlModelo, f: FlujoFirma) {
        self.modelo = modelo
        self.f = f
        inicial = ReglasControlRules.pasos(f)
        _pasos = State(initialValue: ReglasControlRules.pasos(f))
    }

    var body: some View {
        let falta = ReglasControlRules.faltaFirma(pasos) ?? (pasos == inicial ? "Sigue igual que antes" : nil)
        NxSheet(
            title: "Quién firma \((f.etiqueta ?? "").lowercased())",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .alta,
            onCancel: { cerrar() },
            onAction: { guardar(pasos) }
        ) {
            VStack(alignment: .leading, spacing: 16) {
                ErrorEnHoja(texto: modelo.errorAlGuardar)
                TextoDeHoja("Un paso con monto solo firma desde esa cantidad.")
                ForEach($pasos) { $p in paso($p) }
                if pasos.count < ReglasControlRules.maxPasos {
                    NxSecondaryButton("Agregar paso") {
                        pasos.append(ReglasControlRules.Paso(id: (pasos.map(\.id).max() ?? 0) + 1, rol: "ceo", nombre: "Autorización", monto: ""))
                    }
                }
                if f.esPorOmision == false {
                    NxSecondaryButton("Volver a los de fábrica") { guardar(nil) }
                }
            }
            .disabled(modelo.guardando)
        }
    }

    private func guardar(_ nuevos: [ReglasControlRules.Paso]?) {
        Task { if await modelo.guardarFirma(f, pasos: nuevos) { cerrar() } }
    }

    private func paso(_ p: Binding<ReglasControlRules.Paso>) -> some View {
        let id = p.wrappedValue.id
        let i = pasos.firstIndex { $0.id == id } ?? 0
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 0) {
                RotuloDeHoja("Paso \(i + 1)").frame(maxWidth: .infinity, alignment: .leading)
                if pasos.count > 1 {
                    accion("chevron.up", "Subir el paso \(i + 1)", activa: i > 0) { pasos = ReglasControlRules.mover(pasos, i, -1) }
                    accion("chevron.down", "Bajar el paso \(i + 1)", activa: i < pasos.count - 1) { pasos = ReglasControlRules.mover(pasos, i, 1) }
                    accion("xmark", "Quitar el paso \(i + 1)", activa: true) { pasos.removeAll { $0.id == id } }
                }
            }
            ElegirEnMenu(etiqueta: "Quién firma", valor: ReglasControlRules.nombreRol(p.wrappedValue.rol), vacio: "Elige") {
                ForEach(ReglasControlRules.rolesPara(f.flujo)) { o in Button(o.titulo) { p.wrappedValue.rol = o.id } }
            }
            CampoDelineado(etiqueta: "Nombre del paso", texto: p.nombre, maxLargo: 120)
            CampoImporte(titulo: "Desde (opcional)", crudo: p.monto)
        }
    }

    private func accion(_ icono: String, _ nombre: String, activa: Bool, _ hacer: @escaping () -> Void) -> some View {
        AccionDeIcono(icono: icono, nombre: nombre, activa: activa, hacer: hacer)
    }
}

/// A quién le suena un área: hasta cuatro tandas de seis personas. Quien no es de dirección solo la consulta.
private struct HojaArea: View {
    @ObservedObject var modelo: ControlModelo
    let a: ReglasControlRules.Area

    @Environment(\.dismiss) private var cerrar
    @State private var tandas: [[Int]]
    private let inicial: [[Int]]

    init(modelo: ControlModelo, a: ReglasControlRules.Area) {
        self.modelo = modelo
        self.a = a
        let actuales = ReglasControlRules.tandas(modelo.llamadas?.config, area: a.clave) ?? []
        inicial = actuales
        // Sin nadie, se abre con la primera tanda lista para llenarse.
        _tandas = State(initialValue: actuales.isEmpty ? [[]] : actuales)
    }

    private var esDireccion: Bool { modelo.llamadas?.puedeEditar == true }
    private var puede: Bool { esDireccion && !(modelo.llamadas?.equipo ?? []).isEmpty }

    var body: some View {
        let falta = ReglasControlRules.faltaTandas(modelo.llamadas, antes: inicial, ahora: tandas)
        NxSheet(
            title: a.titulo,
            cancelLabel: puede ? "Cancelar" : "Cerrar",
            actionLabel: puede ? "Guardar" : nil,
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .alta,
            onCancel: { cerrar() },
            onAction: puede ? { guardar() } : nil
        ) {
            VStack(alignment: .leading, spacing: 16) {
                ErrorEnHoja(texto: modelo.errorAlGuardar)
                TextoDeHoja(a.ayuda)
                if !puede {
                    MoreNotaDeAlcance(texto: esDireccion ? "No se pudo leer la lista del equipo. Cierra y jala hacia abajo para volver a intentar." : "Lo cambia dirección.")
                }
                ForEach(Array(tandas.enumerated()), id: \.offset) { i, t in tanda(i, t) }
                if ReglasControlRules.tandasLimpias(tandas).isEmpty {
                    // Se pierden llamadas: es un aviso, no una nota informativa. Igual en Android.
                    Text(ReglasControlRules.areaSinNadie)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)
                        .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                if puede, tandas.count < ReglasControlRules.maxTandas, !tandas.contains(where: \.isEmpty) {
                    NxSecondaryButton("Agregar tanda") { tandas.append([]) }
                }
            }
            .disabled(modelo.guardando)
        }
    }

    private func guardar() {
        let nuevas = tandas
        Task { if await modelo.guardarArea(a, tandas: nuevas) { cerrar() } }
    }

    private func tanda(_ i: Int, _ t: [Int]) -> some View {
        let opciones = ReglasControlRules.porAgregar(modelo.llamadas, tandas)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                RotuloDeHoja(ReglasControlRules.rotuloTanda(i)).frame(maxWidth: .infinity, alignment: .leading)
                if puede && tandas.count > 1 {
                    AccionDeIcono(icono: "xmark", nombre: "Quitar la tanda \(i + 1)", activa: true) { tandas.remove(at: i) }
                }
            }
            ForEach(t, id: \.self) { id in persona(id, en: i) }
            if puede && t.count < ReglasControlRules.maxPorTanda && !opciones.isEmpty {
                ElegirEnMenu(etiqueta: "Agregar persona", valor: nil, vacio: "Elige") {
                    ForEach(opciones) { o in Button(o.titulo) { if let id = Int(o.id) { tandas[i].append(id) } } }
                }
                .padding(.top, 8)
            }
        }
    }

    private func persona(_ id: Int, en i: Int) -> some View {
        let nombre = ReglasControlRules.nombreEnLlamadas(modelo.llamadas, id)
        let baja = ReglasControlRules.dadoDeBaja(modelo.llamadas, id)
        return HStack(spacing: 0) {
            Text(baja ? "\(nombre) (ya no está activo)" : nombre)
                .font(NxType.bodyLarge)
                .foregroundStyle(baja ? NxColors.dangerText : NxColors.fg)
                .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            if puede {
                AccionDeIcono(icono: "xmark", nombre: "Quitar a \(nombre)", activa: true) { tandas[i].removeAll { $0 == id } }
            }
        }
    }
}

private struct AccionDeIcono: View {
    let icono: String
    let nombre: String
    let activa: Bool
    let hacer: () -> Void

    var body: some View {
        Button(action: hacer) {
            Image(systemName: icono)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(activa ? NxColors.fg2 : NxColors.muted.opacity(0.4))
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!activa)
        .accessibilityLabel(nombre)
    }
}
