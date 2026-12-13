import { subtipoCanonico } from './tipos-actividad';

describe('subtipo escrito a mano en su forma oficial', () => {
  it.each([
    ['instalación', 'Instalación'],
    ['Instalacion', 'Instalación'],
    ['  CABLEADO Y CANALIZACIÓN ', 'Cableado y canalización'],
    ['curso', 'Capacitación'],
    ['continuación de curso', 'Capacitación'],
    ['toma de curso', 'Capacitación'],
    ['cableado', 'Cableado y canalización'],
    ['montaje de tubería', 'Cableado y canalización'],
    ['Configuración', 'Configuración y soporte remoto'],
    ['Dibujo AutoCAD', 'Diseño, CAD y memoria técnica'],
    ['recojer acuses', 'Recolección'],
    ['Entrega de documentos en Poder', 'Entrega'],
    ['Elaboración de Facturas a Clientes', 'Facturación y contabilidad'],
  ])('%s → %s', (texto, oficial) => {
    expect(subtipoCanonico(texto)).toBe(oficial);
  });

  it('lo que no reconoce queda tal cual', () => {
    for (const t of ['Otro: Almacenamiento', 'Presupuesto', 'revisión', 'Otra tarea', 'bliblioteca']) expect(subtipoCanonico(t)).toBe(t);
    expect(subtipoCanonico(null)).toBeNull();
    expect(subtipoCanonico(undefined)).toBeUndefined();
  });
});
