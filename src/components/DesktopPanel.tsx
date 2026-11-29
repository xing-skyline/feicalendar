import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent,
} from "react";
import {
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Grip,
  List,
  Lock,
  Plus,
  Settings,
  Unlock,
  Video,
  X,
} from "lucide-react";
import type {
  AppSnapshot,
  CalendarEvent,
  CalendarTask,
  DesktopView,
} from "../shared/types";
import {
  dateKey,
  inputTime,
  shiftDate,
  teachingWeek,
  TIME_ZONE,
} from "../shared/dates";
import { expandCalendarEvents, reconcileSnapshot } from "../shared/occurrences";
import DayLabel from "./DayLabel";
import DesktopTodo from "./DesktopTodo";
import { nextSpecialDate, daysUntil } from "../shared/almanac";
import { eventDraft } from "../shared/capture";
import { meetingLink } from "../shared/meetings";

const EventEditor = lazy(() => import("./EventEditor"));

const dayHeadingFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: TIME_ZONE,
});

const fullWeekdayFormatter = new Intl.DateTimeFormat("zh-CN", {
  weekday: "long",
  timeZone: TIME_ZONE,
});

function indexEventsByDays(events: CalendarEvent[], days: string[]) {
  const map = new Map<string, CalendarEvent[]>();
  if (!days.length) return map;
  const parsed = events.map((event) => ({
    event,
    startMs: event.allDay ? 0 : Date.parse(event.start),
    endMs: event.allDay ? 0 : Date.parse(event.end),
  }));
  for (const day of days) {
    const dayStartMs = Date.parse(`${day}T00:00:00+08:00`);
    const dayEndMs = dayStartMs + 86400_000;
    const list: CalendarEvent[] = [];
    for (const item of parsed) {
      if (
        item.event.allDay
          ? item.event.start <= day && item.event.end > day
          : item.startMs < dayEndMs && item.endMs > dayStartMs
      ) {
        list.push(item.event);
      }
    }
    map.set(day, list);
  }
  return map;
}

function indexTasksByDeadlineDay(tasks: CalendarTask[]) {
  const map = new Map<string, CalendarTask[]>();
  for (const task of tasks) {
    if (!task.deadline) continue;
    const day = inputTime(task.deadline).slice(0, 10);
    const list = map.get(day);
    if (list) list.push(task);
    else map.set(day, [task]);
  }
  return map;
}

