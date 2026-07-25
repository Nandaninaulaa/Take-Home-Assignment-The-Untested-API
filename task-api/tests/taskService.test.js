const taskService = require('../src/services/taskService');

beforeEach(() => {
  taskService._reset();
});

describe('create', () => {
  test('creates a task with sensible defaults', () => {
    const task = taskService.create({ title: 'Write report' });

    expect(task.id).toBeDefined();
    expect(task.title).toBe('Write report');
    expect(task.description).toBe('');
    expect(task.status).toBe('todo');
    expect(task.priority).toBe('medium');
    expect(task.dueDate).toBeNull();
    expect(task.completedAt).toBeNull();
    expect(new Date(task.createdAt).toString()).not.toBe('Invalid Date');
  });

  test('respects provided status, priority, and dueDate', () => {
    const due = '2030-01-01T00:00:00.000Z';
    const task = taskService.create({
      title: 'X',
      status: 'in_progress',
      priority: 'high',
      dueDate: due,
    });

    expect(task.status).toBe('in_progress');
    expect(task.priority).toBe('high');
    expect(task.dueDate).toBe(due);
  });

  test('each created task gets a unique id', () => {
    const a = taskService.create({ title: 'A' });
    const b = taskService.create({ title: 'B' });
    expect(a.id).not.toBe(b.id);
  });
});

describe('getAll', () => {
  test('returns an empty array when no tasks exist', () => {
    expect(taskService.getAll()).toEqual([]);
  });

  test('returns a copy, not a live reference to the internal store', () => {
    taskService.create({ title: 'A' });
    const list = taskService.getAll();
    list.push({ id: 'not-real' });
    expect(taskService.getAll()).toHaveLength(1);
  });
});

describe('findById', () => {
  test('finds an existing task', () => {
    const created = taskService.create({ title: 'Findable' });
    expect(taskService.findById(created.id)).toEqual(created);
  });

  test('returns undefined for an unknown id', () => {
    expect(taskService.findById('does-not-exist')).toBeUndefined();
  });
});

describe('getByStatus', () => {
  test('returns only tasks matching the status exactly', () => {
    taskService.create({ title: 'Todo one' });
    const done = taskService.create({ title: 'Done one' });
    taskService.completeTask(done.id);

    const result = taskService.getByStatus('done');
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Done one');
  });

  // BUG #2 (see BUGS.md): getByStatus uses String.includes() instead of an
  // exact match, so a substring like "do" wrongly matches both "todo" and
  // "done". This test documents the *correct* behavior.
  test('does not substring-match an unrelated status query', () => {
    taskService.create({ title: 'Todo one' });
    const done = taskService.create({ title: 'Done one' });
    taskService.completeTask(done.id);

    const result = taskService.getByStatus('do'); // not a real status value
    expect(result).toHaveLength(0);
  });
});

describe('getPaginated', () => {
  beforeEach(() => {
    for (let i = 1; i <= 15; i++) taskService.create({ title: `Task ${i}` });
  });

  // BUG #1 (see BUGS.md): getPaginated computes offset as page * limit
  // instead of (page - 1) * limit, so page 1 skips the first `limit` tasks.
  test('page 1 returns the first `limit` tasks, starting from the first one created', () => {
    const result = taskService.getPaginated(1, 10);
    expect(result).toHaveLength(10);
    expect(result[0].title).toBe('Task 1');
  });

  test('page 2 returns the next slice', () => {
    const result = taskService.getPaginated(2, 10);
    expect(result).toHaveLength(5);
    expect(result[0].title).toBe('Task 11');
  });

  test('a page beyond the available data returns an empty array', () => {
    expect(taskService.getPaginated(10, 10)).toEqual([]);
  });
});

