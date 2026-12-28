import type { MouseEvent, RefObject } from "react";
import { MAPS, SEA, destination, type Point, type SeaMapDefinition } from "@seebataillon/shared";

export interface MinimapCaptain extends Point {
  id: string;
  name: string;
  destinationX: number;
  destinationY: number;
}

export interface MinimapContact extends Point {
  id: string;
  kind: "npc" | "monster" | "glitter" | "lockbox" | "tower";
  aggressive?: boolean;
}

export function Minimap({
  mapDef = MAPS["1-1"],
  captains,
  contacts = [],
  ownId,
  disabled,
  onMove,
  viewportRectRef,
  compact = false,
}: {
  mapDef?: SeaMapDefinition;
  captains: MinimapCaptain[];
  contacts?: MinimapContact[];
  ownId: string | undefined;
  disabled: boolean;
  onMove: (point: Point) => void;
  viewportRectRef?: RefObject<SVGRectElement | null>;
  compact?: boolean;
}) {
  const own = captains.find(c => c.id === ownId);

  function handleClick(event: MouseEvent<SVGSVGElement>) {
    if (disabled) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = Math.round(((event.clientX - rect.left) / rect.width) * SEA.width);
    const rawY = Math.round(((event.clientY - rect.top) / rect.height) * SEA.height);
    const clamped = {
      x: Math.max(SEA.radius, Math.min(SEA.width - SEA.radius, rawX)),
      y: Math.max(SEA.radius, Math.min(SEA.height - SEA.radius, rawY)),
    };
    const parsed = destination(clamped);
    if (parsed) onMove(parsed);
  }

  return (
    <div className="minimap-wrap">
      <div className="minimap-bezel">
        <span className="compass-pip compass-n" aria-hidden="true">
          N
        </span>
        <span className="compass-pip compass-e" aria-hidden="true">
          E
        </span>
        <span className="compass-pip compass-s" aria-hidden="true">
          S
        </span>
        <span className="compass-pip compass-w" aria-hidden="true">
          W
        </span>
        <svg
          className={`minimap${disabled ? " minimap-disabled" : ""}`}
          viewBox={`0 0 ${SEA.width} ${SEA.height}`}
          role="img"
          aria-label={`Sea chart minimap for ${mapDef.name}. Click to set a course.`}
          onClick={handleClick}
        >
        <rect x={0} y={0} width={SEA.width} height={SEA.height} fill="#0a2947" />
        {[960, 1920, 2880].map(x => (
          <line
            key={`vx-${x}`}
            x1={x}
            y1={0}
            x2={x}
            y2={SEA.height}
            stroke="#7eb1d4"
            strokeOpacity={0.2}
            strokeWidth={10}
          />
        ))}
        {[780, 1560, 2340].map(y => (
          <line
            key={`hz-${y}`}
            x1={0}
            y1={y}
            x2={SEA.width}
            y2={y}
            stroke="#7eb1d4"
            strokeOpacity={0.2}
            strokeWidth={10}
          />
        ))}
        {mapDef.islands.map(island => (
          <g key={island.id}>
            {island.safeZoneRadius > 0 && (
              <circle
                cx={island.x}
                cy={island.y}
                r={island.safeZoneRadius}
                fill="#d8b46f"
                fillOpacity={0.12}
                stroke="#d8b46f"
                strokeOpacity={0.68}
                strokeWidth={14}
                strokeDasharray="40 28"
              />
            )}
            <circle
              cx={island.x}
              cy={island.y}
              r={island.collisionRadius}
              fill={island.safeZoneRadius > 0 ? "#8cb46b" : "#dfd08a"}
              stroke={island.safeZoneRadius > 0 ? "#f4e0a0" : "#b8a05f"}
              strokeWidth={16}
            />
          </g>
        ))}
        {mapDef.portals.map(portal => (
          <g key={portal.id}>
            <circle
              cx={portal.x}
              cy={portal.y}
              r={portal.radius}
              fill="#20a4c4"
              fillOpacity={0.28}
              stroke="#6fdbf0"
              strokeWidth={12}
            />
          </g>
        ))}
        {mapDef.territory && (
          <g key={mapDef.territory.id}>
            <circle
              cx={mapDef.territory.x}
              cy={mapDef.territory.y}
              r={mapDef.territory.captureRadius}
              fill="#e3a83b"
              fillOpacity={0.14}
              stroke="#f1d082"
              strokeWidth={10}
              strokeDasharray="24 16"
            />
            <polygon
              points={`${mapDef.territory.x},${mapDef.territory.y - 34} ${mapDef.territory.x + 34},${mapDef.territory.y} ${mapDef.territory.x},${mapDef.territory.y + 34} ${mapDef.territory.x - 34},${mapDef.territory.y}`}
              fill="#f1d082"
              stroke="#403024"
              strokeWidth={8}
            />
          </g>
        )}
        {own && Math.hypot(own.destinationX - own.x, own.destinationY - own.y) > 4 && (
          <line
            x1={own.x}
            y1={own.y}
            x2={own.destinationX}
            y2={own.destinationY}
            stroke="#f1d082"
            strokeWidth={12}
            strokeDasharray="24 18"
          />
        )}
        {contacts.map(contact => {
          if (contact.kind === "tower") {
            return (
              <rect
                key={contact.id}
                x={contact.x - 18}
                y={contact.y - 18}
                width={36}
                height={36}
                fill="#59c3ff"
                stroke="#201a14"
                strokeWidth={7}
              />
            );
          }
          if (contact.kind === "lockbox") {
            return (
              <rect
                key={contact.id}
                x={contact.x - 20}
                y={contact.y - 20}
                width={40}
                height={40}
                fill="#c26ef7"
                stroke="#f7de9e"
                strokeWidth={7}
              />
            );
          }
          if (contact.kind === "glitter") {
            return (
              <circle
                key={contact.id}
                cx={contact.x}
                cy={contact.y}
                r={16}
                fill="#f6d57c"
                stroke="#403024"
                strokeWidth={5}
              />
            );
          }
          if (contact.kind === "monster") {
            const s = 28;
            return (
              <polygon
                key={contact.id}
                points={`${contact.x},${contact.y - s} ${contact.x + s},${contact.y} ${contact.x},${contact.y + s} ${contact.x - s},${contact.y}`}
                fill="#48c48c"
                stroke="#0f292e"
                strokeWidth={8}
              />
            );
          }
          return (
            <circle
              key={contact.id}
              cx={contact.x}
              cy={contact.y}
              r={contact.aggressive ? 26 : 22}
              fill={contact.aggressive ? "#dc4b3c" : "#e39c46"}
              stroke="#0f292e"
              strokeWidth={8}
            />
          );
        })}
        {captains.map(captain => {
          const isOwn = captain.id === ownId;
          return (
            <circle
              key={captain.id}
              cx={captain.x}
              cy={captain.y}
              r={isOwn ? 34 : 26}
              fill={isOwn ? "#f1d082" : "#eaf3ef"}
              stroke="#0f292e"
              strokeWidth={10}
            />
          );
        })}
        <rect
          ref={viewportRectRef}
          className="minimap-viewport"
          x={0}
          y={0}
          width={SEA.width}
          height={SEA.height}
          fill="rgba(255, 255, 255, 0.08)"
          stroke="#ffffff"
          strokeWidth={18}
          strokeOpacity={0.9}
          pointerEvents="none"
        />
        <rect
          x={6}
          y={6}
          width={SEA.width - 12}
          height={SEA.height - 12}
          fill="none"
          stroke="#d8b46f"
          strokeWidth={12}
        />
        </svg>
      </div>
      {!compact && (
        <p className="minimap-caption">
          {disabled ? "Set sail to navigate with the minimap." : "Click anywhere to plot a course. Cyan rings are Sea Gates."}
        </p>
      )}
    </div>
  );
}
