const request = require('supertest');
const app = require('../src/app');
const taskService = require('../src/services/taskService');

beforeEach(() => {
  taskService._reset();
});

describe('PATCH /tasks/:id/assign', () => {
  test('assigns a task to a name and returns the updated task', async () => {
    const created = await request(app).post('/tasks').send({ title: 'X' });
    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: 'Priya' });

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.body.id);
    expect(res.body.assignee).toBe('Priya');
  });

  test('trims surrounding whitespace on the stored name', async () => {
    const created = await request(app).post('/tasks').send({ title: 'X' });
    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: '  Priya  ' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Priya');
  });

  test('returns 404 for an unknown task id', async () => {
    const res = await request(app)
      .patch('/tasks/does-not-exist/assign')
      .send({ assignee: 'Priya' });
    expect(res.status).toBe(404);
  });

  test('rejects a missing assignee with 400', async () => {
    const created = await request(app).post('/tasks').send({ title: 'X' });
    const res = await request(app).patch(`/tasks/${created.body.id}/assign`).send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/assignee/i);
  });

  test('rejects an empty-string assignee with 400', async () => {
    const created = await request(app).post('/tasks').send({ title: 'X' });
    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: '   ' });
    expect(res.status).toBe(400);
  });

  test('rejects a non-string assignee with 400', async () => {
    const created = await request(app).post('/tasks').send({ title: 'X' });
    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: 42 });
    expect(res.status).toBe(400);
  });

  test('rejects an unreasonably long assignee name with 400', async () => {
    const created = await request(app).post('/tasks').send({ title: 'X' });
    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: 'x'.repeat(201) });
    expect(res.status).toBe(400);
  });

  test('allows reassigning an already-assigned task, overwriting the previous assignee', async () => {
    const created = await request(app).post('/tasks').send({ title: 'X' });
    await request(app).patch(`/tasks/${created.body.id}/assign`).send({ assignee: 'Priya' });

    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: 'Sam' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Sam');
  });

  test('does not affect other task fields', async () => {
    const created = await request(app)
      .post('/tasks')
      .send({ title: 'X', priority: 'high', status: 'in_progress' });

    const res = await request(app)
      .patch(`/tasks/${created.body.id}/assign`)
      .send({ assignee: 'Priya' });

    expect(res.body.priority).toBe('high');
    expect(res.body.status).toBe('in_progress');
    expect(res.body.title).toBe('X');
  });
});

describe('assignee on task creation', () => {
  test('new tasks are unassigned by default', async () => {
    const res = await request(app).post('/tasks').send({ title: 'X' });
    expect(res.body.assignee).toBeNull();
  });
});
