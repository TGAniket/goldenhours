import { cx } from './ui'

export function Steps({ step }: { step: 1 | 2 | 3 }) {
  const items = ['Emergency', 'Location', 'Hospitals']
  return (
    <ol className="flex items-center gap-2" aria-label="Progress">
      {items.map((t, i) => (
        <li key={t} className="flex items-center gap-2" aria-current={step === i + 1 ? 'step' : undefined}>
          <span className={cx('grid h-7 w-7 place-items-center rounded-full text-xs font-extrabold', i + 1 < step ? 'bg-mint-500 text-ink-900' : i + 1 === step ? 'bg-ink-800 text-paper' : 'bg-paper-200 text-ink-600')}>{i + 1}</span>
          <span className={cx('text-sm font-semibold', i + 1 === step ? 'text-ink-900' : 'text-ink-600')}>{t}</span>
          {i < 2 && <span className="mx-1 h-px w-6 bg-paper-300" />}
        </li>
      ))}
    </ol>
  )
}