describe('update', () => {
  test('merges provided fields into the existing task', () => {
    const task = taskService.create({ title: 'Old title' });
    const updated = taskService.update(task.id, { title: 'New title' });
    expect(updated.title).toBe('New title');
  });

  test('returns null for an unknown id', () => {
    expect(taskService.update('nope', { title: 'X' })).toBeNull();
  });

  // BUG #4 (see BUGS.md): update() spreads arbitrary fields onto the task
  // with no protection for fields that should be immutable after creation.
  test('does not allow overwriting id or createdAt', () => {
    const task = taskService.create({ title: 'Original' });
    const updated = taskService.update(task.id, {
      id: 'hacked-id',
      createdAt: '2000-01-01T00:00:00.000Z',
    });
    expect(updated.id).toBe(task.id);
    expect(updated.createdAt).toBe(task.createdAt);
  });

  // BUG #5 (see BUGS.md): moving a task's status away from 'done' leaves a
  // stale completedAt timestamp on it, so a "todo" task can claim a
  // completion date.
  test('clears completedAt when status moves away from done', () => {
    const task = taskService.create({ title: 'Flip-flop' });
    const completed = taskService.completeTask(task.id);
    expect(completed.completedAt).not.toBeNull();

    const reopened = taskService.update(task.id, { status: 'todo' });
    expect(reopened.status).toBe('todo');
    expect(reopened.completedAt).toBeNull();
  });
});

describe('remove', () => {
  test('deletes an existing task and returns true', () => {
    const task = taskService.create({ title: 'Doomed' });
    expect(taskService.remove(task.id)).toBe(true);
    expect(taskService.findById(task.id)).toBeUndefined();
  });

  test('returns false for an unknown id', () => {
    expect(taskService.remove('nope')).toBe(false);
  });
});

describe('completeTask', () => {
  test('sets status to done and stamps completedAt', () => {
    const task = taskService.create({ title: 'Finish me' });
    const completed = taskService.completeTask(task.id);
    expect(completed.status).toBe('done');
    expect(completed.completedAt).not.toBeNull();
  });

  // BUG #3 (see BUGS.md): completeTask unconditionally resets priority to
  // 'medium', silently discarding whatever priority the task actually had.
  test('preserves the task priority', () => {
    const task = taskService.create({ title: 'Urgent', priority: 'high' });
    const completed = taskService.completeTask(task.id);
    expect(completed.priority).toBe('high');
  });

  test('returns null for an unknown id', () => {
    expect(taskService.completeTask('nope')).toBeNull();
  });
});

describe('assignTask', () => {
  test('sets the assignee on an existing task', () => {
    const task = taskService.create({ title: 'X' });
    const updated = taskService.assignTask(task.id, 'Priya');
    expect(updated.assignee).toBe('Priya');
  });

  test('returns null for an unknown id', () => {
    expect(taskService.assignTask('nope', 'Priya')).toBeNull();
  });

  test('overwrites an existing assignee', () => {
    const task = taskService.create({ title: 'X' });
    taskService.assignTask(task.id, 'Priya');
    const updated = taskService.assignTask(task.id, 'Sam');
    expect(updated.assignee).toBe('Sam');
  });
});

describe('getStats', () => {
  test('counts tasks by status', () => {
    taskService.create({ title: 'A' }); // todo
    taskService.create({ title: 'B', status: 'in_progress' });
    const c = taskService.create({ title: 'C' });
    taskService.completeTask(c.id); // done

    const stats = taskService.getStats();
    expect(stats.todo).toBe(1);
    expect(stats.in_progress).toBe(1);
    expect(stats.done).toBe(1);
  });

  test('counts a task with a past due date, not done, as overdue', () => {
    const past = new Date(Date.now() - 86400000).toISOString();
    taskService.create({ title: 'Late', dueDate: past });

    expect(taskService.getStats().overdue).toBe(1);
  });

  test('does not count a done task as overdue, even with a past due date', () => {
    const past = new Date(Date.now() - 86400000).toISOString();
    const task = taskService.create({ title: 'Late but done', dueDate: past });
    taskService.completeTask(task.id);

    expect(taskService.getStats().overdue).toBe(0);
  });

  test('does not count a task with no due date as overdue', () => {
    taskService.create({ title: 'No deadline' });
    expect(taskService.getStats().overdue).toBe(0);
  });
});
