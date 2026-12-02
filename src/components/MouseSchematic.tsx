import { motion, useReducedMotion } from 'motion/react';
import type React from 'react';
import mouseTopImg from '../assets/deathadder-v2x-top.png';
import {
  type ButtonBinding,
  formatBindingLabel,
  getBindingCategoryLabel,
  type LayerMode,
  RazerButtonId,
  type RazerButtonIdValue,
  V2X_BUTTONS,
} from '../protocol/buttonCodecs';

interface MouseSchematicProps {
  layer: LayerMode;
  bindings: Record<number, ButtonBinding>;
  selectedButtonId: RazerButtonIdValue;
  onSelectButton: (id: RazerButtonIdValue) => void;
}

interface CalloutAnchor {
  id: RazerButtonIdValue;
  side: 'left' | 'right';
  labelY: number;
  targetX: number;
  targetY: number;
  elbowX: number;
}

interface HotspotZone {
  id: RazerButtonIdValue;
  d: string;
}

/**
 * Coordinates match the transparent top-down photo (`deathadder-v2x-top.png`, 480x840)
 * placed at x=287.14, y=52, width=205.71, height=360 inside viewBox="0 0 780 460".
 * Elbows sit outside the mouse silhouette (x~270 left, x~508 right) so leaders never cross.
 */
const CALLOUTS: CalloutAnchor[] = [
  {
    id: RazerButtonId.LeftClick,
    side: 'left',
    labelY: 78,
    targetX: 345.9,
    targetY: 87.1,
    elbowX: 270,
  },
  {
    id: RazerButtonId.DpiUp,
    side: 'left',
    labelY: 142,
    targetX: 301.4,
    targetY: 102.2,
    elbowX: 270,
  },
  {
    id: RazerButtonId.DpiDown,
    side: 'left',
    labelY: 206,
    targetX: 306.0,
    targetY: 129.6,
    elbowX: 270,
  },
  {
    id: RazerButtonId.MouseButton5,
    side: 'left',
    labelY: 270,
    targetX: 308.5,
    targetY: 178.7,
    elbowX: 270,
  },
  {
    id: RazerButtonId.MouseButton4,
    side: 'left',
    labelY: 334,
    targetX: 308.8,
    targetY: 236.8,
    elbowX: 270,
  },
  {
    id: RazerButtonId.RightClick,
    side: 'right',
    labelY: 98,
    targetX: 440.1,
    targetY: 87.1,
    elbowX: 508,
  },
  {
    id: RazerButtonId.ScrollUp,
    side: 'right',
    labelY: 168,
    targetX: 389.6,
    targetY: 100.5,
    elbowX: 508,
  },
  {
    id: RazerButtonId.ScrollClick,
    side: 'right',
    labelY: 238,
    targetX: 389.6,
    targetY: 117.9,
    elbowX: 508,
  },
  {
    id: RazerButtonId.ScrollDown,
    side: 'right',
    labelY: 308,
    targetX: 389.6,
    targetY: 135.3,
    elbowX: 508,
  },
];

const HOTSPOT_ZONES: HotspotZone[] = [
  {
    id: RazerButtonId.LeftClick,
    d: 'M 374 56 Q 338 62, 305 82 L 313 108 Q 320 128, 321 135 Q 320 142, 311 147 Q 317 166, 321 185 Q 348 188, 374 185 Z',
  },
  {
    id: RazerButtonId.RightClick,
    d: 'M 404 56 Q 444 63, 479 91 Q 478 120, 473 150 Q 470 168, 468 185 Q 436 188, 404 185 Z',
  },
  {
    id: RazerButtonId.ScrollUp,
    d: 'M 379 97 Q 379 92, 384 92 L 395 92 Q 400 92, 400 97 L 400 108.5 L 379 108.5 Z',
  },
  {
    id: RazerButtonId.ScrollClick,
    d: 'M 381 109.5 L 398 109.5 Q 400 109.5, 400 111.5 L 400 124.5 Q 400 126.5, 398 126.5 L 381 126.5 Q 379 126.5, 379 124.5 L 379 111.5 Q 379 109.5, 381 109.5 Z',
  },
  {
    id: RazerButtonId.ScrollDown,
    d: 'M 379 127.5 L 400 127.5 L 400 139 Q 400 144, 395 144 L 384 144 Q 379 144, 379 139 Z',
  },
  {
    id: RazerButtonId.DpiUp,
    d: 'M 301 84 Q 292 92, 291 98 L 296 115 L 309 108 Z',
  },
  {
    id: RazerButtonId.DpiDown,
    d: 'M 297 118 L 310 111 Q 316 124, 317 132 Q 314 140, 305 144 Q 300 132, 297 118 Z',
  },
  {
    id: RazerButtonId.MouseButton5,
    d: 'M 299 156 Q 302 154, 304 158 Q 309 178, 313 199 Q 312 201, 304 200 Q 301 178, 299 156 Z',
  },
  {
    id: RazerButtonId.MouseButton4,
    d: 'M 304 204 L 313 204 Q 315 236, 308 267 Q 304 269, 301 266 Q 305 236, 304 204 Z',
  },
];

