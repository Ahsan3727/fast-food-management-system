import 'reflect-metadata';
import { ExecutionContext, ForbiddenException, RequestMethod } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { Role } from '@fastfood/shared-types';

jest.mock('@nestjs/bullmq', () => ({
  BullModule: {
    forRootAsync: () => ({ module: class {} }),
    registerQueue: () => ({ module: class {} }),
  },
  InjectQueue: () => () => {},
  Processor: () => () => {},
  WorkerHost: class {},
}));
jest.mock('bullmq', () => ({ Queue: class {} }));
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

import { AppModule } from '../../app.module';
import { ALLOW_LIMITED_KEY } from '../../modules/auth/decorators/allow-limited.decorator';
import { IS_PUBLIC_KEY } from '../../modules/auth/decorators/public.decorator';
import { ROLES_KEY } from '../../modules/auth/decorators/roles.decorator';
import { SessionScopeGuard } from './session-scope.guard';

interface DiscoveredRoute {
  controllerName: string;
  controllerPath: string;
  methodName: string;
  routePath: string;
  isPublic: boolean;
  hasAllowLimited: boolean;
  roles: Role[] | undefined;
  handler: (...args: any[]) => any;
  ctrlClass: any;
}

function collectControllersFromModule(mod: any, visited = new Set<any>(), out = new Set<any>()): any[] {
  if (!mod || typeof mod !== 'function' && typeof mod !== 'object') return [...out];
  const target = typeof mod === 'object' && 'module' in mod ? mod.module : mod;
  if (!target || visited.has(target)) return [...out];
  visited.add(target);

  const ctrls: any[] = Reflect.getMetadata('controllers', target) ?? [];
  for (const c of ctrls) out.add(c);
  if (typeof mod === 'object' && Array.isArray(mod.controllers)) {
    for (const c of mod.controllers) out.add(c);
  }

  const imports: any[] = Reflect.getMetadata('imports', target) ?? [];
  for (const imp of imports) collectControllersFromModule(imp, visited, out);
  if (typeof mod === 'object' && Array.isArray(mod.imports)) {
    for (const imp of mod.imports) collectControllersFromModule(imp, visited, out);
  }

  return [...out];
}

function discoverAllRoutes(): DiscoveredRoute[] {
  const controllers = collectControllersFromModule(AppModule);
  const routes: DiscoveredRoute[] = [];

  for (const ctrl of controllers) {
    const controllerPath = String(Reflect.getMetadata(PATH_METADATA, ctrl) ?? '');
    const proto = ctrl.prototype;
    if (!proto) continue;

    for (const methodName of Object.getOwnPropertyNames(proto)) {
      if (methodName === 'constructor') continue;
      const fn = proto[methodName];
      if (typeof fn !== 'function') continue;

      const handlerPath = Reflect.getMetadata(PATH_METADATA, fn);
      const requestMethod: RequestMethod | undefined = Reflect.getMetadata(METHOD_METADATA, fn);
      if (handlerPath === undefined && requestMethod === undefined) continue;

      const isPublic = Boolean(
        Reflect.getMetadata(IS_PUBLIC_KEY, fn) ?? Reflect.getMetadata(IS_PUBLIC_KEY, ctrl),
      );
      const allowLimitedMeta =
        Reflect.getMetadata(ALLOW_LIMITED_KEY, fn) ?? Reflect.getMetadata(ALLOW_LIMITED_KEY, ctrl);
      const roles: Role[] | undefined =
        Reflect.getMetadata(ROLES_KEY, fn) ?? Reflect.getMetadata(ROLES_KEY, ctrl);

      const joined = `/${[controllerPath, String(handlerPath ?? '')]
        .filter((s) => s && s !== '/')
        .map((s) => s.replace(/^\/+|\/+$/g, ''))
        .join('/')}`;

      routes.push({
        controllerName: ctrl.name,
        controllerPath,
        methodName,
        routePath: joined || '/',
        isPublic,
        hasAllowLimited: allowLimitedMeta !== undefined,
        roles,
        handler: fn,
        ctrlClass: ctrl,
      });
    }
  }
  return routes;
}

function mockHttpContext(route: DiscoveredRoute, user: any): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => route.handler,
    getClass: () => route.ctrlClass,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('SessionScopeGuard Route Matrix Audit (SEC-07)', () => {
  const routes = discoverAllRoutes();
  const guard = new SessionScopeGuard(new Reflector());

  it('discovers all application controllers and HTTP routes dynamically', () => {
    expect(routes.length).toBeGreaterThanOrEqual(45);
  });

  it('fails closed (403 VERIFY_REQUIRED) for limited customer tokens on every non-public non-@AllowLimited route', () => {
    const limitedCustomer = {
      userId: 'cust-1',
      role: Role.CUSTOMER,
      sessionId: 'sess-1',
      sessionLevel: 'limited',
    };

    for (const r of routes) {
      const ctx = mockHttpContext(r, limitedCustomer);
      if (r.isPublic || r.hasAllowLimited) {
        expect(guard.canActivate(ctx)).toBe(true);
      } else {
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      }
    }
  });

  it('never allows @Public() or @AllowLimited() on sensitive staff/admin/rider/settlement routes', () => {
    const sensitivePrefixes = [
      '/users/staff',
      '/users/blocked-phones',
      '/riders',
      '/uploads',
      '/orders/analytics',
      '/orders/reconciliation',
      '/orders/available',
      '/orders/active',
      '/orders/today-summary',
    ];

    for (const r of routes) {
      const isSensitive =
        sensitivePrefixes.some((p) => r.routePath.startsWith(p)) ||
        r.routePath.includes('admin-') ||
        r.routePath.includes('assign-rider') ||
        r.routePath.includes('unassign-rider') ||
        r.routePath.endsWith('/deliver') ||
        r.routePath.endsWith('/pickup') ||
        r.routePath.endsWith('/accept') ||
        r.routePath.endsWith('/transition');

      if (isSensitive) {
        expect({ path: r.routePath, public: r.isPublic, allowLimited: r.hasAllowLimited }).toEqual({
          path: r.routePath,
          public: false,
          allowLimited: false,
        });
      }
    }
  });

  it('rejects non-customer roles whose sessionLevel is not verified', () => {
    const unverifiedStaff = {
      userId: 'staff-1',
      role: Role.STAFF,
      sessionId: 'sess-staff',
      sessionLevel: 'limited',
    };

    for (const r of routes) {
      if (r.isPublic) continue;
      const ctx = mockHttpContext(r, unverifiedStaff);
      if (!r.hasAllowLimited) {
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      }
    }
  });
});
