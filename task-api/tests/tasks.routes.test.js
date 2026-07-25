const request = require('supertest');
const app = require('../src/app');
const taskService = require('../src/services/taskService');

beforeEach(() => {
  taskService._reset();
});

describe('POST /tasks', () => {
  test('creates a task and returns 201 with the full task shape', async () => {
    const res = await request(app).post('/tasks').send({ title: 'New task' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('New task');
    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBe('todo');
    expect(res.body.priority).toBe('medium');
  });

  test('rejects a missing title with 400', async () => {
    const res = await request(app).post('/tasks').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/title/i);
  });

  test('rejects a whitespace-only title with 400', async () => {
    const res = await request(app).post('/tasks').send({ title: '   ' });
    expect(res.status).toBe(400);
  });

  test('rejects an invalid status with 400', async () => {
    const res = await request(app).post('/tasks').send({ title: 'X', status: 'bogus' });
    expect(res.status).toBe(400);
  });

  test('rejects an invalid dueDate with 400', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'X', dueDate: 'not-a-date' });
    expect(res.status).toBe(400);
  });

  test('rejects an invalid priority with 400', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'X', priority: 'urgent' });
    expect(res.status).toBe(400);
  });

  test('ignores a client-supplied id and generates its own', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'X', id: 'client-supplied-id' });
    expect(res.status).toBe(201);
    expect(res.body.id).not.toBe('client-supplied-id');
  });
});

describe('GET /tasks', () => {
  test('lists all tasks', async () => {
    await request(app).post('/tasks').send({ title: 'A' });
    await request(app).post('/tasks').send({ title: 'B' });

    const res = await request(app).get('/tasks');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  test('returns an empty array when there are no tasks', async () => {
    const res = await request(app).get('/tasks');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('filters by status', async () => {
    await request(app).post('/tasks').send({ title: 'A', status: 'in_progress' });
    await request(app).post('/tasks').send({ title: 'B' });

    const res = await request(app).get('/tasks?status=in_progress');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].title).toBe('A');
  });

  test('paginates results, with page 1 starting at the first task created', async () => {
    for (let i = 1; i <= 15; i++) {
      await request(app).post('/tasks').send({ title: `Task ${i}` });
    }

    const res = await request(app).get('/tasks?page=1&limit=10');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(10);
    expect(res.body[0].title).toBe('Task 1');
  });
});

describe('PUT /tasks/:id', () => {
  test('updates an existing task', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Old' });
    const res = await request(app).put(`/tasks/${created.body.id}`).send({ title: 'New' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('New');
  });

  test('returns 404 for an unknown id', async () => {
    const res = await request(app).put('/tasks/does-not-exist').send({ title: 'X' });
    expect(res.status).toBe(404);
  });

  test('rejects an empty-string title with 400', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Old' });
    const res = await request(app).put(`/tasks/${created.body.id}`).send({ title: '   ' });
    expect(res.status).toBe(400);
  });

  test('rejects an invalid priority with 400', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Old' });
    const res = await request(app)
      .put(`/tasks/${created.body.id}`)
      .send({ priority: 'urgent' }); // not a valid value
    expect(res.status).toBe(400);
  });

  test('rejects an invalid status with 400', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Old' });
    const res = await request(app)
      .put(`/tasks/${created.body.id}`)
      .send({ status: 'archived' }); // not a valid value
    expect(res.status).toBe(400);
  });

  test('rejects an invalid dueDate with 400', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Old' });
    const res = await request(app)
      .put(`/tasks/${created.body.id}`)
      .send({ dueDate: 'not-a-date' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /tasks/:id', () => {
  test('deletes an existing task and returns 204 with no body', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Doomed' });
    const res = await request(app).delete(`/tasks/${created.body.id}`);

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});

    const list = await request(app).get('/tasks');
    expect(list.body).toHaveLength(0);
  });

  test('returns 404 for an unknown id', async () => {
    const res = await request(app).delete('/tasks/does-not-exist');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /tasks/:id/complete', () => {
  test('marks a task done and stamps completedAt', async () => {
    const created = await request(app).post('/tasks').send({ title: 'Finish me' });
    const res = await request(app).patch(`/tasks/${created.body.id}/complete`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('done');
    expect(res.body.completedAt).not.toBeNull();
  });

  test('returns 404 for an unknown id', async () => {
    const res = await request(app).patch('/tasks/does-not-exist/complete');
    expect(res.status).toBe(404);
  });
});

describe('GET /tasks/stats', () => {
  test('returns counts by status and an overdue count', async () => {
    await request(app).post('/tasks').send({ title: 'A' });
    const b = await request(app).post('/tasks').send({ title: 'B' });
    await request(app).patch(`/tasks/${b.body.id}/complete`);

    const res = await request(app).get('/tasks/stats');
    expect(res.status).toBe(200);
    expect(res.body.todo).toBe(1);
    expect(res.body.done).toBe(1);
    expect(res.body.overdue).toBe(0);
  });

  test('returns all-zero counts when there are no tasks', async () => {
    const res = await request(app).get('/tasks/stats');
    expect(res.body).toEqual({ todo: 0, in_progress: 0, done: 0, overdue: 0 });
  });
});
