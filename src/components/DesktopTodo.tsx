import { useMemo, useState, type FormEvent } from "react";
import {
  CalendarPlus,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Flag,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { AppSnapshot, CalendarTask } from "../shared/types";
import { inputTime, shiftDate } from "../shared/dates";

type QuickDeadlineMode = "none" | "selected" | "today" | "tomorrow";

const PRIORITY_LABELS = ["普通", "低", "中", "高"];
const PRIORITY_CLASSES = ["", "prio-low", "prio-mid", "prio-high"];

function formatDeadline(deadline: string, today: string) {
  if (!deadline) return "";
  const local = inputTime(deadline);
  const day = local.slice(0, 10);
  const time = local.slice(11, 16);
  const tomorrow = shiftDate(today, 1);
  if (day === today) return `今天 ${time}`;
  if (day === tomorrow) return `明天 ${time}`;
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))} ${time}`;
}

export default function DesktopTodo({
  snapshot,
  selected,
  today,
  mode,
  onSnapshot,
  onError,
}: {
  snapshot: AppSnapshot;
  selected: string;
  today: string;
  mode: "dock" | "sidebar";
  onSnapshot: (next: AppSnapshot) => void;
  onError: (message: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [deadlineMode, setDeadlineMode] = useState<QuickDeadlineMode>("none");
  const [priority, setPriority] = useState(0);
  const [showCompleted, setShowCompleted] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<CalendarTask>();
  const [subtaskText, setSubtaskText] = useState("");
  const [removeScheduled, setRemoveScheduled] = useState(false);

  const allTasks = snapshot.tasks || [];
  const pendingCount = useMemo(
    () => allTasks.filter((task) => !task.completed).length,
    [allTasks],
  );
  const visibleTasks = useMemo(
    () =>
      allTasks
        .filter((task) => showCompleted || !task.completed)
        .slice()
        .sort(
          (left, right) =>
            Number(left.completed) - Number(right.completed) ||
            right.priority - left.priority ||
            (left.deadline || "9999").localeCompare(right.deadline || "9999"),
        ),
    [allTasks, showCompleted],
  );

  const writableCalendarId = useMemo(() => {
    const preferred = snapshot.calendars.find(
      (item) => item.id === snapshot.settings.defaultCalendarId && item.writable,
    );
    return (
      preferred?.id ||
      snapshot.calendars.find((item) => item.writable)?.id ||
      "local"
    );
  }, [snapshot.calendars, snapshot.settings.defaultCalendarId]);

  const perform = async (operation: () => Promise<AppSnapshot>) => {
    setBusy(true);
    try {
      onSnapshot(await operation());
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const quickDeadlineValue = () => {
    if (deadlineMode === "today") return `${today}T18:00:00+08:00`;
    if (deadlineMode === "tomorrow")
      return `${shiftDate(today, 1)}T18:00:00+08:00`;
    if (deadlineMode === "selected") return `${selected}T18:00:00+08:00`;
    return "";
  };

  const quickDeadlineLabel = () => {
    if (deadlineMode === "today") return "今天";
    if (deadlineMode === "tomorrow") return "明天";
    if (deadlineMode === "selected")
      return selected === today
        ? "今天"
        : `${Number(selected.slice(5, 7))}/${Number(selected.slice(8, 10))}`;
    return "无截止";
  };

  const cycleDeadlineMode = () => {
    const order: QuickDeadlineMode[] =
      selected === today
        ? ["none", "today", "tomorrow"]
        : ["none", "selected", "today", "tomorrow"];
    const next = order[(order.indexOf(deadlineMode) + 1) % order.length];
    setDeadlineMode(next);
  };

  const cyclePriority = () => {
    const order = [0, 2, 3, 1];
    setPriority(order[(order.indexOf(priority) + 1) % order.length]);
  };

  const handleQuickAdd = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    void perform(async () => {
      const next = await window.calendar.saveTask({
        id: "",
        title: trimmed,
        description: "",
        deadline: quickDeadlineValue(),
        estimateMinutes: 30,
        priority,
        completed: false,
        subtasks: [],
      });
      setTitle("");
      setPriority(0);
      setCollapsed(false);
      return next;
    });
  };

  const isCollapsed = mode === "dock" && collapsed;

  return (
    <section
      className={`desktop-todo desktop-todo-${mode} ${isCollapsed ? "collapsed" : ""}`}
      aria-label="桌面待办清单"
    >
      <div className="desktop-todo-header">
        <span className="desktop-todo-title">
          <CheckSquare size={14} />
          <b>待办清单</b>
          <em>{pendingCount}</em>
        </span>
        <div className="desktop-todo-actions">
          <button
            type="button"
            className={`desktop-chip-btn ${showCompleted ? "active" : ""}`}
            onClick={() => setShowCompleted((value) => !value)}
            title={showCompleted ? "隐藏已完成待办" : "显示已完成待办"}
          >
            {showCompleted ? "含已完成" : "未完成"}
          </button>
          {mode === "dock" && (
            <button
              type="button"
              className="desktop-icon-mini"
              aria-label={collapsed ? "展开待办列表" : "收起待办列表"}
              title={collapsed ? "展开待办列表" : "收起待办列表"}
              onClick={() => setCollapsed((value) => !value)}
            >
              {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </div>
      </div>

      <form className="desktop-todo-quick" onSubmit={handleQuickAdd}>
        <input
          type="text"
          aria-label="桌面快速添加待办"
          placeholder="输入待办，回车直接添加…"
          value={title}
          maxLength={1000}
          onChange={(event) => setTitle(event.target.value)}
        />
        <button
          type="button"
          className={`desktop-todo-meta-btn ${deadlineMode !== "none" ? "active" : ""}`}
          onClick={cycleDeadlineMode}
          title="切换截止日期（无截止 / 选中日 / 今天 / 明天）"
        >
          {quickDeadlineLabel()}
        </button>
        <button
          type="button"
          className={`desktop-todo-prio-btn ${PRIORITY_CLASSES[priority]}`}
          onClick={cyclePriority}
          title={`优先级：${PRIORITY_LABELS[priority]}（点击切换）`}
          aria-label={`优先级 ${PRIORITY_LABELS[priority]}`}
        >
          <Flag size={12} />
        </button>
        <button
          type="submit"
          className="desktop-todo-submit"
          disabled={!title.trim() || busy}
          aria-label="添加待办"
          title="添加待办"
        >
          <Plus size={14} />
        </button>
      </form>

      {!isCollapsed && (
        <div className="desktop-todo-list">
          {visibleTasks.map((task) => {
            const overdue =
              !task.completed &&
              Boolean(task.deadline) &&
              Date.parse(task.deadline) < Date.now();
            const scheduledCount = snapshot.events.filter(
              (item) => !item.deleted && item.taskId === task.id,
            ).length;
            const doneSub = task.subtasks.filter((s) => s.completed).length;
            return (
              <div
                key={task.id}
                className={`desktop-todo-item ${task.completed ? "completed" : ""} ${PRIORITY_CLASSES[task.priority]}`}
                draggable={!task.completed}
                onDragStart={(drag) =>
                  drag.dataTransfer.setData(
                    "application/x-feicalendar-task",
                    task.id,
                  )
                }
              >
                <input
                  type="checkbox"
                  aria-label={`完成待办 ${task.title}`}
                  checked={task.completed}
                  onChange={(change) =>
                    void perform(() =>
                      window.calendar.saveTask({
                        ...task,
                        completed: change.target.checked,
                      }),
                    )
                  }
                />
                <button
                  type="button"
                  className="desktop-todo-body"
                  onClick={() => {
                    setEditing(structuredClone(task));
                    setSubtaskText("");
                    setRemoveScheduled(false);
                  }}
                >
                  <span className="desktop-todo-name">{task.title}</span>
                  {(task.deadline ||
                    task.subtasks.length > 0 ||
                    scheduledCount > 0 ||
                    task.priority > 0) && (
                    <small className="desktop-todo-sub">
                      {task.priority > 0 && (
                        <em className={`prio-tag ${PRIORITY_CLASSES[task.priority]}`}>
                          {PRIORITY_LABELS[task.priority]}
                        </em>
                      )}
                      {task.deadline && (
                        <span className={overdue ? "overdue" : ""}>
                          {formatDeadline(task.deadline, today)}
                        </span>
                      )}
                      {task.subtasks.length > 0 && (
                        <span>
                          子项 {doneSub}/{task.subtasks.length}
                        </span>
                      )}
                      {scheduledCount > 0 && <span>已排期</span>}
                    </small>
                  )}
                </button>
                {!task.completed && (
                  <button
                    type="button"
                    className="desktop-todo-quick-act"
                    title={`安排到 ${selected} 09:00`}
                    aria-label={`安排待办 ${task.title}`}
                    onClick={() =>
                      void perform(() =>
                        window.calendar.scheduleTask(
                          task.id,
                          `${selected}T09:00:00+08:00`,
                          writableCalendarId,
                          crypto.randomUUID(),
                        ),
                      )
                    }
                  >
                    <CalendarPlus size={13} />
                  </button>
                )}
              </div>
            );
          })}
          {!visibleTasks.length && (
            <p className="desktop-todo-empty">
              {showCompleted
                ? "暂无待办，直接在上方输入即可添加"
                : "暂无未完成待办，拖入日期可快速排期"}
            </p>
          )}
        </div>
      )}

      {editing && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="编辑待办"
          onClick={(event) => {
            if (event.target === event.currentTarget) setEditing(undefined);
          }}
        >
          <form
            className="event-editor desktop-task-editor"
            onSubmit={(event) => {
              event.preventDefault();
              void perform(async () => {
                const next = await window.calendar.saveTask(editing);
                setEditing(undefined);
                return next;
              });
            }}
          >
            <div className="modal-heading">
              <h2>编辑待办</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="关闭待办编辑"
                onClick={() => setEditing(undefined)}
              >
                <X size={16} />
              </button>
            </div>
            <label>
              待办标题
              <input
                aria-label="编辑待办标题"
                value={editing.title}
                required
                maxLength={1000}
                onChange={(event) =>
                  setEditing({ ...editing, title: event.target.value })
                }
              />
            </label>
            <label>
              截止时间
              <input
                aria-label="编辑待办截止时间"
                type="datetime-local"
                value={editing.deadline ? inputTime(editing.deadline) : ""}
                onChange={(event) =>
                  setEditing({
                    ...editing,
                    deadline: event.target.value
                      ? `${event.target.value}:00+08:00`
                      : "",
                  })
                }
              />
            </label>
            <div className="time-inputs">
              <label>
                预计分钟
                <input
                  type="number"
                  min={1}
                  max={10080}
                  value={editing.estimateMinutes}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      estimateMinutes: Math.max(
                        1,
                        Number(event.target.value) || 30,
                      ),
                    })
                  }
                />
              </label>
              <label>
                优先级
                <select
                  value={editing.priority}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      priority: Number(event.target.value),
                    })
                  }
                >
                  {[0, 1, 2, 3].map((value) => (
                    <option key={value} value={value}>
                      {PRIORITY_LABELS[value]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              备注
              <textarea
                rows={2}
                value={editing.description}
                onChange={(event) =>
                  setEditing({ ...editing, description: event.target.value })
                }
              />
            </label>
            {editing.subtasks.length > 0 && (
              <div className="desktop-subtask-list">
                {editing.subtasks.map((sub) => (
                  <label className="task-subtask" key={sub.id}>
                    <input
                      type="checkbox"
                      checked={sub.completed}
                      onChange={(event) =>
                        setEditing({
                          ...editing,
                          subtasks: editing.subtasks.map((item) =>
                            item.id === sub.id
                              ? { ...item, completed: event.target.checked }
                              : item,
                          ),
                        })
                      }
                    />
                    <span>{sub.title}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          subtasks: editing.subtasks.filter(
                            (item) => item.id !== sub.id,
                          ),
                        })
                      }
                    >
                      移除
                    </button>
                  </label>
                ))}
              </div>
            )}
            <div className="template-controls">
              <input
                placeholder="添加子任务"
                value={subtaskText}
                onChange={(event) => setSubtaskText(event.target.value)}
              />
              <button
                type="button"
                disabled={!subtaskText.trim()}
                onClick={() => {
                  setEditing({
                    ...editing,
                    subtasks: [
                      ...editing.subtasks,
                      {
                        id: crypto.randomUUID(),
                        title: subtaskText.trim(),
                        completed: false,
                      },
                    ],
                  });
                  setSubtaskText("");
                }}
              >
                添加
              </button>
            </div>
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={removeScheduled}
                onChange={(event) => setRemoveScheduled(event.target.checked)}
              />
              删除待办时同时删除已安排日程
            </label>
            <div className="form-actions">
              <button
                type="button"
                className="text-button danger"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    const next = await window.calendar.deleteTask(
                      editing.id,
                      removeScheduled,
                    );
                    setEditing(undefined);
                    return next;
                  })
                }
              >
                <Trash2 size={14} /> 删除
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setEditing(undefined)}
              >
                取消
              </button>
              <button type="submit" className="primary" disabled={busy}>
                保存待办
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
