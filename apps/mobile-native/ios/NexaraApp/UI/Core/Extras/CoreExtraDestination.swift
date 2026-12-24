import SwiftUI

/// A dónde lleva un módulo del hub «Más».
///
/// Existe para que haya **un solo** sitio que lo decida. Antes lo decidían dos
/// —la lista del hub y el shell cuando llega un enlace o un push— y se
/// desincronizaron: Vehículos ya tenía pantalla nativa y, aun así, un push de
/// vehículo abría la ficha de «ábrelo en la web». Cualquier módulo que estrene
/// pantalla se añade aquí una vez y los dos caminos lo respetan.
///
/// Espejo de `ConsoleRoutes.forExtra` en Android. La app ya no manda a nadie a
/// la web: lo que todavía no tiene pantalla no sale en el hub y, si llega por
/// enlace, el shell lo manda a Inicio.
struct CoreExtraDestination: View {
    let module: CoreExtraModule

    var body: some View {
        switch module {
        case .vehiculos:
            VehiculosView()
        case .kpisEquipo:
            DesempenoView()
        case .proyectos:
            ProyectosView()
        case .almacen:
            AlmacenView()
        case .viaticos:
            ViaticosView()
        case .herramientas:
            HerramientasView()
        case .cotizaciones:
            CotizacionesView()
        case .gastos:
            GastosView()
        case .aprobaciones:
            AprobacionesView()
        case .pagosEmpleados:
            PagosEmpleadosConSemana()
        case .control:
            ControlView()
        case .reuniones:
            ReunionesView()
        case .usuarios:
            UsuariosView()
        case .servicios:
            ServiciosView()
        case .operativo:
            OperativoView()
        case .documentos:
            DocumentosView()
        case .ventas:
            VentasView()
        case .supervision:
            SupervisionView()
        case .facturas:
            FacturasView()
        }
    }

    /// ¿Este módulo ya se abre dentro de la app? El hub solo enseña los que sí,
    /// y el shell no abre por enlace los que no.
    static func tienePantallaNativa(_ module: CoreExtraModule) -> Bool {
        switch module {
        case .vehiculos, .kpisEquipo, .proyectos, .almacen, .viaticos, .herramientas,
             .cotizaciones, .gastos, .aprobaciones, .pagosEmpleados, .control, .reuniones, .usuarios, .servicios, .operativo,
             .documentos, .ventas, .supervision, .facturas:
            return true
        }
    }
}
