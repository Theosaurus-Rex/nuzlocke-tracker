import { useState } from "react";

import type { Gender, Moveset } from "@/domain/types";

export interface MonDetailsInitial {
  nickname: string;
  gender: Gender | null;
  nature: string | null;
  ability: string;
  heldItem: string;
  moves: Moveset;
  shiny: boolean;
}

export function useMonDetails(initial: MonDetailsInitial) {
  const [nickname, setNickname] = useState(initial.nickname);
  const [gender, setGender] = useState<Gender | null>(initial.gender);
  const [nature, setNature] = useState<string | null>(initial.nature);
  const [ability, setAbility] = useState(initial.ability);
  const [heldItem, setHeldItem] = useState(initial.heldItem);
  const [moves, setMoves] = useState<Moveset>(initial.moves);
  const [shiny, setShiny] = useState(initial.shiny);

  return {
    nickname,
    setNickname,
    gender,
    setGender,
    nature,
    setNature,
    ability,
    setAbility,
    heldItem,
    setHeldItem,
    moves,
    setMoves,
    shiny,
    setShiny,
    derived: {
      nickname: nickname.trim() === "" ? null : nickname,
      gender,
      nature,
      ability: ability.trim() === "" ? null : ability,
      heldItem: heldItem.trim() === "" ? null : heldItem,
      moves,
      shiny,
    },
  };
}

export type MonDetails = ReturnType<typeof useMonDetails>;
