import { describe, expect, test } from '@jest/globals';
import request from 'supertest';

import { app } from '../src/app.ts';

/** The read-only admin page served at /admin. These tests need no database. */
describe('the admin web page', () => {
  test('the page, its style sheet and its script are served', async () => {
    const page = await request(app).get('/admin/');
    const styles = await request(app).get('/admin/admin.css');
    const script = await request(app).get('/admin/admin.js');

    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.text).toContain('<title>Attendance: admin view</title>');
    expect(styles.status).toBe(200);
    expect(script.status).toBe(200);
    expect(script.headers['content-type']).toContain('javascript');
  });

  test('the browser is told to run only this page’s own script, never to frame it, and not to keep a copy', async () => {
    const page = await request(app).get('/admin/');
    const policy = page.headers['content-security-policy'];

    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain('unsafe-inline');
    expect(page.headers['x-content-type-options']).toBe('nosniff');
    expect(page.headers['cache-control']).toBe('no-store');
  });

  test('the page has no script written into it, so the policy above can hold', async () => {
    const page = await request(app).get('/admin/');
    const scriptTags = page.text.split('<script').length - 1;

    expect(scriptTags).toBe(1);
    expect(page.text).toContain('<script src="admin.js"></script>');
    expect(page.text).not.toContain('onclick=');
  });

  test('only the page’s own three files can be fetched from that folder', async () => {
    const outside = await request(app).get('/admin/..%2Fsrc%2Fapp.ts');
    const missing = await request(app).get('/admin/config.ts');

    expect(outside.status).toBe(404);
    expect(missing.status).toBe(404);
  });
});
