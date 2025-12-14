
export type BlockType = 'dialogue' | 'menu' | 'scene' | 'show' | 'hide' | 'jump' | 'python' | 'label_call';

export interface MenuChoice {
  id: string;
  text: string;
  jumpLabel: string;
}

export interface ScriptBlock {
  id: string;
  type: BlockType;
  // Specific fields based on type
  character?: string; // For dialogue, stores the variable name (e.g. 'e')
  text?: string;      // For dialogue, python code, or raw comments
  image?: string;     // For scene/show/hide
  target?: string;    // For jump
  choices?: MenuChoice[]; // For menu
  expression?: string; // For character emotion/expression
  sideImage?: string; // For side image attributes (e.g. "happy") attached to dialogue
}

export interface ScriptLabel {
  id: string;
  name: string;
  blocks: ScriptBlock[];
}

export interface CharacterDefinition {
  id: string;
  variable: string; // The variable used in script, e.g., 'e'
  name: string;     // The display name, e.g., 'Eileen'
  color: string;    // The name color, e.g., '#c8ffc8'
}

export interface ProjectData {
  name: string;
  labels: ScriptLabel[];
  activeLabelId: string;
  characters: string[]; // List of character IDs/Tags for the timeline columns (Visual/Image tags)
  characterDefinitions: CharacterDefinition[]; // List of defined character variables for Dialogue
}
