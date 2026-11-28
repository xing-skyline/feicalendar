import { ChevronLeft, ChevronRight } from "lucide-react";

const weekdays = ["日", "一", "二", "三", "四", "五", "六"];

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function dayIso(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function MiniCalendar({
  month,
  selected,
  weekStartsOn,
  onMonth,
  onSelect,
}: {
  month: Date;
  selected: Date;
  weekStartsOn: 0 | 1 | 6;
  onMonth: (date: Date) => void;
  onSelect: (date: Date) => void;
}) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const monthStart = new Date(year, monthIndex, 1);
  const monthEnd = new Date(year, monthIndex + 1, 0);
  const leading = (monthStart.getDay() - weekStartsOn + 7) % 7;
  const first = new Date(year, monthIndex, 1 - leading);
  const totalDays = leading + monthEnd.getDate();
  const count = Math.ceil(totalDays / 7) * 7;
  const today = new Date();

  return (
    <section className="mini-calendar" aria-label="迷你月历">
      <div className="mini-heading">
        <b>{`${year} 年 ${monthIndex + 1} 月`}</b>
        <span>
          <button
            className="icon-button"
            title="上一月"
            onClick={() => onMonth(new Date(year, monthIndex - 1, 1))}
          >
            <ChevronLeft size={15} />
          </button>
          <button
            className="icon-button"
            title="下一月"
            onClick={() => onMonth(new Date(year, monthIndex + 1, 1))}
          >
            <ChevronRight size={15} />
          </button>
        </span>
      </div>
      <div className="mini-grid">
        {Array.from({ length: 7 }, (_, index) => (
          <span className="mini-weekday" key={index}>
            {weekdays[(weekStartsOn + index) % 7]}
          </span>
        ))}
        {Array.from({ length: count }, (_, index) => {
          const day = new Date(
            first.getFullYear(),
            first.getMonth(),
            first.getDate() + index,
          );
          const iso = dayIso(day);
          return (
            <button
              key={iso}
              title={iso}
              className={[
                day.getMonth() !== monthIndex || day.getFullYear() !== year
                  ? "muted"
                  : "",
                sameDay(day, selected) ? "selected" : "",
                sameDay(day, today) ? "today" : "",
              ].join(" ")}
              onClick={() => onSelect(day)}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </section>
  );
}
