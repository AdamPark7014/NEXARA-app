import { ForbiddenException } from '@nestjs/common';
import { SettingsController, esAjusteDePlataforma } from './settings.controller';
import { LECTORES_DE_AJUSTE_SIN_EMPRESA } from '../common/tenant/modelos-fuera-de-alcance';

function armar() {
  const servicio = {
    upsert: jest.fn(async () => ({ id: 1 })),
    upsertMany: jest.fn(async () => []),
    remove: jest.fn(async () => ({ ok: true })),
  };
  return { ctl: new SettingsController(servicio as never), servicio };
}

const CEO_DE_EMPRESA = { id: 5, roleKey: 'ceo', permissions: ['console.admin'] };
const PLATAFORMA = { id: 1, isSuperAdmin: true };

describe('ajustes de la plataforma: solo los cambia un super administrador', () => {
  it('reconoce los interruptores que rigen para todas las empresas', () => {
    for (const k of [
      'piloto.caja_negra',
      'reglas.todas.apagadas',
      'salud.ia.exigido',
      'ia.relleno_complejidad.modo',
      ' PILOTO.expediente ',
      // Se leen sin mirar la empresa (LECTORES_DE_AJUSTE_SIN_EMPRESA): solo la plataforma las escribe.
      'audit.retencion_dias',
      'visibilidad.compartimentada',
      'vehiculos.captura_guiada',
      ' Audit.Retencion_Dias ',
    ]) {
      expect(`${k}: ${esAjusteDePlataforma(k)}`).toBe(`${k}: true`);
    }
    expect(esAjusteDePlataforma('lo-que-sea', 'Piloto')).toBe(true);
    expect(esAjusteDePlataforma('lo-que-sea', 'reglas')).toBe(true);
    for (const k of [
      'attendance.web_checkin_until.user.7',
      'pilotos.algo',
      'costos.tarifa',
      // Parecidas a las de plataforma, pero no son esas claves: siguen siendo de la empresa.
      'audit.retencion_dias.empresa',
      'audit.otra',
      'visibilidad.compartimentada.x',
      'vehiculos.captura_guiada_extra',
      'vehiculos.otra',
      '',
      null,
    ]) {
      expect(`${k}: ${esAjusteDePlataforma(k, 'attendance')}`).toBe(`${k}: false`);
    }
  });

  it('las tres claves de lectura sin empresa del informe de tablas son de plataforma, las lea quien las lea', () => {
    for (const { clave } of LECTORES_DE_AJUSTE_SIN_EMPRESA) {
      expect(`${clave}: ${esAjusteDePlataforma(clave, 'sistema')}`).toBe(`${clave}: true`);
    }
  });

  it('el administrador de una empresa no puede escribir ni borrar la retención de la bitácora, la visibilidad ni la captura guiada', async () => {
    for (const clave of ['audit.retencion_dias', 'visibilidad.compartimentada', 'vehiculos.captura_guiada']) {
      const { ctl, servicio } = armar();
      expect(() => ctl.upsert({ key: clave, value: '30', category: 'sistema' } as never, 2, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
      expect(() => ctl.upsertMany([{ key: clave, value: '30', category: 'sistema' }] as never, 2, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
      expect(() => ctl.remove(clave, 2, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
      expect(servicio.upsert).not.toHaveBeenCalled();
      expect(servicio.upsertMany).not.toHaveBeenCalled();
      expect(servicio.remove).not.toHaveBeenCalled();
      // La plataforma las escribe igual que antes: misma llamada al servicio, con su empresa.
      await ctl.upsert({ key: clave, value: '180', category: 'sistema' } as never, 1, PLATAFORMA);
      expect(servicio.upsert).toHaveBeenCalledWith(clave, '180', 'sistema', undefined, 1);
    }
  });

  it('el administrador de una empresa no puede escribir ni borrar un interruptor de plataforma', () => {
    const { ctl, servicio } = armar();
    expect(() => ctl.upsert({ key: 'reglas.todas.apagadas', value: 'false', category: 'reglas' } as never, 2, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
    expect(() => ctl.upsert({ key: 'piloto.vigilante_reglas', value: 'apagado', category: 'general' } as never, 2, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
    expect(() => ctl.upsertMany([{ key: 'costos.tarifa', value: '1', category: 'costos' }, { key: 'x', value: '1', category: 'piloto' }] as never, 2, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
    expect(() => ctl.remove('salud.disco_rojo_pct', 2, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
    expect(() => ctl.upsert({ key: 'piloto.caja_negra', value: 'activo', category: 'piloto' } as never, 2, undefined)).toThrow(ForbiddenException);
    expect(servicio.upsert).not.toHaveBeenCalled();
    expect(servicio.upsertMany).not.toHaveBeenCalled();
    expect(servicio.remove).not.toHaveBeenCalled();
  });

  it('sus propios ajustes de empresa los sigue cambiando como siempre', async () => {
    const { ctl, servicio } = armar();
    await ctl.upsert({ key: 'attendance.web_checkin_until.user.7', value: '2026-12-01', category: 'attendance' } as never, 2, CEO_DE_EMPRESA);
    await ctl.upsertMany([{ key: 'costos.tarifa', value: '1', category: 'costos' }] as never, 2, CEO_DE_EMPRESA);
    await ctl.remove('costos.tarifa', 2, CEO_DE_EMPRESA);
    expect(servicio.upsert).toHaveBeenCalledWith('attendance.web_checkin_until.user.7', '2026-12-01', 'attendance', undefined, 2);
    expect(servicio.upsertMany).toHaveBeenCalledTimes(1);
    expect(servicio.remove).toHaveBeenCalledWith('costos.tarifa', 2);
  });

  it('la plataforma sí cambia los interruptores', async () => {
    const { ctl, servicio } = armar();
    await ctl.upsert({ key: 'piloto.caja_negra', value: 'activo', category: 'piloto' } as never, 1, PLATAFORMA);
    await ctl.remove('reglas.todas.apagadas', 1, { id: 1, roleKey: 'super_admin' });
    expect(servicio.upsert).toHaveBeenCalledTimes(1);
    expect(servicio.remove).toHaveBeenCalledTimes(1);
  });
});
