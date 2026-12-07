import { Button, Empty } from "antd";
import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { hasCoordinates, type Point } from "./api";
import { connectionColors, connectionLabels } from "./filters";

export function RegistryMap({
  points,
  focus,
  open,
}: {
  points: Point[];
  focus?: string;
  open: (point: Point) => void;
}) {
  const [zoom, setZoom] = useState<number>();
  const located = points.filter(hasCoordinates);
  const focused = located.find((point) => point.id === focus);
  const lats = located.map((p) => Number(p.lat));
  const lons = located.map((p) => Number(p.lon));
  const minLat = Math.min(44.1, ...lats),
    maxLat = Math.max(46.8, ...lats);
  const minLon = Math.min(36.9, ...lons),
    maxLon = Math.max(41.4, ...lons);
  const x = (p: Point) =>
    3 + (94 * (Number(p.lon) - minLon)) / (maxLon - minLon);
  const y = (p: Point) =>
    4 + (92 * (maxLat - Number(p.lat))) / (maxLat - minLat);
  const scale = zoom ?? (focused ? 2 : 1);
  const centerX = focused ? x(focused) : 50,
    centerY = focused ? y(focused) : 50;
  const clusters = new Map<string, Point[]>();
  for (const point of located) {
    const key = `${Number(point.lat)}:${Number(point.lon)}`;
    clusters.set(key, [...(clusters.get(key) || []), point]);
  }
  const [stack, setStack] = useState<Point[]>([]);
  return (
    <section className="apk-panel apk-results">
      <header className="apk-card-head">
        <h2>Карта</h2>
        <span>показано {located.length} точек</span>
      </header>
      <div className="apk-map">
        {!located.length && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="В выборке нет АПК с координатами"
          />
        )}
        {Array.from(clusters.values(), (group) => {
          const point = group[0];
          const left = 50 + (x(point) - centerX) * scale,
            top = 50 + (y(point) - centerY) * scale;
          if (left < 0 || left > 100 || top < 0 || top > 100) return null;
          return (
            <button
              key={point.id}
              className={`apk-marker ${focused?.id === point.id ? "is-focused" : ""}`}
              aria-label={
                group.length > 1
                  ? `Комплексов в точке: ${group.length}`
                  : `Открыть АПК ${point.id}`
              }
              title={
                group.length > 1 ? group.map((p) => p.id).join(", ") : point.id
              }
              style={{
                left: `${left}%`,
                top: `${top}%`,
                background: connectionColors[point.connection || "unknown"],
              }}
              onClick={() => (group.length > 1 ? setStack(group) : open(point))}
            >
              {group.length > 1 ? group.length : ""}
            </button>
          );
        })}
        <div className="apk-map-controls">
          <Button
            size="small"
            icon={<Plus size={14} />}
            aria-label="Приблизить"
            onClick={() => setZoom(Math.min(scale * 1.5, 6))}
          />
          <Button
            size="small"
            icon={<Minus size={14} />}
            aria-label="Отдалить"
            onClick={() => setZoom(Math.max(scale / 1.5, 0.75))}
          />
        </div>
        {!!stack.length && (
          <div className="apk-map-stack">
            {stack
              .filter((point) => points.some((p) => p.id === point.id))
              .map((p) => (
                <Button
                  key={p.id}
                  size="small"
                  onClick={() => {
                    setStack([]);
                    open(p);
                  }}
                >
                  {p.id}
                </Button>
              ))}
            <Button size="small" onClick={() => setStack([])}>
              Закрыть
            </Button>
          </div>
        )}
        <div className="apk-map-legend">
          {Object.entries(connectionLabels).map(([key, label]) => (
            <span key={key}>
              <i style={{ background: connectionColors[key] }} />
              {label}
            </span>
          ))}
        </div>
      </div>
      <footer className="apk-count">
        Координатная схема · без координат: {points.length - located.length}
      </footer>
    </section>
  );
}
