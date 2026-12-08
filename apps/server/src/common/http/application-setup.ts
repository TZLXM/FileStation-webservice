import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import { installNonMcpBodyParsers } from './body-parsers';
import { RangeNotSatisfiableFilter } from './range-not-satisfiable.filter';
import { setupSwagger } from '../swagger/setup-swagger';
import { TrustProxySetting } from './trust-proxy';

/**
 * 审计、登录锁定和 Token 记录都依赖 req.ip；反向代理场景必须让 Express 读取
 * 转发头，否则所有请求都会被记成代理地址。信任范围由 FILESTATION_TRUST_PROXY 控制。
 */
export function applyTrustProxy(app: INestApplication, configService: ConfigService): void {
  const httpInstance = app.getHttpAdapter().getInstance() as {
    set?: (key: string, value: unknown) => void;
  };
  if (typeof httpInstance?.set !== 'function') return;
  const trustProxy = configService.get<TrustProxySetting>('app.trustProxy') ?? 'loopback';
  httpInstance.set('trust proxy', trustProxy);
}

/** Shared HTTP pipeline for normal and post-COMMITTED gated service. */
export function setupFullApplication(
  app: INestApplication,
  configService: ConfigService,
): void {
  installNonMcpBodyParsers(app);
  app.use(cookieParser());
  applyTrustProxy(app, configService);
  app.setGlobalPrefix('api/v1');
  setupSwagger(app);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new RangeNotSatisfiableFilter());
  const corsOrigins = configService.get<string[]>('app.corsOrigins') ?? [];
  if (corsOrigins.length > 0) {
    app.enableCors({ origin: corsOrigins, credentials: true });
  }
}