export default function DesktopPanel() {
  const [snapshot, setSnapshotState] = useState<AppSnapshot>();
  const setSnapshot = useCallback(
    (next: AppSnapshot) =>
      setSnapshotState((prev) => reconcileSnapshot(prev, next)),
    [],
  );
  const [today, setToday] = useState(dateKey(new Date()));
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(`${today.slice(0, 7)}-01`);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<CalendarEvent>();
  const [clock, setClock] = useState(Date.now());
  const [showGridTasks, setShowGridTasks] = useState(true);
  const [systemDark, setSystemDark] = useState(
    matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    document.documentElement.dataset.surface = "desktop";
    void window.calendar
      .snapshot()
      .then(setSnapshot)
      .catch((err: Error) => setError(err.message));
    const unsubscribe = window.calendar.onChanged(setSnapshot);
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    media.addEventListener("change", update);
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      setClock(Date.now());
      const next = dateKey(new Date());
      setToday((previous) => {
        if (previous !== next) {
          setSelected((value) => (value === previous ? next : value));
          setMonth((value) =>
            value.slice(0, 7) === previous.slice(0, 7)
              ? `${next.slice(0, 7)}-01`
              : value,
          );
        }
        return next;
      });
    }, 30_000);
    return () => {
      unsubscribe();
      clearInterval(timer);
      media.removeEventListener("change", update);
    };
  }, [setSnapshot]);

  const settings = snapshot?.settings;
  const view: DesktopView = settings?.desktopView || "month";
  const weekStartsOn = settings?.weekStartsOn ?? 1;
  const dark =
    settings?.desktopTheme === "dark" ||
    (settings?.desktopTheme === "system" && systemDark);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  const start = shiftDate(
    month,
    -((new Date(`${month}T00:00:00Z`).getUTCDay() - weekStartsOn + 7) % 7),
  );
  const weekStart = shiftDate(
    selected,
    -((new Date(`${selected}T00:00:00Z`).getUTCDay() - weekStartsOn + 7) % 7),
  );
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, index) => shiftDate(weekStart, index)),
    [weekStart],
  );
  const enabledConnections = snapshot?.connections
    .filter((item) => item.enabled !== false)
    .map((item) => item.id)
    .join(",");

  useEffect(() => {
    if (!snapshot) return;
    const rangeStart =
      view === "week"
        ? shiftDate(weekStart, -7)
        : view === "day" || view === "agenda"
          ? selected
          : start;
    const rangeSpan =
      view === "week" ? 21 : view === "day" || view === "agenda" ? 15 : 43;
    const rangeEnd = shiftDate(rangeStart, rangeSpan);
    const timer = setTimeout(() => {
      void window.calendar
        .desktopRange({
          start: `${rangeStart}T00:00:00+08:00`,
          end: `${rangeEnd}T00:00:00+08:00`,
        })
        .catch((err: Error) => setError(err.message));
    }, 600);
    return () => clearTimeout(timer);
  }, [
    start,
    weekStart,
    selected,
    view,
    settings?.autoSync,
    settings?.feishuEnabled,
    enabledConnections,
  ]);

  const dates = useMemo(
    () => Array.from({ length: 42 }, (_, index) => shiftDate(start, index)),
    [start],
  );
  const calendarMap = useMemo(
    () => new Map(snapshot?.calendars.map((item) => [item.id, item]) || []),
    [snapshot?.calendars],
  );
  const visibleIds = useMemo(
    () =>
      new Set(
        snapshot?.settings.desktopCalendarIds ??
          snapshot?.calendars
            .filter((item) => item.visible)
            .map((item) => item.id) ??
          [],
      ),
    [snapshot?.settings.desktopCalendarIds, snapshot?.calendars],
  );
  const writableCalendarId = useMemo(() => {
    if (!snapshot) return "local";
    const preferred = snapshot.calendars.find(
      (item) => item.id === snapshot.settings.defaultCalendarId && item.writable,
    );
    return (
      preferred?.id ||
      snapshot.calendars.find((item) => item.writable)?.id ||
      "local"
    );
  }, [snapshot]);

  const monthEvents = useMemo(() => {
    if (!snapshot) return [];
    const end = shiftDate(start, 43);
    return expandCalendarEvents(snapshot, { start: shiftDate(start, -1), end })
      .filter((item) => visibleIds.has(item.calendarId))
      .sort(
        (left, right) =>
          Number(right.allDay) - Number(left.allDay) ||
          left.start.localeCompare(right.start),
      );
  }, [snapshot?.events, snapshot?.specialDates, visibleIds, start]);

  const weekEvents = useMemo(() => {
    if (!snapshot) return [];
    return expandCalendarEvents(snapshot, {
      start: shiftDate(weekStart, -1),
      end: shiftDate(weekStart, 8),
    })
      .filter((item) => visibleIds.has(item.calendarId))
      .sort(
        (left, right) =>
          Number(right.allDay) - Number(left.allDay) ||
          left.start.localeCompare(right.start),
      );
  }, [snapshot?.events, snapshot?.specialDates, visibleIds, weekStart]);

  const eventsByDay = useMemo(
    () => indexEventsByDays(monthEvents, dates),
    [monthEvents, dates],
  );
  const weekEventsByDay = useMemo(
    () => indexEventsByDays(weekEvents, weekDates),
    [weekEvents, weekDates],
  );

  const listDays = useMemo(
    () => Array.from({ length: 14 }, (_, index) => shiftDate(selected, index)),
    [selected],
  );
  const agendaEvents = useMemo(() => {
    if (!snapshot) return [];
    return expandCalendarEvents(snapshot, {
      start: shiftDate(selected, -1),
      end: shiftDate(selected, 15),
    })
      .filter((item) => visibleIds.has(item.calendarId))
      .sort(
        (left, right) =>
          Number(right.allDay) - Number(left.allDay) ||
          left.start.localeCompare(right.start),
      );
  }, [snapshot?.events, snapshot?.specialDates, visibleIds, selected]);
  const agendaEventsByDay = useMemo(
    () => indexEventsByDays(agendaEvents, listDays),
    [agendaEvents, listDays],
  );

  const selectedEvents =
    eventsByDay.get(selected) ||
    weekEventsByDay.get(selected) ||
    agendaEventsByDay.get(selected) ||
    [];

  const tasksByDay = useMemo(
    () => indexTasksByDeadlineDay(snapshot?.tasks || []),
    [snapshot?.tasks],
  );
  const pendingTaskCount = useMemo(
    () => (snapshot?.tasks || []).filter((item) => !item.completed).length,
    [snapshot?.tasks],
  );

  const act = (promise: Promise<unknown>) => {
    void promise.catch((err: Error) => setError(err.message));
  };
  const selectDay = (day: string) => {
    setSelected(day);
    const nextMonth = `${day.slice(0, 7)}-01`;
    if (nextMonth !== month) setMonth(nextMonth);
  };
  const add = (day: string) => {
    if (snapshot) setEditor(eventDraft(snapshot, `${day}T09:00:00+08:00`));
  };

  const upcoming = useMemo(
    () =>
      agendaEvents
        .filter(
          (event) =>
            !event.allDay &&
            !event.completed &&
            Date.parse(event.start) > clock,
        )
        .sort((left, right) => left.start.localeCompare(right.start))[0],
    [agendaEvents, clock],
  );

  const handleDayDrop = (drag: DragEvent<HTMLElement>, day: string) => {
    drag.preventDefault();
    const taskId = drag.dataTransfer.getData("application/x-feicalendar-task");
    if (taskId) {
      act(
        window.calendar
          .scheduleTask(
            taskId,
            `${day}T09:00:00+08:00`,
            writableCalendarId,
            crypto.randomUUID(),
          )
          .then(setSnapshot),
      );
      return;
    }
    const id = drag.dataTransfer.getData("application/x-feicalendar-event");
    if (!id) return;
    const event =
      monthEvents.find((item) => item.id === id) ||
      weekEvents.find((item) => item.id === id) ||
      agendaEvents.find((item) => item.id === id);
    if (!event || !calendarMap.get(event.calendarId)?.writable) return;
    const nextStart = event.allDay
      ? day
      : `${day}T${inputTime(event.start).slice(11)}:00+08:00`;
    const nextEnd = new Date(
      Date.parse(nextStart) + Date.parse(event.end) - Date.parse(event.start),
    );
    const changed = {
      ...event,
      start: nextStart,
      end: event.allDay
        ? nextEnd.toISOString().slice(0, 10)
        : nextEnd.toISOString(),
    };
    if (event.recurring || event.recurrence) setEditor(changed);
    else act(window.calendar.saveEvent({ event: changed }));
  };

  const move = (event: PointerEvent<HTMLElement>, resize = false) => {
    if (
      event.button !== 0 ||
      settings?.desktopLocked ||
      (event.target as HTMLElement).closest("button,input,select,textarea")
    )
      return;
    event.currentTarget.setPointerCapture(event.pointerId);
    act(window.calendar.desktop(resize ? "resize" : "move"));
  };
  const stop = () => act(window.calendar.desktop("stop"));

  const stepNavigation = (offset: number) => {
    if (view === "week" || view === "agenda") {
      selectDay(shiftDate(selected, offset * 7));
      return;
    }
    if (view === "day") {
      selectDay(shiftDate(selected, offset));
      return;
    }
    const next = new Date(`${month}T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + offset);
    const day = next.toISOString().slice(0, 10);
    setMonth(day);
    setSelected(day);
  };

  const prevLabel =
    view === "week"
      ? "上一周"
      : view === "day"
        ? "前一天"
        : view === "agenda"
          ? "前一周"
          : "上个月";
  const nextLabel =
    view === "week"
      ? "下一周"
      : view === "day"
        ? "后一天"
        : view === "agenda"
          ? "后一周"
          : "下个月";

  const week = (day: string) =>
    settings
      ? teachingWeek(
          day,
          settings.teachingStartDate,
          settings.teachingWeeks,
          settings.weekStartsOn,
        )
      : null;
  const dayHeading = (day: string) =>
    dayHeadingFormatter.format(new Date(`${day}T12:00:00+08:00`));
  const fullWeekday = (day: string) =>
    fullWeekdayFormatter.format(new Date(`${day}T12:00:00+08:00`));

  const switchView = (nextView: DesktopView) => {
    act(window.calendar.settings({ desktopView: nextView }));
  };

  const renderEvent = (event: CalendarEvent) => {
    const calendar = calendarMap.get(event.calendarId);
    return (
      <div className="desktop-event-row" key={event.id}>
        <input
          type="checkbox"
          aria-label={`完成 ${event.title}`}
          checked={event.completed}
          disabled={!calendar?.writable}
          onChange={(change) =>
            act(
              window.calendar.saveEvent({
                event: { ...event, completed: change.target.checked },
                scope:
                  event.recurring || event.recurrence ? "single" : undefined,
              }),
            )
          }
        />
        <button
          className={`desktop-event ${event.completed ? "completed" : ""}`}
          onClick={() => setEditor(event)}
          draggable={calendar?.writable}
          onDragStart={(drag) =>
            drag.dataTransfer.setData(
              "application/x-feicalendar-event",
              event.id,
            )
          }
          style={{ "--event-color": calendar?.color } as CSSProperties}
        >
          <span className="desktop-event-line" />
          <span>
            <b>{event.title}</b>
            <small>
              {event.allDay
                ? "全天"
                : `${inputTime(event.start).slice(11)}–${inputTime(event.end).slice(11)}`}
              {event.location ? ` · ${event.location}` : ""}
            </small>
          </span>
          <i title={calendar?.name}>{calendar?.name}</i>
        </button>
      </div>
    );
  };

  const renderTimelineEvent = (event: CalendarEvent) => {
    const calendar = calendarMap.get(event.calendarId);
    const startMs = Date.parse(event.start);
    const endMs = Date.parse(event.end);
    const active = !event.allDay && startMs <= clock && endMs > clock;
    const past = !event.allDay && endMs <= clock;
    const link = meetingLink(event);
    return (
      <div
        className={`desktop-timeline-item ${active ? "live" : ""} ${past ? "past" : ""} ${event.completed ? "completed" : ""}`}
        key={event.id}
        style={{ "--event-color": calendar?.color } as CSSProperties}
      >
        <div className="desktop-timeline-time">
          <strong>{inputTime(event.start).slice(11)}</strong>
          <small>{inputTime(event.end).slice(11)}</small>
        </div>
        <div className="desktop-timeline-rail">
          <span className="desktop-timeline-dot" />
        </div>
        <div className="desktop-timeline-card">
          <input
            type="checkbox"
            aria-label={`完成 ${event.title}`}
            checked={event.completed}
            disabled={!calendar?.writable}
            onChange={(change) =>
              act(
                window.calendar.saveEvent({
                  event: { ...event, completed: change.target.checked },
                  scope:
                    event.recurring || event.recurrence ? "single" : undefined,
                }),
              )
            }
          />
          <button
            className="desktop-timeline-main"
            onClick={() => setEditor(event)}
          >
            <div className="desktop-timeline-title">
              <b>{event.title}</b>
              {active && <em className="desktop-live-badge">进行中</em>}
            </div>
            <small>
              {event.location || calendar?.name || "本地日历"}
              {event.location && calendar?.name ? ` · ${calendar.name}` : ""}
            </small>
          </button>
          {link && (
            <button
              className="desktop-join-mini"
              title="加入会议"
              aria-label={`加入会议 ${event.title}`}
              onClick={() => act(window.calendar.openExternal(link))}
            >
              <Video size={13} />
            </button>
          )}
        </div>
      </div>
    );
  };

  const color = settings?.desktopColor || "#3898ec";
  const rgb = [1, 3, 5].map((index) =>
    parseInt(color.slice(index, index + 2), 16),
  );
  const selectedWeekNo = week(selected);
  const dayAllDayEvents = useMemo(
    () => selectedEvents.filter((item) => item.allDay),
    [selectedEvents],
  );
  const dayTimedEvents = useMemo(
    () => selectedEvents.filter((item) => !item.allDay),
    [selectedEvents],
  );

  return (
    <main
      className={`desktop-panel ${dark ? "dark" : "light"} ${view === "grid" ? "desktop-large" : ""}`}
      style={
        {
          "--panel-accent": color,
          "--panel-rgb": rgb.join(","),
          "--panel-base": (dark ? [20, 27, 39] : [245, 250, 255])
            .map((base, index) => Math.round(base * 0.94 + rgb[index] * 0.06))
            .join(","),
          "--panel-opacity": (settings?.desktopOpacity ?? 88) / 100,
          "--desktop-font": `${settings?.desktopFontSize || 13}px`,
          "--desktop-gap": `${settings?.desktopRowGap || 8}px`,
        } as CSSProperties
      }
    >
      <header
        className="desktop-heading"
        onPointerDown={(event) => move(event)}
        onPointerUp={stop}
        onLostPointerCapture={stop}
      >
        <span className="desktop-brand">
          <CalendarDays size={17} /> 飞历
        </span>
        <div className="desktop-tools">
          <button
            title={
              settings?.desktopLocked ? "解锁位置和大小" : "锁定位置和大小"
            }
            aria-label={
              settings?.desktopLocked ? "解锁位置和大小" : "锁定位置和大小"
            }
            onClick={() =>
              act(
                window.calendar.settings({
                  desktopLocked: !settings?.desktopLocked,
                }),
              )
            }
          >
            {settings?.desktopLocked ? (
              <Lock size={14} />
            ) : (
              <Unlock size={14} />
            )}
          </button>
          <button
            title="打开主窗口"
            aria-label="打开主窗口"
            onClick={() => act(window.calendar.navigate({}))}
          >
            <ExternalLink size={14} />
          </button>
          <button
            title="桌面外观设置"
            aria-label="桌面外观设置"
            onClick={() =>
              act(window.calendar.navigate({ settings: "desktop" }))
            }
          >
            <Settings size={14} />
          </button>
          <button
            title="关闭桌面日历"
            aria-label="关闭桌面日历"
            onClick={() => act(window.calendar.desktop("close"))}
          >
            <X size={15} />
          </button>
        </div>
      </header>
      {error && (
        <button className="desktop-error" onClick={() => setError("")}>
          {error}
        </button>
      )}
      <div className="desktop-toolbar">
        <div className="desktop-toolbar-title">
          {view === "day" ? (
            <h1>
              <strong>
                {Number(selected.slice(5, 7))}月{Number(selected.slice(8, 10))}日
              </strong>{" "}
              <small className="desktop-toolbar-sub">
                {selected.slice(0, 4)}年 · {fullWeekday(selected)}
              </small>
            </h1>
          ) : (
            <h1>
              {Number(month.slice(0, 4))}年{" "}
              <strong>{Number(month.slice(5, 7))}月</strong>
              {view === "week" && (
                <small className="desktop-toolbar-sub">
                  {Number(weekDates[0].slice(5, 7))}/
                  {Number(weekDates[0].slice(8, 10))}–
                  {Number(weekDates[6].slice(5, 7))}/
                  {Number(weekDates[6].slice(8, 10))}
                </small>
              )}
            </h1>
          )}
          {selectedWeekNo && (
            <span className="desktop-week-pill">教学第 {selectedWeekNo} 周</span>
          )}
        </div>
        <div className="desktop-tools">
          <button
            title={prevLabel}
            aria-label={prevLabel}
            onClick={() => stepNavigation(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            className="desktop-today"
            onClick={() => {
              setSelected(today);
              setMonth(`${today.slice(0, 7)}-01`);
            }}
          >
            今天
          </button>
          <button
            title={nextLabel}
            aria-label={nextLabel}
            onClick={() => stepNavigation(1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="desktop-tabs" role="tablist" aria-label="桌面视图切换">
        <button
          className={view === "month" ? "active" : ""}
          onClick={() => switchView("month")}
        >
          月历
        </button>
        <button
          className={view === "week" ? "active" : ""}
          title="周视图"
          onClick={() => switchView("week")}
        >
          周
        </button>
        <button
          className={view === "day" ? "active" : ""}
          title="日视图"
          onClick={() => switchView("day")}
        >
          日
        </button>
        <button
          className={view === "agenda" ? "active" : ""}
          onClick={() => switchView("agenda")}
        >
          <List size={13} /> 日程清单
        </button>
        <button
          className={view === "grid" ? "active" : ""}
          onClick={() => switchView("grid")}
        >
          大月历
        </button>
        {view === "grid" && (
          <button
            className={`desktop-grid-todo-toggle ${showGridTasks ? "active" : ""}`}
            onClick={() => setShowGridTasks((value) => !value)}
            title={showGridTasks ? "隐藏右侧待办栏" : "显示右侧待办栏"}
          >
            <CheckSquare size={13} /> 待办
            {pendingTaskCount > 0 && <em>{pendingTaskCount}</em>}
          </button>
        )}
      </div>

      {view === "grid" && (
        <div className="desktop-grid-workspace">
          <section className="desktop-large-month" aria-label="桌面大月历">
            <div className="desktop-grid-weekdays">
              {Array.from({ length: 7 }, (_, index) => (
                <span key={index}>
                  {"日一二三四五六"[(index + weekStartsOn) % 7]}
                </span>
              ))}
            </div>
            <div className="desktop-grid-days">
              {dates.map((day, idx) => {
                const items = eventsByDay.get(day) || [];
                const dayTasks = (tasksByDay.get(day) || []).filter(
                  (task) => !task.completed,
                );
                const maxItems = settings?.desktopMaxEvents || 4;
                return (
                  <div
                    className={`desktop-grid-day ${day === today ? "today" : ""} ${day === selected ? "selected" : ""} ${day.slice(0, 7) !== month.slice(0, 7) ? "outside" : ""}`}
                    key={day}
                    aria-label={`日期格 ${day}`}
                    onClick={(event) => {
                      if (!(event.target as HTMLElement).closest("button,input"))
                        selectDay(day);
                    }}
                    onDoubleClick={(event) => {
                      if (!(event.target as HTMLElement).closest("button,input"))
                        add(day);
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => handleDayDrop(event, day)}
                  >
                    <header>
                      <button
                        className="desktop-grid-day-num"
                        onClick={() => selectDay(day)}
                      >
                        {Number(day.slice(-2))}
                      </button>
                      {snapshot && <DayLabel day={day} snapshot={snapshot} />}
                      {idx % 7 === 0 && week(day) && (
                        <small>第{week(day)}周</small>
                      )}
                      <button
                        className="desktop-grid-add"
                        title={`在 ${day} 新建日程`}
                        aria-label={`在 ${day} 新建日程`}
                        onClick={() => {
                          selectDay(day);
                          add(day);
                        }}
                      >
                        <Plus size={12} />
                      </button>
                    </header>
                    {items.slice(0, maxItems).map(renderEvent)}
                    {dayTasks.slice(0, Math.max(0, maxItems - items.length)).map((task) => (
                      <div className="desktop-grid-task" key={task.id}>
                        <input
                          type="checkbox"
                          aria-label={`完成待办 ${task.title}`}
                          checked={task.completed}
                          onChange={(change) =>
                            act(
                              window.calendar
                                .saveTask({
                                  ...task,
                                  completed: change.target.checked,
                                })
                                .then(setSnapshot),
                            )
                          }
                        />
                        <span title={`待办截止：${task.title}`}>
                          {task.title}
                        </span>
                      </div>
                    ))}
                    {items.length + dayTasks.length > maxItems && (
                      <button
                        className="desktop-more"
                        onClick={() => {
                          selectDay(day);
                          switchView("day");
                        }}
                      >
                        还有 {items.length + dayTasks.length - maxItems} 项
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
          {showGridTasks && snapshot && (
            <DesktopTodo
              snapshot={snapshot}
              selected={selected}
              today={today}
              mode="sidebar"
              onSnapshot={setSnapshot}
              onError={setError}
            />
          )}
        </div>
      )}

      {view === "month" && (
        <>
          <div className="desktop-month">
            <div className="desktop-weekdays">
              {settings?.teachingStartDate && <small>周</small>}
              {Array.from({ length: 7 }, (_, index) => (
                <span key={index}>
                  {"日一二三四五六"[(index + weekStartsOn) % 7]}
                </span>
              ))}
            </div>
            {Array.from({ length: 6 }, (_, row) => (
              <div className="desktop-week" key={row}>
                {settings?.teachingStartDate && (
                  <small className="desktop-week-number">
                    {week(dates[row * 7]) ?? ""}
                  </small>
                )}
                {dates.slice(row * 7, row * 7 + 7).map((day) => {
                  const hasDueTask = (tasksByDay.get(day) || []).some(
                    (task) => !task.completed,
                  );
                  return (
                    <button
                      key={day}
                      aria-label={day}
                      className={`${day === selected ? "selected" : ""} ${day === today ? "today" : ""} ${day.slice(0, 7) !== month.slice(0, 7) ? "outside" : ""}`}
                      onClick={() => selectDay(day)}
                      onDoubleClick={() => add(day)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => handleDayDrop(event, day)}
                    >
                      <span>{Number(day.slice(-2))}</span>
                      {snapshot && <DayLabel day={day} snapshot={snapshot} />}
                      <div className="desktop-dots">
                        {(eventsByDay.get(day) || [])
                          .slice(0, hasDueTask ? 2 : 3)
                          .map((event) => (
                            <i
                              key={event.id}
                              style={{
                                background: calendarMap.get(event.calendarId)
                                  ?.color,
                              }}
                            />
                          ))}
                        {hasDueTask && (
                          <i className="desktop-dot-task" title="当日有截止待办" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="desktop-agenda-heading">
            <b>{dayHeading(selected)}</b>
            <button
              title="新建日程"
              aria-label="新建日程"
              onClick={() => add(selected)}
            >
              <Plus size={16} />
            </button>
          </div>
          <section className="desktop-agenda" aria-label="桌面日程">
            {selectedEvents.map(renderEvent)}
            {!selectedEvents.length && (
              <div className="desktop-empty">
                <CalendarDays size={22} />
                <p>当日没有日程</p>
                <button onClick={() => add(selected)}>添加日程</button>
              </div>
            )}
          </section>
        </>
      )}

      {view === "week" && (
        <section className="desktop-week-view" aria-label="桌面周视图">
          <div className="desktop-week-strip">
            {weekDates.map((day, index) => {
              const items = weekEventsByDay.get(day) || [];
              const hasDueTask = (tasksByDay.get(day) || []).some(
                (task) => !task.completed,
              );
              return (
                <button
                  key={day}
                  aria-label={day}
                  className={`desktop-week-pill-day ${day === selected ? "selected" : ""} ${day === today ? "today" : ""}`}
                  onClick={() => selectDay(day)}
                  onDoubleClick={() => add(day)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => handleDayDrop(event, day)}
                >
                  <small>{"日一二三四五六"[(index + weekStartsOn) % 7]}</small>
                  <strong>{Number(day.slice(-2))}</strong>
                  {snapshot && <DayLabel day={day} snapshot={snapshot} />}
                  <div className="desktop-dots">
                    {items.slice(0, hasDueTask ? 2 : 3).map((event) => (
                      <i
                        key={event.id}
                        style={{
                          background: calendarMap.get(event.calendarId)?.color,
                        }}
                      />
                    ))}
                    {hasDueTask && <i className="desktop-dot-task" />}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="desktop-week-board">
            {weekDates.map((day) => {
              const dayItems = weekEventsByDay.get(day) || [];
              const dayTasks = (tasksByDay.get(day) || []).filter(
                (task) => !task.completed,
              );
              return (
                <div
                  key={day}
                  className={`desktop-week-day-group ${day === selected ? "selected" : ""} ${day === today ? "today" : ""}`}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => handleDayDrop(event, day)}
                >
                  <div className="desktop-week-day-header">
                    <button
                      className="desktop-week-day-title"
                      onClick={() => selectDay(day)}
                    >
                      <b>{dayHeading(day)}</b>
                      {day === today && (
                        <em className="desktop-today-tag">今天</em>
                      )}
                    </button>
                    <button
                      className="desktop-icon-mini"
                      title={`在 ${day} 新建日程`}
                      aria-label={`在 ${day} 新建日程`}
                      onClick={() => {
                        selectDay(day);
                        add(day);
                      }}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  {dayItems.map(renderEvent)}
                  {dayTasks.map((task) => (
                    <div className="desktop-week-task-chip" key={task.id}>
                      <input
                        type="checkbox"
                        aria-label={`完成待办 ${task.title}`}
                        checked={task.completed}
                        onChange={(change) =>
                          act(
                            window.calendar
                              .saveTask({
                                ...task,
                                completed: change.target.checked,
                              })
                              .then(setSnapshot),
                          )
                        }
                      />
                      <span>待办截止 · {task.title}</span>
                    </div>
                  ))}
                  {!dayItems.length && !dayTasks.length && (
                    <p className="desktop-week-empty-day">无日程</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {view === "day" && (
        <section className="desktop-day-view" aria-label="桌面日视图">
          <div className="desktop-day-hero">
            <div className="desktop-day-hero-left">
              <div className="desktop-day-badge">{Number(selected.slice(-2))}</div>
              <div>
                <div className="desktop-day-meta">
                  <b>
                    {selected === today ? "今天" : dayHeading(selected)}
                  </b>
                  {snapshot && <DayLabel day={selected} snapshot={snapshot} />}
                </div>
                <small>
                  {selectedEvents.length
                    ? `共 ${selectedEvents.length} 项日程`
                    : "今天行程轻松，暂无日程"}
                </small>
              </div>
            </div>
            <button
              className="desktop-day-add-btn"
              title="新建日程"
              aria-label="新建日程"
              onClick={() => add(selected)}
            >
              <Plus size={14} /> 日程
            </button>
          </div>
          <div className="desktop-day-body">
            {dayAllDayEvents.length > 0 && (
              <div className="desktop-day-allday">
                <span className="desktop-section-kicker">全天</span>
                {dayAllDayEvents.map(renderEvent)}
              </div>
            )}
            {dayTimedEvents.length > 0 && (
              <div className="desktop-day-timeline">
                {dayTimedEvents.map(renderTimelineEvent)}
              </div>
            )}
            {!selectedEvents.length && (
              <div className="desktop-empty">
                <CalendarDays size={24} />
                <p>这一天还没有日程</p>
                <button onClick={() => add(selected)}>添加日程</button>
              </div>
            )}
          </div>
        </section>
      )}

      {view === "agenda" && (
        <>
          <div className="desktop-agenda-heading">
            <b>未来两周</b>
            <button
              title="新建日程"
              aria-label="新建日程"
              onClick={() => add(selected)}
            >
              <Plus size={16} />
            </button>
          </div>
          <section className="desktop-agenda" aria-label="桌面日程">
            {listDays.map((day) => {
              const dayEvents = agendaEventsByDay.get(day) || [];
              if (!dayEvents.length) return null;
              return (
                <div key={day}>
                  <h2>
                    {dayHeading(day)}{" "}
                    {week(day) && <small>第 {week(day)} 周</small>}
                  </h2>
                  {dayEvents.map(renderEvent)}
                </div>
              );
            })}
            {!listDays.some((day) => (agendaEventsByDay.get(day) || []).length) && (
              <div className="desktop-empty">
                <CalendarDays size={24} />
                <p>这段时间没有日程</p>
                <button onClick={() => add(selected)}>添加日程</button>
              </div>
            )}
          </section>
        </>
      )}

      {view !== "grid" && snapshot && (
        <DesktopTodo
          snapshot={snapshot}
          selected={selected}
          today={today}
          mode="dock"
          onSnapshot={setSnapshot}
          onError={setError}
        />
      )}

      {upcoming && (
        <div className="desktop-next">
          <span>
            下一项 · {upcoming.title} ·{" "}
            {Math.ceil((new Date(upcoming.start).getTime() - clock) / 60_000)}{" "}
            分钟后
          </span>
          {meetingLink(upcoming) && (
            <button
              onClick={() =>
                act(window.calendar.openExternal(meetingLink(upcoming)!))
              }
            >
              加入会议
            </button>
          )}
        </div>
      )}
      <div className="desktop-countdowns">
        {snapshot?.specialDates
          ?.filter((item) => item.showDesktop)
          .map((item) => {
            const day = nextSpecialDate(item, today);
            if (!day) return null;
            const remaining = daysUntil(day, today);
            return (
              <span key={item.id} title={day}>
                {item.title}{" "}
                <b>
                  {remaining === 0
                    ? "今天"
                    : remaining > 0
                      ? `${remaining} 天后`
                      : `已过 ${-remaining} 天`}
                </b>
              </span>
            );
          })}
      </div>
      <footer className="desktop-footer">
        <span>
          {snapshot?.lastSync
            ? `上次同步 ${inputTime(snapshot.lastSync).slice(11)}`
            : "与主窗口同步显示"}
        </span>
        <span>{settings?.desktopLocked ? "位置已锁定" : "拖动标题栏移动"}</span>
      </footer>
      {!settings?.desktopLocked && (
        <div
          className="desktop-resize"
          title="拖动调整大小"
          onPointerDown={(event) => move(event, true)}
          onPointerUp={stop}
          onLostPointerCapture={stop}
        >
          <Grip size={13} />
        </div>
      )}
      {editor && snapshot && (
        <Suspense fallback={null}>
          <EventEditor
            context={snapshot}
            key={editor.id || "new"}
            initial={editor}
            calendars={snapshot.calendars}
            templates={snapshot.templates}
            localReminderMinutes={
              snapshot.reminderRules?.[editor.id] ??
              snapshot.reminderRules?.[editor.seriesId || ""]
            }
            defaultDurationMinutes={settings?.defaultDurationMinutes || 60}
            onSave={async (input) => {
              setSnapshot(await window.calendar.saveEvent(input));
            }}
            onDelete={async (id, scope) => {
              setSnapshot(await window.calendar.deleteEvent(id, scope));
            }}
            onClose={() => setEditor(undefined)}
            onDuplicate={(event) => {
              const draft = eventDraft(
                snapshot,
                event.start,
                event.end,
                event.allDay,
              );
              setEditor({
                ...draft,
                title: event.title,
                description: event.description,
                location: event.location,
              });
            }}
          />
        </Suspense>
      )}
    </main>
  );
}
