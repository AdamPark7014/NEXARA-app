/**
 * «Ligar» una actividad (Adam, 17-12-2026): «falta asignarla a un proyecto o servicio y operativa o administrativa».
 * Reglas puras de a dónde se mueve y con qué tipo queda.
 */
import { BadRequestException } from '@nestjs/common';
import { planDondeVive } from './donde-vive.js';

const tarea = { coreKind: 'tarea', cotizacionId: null, cctvDisenoId: null };

describe('planDondeVive', () => {
  it('ligar a un proyecto deja también al cliente de ese proyecto', () => {
    expect(planDondeVive({ destino: 'PROYECTO', projectId: 7 }, tarea, { proyecto: { id: 7, clientId: 40 } })).toEqual({
      projectId: 7,
      clientId: 40,
      clienteFinalId: null,
      coreKind: 'tarea',
    });
  });

  it('ligar a un servicio quita el proyecto', () => {
    expect(planDondeVive({ destino: 'SERVICIO', clientId: 40 }, { ...tarea, coreKind: null }, { cliente: { id: 40 } })).toEqual({
      projectId: null,
      clientId: 40,
      clienteFinalId: null,
      coreKind: null,
    });
  });

  it('interna (o «ninguno», el nombre viejo) la deja sin proyecto ni cliente', () => {
    const interna = { projectId: null, clientId: null, clienteFinalId: null, coreKind: 'tarea' };
    expect(planDondeVive({ destino: 'INTERNO' }, tarea, {})).toEqual(interna);
    expect(planDondeVive({ destino: 'NINGUNO' }, tarea, {})).toEqual(interna);
  });

  it('un cliente comercial (levantamiento, entrega de 100 equipos) queda documentado en ese cliente', () => {
    expect(planDondeVive({ destino: 'COMERCIAL', clienteFinalId: 8 }, { ...tarea, coreKind: 'comercial' }, { comercial: { id: 8 } })).toEqual({
      projectId: null,
      clientId: null,
      clienteFinalId: 8,
      coreKind: 'comercial',
    });
    // Su flujo de evidencias es el comercial; de campo, cuando Adam lo decida.
    expect(planDondeVive({ destino: 'COMERCIAL', clienteFinalId: 8 }, tarea, { comercial: { id: 8 } }).coreKind).toBe('comercial');
    expect(() => planDondeVive({ destino: 'COMERCIAL', clienteFinalId: 8, clase: 'campo' }, tarea, { comercial: { id: 8 } })).toThrow(/administrativo/);
    expect(() => planDondeVive({ destino: 'COMERCIAL', clienteFinalId: 8 }, tarea, { comercial: null })).toThrow(/comercial/);
  });

  it('de campo con proyecto o servicio toma su tipo; administrativa vuelve a tarea', () => {
    expect(planDondeVive({ destino: 'PROYECTO', projectId: 7, clase: 'campo' }, tarea, { proyecto: { id: 7, clientId: null } }).coreKind).toBe('proyecto');
    expect(planDondeVive({ destino: 'SERVICIO', clientId: 40, clase: 'campo' }, tarea, { cliente: { id: 40 } }).coreKind).toBe('servicio');
    expect(planDondeVive({ destino: 'PROYECTO', projectId: 7, clase: 'administrativa' }, { ...tarea, coreKind: 'proyecto' }, { proyecto: { id: 7, clientId: null } }).coreKind).toBe('tarea');
    // Lo comercial ya es administrativo: no se vuelve tarea.
    expect(planDondeVive({ destino: 'NINGUNO', clase: 'administrativa' }, { ...tarea, coreKind: 'comercial' }, {}).coreKind).toBe('comercial');
  });

  it('de campo sin proyecto ni servicio no se puede: el trabajo de campo es para alguien', () => {
    expect(() => planDondeVive({ destino: 'INTERNO', clase: 'campo' }, tarea, {})).toThrow(BadRequestException);
  });

  it('una cotización o un plano es administrativa siempre', () => {
    expect(() =>
      planDondeVive({ destino: 'PROYECTO', projectId: 7, clase: 'campo' }, { ...tarea, cotizacionId: 3 }, { proyecto: { id: 7, clientId: null } }),
    ).toThrow(/administrativa/);
  });

  it('pide el proyecto o el cliente que existe en la empresa', () => {
    expect(() => planDondeVive({ destino: 'PROYECTO' }, tarea, {})).toThrow(/proyecto/);
    expect(() => planDondeVive({ destino: 'PROYECTO', projectId: 7 }, tarea, { proyecto: null })).toThrow(/proyecto/);
    expect(() => planDondeVive({ destino: 'SERVICIO', clientId: 40 }, tarea, { cliente: null })).toThrow(/cliente/);
    expect(() => planDondeVive({ destino: 'OTRO' as any }, tarea, {})).toThrow(BadRequestException);
  });
});

describe('puedeLigar', () => {
  const { puedeLigar } = jest.requireActual('./donde-vive.js') as typeof import('./donde-vive.js');
  const cadena = {
    id: 1, companyId: 2, titulo: 'x', estatus: 'Pendiente', responsableId: 30, creadoPorId: 20, assignmentCharge: null,
    members: [{ userId: 31, rol: 'TECNICO' }], managersOf: new Map([[30, new Set([10])], [31, new Set([10])]]), nombres: new Map(),
  } as any;

  it('quien la tiene, quien la asignó y su jefe sí; alguien ajeno no', () => {
    expect(puedeLigar({ id: 30 }, cadena)).toBe(true);
    expect(puedeLigar({ id: 31 }, cadena)).toBe(true);
    expect(puedeLigar({ id: 20 }, cadena)).toBe(true);
    expect(puedeLigar({ id: 10 }, cadena)).toBe(true);
    expect(puedeLigar({ id: 99 }, cadena)).toBe(false);
    expect(puedeLigar(null, cadena)).toBe(false);
  });
});
