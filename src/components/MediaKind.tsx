import { AudioLines, Film, Image as ImageIcon } from "lucide-react";

import type { MediaType } from "../types";

export function MediaKindIcon({
  mediaType,
  size = 12,
}: {
  mediaType: MediaType;
  size?: number;
}) {
  const Icon = mediaType === "audio" ? AudioLines : mediaType === "photo" ? ImageIcon : Film;
  return <Icon size={size} aria-hidden="true" />;
}
