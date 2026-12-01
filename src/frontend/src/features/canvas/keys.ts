/**
 * What a key does in the editor (issue Req 1, 2 and *Where the rules meet*). A pure
 * function of the key and three facts, so the rule is one place and the editor's
 * listener only has to ask it the right question.
 */

export interface KeyState {
  /** A rectangle or ellipse is mid-drag. */
  drawing: boolean
  selectedId: string | null
  /** The key was pressed in a text field, where Delete and Backspace edit text. */
  inField: boolean
}

export function keyAction(key: string, state: KeyState): 'delete' | 'cancel-draw' | null {
  if ((key === 'Delete' || key === 'Backspace') && state.selectedId !== null && !state.inField) {
    return 'delete'
  }
  if (key === 'Escape' && state.drawing) return 'cancel-draw'
  return null
}
