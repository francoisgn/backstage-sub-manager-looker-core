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
});
