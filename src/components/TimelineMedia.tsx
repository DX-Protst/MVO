import { memo } from "react";
import { AudioLines, Cloud, Image as Photo, Star } from "lucide-react";
import type { Asset } from "../types";
import { Thumbnail } from "./Thumbnail";

export const TimelineMedia = memo(function TimelineMedia({
  asset, workspaceId, compact,
}: { asset: Asset; workspaceId: string; compact: boolean }) {
  return (
    <span className="timeline-media" aria-hidden="true">
      {asset.remote ? <Cloud size={15} /> : asset.mediaType === "audio" ? (
        <AudioLines size={17} strokeWidth={1.75} />
      ) : (
        <Thumbnail asset={asset} workspaceId={workspaceId} />
      )}
      {compact && asset.mediaType === "photo" && !asset.remote && (
        <span className="still-glyph"><Photo size={10} /></span>
      )}
      {asset.isFavorite && !asset.remote && (
        <span className="timeline-favorite-star"><Star size={10} fill="currentColor" /></span>
      )}
    </span>
  );
});
