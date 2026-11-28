import { useState, type ReactNode } from "react";

import type { Gender } from "@/domain/types";
import type { SpeciesSprites } from "@/game/pokeapi/model";
import { useSpecies } from "@/game/pokeapi/queries";
import { cn } from "@/lib/utils";

export type SpeciesSpriteVariant = "sprite" | "icon";

export interface SpeciesSpriteProps {
  speciesId: string | null;
  shiny: boolean;
  gender?: Gender | null;
  size: number;
  variant?: SpeciesSpriteVariant;
  placeholder?: boolean;
  className?: string;
}

function candidates(
  sprites: SpeciesSprites,
  shiny: boolean,
  female: boolean,
  variant: SpeciesSpriteVariant,
): string[] {
  const stills = [
    shiny && female ? sprites.stillShinyFemale : null,
    shiny ? sprites.stillShiny : null,
    female ? sprites.stillFemale : null,
    sprites.still,
  ];
  const ordered =
    variant === "icon" ? [female ? sprites.iconFemale : null, sprites.icon, ...stills] : stills;
  return ordered.filter((address): address is string => address !== null);
}

export function SpeciesSprite({
  speciesId,
  shiny,
  gender,
  size,
  variant = "sprite",
  placeholder = true,
  className,
}: SpeciesSpriteProps): ReactNode {
  const species = useSpecies(speciesId);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const src = species.data
    ? (candidates(species.data.sprites, shiny, gender === "female", variant).find(
        (a) => !failed.includes(a),
      ) ?? null)
    : null;
  const box = { width: size, height: size };

  if (src === null) {
    if (!placeholder) return null;
    return (
      <span
        aria-hidden="true"
        data-sprite="placeholder"
        style={box}
        className={cn("block shrink-0 border-[1.5px] border-dashed border-placeholder", className)}
      />
    );
  }

  // Icons are drawn at 1x from the bottom, not scaled. Gen 8 ones sit low on a padded canvas.
  const isIcon = src === species.data?.sprites.icon || src === species.data?.sprites.iconFemale;
  const fit = isIcon ? "object-none object-bottom" : "object-contain";
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      style={box}
      onError={() => setFailed((current) => [...current, src])}
      className={cn("block shrink-0 [image-rendering:pixelated]", fit, className)}
    />
  );
}
