import { monthGrid } from '../lib/calendar'
import { sportColor, sportName, type Sport } from '../lib/constants'
import { formatDay } from '../lib/dates'
import c from './calendar.module.css'

const weekdays = ['一', '二', '三', '四', '五', '六', '日']

export function Mark({ sports }: { sports: Sport[] }) {
  return (
    <span className={c.mark} aria-hidden="true">
      {sports.map(id => <i key={id} style={{ background: sportColor(id) }} />)}
    </span>
  )
}

interface MonthGridProps {
  month: string // YYYY-MM-DD, the first of the month
  today: string
  sportsOn: (day: string) => Sport[]
  onSelect: (day: string) => void
  selected?: string | null
  loading?: boolean
  opensDialog?: boolean
}

export function MonthGrid({ month, today, sportsOn, onSelect, selected, loading, opensDialog }: MonthGridProps) {
  return (
    <div className={c.grid}>
      {weekdays.map(name => <span key={name}>{name}</span>)}
      {monthGrid(month).map((day, i) => {
        if (!day) return <span key={i} />
        const sports = sportsOn(day)
        const description = day > today ? '未来日期' : loading ? '' : sports.length ? sports.map(sportName).join('、') : '暂无记录'
        const title = formatDay(day) + ' ' + description
        return (
          <button type="button" key={day} disabled={day > today} aria-label={title} title={title}
            aria-current={day === today ? 'date' : undefined} aria-pressed={opensDialog ? undefined : selected === day}
            aria-haspopup={opensDialog ? 'dialog' : undefined}
            data-active={sports.length > 0} onClick={() => onSelect(day)}>
            {Number(day.slice(-2))}
            {!!sports.length && <Mark sports={sports} />}
          </button>
        )
      })}
    </div>
  )
}
