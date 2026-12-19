import { useTheme } from '../context/ThemeContext';
import { formatAfn } from '../utils/format';

/**
 * Lightweight SVG area/line chart — follows active theme.
 * Optional theme prop overrides context when needed.
 */
function SalesTrendChart({ series = [], loading, theme: themeProp }) {
  const { isDark: ctxDark } = useTheme();
  const isDark = themeProp ? themeProp === 'dark' : ctxDark;

  if (loading) {
    return (
      <div className="h-56 animate-pulse rounded-lg bg-[var(--app-skeleton)]" />
    );
  }

  if (!series.length) {
    return (
      <p className="py-16 text-center text-sm text-[var(--app-muted)]">
        No sales data for this period.
      </p>
    );
  }

  const max = Math.max(...series.map((d) => d.revenue), 1);
  const width = 640;
  const height = 240;
  const padding = { top: 20, right: 16, bottom: 36, left: 16 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const step = series.length > 1 ? chartW / (series.length - 1) : chartW;
  const grid = isDark ? '#37434C' : '#E2E8F0';
  const line = isDark ? '#22C55E' : '#15803D';
  const labelFill = isDark ? '#A3AFB8' : '#64748B';
  const dotFill = isDark ? '#28343D' : '#FFFFFF';

  const points = series.map((point, index) => {
    const x = padding.left + index * step;
    const y = padding.top + chartH - (point.revenue / max) * chartH;
    return { ...point, x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${
    padding.top + chartH
  } L ${points[0].x} ${padding.top + chartH} Z`;

  const labelEvery = series.length > 14 ? 3 : series.length > 8 ? 2 : 1;
  const gradientId = isDark ? 'salesAreaFillDark' : 'salesAreaFillLight';

  return (
    <div className="app-scroll w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full min-w-[280px]"
        role="img"
        aria-label="Daily sales revenue chart"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={line} stopOpacity="0.32" />
            <stop offset="100%" stopColor={line} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75, 1].map((fraction) => {
          const y = padding.top + chartH * (1 - fraction);
          return (
            <line
              key={fraction}
              x1={padding.left}
              x2={width - padding.right}
              y1={y}
              y2={y}
              stroke={grid}
              strokeWidth="1"
            />
          );
        })}

        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={line}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((point, index) => (
          <g key={point.date}>
            <title>
              {point.date}: {formatAfn(point.revenue)} · {point.count} sale(s)
            </title>
            <circle
              cx={point.x}
              cy={point.y}
              r={series.length > 14 ? 2.5 : 3.5}
              fill={dotFill}
              stroke={line}
              strokeWidth="2"
            />
            {index % labelEvery === 0 ? (
              <text
                x={point.x}
                y={height - 12}
                textAnchor="middle"
                fill={labelFill}
                fontSize="10"
              >
                {point.date.slice(5)}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
    </div>
  );
}

export default SalesTrendChart;
