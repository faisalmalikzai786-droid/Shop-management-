import { useTheme } from '../context/ThemeContext';
import { formatAfn } from '../utils/format';

const PALETTE = [
  '#22C55E',
  '#16A34A',
  '#F59E0B',
  '#0F766E',
  '#84CC16',
  '#38BDF8',
  '#A78BFA',
  '#F97316',
];

function polarToCartesian(cx, cy, radius, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function donutSlicePath(cx, cy, innerR, outerR, startAngle, endAngle) {
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    'Z',
  ].join(' ');
}

function CategoryDoughnutChart({
  categories = [],
  totalRevenue = 0,
  loading,
  theme: themeProp,
}) {
  const { isDark: ctxDark } = useTheme();
  const isDark = themeProp ? themeProp === 'dark' : ctxDark;

  if (loading) {
    return (
      <div className="h-56 animate-pulse rounded-lg bg-[var(--app-skeleton)]" />
    );
  }

  if (!categories.length || totalRevenue <= 0) {
    return (
      <p className="py-16 text-center text-sm text-[var(--app-muted)]">
        No category sales for this period.
      </p>
    );
  }

  const cx = 110;
  const cy = 110;
  const outer = 84;
  const inner = 52;
  let cursor = 0;
  const hole = isDark ? '#28343D' : '#FFFFFF';

  const slices = categories.map((item, index) => {
    const portion = (item.revenue || 0) / totalRevenue;
    const sweep = Math.min(360, Math.max(portion * 360, portion > 0 ? 0.5 : 0));
    const startAngle = cursor;
    const endAngle = cursor + sweep;
    cursor = endAngle;
    return {
      ...item,
      color: PALETTE[index % PALETTE.length],
      startAngle,
      endAngle,
      isFull: sweep >= 359.9,
    };
  });

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
      <div className="relative shrink-0">
        <svg
          viewBox="0 0 220 220"
          className="h-48 w-48"
          role="img"
          aria-label="Sales by category chart"
        >
          {slices.map((slice) => {
            if (slice.revenue <= 0) return null;
            return (
              <g key={slice.categoryName}>
                <title>
                  {slice.categoryName}: {formatAfn(slice.revenue)} (
                  {slice.percentage}%)
                </title>
                {slice.isFull ? (
                  <>
                    <circle cx={cx} cy={cy} r={outer} fill={slice.color} />
                    <circle cx={cx} cy={cy} r={inner} fill={hole} />
                  </>
                ) : (
                  <path
                    d={donutSlicePath(
                      cx,
                      cy,
                      inner,
                      outer,
                      slice.startAngle,
                      slice.endAngle
                    )}
                    fill={slice.color}
                  />
                )}
              </g>
            );
          })}
          <text
            x={cx}
            y={cy - 6}
            textAnchor="middle"
            fill={isDark ? '#A3AFB8' : '#64748B'}
            fontSize="11"
          >
            Total
          </text>
          <text
            x={cx}
            y={cy + 12}
            textAnchor="middle"
            fill={isDark ? '#F8FAFC' : '#172B24'}
            fontSize="11"
            fontWeight="600"
          >
            {formatAfn(totalRevenue)}
          </text>
        </svg>
      </div>

      <ul className="w-full min-w-0 space-y-2">
        {slices.map((slice) => (
          <li
            key={slice.categoryName}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: slice.color }}
              />
              <span className="truncate text-[var(--app-text)]">
                {slice.categoryName}
              </span>
            </span>
            <span className="shrink-0 font-medium text-[var(--app-muted)]">
              {slice.percentage}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default CategoryDoughnutChart;
