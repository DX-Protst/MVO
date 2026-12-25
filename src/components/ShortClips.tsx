import * as Popover from "@radix-ui/react-popover";
import { memo, useMemo, useState } from "react";
import type { Asset } from "../types";
import { formatDateTimeSeconds, formatDuration } from "../lib/format";
import { timelineRowTop } from "../lib/timelineMath";
import { smallTargets } from "../lib/timelinePins";

interface Pin {
  asset: Asset;
  lane: number;
  left: number;
  size: number;
}

interface ShortClipsProps {
  pins: Pin[];
  selected: Set<string>;
  marked?: Set<string>;
  choose: (id: string, toggle: boolean) => void;
  open: (id: string) => void;
  preview: (asset: Asset, x: number, y: number) => void;
  hide: () => void;
}

// Do not format dates or build thousands of hidden buttons on every
// zoom frame. Radix only mounts the menu contents when opened.
function ClipChoices({ pins, choose, selected }: Pick<ShortClipsProps, "pins" | "choose" | "selected">) {
  return pins.map(({ asset }) => (
    <Popover.Close asChild key={asset.id}>
      <button type="button" aria-pressed={selected.has(asset.id)}
        onClick={e => choose(asset.id, e.ctrlKey || e.metaKey)}>
        <span data-no-translate="">{asset.name}</span>
        <small>{formatDateTimeSeconds(asset.captureTimeMs)} · {formatDuration(asset.durationMs)}</small>
      </button>
    </Popover.Close>
  ));
}

// At overview scale a click can cover several recordings. Their ink remains
// exactly on the time axis. Only the invisible input target spans the group.
export const ShortClips = memo(function ShortClips(props: ShortClipsProps) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const targets = useMemo(() => smallTargets(props.pins), [props.pins]);
  return targets.map(({ pins, left, width }) => {
    const first = pins[0];
    const id = first.asset.id;
    const single = pins.length === 1;
    const label = single ? "选择素材 " + first.asset.name : "选择重叠的素材 " + pins.length;
    const trigger = (
      <button
        key={id}
        type="button"
        className="timeline-hit"
        style={{ top: timelineRowTop(first.lane), left, width }}
        aria-label={label}
        aria-pressed={single ? props.selected.has(id) : undefined}
        data-asset-id={single ? id : undefined}
        onFocus={e => {
          if (!single || !e.currentTarget.matches(":focus-visible")) return;
          const rect = e.currentTarget.getBoundingClientRect();
          props.preview(first.asset, rect.left + rect.width / 2, rect.top);
        }}
        onBlur={props.hide}
        onPointerLeave={props.hide}
        onClick={e => {
          const hit = (e.target as Element).closest<HTMLElement>(".timeline-clip");
          // Direct clicks on a distinct bar stay single-click operations.
          if (single || (hit && hit.offsetWidth >= 6)) {
            e.preventDefault();
            props.choose(hit?.dataset.assetId ?? id, e.ctrlKey || e.metaKey);
          }
        }}
        onDoubleClick={e => {
          const hit = (e.target as Element).closest<HTMLElement>(".timeline-clip");
          if (single || (hit && hit.offsetWidth >= 6)) props.open(hit?.dataset.assetId ?? id);
        }}
      >
        {pins.map(({ asset, left: x, size }) => (
          <span
            aria-hidden="true"
            key={asset.id}
            data-asset-id={asset.id}
            className={[
              "timeline-clip is-compact", "media-" + asset.mediaType,
              size < 1 && "is-subpixel", asset.isFavorite && "is-favorite",
              props.selected.has(asset.id) && "is-selected", props.marked?.has(asset.id) && "is-target",
            ].filter(Boolean).join(" ")}
            style={{ left: x - left, top: 0, width: size }}
            onPointerEnter={e => {
              if (!single && size < 6) return;
              const rect = e.currentTarget.getBoundingClientRect();
              props.preview(asset, rect.left + rect.width / 2, rect.top);
            }}
            onPointerLeave={props.hide}
          >
            <span className="clip-body" />
          </span>
        ))}
      </button>
    );
    if (single) return trigger;
    return (
      <Popover.Root key={id} open={expanded === id} onOpenChange={show => {
        props.hide();
        setExpanded(show ? id : null);
      }}>
        <Popover.Trigger asChild>{trigger}</Popover.Trigger>
        <Popover.Portal>
          <Popover.Content side="top" sideOffset={8} collisionPadding={12}
            className="popover-content timeline-choices" aria-label={label}>
            <ClipChoices pins={pins} choose={props.choose} selected={props.selected} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  });
});
