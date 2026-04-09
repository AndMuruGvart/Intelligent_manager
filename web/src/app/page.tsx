'use client';

import * as AlertDialog from '@radix-ui/react-alert-dialog';
import * as Dialog from '@radix-ui/react-dialog';
import * as Select from '@radix-ui/react-select';
import { useEffect, useMemo, useState } from 'react';

type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';

type Task = {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null;
  createdAt: string;
  parentTaskId: string | null;
};

type FormState = {
  title: string;
  description: string;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
};

type WorkloadResponse = {
  summary: string;
  stats: {
    total: number;
    overdue: number;
    upcoming: number;
    byStatus: Record<string, number>;
  };
};

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1';

const emptyForm: FormState = {
  title: '',
  description: '',
  category: '',
  priority: 'MEDIUM',
  status: 'TODO',
  dueDate: '',
};

const statusOptions: Array<{ value: TaskStatus; label: string }> = [
  { value: 'TODO', label: 'Ожидает' },
  { value: 'IN_PROGRESS', label: 'В работе' },
  { value: 'DONE', label: 'Готово' },
];

const priorityOptions: Array<{ value: TaskPriority; label: string }> = [
  { value: 'LOW', label: 'Низкий' },
  { value: 'MEDIUM', label: 'Средний' },
  { value: 'HIGH', label: 'Высокий' },
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;
    try {
      const err = await response.json();
      message = err?.error?.message ?? message;
    } catch {
      // ignore JSON parse errors
    }
    throw new Error(Array.isArray(message) ? message.join(', ') : message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

function mapTaskToForm(task: Task): FormState {
  return {
    title: task.title,
    description: task.description ?? '',
    category: task.category ?? '',
    priority: task.priority,
    status: task.status,
    dueDate: task.dueDate ? task.dueDate.slice(0, 10) : '',
  };
}

function statusLabel(status: TaskStatus): string {
  return statusOptions.find((item) => item.value === status)?.label ?? status;
}

function priorityLabel(priority: TaskPriority): string {
  return (
    priorityOptions.find((item) => item.value === priority)?.label ?? priority
  );
}

export default function Page() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [openEditor, setOpenEditor] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [formState, setFormState] = useState<FormState>(emptyForm);

  const [filterStatus, setFilterStatus] = useState<'ALL' | TaskStatus>('ALL');
  const [filterPriority, setFilterPriority] = useState<'ALL' | TaskPriority>(
    'ALL',
  );
  const [search, setSearch] = useState('');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [workload, setWorkload] = useState<WorkloadResponse | null>(null);
  const [workloadStreamText, setWorkloadStreamText] = useState('');
  const [workloadLoading, setWorkloadLoading] = useState(false);

  const [categorySuggestion, setCategorySuggestion] = useState<
    Record<string, string>
  >({});
  const [prioritySuggestion, setPrioritySuggestion] = useState<
    Record<string, TaskPriority>
  >({});
  const [decompositionSuggestion, setDecompositionSuggestion] = useState<
    Record<string, Array<{ title: string; description?: string }>>
  >({});
  const [llmLoading, setLlmLoading] = useState<Record<string, boolean>>({});

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (filterStatus !== 'ALL') {
      params.set('status', filterStatus);
    }
    if (filterPriority !== 'ALL') {
      params.set('priority', filterPriority);
    }
    if (search.trim()) {
      params.set('search', search.trim());
    }
    if (dueFrom) {
      params.set('dueFrom', dueFrom);
    }
    if (dueTo) {
      params.set('dueTo', dueTo);
    }
    const result = params.toString();
    return result ? `?${result}` : '';
  }, [filterPriority, filterStatus, search, dueFrom, dueTo]);

  const fetchTasks = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<Task[]>(`/tasks${queryString}`);
      setTasks(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, [queryString]);

  const saveTask = async () => {
    setSubmitting(true);
    setError(null);

    const payload = {
      title: formState.title,
      description: formState.description || undefined,
      category: formState.category || undefined,
      priority: formState.priority,
      status: formState.status,
      dueDate: formState.dueDate || undefined,
    };

    try {
      if (editingTask) {
        await api(`/tasks/${editingTask.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await api('/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setOpenEditor(false);
      setEditingTask(null);
      setFormState(emptyForm);
      await fetchTasks();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const deleteTask = async (taskId: string) => {
    setError(null);
    try {
      await api(`/tasks/${taskId}`, { method: 'DELETE' });
      await fetchTasks();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const runCategorize = async (task: Task) => {
    setLlmLoading((prev) => ({ ...prev, [`cat-${task.id}`]: true }));
    try {
      const result = await api<{ suggestion: string }>(`/llm/categorize`, {
        method: 'POST',
        body: JSON.stringify({
          title: task.title,
          description: task.description ?? undefined,
        }),
      });
      setCategorySuggestion((prev) => ({
        ...prev,
        [task.id]: result.suggestion,
      }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLlmLoading((prev) => ({ ...prev, [`cat-${task.id}`]: false }));
    }
  };

  const runDecompose = async (task: Task) => {
    setLlmLoading((prev) => ({ ...prev, [`decomp-${task.id}`]: true }));
    try {
      const result = await api<{
        subtasks: Array<{ title: string; description?: string }>;
      }>(`/llm/decompose`, {
        method: 'POST',
        body: JSON.stringify({
          title: task.title,
          description: task.description ?? undefined,
        }),
      });
      setDecompositionSuggestion((prev) => ({
        ...prev,
        [task.id]: result.subtasks,
      }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLlmLoading((prev) => ({ ...prev, [`decomp-${task.id}`]: false }));
    }
  };

  const runPrioritySuggestion = async (task: Task) => {
    setLlmLoading((prev) => ({ ...prev, [`prio-${task.id}`]: true }));
    try {
      const result = await api<{ priority: TaskPriority }>(
        `/llm/suggest-priority`,
        {
          method: 'POST',
          body: JSON.stringify({
            description: task.description ?? task.title,
            dueDate: task.dueDate ?? undefined,
          }),
        },
      );
      setPrioritySuggestion((prev) => ({
        ...prev,
        [task.id]: result.priority,
      }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLlmLoading((prev) => ({ ...prev, [`prio-${task.id}`]: false }));
    }
  };

  const applyCategorySuggestion = async (taskId: string, category: string) => {
    await api(`/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ category }),
    });
    setCategorySuggestion((prev) => {
      const copy = { ...prev };
      delete copy[taskId];
      return copy;
    });
    await fetchTasks();
  };

  const applyPrioritySuggestion = async (
    taskId: string,
    priority: TaskPriority,
  ) => {
    await api(`/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ priority }),
    });
    setPrioritySuggestion((prev) => {
      const copy = { ...prev };
      delete copy[taskId];
      return copy;
    });
    await fetchTasks();
  };

  const applyDecompositionSuggestion = async (
    parent: Task,
    items: Array<{ title: string; description?: string }>,
  ) => {
    for (const item of items) {
      await api('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: item.title,
          description: item.description,
          status: 'TODO',
          priority: 'MEDIUM',
          parentTaskId: parent.id,
        }),
      });
    }

    setDecompositionSuggestion((prev) => {
      const copy = { ...prev };
      delete copy[parent.id];
      return copy;
    });

    await fetchTasks();
  };

  const requestWorkloadSummary = async () => {
    setWorkloadLoading(true);
    setError(null);
    setWorkloadStreamText('');
    try {
      let streamCompleted = false;
      const response = await fetch(`${API_BASE}/llm/workload-summary-stream`, {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
        },
      });

      if (!response.ok || !response.body) {
        throw new Error(`Streaming request failed: ${response.status}`);
      }

      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      let buffered = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        buffered += decoder.decode(value, { stream: true });
        const events = buffered.split('\n\n');
        buffered = events.pop() ?? '';

        for (const eventBlock of events) {
          const lines = eventBlock.split('\n');
          const eventLine = lines.find((line) => line.startsWith('event:'));
          const dataLine = lines.find((line) => line.startsWith('data:'));

          if (!dataLine) {
            continue;
          }

          const payload = JSON.parse(dataLine.slice(5).trim());
          const eventType = eventLine?.slice(6).trim();

          if (eventType === 'complete') {
            streamCompleted = true;
            setWorkload(payload as WorkloadResponse);
            setWorkloadStreamText((payload as WorkloadResponse).summary ?? '');
            continue;
          }

          if (eventType === 'error') {
            throw new Error(payload.message ?? 'Streaming error');
          }

          if (payload.chunk) {
            setWorkloadStreamText((prev) => prev + payload.chunk);
          }
        }
      }

      if (!streamCompleted) {
        const fallback = await api<WorkloadResponse>('/llm/workload-summary', {
          method: 'POST',
        });
        setWorkload(fallback);
        setWorkloadStreamText(fallback.summary);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWorkloadLoading(false);
    }
  };

  return (
    <main className="page-shell">
      <div className="mesh-bg" />
      <section className="hero-card">
        <p className="kicker">Intelligent Task Manager</p>
        <h1>Управление задачами + LLM-ассистент</h1>
        <p className="subtitle">
          Полный CRUD, серверная фильтрация, поиск и AI-подсказки по категориям,
          приоритетам, декомпозиции и рабочей нагрузке.
        </p>
      </section>

      <section className="toolbar">
        <Dialog.Root open={openEditor} onOpenChange={setOpenEditor}>
          <Dialog.Trigger asChild>
            <button
              className="btn btn-primary"
              onClick={() => {
                setEditingTask(null);
                setFormState(emptyForm);
              }}
            >
              + Новая задача
            </button>
          </Dialog.Trigger>

          <Dialog.Portal>
            <Dialog.Overlay className="dialog-overlay" />
            <Dialog.Content className="dialog-content">
              <Dialog.Title>
                {editingTask ? 'Редактирование задачи' : 'Создание задачи'}
              </Dialog.Title>
              <div className="form-grid">
                <label>
                  Название
                  <input
                    value={formState.title}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    placeholder="Например: Подготовить демо"
                  />
                </label>
                <label>
                  Описание
                  <textarea
                    value={formState.description}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        description: e.target.value,
                      }))
                    }
                    rows={4}
                    placeholder="Контекст, ожидания и детали"
                  />
                </label>
                <label>
                  Категория
                  <input
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        category: e.target.value,
                      }))
                    }
                    placeholder="Engineering / Planning / Meetings"
                  />
                </label>
                <div className="inline-grid">
                  <label>
                    Приоритет
                    <Select.Root
                      value={formState.priority}
                      onValueChange={(value) =>
                        setFormState((prev) => ({
                          ...prev,
                          priority: value as TaskPriority,
                        }))
                      }
                    >
                      <Select.Trigger className="select-trigger">
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Portal>
                        <Select.Content className="select-content">
                          <Select.Viewport>
                            {priorityOptions.map((item) => (
                              <Select.Item
                                key={item.value}
                                value={item.value}
                                className="select-item"
                              >
                                <Select.ItemText>{item.label}</Select.ItemText>
                              </Select.Item>
                            ))}
                          </Select.Viewport>
                        </Select.Content>
                      </Select.Portal>
                    </Select.Root>
                  </label>

                  <label>
                    Статус
                    <Select.Root
                      value={formState.status}
                      onValueChange={(value) =>
                        setFormState((prev) => ({
                          ...prev,
                          status: value as TaskStatus,
                        }))
                      }
                    >
                      <Select.Trigger className="select-trigger">
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Portal>
                        <Select.Content className="select-content">
                          <Select.Viewport>
                            {statusOptions.map((item) => (
                              <Select.Item
                                key={item.value}
                                value={item.value}
                                className="select-item"
                              >
                                <Select.ItemText>{item.label}</Select.ItemText>
                              </Select.Item>
                            ))}
                          </Select.Viewport>
                        </Select.Content>
                      </Select.Portal>
                    </Select.Root>
                  </label>
                </div>

                <label>
                  Срок
                  <input
                    type="date"
                    value={formState.dueDate}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        dueDate: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>
              <div className="dialog-actions">
                <Dialog.Close asChild>
                  <button className="btn">Отмена</button>
                </Dialog.Close>
                <button
                  className="btn btn-primary"
                  onClick={saveTask}
                  disabled={submitting || !formState.title.trim()}
                >
                  {submitting ? 'Сохранение...' : 'Сохранить'}
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        <button
          className="btn btn-ghost"
          onClick={requestWorkloadSummary}
          disabled={workloadLoading}
        >
          {workloadLoading ? 'Генерация сводки...' : 'LLM: Сводка нагрузки'}
        </button>
      </section>

      <section className="filters">
        <div className="inline-grid">
          <label>
            Статус
            <Select.Root
              value={filterStatus}
              onValueChange={(value) =>
                setFilterStatus(value as typeof filterStatus)
              }
            >
              <Select.Trigger className="select-trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Content className="select-content">
                  <Select.Viewport>
                    <Select.Item value="ALL" className="select-item">
                      <Select.ItemText>Все</Select.ItemText>
                    </Select.Item>
                    {statusOptions.map((item) => (
                      <Select.Item
                        key={item.value}
                        value={item.value}
                        className="select-item"
                      >
                        <Select.ItemText>{item.label}</Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
          </label>

          <label>
            Приоритет
            <Select.Root
              value={filterPriority}
              onValueChange={(value) =>
                setFilterPriority(value as typeof filterPriority)
              }
            >
              <Select.Trigger className="select-trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Content className="select-content">
                  <Select.Viewport>
                    <Select.Item value="ALL" className="select-item">
                      <Select.ItemText>Все</Select.ItemText>
                    </Select.Item>
                    {priorityOptions.map((item) => (
                      <Select.Item
                        key={item.value}
                        value={item.value}
                        className="select-item"
                      >
                        <Select.ItemText>{item.label}</Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
          </label>

          <label>
            Поиск
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="По названию или описанию"
            />
          </label>
        </div>

        <div className="inline-grid">
          <label>
            Срок от
            <input
              type="date"
              value={dueFrom}
              onChange={(e) => setDueFrom(e.target.value)}
            />
          </label>
          <label>
            Срок до
            <input
              type="date"
              value={dueTo}
              onChange={(e) => setDueTo(e.target.value)}
            />
          </label>
          <button
            className="btn"
            onClick={() => {
              setFilterStatus('ALL');
              setFilterPriority('ALL');
              setSearch('');
              setDueFrom('');
              setDueTo('');
            }}
          >
            Сбросить фильтры
          </button>
        </div>
      </section>

      {error ? <p className="error-banner">Ошибка: {error}</p> : null}

      {workload ? (
        <section className="workload-card">
          <h2>LLM-Сводка загрузки</h2>
          <p>{workloadStreamText || workload.summary}</p>
          <p className="workload-meta">
            Всего: {workload.stats.total} | Просрочено: {workload.stats.overdue}{' '}
            | Ближайшие 7 дней: {workload.stats.upcoming}
          </p>
        </section>
      ) : workloadLoading ? (
        <section className="workload-card">
          <h2>LLM-Сводка загрузки</h2>
          <p>{workloadStreamText || 'Формируем сводку...'}</p>
        </section>
      ) : null}

      <section className="task-grid">
        {loading ? <p className="loading">Загружаем задачи...</p> : null}
        {!loading && tasks.length === 0 ? (
          <p className="loading">Задачи не найдены.</p>
        ) : null}

        {tasks.map((task) => (
          <article key={task.id} className="task-card">
            <div className="task-top">
              <div>
                <h3>{task.title}</h3>
                <p>{task.description || 'Без описания'}</p>
              </div>
              <div className="chips">
                <span
                  className={`chip chip-priority-${task.priority.toLowerCase()}`}
                >
                  {priorityLabel(task.priority)}
                </span>
                <span className="chip">{statusLabel(task.status)}</span>
                {task.category ? (
                  <span className="chip chip-category">{task.category}</span>
                ) : null}
              </div>
            </div>

            <p className="meta">
              Срок:{' '}
              {task.dueDate
                ? new Date(task.dueDate).toLocaleDateString()
                : 'не задан'}
              {' • '}
              Создано: {new Date(task.createdAt).toLocaleString()}
              {task.parentTaskId ? ' • подзадача' : ''}
            </p>

            <div className="task-actions">
              <button
                className="btn"
                onClick={() => {
                  setEditingTask(task);
                  setFormState(mapTaskToForm(task));
                  setOpenEditor(true);
                }}
              >
                Редактировать
              </button>

              <AlertDialog.Root>
                <AlertDialog.Trigger asChild>
                  <button className="btn btn-danger">Удалить</button>
                </AlertDialog.Trigger>
                <AlertDialog.Portal>
                  <AlertDialog.Overlay className="dialog-overlay" />
                  <AlertDialog.Content className="dialog-content alert-content">
                    <AlertDialog.Title>Удалить задачу?</AlertDialog.Title>
                    <AlertDialog.Description>
                      Это действие необратимо. Задача будет удалена из базы
                      данных.
                    </AlertDialog.Description>
                    <div className="dialog-actions">
                      <AlertDialog.Cancel asChild>
                        <button className="btn">Отмена</button>
                      </AlertDialog.Cancel>
                      <AlertDialog.Action asChild>
                        <button
                          className="btn btn-danger"
                          onClick={() => deleteTask(task.id)}
                        >
                          Удалить
                        </button>
                      </AlertDialog.Action>
                    </div>
                  </AlertDialog.Content>
                </AlertDialog.Portal>
              </AlertDialog.Root>
            </div>

            <div className="llm-block">
              <button
                className="btn btn-ghost"
                onClick={() => runCategorize(task)}
                disabled={llmLoading[`cat-${task.id}`]}
              >
                {llmLoading[`cat-${task.id}`] ? '...' : 'LLM: Категоризация'}
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => runPrioritySuggestion(task)}
                disabled={llmLoading[`prio-${task.id}`]}
              >
                {llmLoading[`prio-${task.id}`] ? '...' : 'LLM: Приоритет'}
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => runDecompose(task)}
                disabled={llmLoading[`decomp-${task.id}`]}
              >
                {llmLoading[`decomp-${task.id}`] ? '...' : 'LLM: Декомпозиция'}
              </button>
            </div>

            {categorySuggestion[task.id] ? (
              <div className="suggestion-box">
                <p>Предложенная категория: {categorySuggestion[task.id]}</p>
                <div className="task-actions">
                  <button
                    className="btn btn-primary"
                    onClick={() =>
                      applyCategorySuggestion(
                        task.id,
                        categorySuggestion[task.id],
                      )
                    }
                  >
                    Принять
                  </button>
                  <button
                    className="btn"
                    onClick={() =>
                      setCategorySuggestion((prev) => {
                        const copy = { ...prev };
                        delete copy[task.id];
                        return copy;
                      })
                    }
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            ) : null}

            {prioritySuggestion[task.id] ? (
              <div className="suggestion-box">
                <p>
                  Предложенный приоритет:{' '}
                  {priorityLabel(prioritySuggestion[task.id])}
                </p>
                <div className="task-actions">
                  <button
                    className="btn btn-primary"
                    onClick={() =>
                      applyPrioritySuggestion(
                        task.id,
                        prioritySuggestion[task.id],
                      )
                    }
                  >
                    Применить
                  </button>
                  <button
                    className="btn"
                    onClick={() =>
                      setPrioritySuggestion((prev) => {
                        const copy = { ...prev };
                        delete copy[task.id];
                        return copy;
                      })
                    }
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            ) : null}

            {decompositionSuggestion[task.id]?.length ? (
              <div className="suggestion-box">
                <p>Предложенные подзадачи:</p>
                <ul>
                  {decompositionSuggestion[task.id].map((item, index) => (
                    <li key={`${task.id}-${index}`}>{item.title}</li>
                  ))}
                </ul>
                <div className="task-actions">
                  <button
                    className="btn btn-primary"
                    onClick={() =>
                      applyDecompositionSuggestion(
                        task,
                        decompositionSuggestion[task.id],
                      )
                    }
                  >
                    Создать подзадачи
                  </button>
                  <button
                    className="btn"
                    onClick={() =>
                      setDecompositionSuggestion((prev) => {
                        const copy = { ...prev };
                        delete copy[task.id];
                        return copy;
                      })
                    }
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            ) : null}
          </article>
        ))}
      </section>
    </main>
  );
}