function formatCategoryTitle(category: string): string {
  return category.charAt(0).toUpperCase() + category.slice(1).toLowerCase();
}

export const MouseSchematic: React.FC<MouseSchematicProps> = ({
  layer,
  bindings,
  selectedButtonId,
  onSelectButton,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isHypershift = layer === 'hypershift';
  const accentColor = isHypershift ? '#F59E0B' : '#44D62C';
  const accentFill = isHypershift ? 'rgba(245, 158, 11, 0.12)' : 'rgba(68, 214, 44, 0.12)';
  const selectedBoxFill = isHypershift ? '#201b14' : '#192018';
  const customizedBoxFill = isHypershift ? '#1a1713' : '#161a15';
  const customizedLineStroke = isHypershift ? '#fbbf24' : '#82d971';
  const customizedBoxStroke = isHypershift ? 'rgba(245, 158, 11, 0.35)' : 'rgba(68, 214, 44, 0.35)';
  const focusRingColor = isHypershift ? '#fde68a' : '#9ef58e';
  const selectedHotspotClass = isHypershift
    ? 'callout-btn transition-colors duration-150 focus:outline-hidden focus-visible:fill-[rgba(245,158,11,0.14)] focus-visible:stroke-[#fde68a] focus-visible:stroke-[2]'
    : 'callout-btn transition-colors duration-150 focus:outline-hidden focus-visible:fill-[rgba(68,214,44,0.14)] focus-visible:stroke-[#9ef58e] focus-visible:stroke-[2]';
  const idleHotspotClass = isHypershift
    ? 'callout-btn transition-colors duration-150 hover:fill-[rgba(245,158,11,0.06)] hover:stroke-[rgba(245,158,11,0.65)] focus:outline-hidden focus-visible:fill-[rgba(245,158,11,0.12)] focus-visible:stroke-[#fde68a] focus-visible:stroke-[2]'
    : 'callout-btn transition-colors duration-150 hover:fill-[rgba(68,214,44,0.06)] hover:stroke-[rgba(68,214,44,0.65)] focus:outline-hidden focus-visible:fill-[rgba(68,214,44,0.12)] focus-visible:stroke-[#9ef58e] focus-visible:stroke-[2]';
  const metaMap = new Map(V2X_BUTTONS.map((b) => [b.id, b]));

  const makeInteractiveProps = (id: RazerButtonIdValue, ariaLabel: string) => ({
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': ariaLabel,
    'aria-pressed': selectedButtonId === id,
    onClick: () => onSelectButton(id),
    onKeyDown: (e: React.KeyboardEvent<SVGElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectButton(id);
      }
    },
  });

  const makeHotspotProps = (id: RazerButtonIdValue) => {
    const meta = metaMap.get(id);
    const name = meta?.name ?? `Button ${id}`;
    const binding = bindings[id] ?? meta?.defaultBinding;
    const boundLabel = binding ? formatBindingLabel(binding) : '';
    const isSelected = selectedButtonId === id;
    return {
      ...makeInteractiveProps(id, boundLabel ? `${name} (${boundLabel})` : name),
      fill: isSelected ? accentFill : 'transparent',
      stroke: isSelected ? accentColor : 'transparent',
      strokeOpacity: isSelected ? 0.92 : 1,
      strokeWidth: 1.4,
      className: isSelected ? selectedHotspotClass : idleHotspotClass,
    };
  };

  return (
    <div className="schematic-wrap w-full max-w-[780px]">
      <svg
        viewBox="0 0 780 460"
        className="block h-auto w-full"
        role="img"
        aria-label="Razer DeathAdder V2 X HyperSpeed Interactive Diagram"
      >
        <defs>
          <radialGradient id="stageAuraGrad" cx="50%" cy="46%" r="52%">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.1" />
            <stop offset="55%" stopColor={accentColor} stopOpacity="0.03" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Soft ambient stage aura behind hardware photo keyed to active layer (V2 X shell has zero LEDs) */}
        <ellipse
          cx="390"
          cy="232"
          rx="148"
          ry="196"
          fill="url(#stageAuraGrad)"
          className="pointer-events-none transition-opacity duration-300"
        />

        {/* Subtle floor shadow under mouse */}
        <ellipse
          cx="390"
          cy="407"
          rx="84"
          ry="14"
          fill="rgba(0,0,0,0.45)"
          className="pointer-events-none"
        />

        {/* Real transparent top-down DeathAdder V2 X HyperSpeed hardware photo */}
        <image
          href={mouseTopImg}
          x={287.14}
          y={52}
          width={205.71}
          height={360}
          preserveAspectRatio="xMidYMid meet"
          pointerEvents="none"
        />

        {/* Translucent interactive button hotspots aligned over real hardware */}
        {HOTSPOT_ZONES.map((zone) => (
          <path key={zone.id} d={zone.d} {...makeHotspotProps(zone.id)} />
        ))}

        {/* Callout Leader Lines & Interactive Badges */}
        {CALLOUTS.map((c) => {
          const meta = metaMap.get(c.id);
          if (!meta) return null;
          const binding = bindings[c.id] ?? meta.defaultBinding;
          const label = formatBindingLabel(binding);
          const category = getBindingCategoryLabel(binding);
          const categoryTitle = formatCategoryTitle(category);
          const selected = selectedButtonId === c.id;
          const isLeft = c.side === 'left';
          const boxX = isLeft ? 8 : 528;
          const boxW = 244;
          const lineStartX = isLeft ? boxX + boxW : boxX;
          const isCustomized = JSON.stringify(binding) !== JSON.stringify(meta.defaultBinding);

          return (
            <g
              key={c.id}
              className="callout-btn group focus:outline-hidden"
              {...makeInteractiveProps(c.id, `${meta.name} callout: ${label} (${category})`)}
            >
              <polyline
                points={`${lineStartX},${c.labelY} ${c.elbowX},${c.labelY} ${c.targetX},${c.targetY}`}
                fill="none"
                stroke={
                  selected
                    ? accentColor
                    : isCustomized
                      ? customizedLineStroke
                      : 'rgba(255, 255, 255, 0.22)'
                }
                strokeOpacity={selected ? 0.92 : isCustomized ? 0.78 : 1}
                strokeWidth={selected ? 1.4 : 1.1}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="transition-colors duration-150"
              />
              {selected && (
                <>
                  <circle
                    cx={c.targetX}
                    cy={c.targetY}
                    r={6.5}
                    fill="none"
                    stroke={accentColor}
                    strokeOpacity={0.42}
                    strokeWidth={1.1}
                    className="pointer-events-none"
                  />
                  {!prefersReducedMotion && (
                    <motion.circle
                      key={`pulse-${c.id}-${layer}`}
                      cx={c.targetX}
                      cy={c.targetY}
                      fill="none"
                      stroke={accentColor}
                      strokeWidth={1.1}
                      initial={{ r: 4, opacity: 0.65 }}
                      animate={{ r: 10, opacity: 0 }}
                      transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
                      className="pointer-events-none"
                    />
                  )}
                </>
              )}
              <circle
                cx={c.targetX}
                cy={c.targetY}
                r={selected ? 3 : 2.3}
                fill={selected ? accentColor : isCustomized ? customizedLineStroke : '#9ba0a6'}
                className="transition-colors duration-150"
              />

              <rect
                x={boxX - 2.5}
                y={c.labelY - 26.5}
                width={boxW + 5}
                height={53}
                rx={8}
                fill="none"
                stroke={focusRingColor}
                strokeWidth={2}
                className="pointer-events-none opacity-0 transition-opacity duration-150 group-focus-visible:opacity-100"
              />

              <rect
                x={boxX}
                y={c.labelY - 24}
                width={boxW}
                height={48}
                rx={6}
                fill={selected ? selectedBoxFill : isCustomized ? customizedBoxFill : '#141414'}
                stroke={
                  selected
                    ? accentColor
                    : isCustomized
                      ? customizedBoxStroke
                      : 'rgba(255, 255, 255, 0.09)'
                }
                strokeWidth={selected ? 1.4 : 1}
                className={
                  selected
                    ? 'transition-colors duration-150'
                    : isCustomized
                      ? isHypershift
                        ? 'transition-colors duration-150 group-hover:fill-[#221d15] group-hover:stroke-[rgba(245,158,11,0.65)]'
                        : 'transition-colors duration-150 group-hover:fill-[#1b221a] group-hover:stroke-[rgba(68,214,44,0.65)]'
                      : 'transition-colors duration-150 group-hover:fill-[#1a1a1a] group-hover:stroke-[rgba(255,255,255,0.22)]'
                }
              />

              <text
                x={boxX + 12}
                y={c.labelY - 6}
                fontSize="12"
                fontWeight="500"
                fill={selected ? accentColor : '#9ba0a6'}
              >
                {meta.name}
              </text>

              <text
                x={boxX + 12}
                y={c.labelY + 13}
                fontSize="13"
                fontWeight="600"
                fill={selected || isCustomized ? '#f3f3f3' : '#e2e4e8'}
              >
                {label.length > 26 ? `${label.slice(0, 25)}…` : label}
              </text>

              <text
                x={boxX + boxW - 12}
                y={c.labelY - 6}
                textAnchor="end"
                fontSize="12"
                fontWeight="500"
                fill={isCustomized ? accentColor : '#9ba0a6'}
              >
                {categoryTitle}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
