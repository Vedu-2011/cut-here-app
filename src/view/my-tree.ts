import type { Shape, Tree } from "../contract.ts";

/**
 * "Make it like my tree": three plain choices, and a practice tree with those traits. The same choices always give the same tree.
 * tools/pick-my-trees.ts picked the seeds. Nothing chosen here is kept, sent, or put in the address.
 */

export type Age = "new" | "young" | "older";
export type Form = "leader" | "bowl";
export type Crowd = "open" | "average" | "crowded";
export interface Choice { age: Age; form: Form; crowd: Crowd }

/** Summers each tree has grown. It had already grown a few when it was planted. */
export const SUMMERS: Record<Age, number> = { new: 3, young: 5, older: 8 };
const SHAPE: Record<Form, Shape> = { leader: "one-trunk", bowl: "open-center" };

const SEEDS: Record<Exclude<Age, "new">, Record<Form, Record<Crowd, number>>> = {
  young: { leader: { open: 959819840, average: 191780467, crowded: 677189224 }, bowl: { open: 959360058, average: 54833413, crowded: 750097492 } },
  older: { leader: { open: 848818299, average: 841085642, crowded: 845243394 }, bowl: { open: 126917666, average: 621515384, crowded: 398285679 } },
};
const NEW_SEED = 365945569;

/** A tree planted this year is too young for a shape or a crowd, so those two choices don't count for it. */
export function myTree({ age, form, crowd }: Choice): { seed: number; shape: Shape; years: number } {
  if (age === "new") return { seed: NEW_SEED, shape: "one-trunk", years: SUMMERS.new };
  return { seed: SEEDS[age][form][crowd], shape: SHAPE[form], years: SUMMERS[age] };
}

/** Every other tree on the page is a neglected one. */
export const isMine = (tree: Tree) => tree.shape !== "neglected";
