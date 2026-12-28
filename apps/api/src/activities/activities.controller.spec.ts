import { VisibilidadService } from '../common/visibilidad/visibilidad.service';
import { Test, TestingModule } from '@nestjs/testing';
import { ActivitiesController } from './activities.controller.js';
import { ActivitiesService } from './activities.service.js';
import { PropuestaAlCrearService } from './propuesta-al-crear.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { UsersService } from '../users/users.service.js';
import { ExcelExportService } from '../common/excel-export.service.js';
import { ExcelImportService } from '../common/excel-import.service.js';
import { RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { ForbiddenException } from '@nestjs/common';

/**
 * `GET /activities` enruta a un método distinto del servicio según el alcance
 * del usuario. Lo que importa verificar es ese enrutado y que la empresa activa
 * se propague siempre: un fallo aquí devuelve a un usuario actividades que no
 * le corresponden, o de otra empresa.
 */
describe('ActivitiesController', () => {
  let controller: ActivitiesController;
  let service: ActivitiesService;
  let usersService: {
    findUsersForConsoleActivityScope: jest.Mock;
    findOne: jest.Mock;
    listAssignmentRoster: jest.Mock;
  };

  const COMPANY_ID = 7;
  const activity = (id: number, titulo: string) => ({ id, titulo });

  beforeEach(async () => {
    usersService = {
      findUsersForConsoleActivityScope: jest.fn().mockResolvedValue([{ id: 3 }, { id: 4 }]),
      findOne: jest.fn(),
      listAssignmentRoster: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ActivitiesController],
      providers: [
        ActivitiesService,
        {
          provide: PrismaService,
          // El alcance de un encargado de consola se resuelve consultando los
          // usuarios activos de la empresa: sin `user` el simulacro revienta.
          useValue: {
            activity: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
            user: { findMany: jest.fn().mockResolvedValue([]) },
          },
        },
        {
          provide: NotificationHierarchyService,
          useValue: {
            notifyActivityAssigned: jest.fn(),
            notifyActivityUpdated: jest.fn(),
            notifyHierarchy: jest.fn(),
          },
        },
        { provide: UsersService, useValue: usersService },
        { provide: ExcelExportService, useValue: { exportToExcel: jest.fn() } },
        { provide: ExcelImportService, useValue: { importExcel: jest.fn() } },
        { provide: DomainEventBusService, useValue: { publish: jest.fn() } },
        { provide: PropuestaAlCrearService, useValue: { resolver: jest.fn((dto: unknown) => Promise.resolve(dto)) } },
        // Quién ve qué: el simulacro deja ver todo (null = sin recorte de evidencias).
        { provide: VisibilidadService, useValue: { autoresVisibles: jest.fn().mockResolvedValue(null) } },
      ],
    })
      .overrideGuard(RbacGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(CurrentUser)
      .useValue(jest.fn())
      .compile();

    controller = module.get<ActivitiesController>(ActivitiesController);
    service = module.get<ActivitiesService>(ActivitiesService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns every activity for a super admin', async () => {
    const expected = [activity(1, 'Actividad CEO')];
    const spy = jest.spyOn(service, 'findAll').mockResolvedValueOnce(expected as any);

    const query = {} as any;
    const result = await controller.findAll({ isSuperAdmin: true } as any, COMPANY_ID, query);

    expect(result).toEqual(expected);
    expect(spy).toHaveBeenCalledWith(query, COMPANY_ID, null);
  });

  it('a un encargado lo acota a su equipo, y con la empresa activa', async () => {
    // El alcance ya no sale de `findUsersForConsoleActivityScope`, que consultaba
    // sin empresa: ahora pasa por `findAllScoped`, que resuelve el subárbol del
    // encargado dentro de su empresa. Se prueba el contrato nuevo, no el retirado.
    const expected = [activity(2, 'Actividad Supervisor')];
    const spy = jest.spyOn(service, 'findAllScoped').mockResolvedValueOnce(expected as any);

    const user = { id: 9, permissions: [PERMISSIONS.CONSOLE_ADMIN], departmentId: 2 };
    const query = {} as any;
    const result = await controller.findAll(user as any, COMPANY_ID, query);

    expect(result).toEqual(expected);
    expect(spy).toHaveBeenCalledWith(user, COMPANY_ID, query, null);
  });

  it('falls back to own activities for regular staff', async () => {
    const expected = [activity(3, 'Actividad Staff')];
    const spy = jest.spyOn(service, 'findByResponsible').mockResolvedValueOnce(expected as any);

    const user = { permissions: [PERMISSIONS.ACTIVITIES_VIEW], id: 3 };
    const result = await controller.findAll(user as any, COMPANY_ID, {} as any);

    expect(result).toEqual(expected);
    expect(spy).toHaveBeenCalledWith(3, COMPANY_ID, null);
  });

  it('honours scope=mine even for a super admin', async () => {
    const expected = [activity(4, 'Solo mías')];
    const spy = jest.spyOn(service, 'findByResponsible').mockResolvedValueOnce(expected as any);

    const user = { isSuperAdmin: true, id: 9 };
    const result = await controller.findAll(user as any, COMPANY_ID, { scope: 'mine' } as any);

    expect(result).toEqual(expected);
    expect(spy).toHaveBeenCalledWith(9, COMPANY_ID, null);
  });

  it('un coordinador asigna a Antonio aunque sea de otro departamento', async () => {
    usersService.findOne.mockResolvedValue({
      id: 39,
      email: 'jose.ramirez@nexara.com.mx',
      departmentId: 20,
      roleKey: 'ing_soporte',
      managerId: 1,
    });
    usersService.listAssignmentRoster.mockResolvedValue([
      { id: 7, email: 'direccion.operaciones@nexara.com.mx', departmentId: 31, roleKey: 'coord_operaciones', managerId: 1 },
      { id: 39, email: 'jose.ramirez@nexara.com.mx', departmentId: 20, roleKey: 'ing_soporte', managerId: 1 },
      { id: 13, email: 'soporte@nexara.com.mx', departmentId: 20, roleKey: 'ing_soporte', managerId: 39 },
    ]);
    const created = { id: 1, titulo: 'Preventivo' };
    const spy = jest.spyOn(service, 'create').mockResolvedValueOnce(created as any);

    const result = await controller.create(
      {
        id: 7,
        email: 'direccion.operaciones@nexara.com.mx',
        departmentId: 31,
        roleKey: 'coord_operaciones',
        isSuperAdmin: false,
      },
      COMPANY_ID,
      { responsableId: 39, creadoPorId: 7 } as any,
    );

    expect(result).toEqual(created);
    expect(spy).toHaveBeenCalled();
  });

  it('un ingeniero no asigna fuera de su departamento', async () => {
    usersService.findOne.mockResolvedValue({
      id: 13,
      email: 'soporte@nexara.com.mx',
      departmentId: 20,
      roleKey: 'ing_soporte',
      managerId: 39,
    });
    usersService.listAssignmentRoster.mockResolvedValue([
      { id: 16, email: 'joan.sanchez@nexara.com.mx', departmentId: 40, roleKey: 'ing_campo', managerId: 8 },
      { id: 13, email: 'soporte@nexara.com.mx', departmentId: 20, roleKey: 'ing_soporte', managerId: 39 },
    ]);
    const spy = jest.spyOn(service, 'create').mockResolvedValue({} as any);

    await expect(
      controller.create(
        {
          id: 16,
          email: 'joan.sanchez@nexara.com.mx',
          departmentId: 40,
          roleKey: 'ing_campo',
          isSuperAdmin: false,
          permissions: [PERMISSIONS.ACTIVITIES_MANAGE],
        },
        COMPANY_ID,
        { responsableId: 13, creadoPorId: 16 } as any,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      controller.create(
        {
          id: 16,
          email: 'joan.sanchez@nexara.com.mx',
          departmentId: 40,
          roleKey: 'ing_campo',
          isSuperAdmin: false,
          permissions: [PERMISSIONS.ACTIVITIES_MANAGE],
        },
        COMPANY_ID,
        { responsableId: 13, creadoPorId: 16 } as any,
      ),
    ).rejects.toThrow('Solo puedes asignar a tu propio departamento');
    expect(spy).not.toHaveBeenCalled();
  });

  it('administrativo se autoasigna sin permiso de gestión y sin salir a otro departamento', async () => {
    const created = { id: 4, titulo: 'Mi trámite' };
    const spy = jest.spyOn(service, 'create').mockResolvedValueOnce(created as any);

    const result = await controller.create(
      {
        id: 21,
        email: 'monica.garcia@nexara.com.mx',
        departmentId: 3,
        roleKey: 'administrativo',
        isSuperAdmin: false,
        permissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.PEOPLE_VIEW],
      },
      COMPANY_ID,
      { responsableId: 21, creadoPorId: 21, titulo: 'Mi trámite', assignmentCharge: 'despacho' } as any,
    );

    expect(result).toEqual(created);
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        responsableId: 21,
        creadoPorId: 21,
        assignmentCharge: 'ejecucion',
      }),
      COMPANY_ID,
    );
    expect(usersService.findOne).not.toHaveBeenCalled();
  });

  it('vendedor no asigna la actividad a otra persona', async () => {
    const spy = jest.spyOn(service, 'create').mockResolvedValue({} as any);

    await expect(
      controller.create(
        {
          id: 30,
          email: 'ventas@nexara.com.mx',
          roleKey: 'vendedor',
          isSuperAdmin: false,
          permissions: [PERMISSIONS.PEOPLE_VIEW],
        },
        COMPANY_ID,
        { responsableId: 21, creadoPorId: 30 } as any,
      ),
    ).rejects.toThrow('No tienes permisos para asignar actividades a otra persona');
    expect(spy).not.toHaveBeenCalled();
  });
});
