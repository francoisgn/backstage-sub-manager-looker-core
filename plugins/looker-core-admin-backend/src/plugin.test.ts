import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import request from 'supertest';
import { lookerCoreAdminPlugin } from './plugin';

describe('lookerCoreAdminPlugin', () => {
  it('answers GET /api/looker-core-admin/v1/health without credentials', async () => {
    const { server } = await startTestBackend({
      features: [lookerCoreAdminPlugin],
    });

    const res = await request(server).get('/api/looker-core-admin/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('logs one warning and still starts when there is no lookerCoreAdmin section', async () => {
    const logger = mockServices.logger.mock();
    const { server } = await startTestBackend({
      features: [lookerCoreAdminPlugin, logger.factory],
    });

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('lookerCoreAdmin is not configured'),
    );
    const res = await request(server).get('/api/looker-core-admin/v1/health');
    expect(res.status).toBe(200);
  });

  it('refuses to start on an invalid section and logs the key path, never the value', async () => {
    const logger = mockServices.logger.mock();
    const secret = 's3cr3t-value-never-logged';
    const start = startTestBackend({
      features: [
        lookerCoreAdminPlugin,
        logger.factory,
        mockServices.rootConfig.factory({
          data: {
            lookerCoreAdmin: {
              environments: [
                {
                  id: 'dev',
                  name: 'Dev',
                  lookerBaseUrl: 'http://looker.example.com',
                  lookerApi: { clientId: 'id', clientSecret: secret },
                },
              ],
            },
          },
        }),
      ],
    });

    await expect(start).rejects.toThrow(
      'lookerCoreAdmin.environments[0].lookerBaseUrl',
    );
    const logged = JSON.stringify([
      logger.error.mock.calls,
      logger.warn.mock.calls,
      logger.info.mock.calls,
    ]);
    expect(logged).toContain('lookerCoreAdmin.environments[0].lookerBaseUrl');
    expect(logged).not.toContain(secret);
    expect(logged).not.toContain('http://looker.example.com');
  });

  it('starts with a valid section and reports shadow mode', async () => {
    const logger = mockServices.logger.mock();
    const { server } = await startTestBackend({
      features: [
        lookerCoreAdminPlugin,
        logger.factory,
        mockServices.rootConfig.factory({
          data: {
            lookerCoreAdmin: {
              environments: [
                {
                  id: 'dev',
                  name: 'Dev',
                  lookerBaseUrl: 'https://looker.example.com',
                },
              ],
            },
          },
        }),
      ],
    });

    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('shadow mode on'),
    );
    const res = await request(server).get('/api/looker-core-admin/v1/health');
    expect(res.status).toBe(200);
  });
});
