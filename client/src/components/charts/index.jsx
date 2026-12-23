import { useId } from 'react';

function niceMax(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  let niceFraction;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;
  return niceFraction * 10 ** exponent;
}

function tickLabel(value) {
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k`;
  return String(Math.round(value * 10) / 10);
}

/** Donut chart drawn with stroked SVG circles. Data: [{ label, value, color }]. */
export function DonutChart({ data = [], size = 172, thickness = 20, centerValue, centerLabel, emptyLabel = 'No data' }) {
  const total = data.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={centerLabel || 'Distribution chart'} style={{ flexShrink: 0 }}>
        <circle cx={center} cy={center} r={radius} fill="none" stroke="var(--donut-track)" strokeWidth={thickness} />
        {total > 0 &&
          data.map((item) => {
            const value = Number(item.value) || 0;
            if (value <= 0) return null;
            const length = (value / total) * circumference;
            const dashOffset = -offset;
            offset += length;
            return (
              <circle
                key={item.label}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={thickness}
                strokeDasharray={`${Math.max(length - 1.5, 0.5)} ${circumference - Math.max(length - 1.5, 0.5)}`}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${center} ${center})`}
                style={{ transition: 'stroke-dasharray 0.3s ease' }}
              >
                <title>{`${item.label}: ${value} (${Math.round((value / total) * 100)}%)`}</title>
              </circle>
            );
          })}
        <text x={center} y={center - 2} textAnchor="middle" fill="var(--chart-value)" fontSize={size > 150 ? 24 : 20} fontWeight="730" letterSpacing="-0.5">
          {total > 0 ? centerValue ?? total : '—'}
        </text>
        <text x={center} y={center + 16} textAnchor="middle" fill="var(--chart-text)" fontSize="11" fontWeight="600">
          {total > 0 ? centerLabel || 'Total' : emptyLabel}
        </text>
      </svg>
      <div className="donut-legend">
        {data.map((item) => (
          <div key={item.label} className="donut-legend-row">
            <span className="legend-dot" style={{ background: item.color }} />
            <span className="label">{item.label}</span>
            <span className="value">{item.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Vertical column chart in SVG. Data: [{ label, value, color?, title? }].
 * Labels thin out automatically when there are many columns (e.g. 31 days).
 */
export function ColumnChart({ data = [], height = 200, color = '#6d4aff', yMax, valueFormatter, showValues, unit = '' }) {
  const gradientId = useId().replace(/:/g, '');
  if (!data.length) return <div className="chart-empty">No data to chart yet.</div>;
  const width = Math.max(340, data.length * (data.length > 20 ? 24 : 42) + 48);
  const margin = { top: 18, right: 10, bottom: 28, left: 36 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const rawMax = Math.max(...data.map((item) => Number(item.value) || 0), 0);
  const max = yMax || niceMax(rawMax || 1);
  const slot = plotW / data.length;
  const barW = Math.min(30, Math.max(5, slot * 0.56));
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = data.length > 20 ? 5 : data.length > 12 ? 2 : 1;
  const withValues = showValues ?? (data.length <= 12 && slot >= 26);

  return (
    <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Column chart">
      <defs>
        <linearGradient id={`bar-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="1" />
          <stop offset="100%" stopColor={color} stopOpacity="0.55" />
        </linearGradient>
      </defs>
      {ticks.map((ratio) => {
        const y = margin.top + plotH * (1 - ratio);
        return (
          <g key={ratio}>
            <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} stroke="var(--chart-grid)" strokeDasharray={ratio === 0 ? undefined : '3 4'} />
            <text x={margin.left - 7} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--chart-text)">
              {tickLabel(max * ratio)}
            </text>
          </g>
        );
      })}
      {data.map((item, index) => {
        const value = Number(item.value) || 0;
        const barH = max > 0 ? (value / max) * plotH : 0;
        const x = margin.left + index * slot + (slot - barW) / 2;
        const y = margin.top + plotH - barH;
        const fill = item.color || `url(#bar-${gradientId})`;
        const showLabel = index % labelEvery === 0 || index === data.length - 1;
        return (
          <g key={`${item.label}-${index}`}>
            <rect x={x} y={y} width={barW} height={Math.max(barH, value > 0 ? 2 : 0)} rx={Math.min(5, barW / 2)} fill={fill}>
              <title>{item.title || `${item.label}: ${valueFormatter ? valueFormatter(value) : value}${unit}`}</title>
            </rect>
            {withValues && value > 0 && (
              <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize="10" fill="var(--chart-value)" fontWeight="600">
                {valueFormatter ? valueFormatter(value) : value}
              </text>
            )}
            {showLabel && (
              <text x={margin.left + index * slot + slot / 2} y={height - 9} textAnchor="middle" fontSize="10" fill="var(--chart-text)">
                {item.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Daily coverage chart: the track is required staffing, the filled part is
 * genuinely covered staffing, and shortfalls are highlighted in red.
 * Days: [{ date, required, assigned, pct }]
 */
export function CoverageChart({ days = [], height = 216 }) {
  if (!days.length) return <div className="chart-empty">No coverage data for this month.</div>;
  const width = Math.max(360, days.length * 22 + 44);
  const margin = { top: 14, right: 8, bottom: 26, left: 34 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const max = niceMax(Math.max(...days.map((day) => day.required || 0), 1));
  const slot = plotW / days.length;
  const barW = Math.max(5, Math.min(16, slot * 0.62));
  const labelEvery = days.length > 20 ? 5 : days.length > 10 ? 2 : 1;

  return (
    <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily coverage chart">
      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
        const y = margin.top + plotH * (1 - ratio);
        return (
          <g key={ratio}>
            <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} stroke="var(--chart-grid)" strokeDasharray={ratio === 0 ? undefined : '3 4'} />
            <text x={margin.left - 7} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--chart-text)">
              {tickLabel(max * ratio)}
            </text>
          </g>
        );
      })}
      {days.map((day, index) => {
        const required = day.required || 0;
        const assigned = day.assigned || 0;
        const x = margin.left + index * slot + (slot - barW) / 2;
        const trackH = max > 0 ? (required / max) * plotH : 0;
        const filledH = max > 0 ? (Math.min(assigned, required) / max) * plotH : 0;
        const gapH = Math.max(trackH - filledH, 0);
        const baseY = margin.top + plotH;
        const short = assigned < required;
        const fillColor = short ? (assigned === 0 ? '#f43f5e' : '#f59e0b') : '#10b981';
        const showLabel = index % labelEvery === 0 || index === days.length - 1;
        const dayNum = Number(day.date.slice(8, 10));
        return (
          <g key={day.date}>
            {trackH > 0 && <rect x={x} y={baseY - trackH} width={barW} height={trackH} rx={3} fill="var(--chart-track)" />}
            {filledH > 0 && <rect x={x} y={baseY - filledH} width={barW} height={filledH} rx={3} fill={fillColor} opacity="0.95" />}
            {gapH > 0.5 && <rect x={x} y={baseY - trackH} width={barW} height={Math.max(gapH, 2)} rx={2} fill="#f43f5e" opacity="0.8" />}
            {required === 0 && <circle cx={x + barW / 2} cy={baseY - 2} r="1.8" fill="var(--chart-empty-dot)" />}
            <rect x={margin.left + index * slot} y={margin.top} width={slot} height={plotH} fill="transparent">
              <title>{`${day.date} · ${assigned}/${required} covered (${day.pct}%)`}</title>
            </rect>
            {showLabel && (
              <text x={margin.left + index * slot + slot / 2} y={height - 9} textAnchor="middle" fontSize="10" fill="var(--chart-text)">
                {dayNum}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Horizontal 100% stacked bar used for status breakdowns. */
export function StackedBar({ segments = [], height = 10 }) {
  const total = segments.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
  if (!total) return <div className="stacked-bar" style={{ height }} aria-hidden="true" />;
  let cursor = 0;
  return (
    <div className="stacked-bar" style={{ height }} role="img" aria-label="Status breakdown">
      {segments.map((item) => {
        const value = Number(item.value) || 0;
        if (value <= 0) return null;
        const start = cursor;
        cursor += value;
        return (
          <span
            key={item.label}
            title={`${item.label}: ${value} of ${total}`}
            style={{
              width: `${(value / total) * 100}%`,
              background: item.color,
              borderRadius: start === 0 ? '999px 0 0 999px' : cursor === total ? '0 999px 999px 0' : 0,
            }}
          />
        );
      })}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="chart-legend">
      {items.map((item) => (
        <span key={item.label} className="legend-item">
          <span className="legend-dot" style={{ background: item.color }} />
          {item.label}
          {item.value !== undefined && <span className="legend-value">· {item.value}</span>}
        </span>
      ))}
    </div>
  );
}
