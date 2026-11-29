import { describe, expect, test } from '@jest/globals';
import request from 'supertest';

import { app } from '../src/app.ts';

describe('the test harness', () => {
  test('loads the whole application and answers the health check', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  test('does not reveal which web framework is running', async () => {
    const response = await request(app).get('/api/health');

    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
